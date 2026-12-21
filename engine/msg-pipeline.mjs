import {recordReplyTrace} from '../services/developer/reply-diagnostics.mjs';
import { getMessageCutoff, isMessageAfterCutoff, guardMessageSocket, noteIncoming, getProcessingDiagnostics, isMessageProcessingPaused } from "./message-cutoff.mjs";

/**
 * engine/msg-pipeline.mjs — v2
 * ─────────────────────────────────────────────────────────────────
 * خط معالجة الرسائل ذو الأولوية — يمنع تسونامي newsletter من إيقاف "رسالي".
 *
 * التطويرات v2:
 *  • timeout للإبلاغ؛ الخانة لا تتحرر حتى تتوقف المهمة فعلياً
 *  • teardown(userId) — إلغاء كل المهام المعلّقة لمستخدم عند قطع اتصاله
 *  • إحصائيات per-user منفصلة
 *  • تسجيل عيّنة من الرسائل المتجاهلة (كل 10 رسائل) بدل الصمت
 *  • حراسة مزدوجة: isNewsletter تُكتشف أيضاً من remoteJid
 *
 * الـ Lanes (مشتركة بين جميع المستخدمين — الأولوية تكفل العزل):
 *   LANE_COMMAND    priority=10 — concurrency=3 — انتظار حتى 128 لكل مستخدم
 *   LANE_NOTIFY     priority=5  — concurrency=5 — timeout=30s — سقف=200
 *   LANE_NEWSLETTER priority=1  — concurrency=2 — timeout=90s — سقف=200
 *
 * Exports:
 *   setupMsgPipeline(sock, userId, applyForward, mainHandler, hooks)
 *   teardown(userId)
 *   getPipelineStats()
 *   getUserStats(userId)
 */

import { Queue } from "./queue.mjs";
// ═══ [HA-v8.99.0] 🔴 الطابور الدائم — يعالج السبب الجذري القاطع ═══
// كان: CAP_NOTIFY=200 ⇒ عند تجاوزه **يُسقط الرسالة بصمت** (msg-pipeline:541).
// مع 230 مجموعة + concurrency=5 + timeout=30s يمتلئ السقف في ثوانٍ ⇒ فقدان.
// وكان RAM فقط ⇒ إعادة تشغيل = خسارة كل المعلّق. وكانت مجموعة واحدة تحتكر
// العمال بينما 229 تنتظر.
// الآن: spool على القرص + عمال ديناميكيون 3→16 + ترتيب لكل محادثة +
// backpressure بدل الإسقاط + DLQ صريح + استعادة بعد إعادة التشغيل.
import { PersistentQueue, PRIORITY as Q_PRIORITY } from "./persistent-queue.mjs";
import * as _mediaGateMod from "./media-gate.mjs";

// ── Lanes ────────────────────────────────────────────────────────
const LANE_COMMAND    = new Queue({ maxConcurrent: 3, maxRetries: 0, timeout: 60_000 });
const LANE_NOTIFY     = new Queue({ maxConcurrent: 5, maxRetries: 0,                  timeout: 30_000 });
// [v8.98.21] 🔴 10s كانت قصيرة جداً: تنزيل فيديو قناة يستغرق 15-40s
// (Queue لا يقطع المهمة، لكنه يُبلّغ المستدعي بالفشل ويعتبر الخانة «زومبي»
// فيبقى البوت يرى timeout متكرراً في الإحصاءات بينما التنزيل يعمل بالخلفية).
// نرفعها إلى 90s (> أقصى تنزيل فيديو متوقع) مع الإبقاء على concurrency 2.
const LANE_NEWSLETTER = new Queue({ maxConcurrent: 2, maxRetries: 0,                  timeout: 90_000 });

// [HA-v8.99.0] السقف لم يعد يعني "إسقاط" — صار يعني "backpressure".
// أبقينا الأسماء للتوافق مع الإحصاءات القديمة والداشبورد.
const CAP_NOTIFY     = 200;
// [v8.98.21] سقف القنوات: 50 كان يُسقط بوستات قناة نشطة عند ازدحام
// (concurrency 2 × تنزيل 30s = 4 رسائل/دقيقة كحد أقصى ⇒ 50 في 12 دقيقة فقط).
// 200 تعطي هامشاً كافياً مع إبقاء العزل عن طوابير القروبات.
const CAP_NEWSLETTER = 200;

// [SOCKET-LIFECYCLE] لكل سوكت هوية مستقلة حتى نُلغي مهامه ومراقبه
// دون مسح طوابير سوكتات أرقام أخرى للمستخدم نفسه.
let _socketSeq = 0;
const _socketIds = new WeakMap();
const _socketCleanups = new WeakMap();
function _socketId(sock) {
  let id = _socketIds.get(sock);
  if (!id) {
    id = `s${++_socketSeq}`;
    _socketIds.set(sock, id);
  }
  return id;
}

// ── إحصائيات عامة ────────────────────────────────────────────────
const _stats = { received: 0, commands: 0, notify: 0, newsletter: 0, dropped: 0, silentSocket: false, lastSkip: null, lastConn: null, ownFromAppend: 0 };

// ── إحصائيات per-user ────────────────────────────────────────────
/** @type {Map<string, {commands:number, notify:number, newsletter:number, dropped:number, lastAt:number}>} */
const _userStats = new Map();
const USER_STATS_MAX = 2048;
const USER_STATS_TTL_MS = 6 * 60 * 60 * 1000;

function _pruneUserStats(now = Date.now()) {
  let removed = 0;
  for (const [key, value] of _userStats) {
    if (now - Number(value?.lastAt || 0) > USER_STATS_TTL_MS) {
      _userStats.delete(key);
      removed++;
    }
  }
  while (_userStats.size > USER_STATS_MAX) {
    let oldestKey;
    let oldestAt = Infinity;
    for (const [key, value] of _userStats) {
      const at = Number(value?.lastAt || 0);
      if (at < oldestAt) { oldestAt = at; oldestKey = key; }
    }
    if (oldestKey === undefined) break;
    _userStats.delete(oldestKey);
    removed++;
  }
  return removed;
}

function _uStat(userId) {
  const key = String(userId);
  let value = _userStats.get(key);
  if (!value) {
    value = { commands: 0, notify: 0, newsletter: 0, dropped: 0, lastAt: 0 };
    _userStats.set(key, value);
  }
  value.lastAt = Date.now();
  if (_userStats.size > USER_STATS_MAX) _pruneUserStats(value.lastAt);
  return value;
}

// ── عيّنة سجلات الحذف (لا نُسجّل كل رسالة محذوفة) ───────────────
let _dropCounter = 0;
const DROP_LOG_SAMPLE = 10; // سجّل واحدة من كل 10

// ══════════════════════════════════════════════════════════════════
// [IMMORTAL-COMMANDS] المسار السريع لأوامر "رسالي"
// ──────────────────────────────────────────────────────────────────
// أوامر المستخدم (fromMe) لا تدخل أي طابور مشترك إطلاقاً.
// تُنفَّذ مباشرة وفوراً — مهما كان عدد المستخدمين ومهما تراكمت
// رسائل الآخرين، أمرك ينفَّذ لحظة كتابته.
//
// حماية: سقف 8 أوامر متزامنة لكل مستخدم (يستحيل تجاوزه بالكتابة اليدوية)
// وعند التجاوز ينتظر الفائض في طابور محدود؛ عند امتلائه يُسجّل الإسقاط.
// ══════════════════════════════════════════════════════════════════
const CMD_INFLIGHT_MAX = 8;
// لا نسمح بتراكم غير محدود، مع عزل حد المستخدم عن بقية الحسابات.
const CMD_PENDING_PER_USER = 128;
const CMD_PENDING_GLOBAL = 2048;
const _cmdPending = new Map();
/** @type {Map<string, number>} */
const _cmdInflight = new Map();

function _execCommandDirect(sock, userId, msg, applyForward, mainHandler, socketId = _socketId(sock)) {
  const cur = _cmdInflight.get(userId) || 0;
  if (cur >= CMD_INFLIGHT_MAX) {
    // فيضان غير طبيعي — الفائض يذهب للطابور القديم (لا يُفقد)
    const waiting = _cmdPending.get(userId) || 0;
    if (waiting >= CMD_PENDING_PER_USER || LANE_COMMAND.getStats().pending >= CMD_PENDING_GLOBAL) {
      _stats.dropped++; _uStat(userId).dropped++;
      if ((++_dropCounter % DROP_LOG_SAMPLE) === 0) process.stderr.write(`[PIPELINE] طابور الأوامر ممتلئ — تم تجاهل ${_stats.dropped} رسالة إجمالاً\n`);
      return;
    }
    _cmdPending.set(userId, waiting + 1);
    let queued = true;
    const decrement = () => { if (!queued) return; queued = false; const n = (_cmdPending.get(userId) || 1) - 1; if (n <= 0) _cmdPending.delete(userId); else _cmdPending.set(userId, n); };
    LANE_COMMAND.push(
      `cmd:${userId}:${socketId}:${msg.key?.remoteJid || ""}`,
      () => { decrement(); return _processMsg(sock, userId, msg, applyForward, mainHandler); },
      10
    ).catch(() => {}).finally(decrement);
    return;
  }
  _cmdInflight.set(userId, cur + 1);
  const done = () => {
    const n = (_cmdInflight.get(userId) || 1) - 1;
    if (n <= 0) _cmdInflight.delete(userId);
    else _cmdInflight.set(userId, n);
  };
  // لا تُحرّر الخانة بالوقت وحده: المهمة قد تظل تعمل في الخلفية.
  return _processMsg(sock, userId, msg, applyForward, mainHandler).catch((err) => { throw err; }).finally(done);
}

// ══════════════════════════════════════════════════════════════════
// [WATCHDOG] كلب الحراسة — إنعاش ذاتي كل 60 ثانية
// ──────────────────────────────────────────────────────────────────
// يراقب القنوات: إذا كانت قناة ممتلئة (running == max) مع مهام منتظرة
// وبدون أي تقدم لـ 3 فحوصات متتالية (3 دقائق) → تحذير في السجل.
// لا يمكن إلغاء مهمة JavaScript معلّقة قسراً بمجرد إسقاط الخانة.
// ══════════════════════════════════════════════════════════════════
const _wdState = new Map(); // laneName -> { lastProcessed, stalls }
let _wdRecoveries = 0;

function _watchdogCheck() {
  const lanes = [
    ["command",    LANE_COMMAND,    3],
    ["notify",     LANE_NOTIFY,     5],
    ["newsletter", LANE_NEWSLETTER, 2],
  ];
  for (const [name, lane, maxC] of lanes) {
    const s = lane.getStats();
    const prev = _wdState.get(name) || { lastProcessed: s.processed, stalls: 0 };
    const frozen = s.running >= maxC && s.pending > 0 && s.processed === prev.lastProcessed;
    const stalls = frozen ? prev.stalls + 1 : 0;
    _wdState.set(name, { lastProcessed: s.processed, stalls });
    if (stalls >= 3) {
      const freed = lane.forceRecover();
      _wdRecoveries += freed;
      _wdState.set(name, { lastProcessed: s.processed, stalls: 0 });
      process.stderr.write(`[WATCHDOG] قناة ${name} متوقفة بمهام لم تنتهِ؛ لم نحرر خانات وهمية حفاظاً على حد التزامن. قد تحتاج لإعادة التشغيل.\n`);
    }
  }
}
const _wdTimer = setInterval(_watchdogCheck, 60_000);
if (typeof _wdTimer.unref === "function") _wdTimer.unref();

// ═══════════════════════════════════════════════════════════════
// [HA-v8.99.0] الطابور الدائم — قلب النظام الجديد
// ═══════════════════════════════════════════════════════════════
// الغرض: استقبال الحدث **فوراً** (O(1)) ثم المعالجة في الخلفية بعمال
// ديناميكيين. لا إسقاط صامت، لا فقدان عند إعادة التشغيل، ترتيب محفوظ
// لكل محادثة، وعزل كامل بين المجموعات.
let _haQueue = null;
let _haInitTried = false;
let _haHandlers = new Map(); // socketId -> { sock, userId, applyForward, mainHandler }

/** مسار التخزين الدائم — داخل المجلد الخارجي (bol) إن توفر. */
function _haSpoolDir() {
  try {
    const ext = String(process.env.BOT_EXTERNAL_DEPS_DIR || "").trim();
    if (ext) return `${ext}/bot-data/wa-queue`;
    const base = String(process.env.BOT_BASE_DIR || process.cwd());
    return `${base}/bot-data/wa-queue`;
  } catch { return `${process.cwd()}/bot-data/wa-queue`; }
}

function _ensureHaQueue() {
  if (_haQueue || _haInitTried) return _haQueue;
  _haInitTried = true;
  try {
    _haQueue = new PersistentQueue({
      spoolDir: _haSpoolDir(),
      name: "whatsapp",
      handler: async (item, signal) => {
        const ctx = _haHandlers.get(item.payload?.socketId);
        // السوكت لم يعد موجوداً (أُغلق/استُبدل) ⇒ لا نُعالج برسالة قديمة.
        // لكن **لا نُسقط**: نُبقيها في spool لتُستأنف عند السوكت التالي.
        if (!ctx) {
          if (!item._replyTraceSocketGone) {
            item._replyTraceSocketGone=true;
            recordReplyTrace(item.userId,{phase:'queue-wait',jid:item.jid,messageId:item.payload?.msg?.key?.id,detail:'socket-gone: مهمة تنتظر سوكتها الأصلي'});
          }
          const err = new Error("socket-gone");
          err._retryLater = true;
          throw err;
        }
        if (signal?.aborted) throw new Error("aborted");
        await _processMsg(ctx.sock, ctx.userId, item.payload.msg, ctx.applyForward, ctx.mainHandler, signal);
      },
      onBeforeRetry: (item, err) => {
        // خطأ "السوكت راح" لا يُستهلك فيه محاولة — نعيده دائماً
        if (err?._retryLater) { item.attempts = 0; return true; }
        return true;
      },
    });
    // استعادة فورية لما كان معلّقاً قبل إعادة التشغيل
    void _haQueue.recover();
    process.stderr.write(`[HA-QUEUE] ✅ جاهز — spool: ${_haSpoolDir()}\n`);
  } catch (err) {
    process.stderr.write(`[HA-QUEUE] ⚠️ تعذّر التهيئة: ${err?.message} — نعود للطوابير القديمة\n`);
    _haQueue = null;
  }
  return _haQueue;
}

/** هل النظام الجديد مُفعّل؟ يمكن تعطيله بـ WA_HA_QUEUE=0 للرجوع الفوري. */
function _haEnabled() {
  return String(process.env.WA_HA_QUEUE ?? "1").trim() !== "0";
}

/** تسجيل سوكت لاستخدامه من العمال. */
function _haRegister(socketId, ctx) {
  _haHandlers.set(socketId, ctx);
  if (_haHandlers.size > 50) {
    // تنظيف: نحتفظ بالأحدث فقط (السوكتات القديمة تُزال في teardownSocket)
    const keys = [..._haHandlers.keys()];
    for (let i = 0; i < keys.length - 50; i++) _haHandlers.delete(keys[i]);
  }
}

/** إحصاءات النظام الجديد (تُدمج في getPipelineStats). */
/** [HA-MEDIA] إحصاءات حاجز الوسائط (يُدمج في getPipelineStats). */
export function getMediaGateMetrics() {
  try { return _mediaGateMod.getMediaGate().getMetrics(); } catch { return null; }
}

/** [HA-MEDIA] يُشغّل تنزيلاً تحت الحاجز — تُستخدم من معالجات الوسائط. */
export function runMediaTask(jid, label, bytes, fn, opts) {
  try { return _mediaGateMod.runMedia(jid, label, bytes, fn, opts); }
  catch (err) { return Promise.reject(err); }
}

export function getHaQueueMetrics() {
  if (!_haQueue) return null;
  try { return _haQueue.getMetrics(); } catch { return null; }
}

/** إيقاف آمن: ننتظر المهام الجارية ثم نُبقي المعلّق في spool. */
export async function shutdownPipeline(timeoutMs = 20_000) {
  if (!_haQueue) return { skipped: true };
  try {
    const r = await _haQueue.shutdown(timeoutMs);
    process.stderr.write(`[HA-QUEUE] إيقاف آمن: معلّق=${r.pendingLeft} جارٍ=${r.running} (محفوظة على القرص)\n`);
    return r;
  } catch { return { error: true }; }
}

// ── الـ API العام ─────────────────────────────────────────────────

/**
 * يُسجّل messages.upsert على السوكت ويوجّه الرسائل عبر الـ lanes.
 */
export function setupMsgPipeline(sock, userId, applyForward, mainHandler, hooks = {}) {
  if (!sock?.ev?.on) return () => {};
  const existing = _socketCleanups.get(sock);
  if (existing) return existing;

  const uid = String(userId);
  const socketId = _socketId(sock);
  const { heartbeat = () => {}, resetRetries = () => {}, onSocketSilent = () => {} } = hooks;
  let stopped = false;

  // [WA-SOCKET-WATCHDOG] كانت السوكت تموت بصمت: لا حدث close ولا إعادة اتصال،
  // فيبقى البوت «شغّالاً» على تيليجرام ولا يستقبل أي رسالة واتساب إلى الأبد.
  // نراقب readyState فعلياً ونطلب إعادة الاتصال بعد ثلاث فحوصات متتالية.
  let _silentChecks = 0, _deadReported = false;
  // [v8.97.2] 🔇 مراقبة **صمت** السوكت لا موته فقط.
  // السبب: `ws.readyState === 1` يبقى مفتوحاً بينما واتساب لا يسلّم أي حدث
  // (رابط Cloudflare مقطوع، أو جلسة أُسقطت من جهة الهاتف). النتيجة: البوت
  // «شغّال» في كل مؤشر بينما لا رسالة تصل ولا أمر يُنفَّذ — وهذا ما حيّر
  // التشخيص سابقاً: commands=0 و dropped=0 و لاسبب ظاهر.
  let _lastMsgAt = Date.now();
  let _silentAnnounced = false;
  const _SILENT_MS = Number(process.env.WA_SILENT_MS) || 5 * 60 * 1000;
  const _sockWatch = setInterval(() => {
    if (stopped) return;
    const ws = sock.ws;
    if (!ws) return; // لم تُفتح بعد — close handler سيتولى الفشل
    const state = typeof ws.readyState === "number" ? ws.readyState : 1;
    // السوكت مفتوح لكن لا رسائل منذ مدة ⇒ نُعلن الصمت (لا نقطع تلقائياً:
    // قد تكون المجموعات هادئة فعلاً، والقطع التعسفي أسوأ من الانتظار)
    if (state === 1) {
      const idle = Date.now() - _lastMsgAt;
      if (idle > _SILENT_MS && !_silentAnnounced) {
        _silentAnnounced = true;
        _stats.silentSocket = true;
        process.stderr.write(
          `[WA-SILENT] السوكت مفتوح لكن لا رسائل منذ ${Math.round(idle / 60000)} دقيقة ` +
          `للمستخدم ${String(userId).slice(0, 8)} — تحقّق من الجلسة/الرابط\n`
        );
        try { globalThis.__WA_SILENT_AT__ = { userId: String(userId), since: _lastMsgAt, detectedAt: Date.now() }; } catch { }
      }
      // ═══ [v8.98.9] 🔴 السبب الجذري لعطل «البوت ما يعالج الرسائل» ═══
      //
      // كان: الإعلان فقط ثم `return` — **بلا أي إصلاح**. والسوكت يبقى
      // readyState=1 إلى الأبد بينما واتساب لا يسلّم حدثاً واحداً.
      // النتيجة: البوت «حيّ» في كل مؤشر ولا يستقبل ولا يرسل شيئاً،
      // والمستخدم يضطر لإعادة الربط يدوياً. وهذا بالضبط ما رصده
      // [WA-SILENT] في bot.log الساعة بعد كل إعادة تشغيل.
      //
      // والآن نُصلحه بثلاث مراحل متدرجة (لا نقطع اتصالاً سليماً):
      //   ① صمت > 5 دقائق  ⇒ ping نشط (presence) لإجبار نبضة الشبكة.
      //   ② صمت > 12 دقيقة ⇒ طلب إعادة اتصال واحدة.
      //   ③ صمت > 25 دقيقة ⇒ نحن نُعيد الاتصال بأنفسنا (onSocketSilent).
      // إذا كانت المجموعات هادئة فعلاً فـ① و② لا يضرّان.
      const _mins = idle / 60000;
      if (_mins > 5 && _mins <= 12) {
        // ① نبضة presence خفيفة كل دقيقة — تُظهر إن كان السوكت ينقل شيئاً
        if (!globalThis.__WA_PING_AT__ || Date.now() - globalThis.__WA_PING_AT__ > 60000) {
          globalThis.__WA_PING_AT__ = Date.now();
          try { sock.sendPresenceUpdate?.("available")?.catch?.(() => { }); } catch { }
        }
      } else if (_mins > 12 && _mins <= 25) {
        // ② طلب إعادة اتصال واحدة فقط (خلال 12-25 دقيقة)
        globalThis.__WA_SILENT_REQ__ = globalThis.__WA_SILENT_REQ__ || new Set();
        if (!globalThis.__WA_SILENT_REQ__.has(String(userId))) {
          globalThis.__WA_SILENT_REQ__.add(String(userId));
          process.stderr.write(`[WA-SILENT-FIX] صمت ${Math.round(_mins)} د — طلب إعادة اتصال واحدة\n`);
          try { onSocketSilent(); } catch { }
        }
      } else if (_mins > 25) {
        // ③ إعادة اتصال قسرية: السوكت «مفتوح» كذباً منذ 25 دقيقة
        globalThis.__WA_FORCE_RECON__ = globalThis.__WA_FORCE_RECON__ || new Set();
        if (!globalThis.__WA_FORCE_RECON__.has(String(userId))) {
          globalThis.__WA_FORCE_RECON__.add(String(userId));
          process.stderr.write(`[WA-SILENT-FIX] صمت ${Math.round(_mins)} د — إعادة اتصال قسرية\n`);
          _lastMsgAt = Date.now();
          _silentAnnounced = false;
          try { _stats.silentSocket = false; } catch { }
          try { onSocketSilent(); } catch { }
        }
      }
      _silentChecks = 0; _deadReported = false; return;
    }
    if (state === 0) return; // CONNECTING
    _silentChecks++;
    if (_silentChecks >= 3 && !_deadReported) {
      _deadReported = true;
      process.stderr.write(`[WA-WATCHDOG] سوكت واتساب غير متصل (readyState=${state}) دون حدث close — نطلب إعادة الاتصال للمستخدم ${String(userId).slice(0, 8)}…\n`);
      try { onSocketSilent(); } catch { }
    }
  }, Number(process.env.WA_WATCHDOG_MS) || 20000);
  if (typeof _sockWatch.unref === "function") _sockWatch.unref();

  const onConnectionUpdate = (u) => {
    if (u?.connection === "close") cleanup();
    // [v8.97.4] تسجيل سبب الإغلاق: كان يختفي تماماً فنرى «open» فقط في التشخيص
    // ولا نعرف أن الجلسة أُسقطت من جهة الهاتف (401/Conflict/Stream Errored).
    if (u?.connection && u.connection !== "open") {
      try {
        _stats.lastConn = {
          at: Date.now(), connection: u.connection,
          statusCode: u?.lastDisconnect?.error?.output?.statusCode ?? null,
          reason: String(u?.lastDisconnect?.error?.message || "").slice(0, 160) || null,
        };
      } catch { }
    }
  };
  const onMessagesUpsert = ({ messages = [], type } = {}) => {
    if (stopped) return;
    _lastMsgAt = Date.now();
    if (_silentAnnounced) { _silentAnnounced = false; _stats.silentSocket = false; try { delete globalThis.__WA_SILENT_AT__; } catch { } }
    _stats.received++;
    if (type === "notify") { heartbeat(); resetRetries(); }

    // newsletter = append مع jid ينتهي بـ @newsletter
    const isNewsletter = (type === "append") &&
      messages.some(m =>
        (m.key?.remoteJid || "").endsWith("@newsletter")
      );

    // [v8.97.4] 🔇 لماذا لا يُسجَّل شيء في المجموعات؟
    // ————————————————————————————————————————————————
    // عند إعادة ربط واتساب (أو رابط Cloudflare جديد) يرسل واتساب **مزامنة تاريخ**
    // بوسم `append`، وقد تكون الوحيدة لساعات. البوت يتجاهلها (صحيح: ليست جديدة)
    // لكن التشخيص كان يظهر رسائل في الصنبور الخام وصفراً في المعالجة **بلا سبب**،
    // فيظن المستخدم أن «السجل لا يجلب رسائل» بينما كل ما وصل قديم.
    // نُسجّل الأسباب صراحةً بدل الصمت.
    // [v8.97.6] 🎯 الجذر الحقيقي لكل هذه الجولات:
    // —————————————————————————————————————————————————————————
    // واتساب يوسم أحياناً **رسائل جديدة صادرة من الحساب نفسه** بوسم `append`
    // (وليس `notify`) — خصوصاً بعد إعادة ربط أو عند إرسال من الجهاز المرتبط.
    // مثال حقيقي من السيرفر: رسالة `.` عمرها صفر، fromMe=true، النوع=append.
    // النتيجة: البوت **يتجاهلها** بحكم أنها «تاريخ قديم» ⇒ لا أمر يُنفَّذ أبداً،
    // مع أن المستخدم يرسل ويُرسَل له بنجاح (يرسل ولا يستلم).
    //
    // القاعدة الجديدة: أوامر المالك (fromMe) تُقبل بغضّ النظر عن الوسم.
    // آمنة تماماً: `fromMe` تعني أن الرسالة صادرة من حساب البوت نفسه —
    // لا يمكن لأي شخص آخر أن يزوّرها.
    const _ownFromMe = messages.filter((m) => m?.key?.fromMe === true);
    const _hasFreshOwn = _ownFromMe.length > 0;
    if (_hasFreshOwn) {
      _stats.ownFromAppend = (_stats.ownFromAppend || 0) + _ownFromMe.length;
    }
    for (const m of messages) recordReplyTrace(userId, {phase:'ingress', jid:m?.key?.remoteJid, messageId:m?.key?.id, fromMe:m?.key?.fromMe, detail:String(type || 'unknown')});
    if (type !== "notify" && !isNewsletter && !_hasFreshOwn) {
      for (const m of messages) recordReplyTrace(userId, {phase:'ingress-skip', jid:m?.key?.remoteJid, messageId:m?.key?.id, detail:'نوع حدث غير معالج: '+type});
      _stats.lastSkip = {
        type,
        count: messages.length,
        at: Date.now(),
        reason: type === "append"
          ? "append = مزامنة تاريخ قديم، لا رسائل جديدة (البوت لا يعالجها)"
          : `وسم "${type}" غير معالج`,
      };
      // عيّنة من أقدم/أحدث طابع زمني لبيان «عمر» ما وصل
      try {
        const tsList = messages.map((m) => Number(m?.messageTimestamp) || 0).filter(Boolean);
        if (tsList.length) {
          _stats.lastSkip.newestSec = Math.max(...tsList);
          _stats.lastSkip.oldestSec = Math.min(...tsList);
          _stats.lastSkip.newestAgeMin = Math.round((Date.now() / 1000 - _stats.lastSkip.newestSec) / 60);
        }
      } catch { }
      return;
    }

    for (const msg of messages) {
      // ═══ [v8.98.21] 🔴 إصلاح: رسائل القنوات المباشرة كانت تُعامل كـ notify ═══
      // السبب الجذري (من كود Baileys 7.2.1 messages-recv.js:1896):
      //   upsertMessage(msg, offline ? 'append' : 'notify')
      // ⇒ رسالة قناة **حيّة** = 'notify' + jid @newsletter
      // الشرط القديم (type === "append" && ...) كان false ⇒ تدخل LANE_NOTIFY
      // بـ concurrency 5 وسقف 200 مشتركاً مع 230 قروباً ⇒ تُسقط أو تتأخر.
      // الآن: أي رسالة من @newsletter (append أو notify) تدخل LANE_NEWSLETTER
      // (معزولة، أولوية 1، concurrency 2، سقف 50) ⇒ لا تزاحم رسائل القروبات.
      const _isNlJid = (msg.key?.remoteJid || "").endsWith("@newsletter");
      const messageIsNewsletter = _isNlJid && (type === "append" || type === "notify");
      // [v8.97.6] أوامر المالك تمرّ حتى لو وسمها واتساب `append`
      const isOwnCommand = msg?.key?.fromMe === true;
      if (type === "notify" || messageIsNewsletter || isOwnCommand) {
        // نُمرّر النوع "notify" للأوامر الخاصة حتى ينفّذها المسار المباشر
        _routeMessage(sock, userId, msg, isOwnCommand && type !== "notify" ? "notify" : type, messageIsNewsletter, applyForward, mainHandler, socketId);
      } else recordReplyTrace(userId, {phase:'ingress-skip',jid:msg?.key?.remoteJid,messageId:msg?.key?.id,detail:'نوع حدث غير معالج: '+type});
    }
  };

  // [SOCKET-LIFECYCLE] نحتفظ بمراجع المستمعين لنزيلها حتمياً قبل إغلاق السوكت.
  sock.ev.on("connection.update", onConnectionUpdate);
  sock.ev.on("messages.upsert", onMessagesUpsert);
  const cleanup = () => {
    if (stopped) return false;
    stopped = true;
    clearInterval(_sockWatch);
    try { sock.ev.off?.("connection.update", onConnectionUpdate); } catch { }
    try { sock.ev.off?.("messages.upsert", onMessagesUpsert); } catch { }
    _socketCleanups.delete(sock);
    _clearSocketQueues(uid, socketId);
    return true;
  };
  _socketCleanups.set(sock, cleanup);
  return cleanup;
}

function _clearSocketQueues(userId, socketId) {
  const uid = String(userId);
  const token = String(socketId || "");
  if (!token) return 0;
  let n = 0;
  const clear = (queue, prefix) => {
    if (typeof queue?.clearByLabel !== "function") return 0;
    try { return Number(queue.clearByLabel(prefix)) || 0; } catch { return 0; }
  };
  n += clear(LANE_COMMAND, `cmd:${uid}:${token}:`);
  n += clear(LANE_NOTIFY, `ntf:${uid}:${token}:`);
  n += clear(LANE_NEWSLETTER, `nl:${uid}:${token}:`);
  return n;
}

/** إيقاف مراقب السوكت ومسح مهامه المعلّقة الخاصة به فقط. */
export function teardownSocket(sock, userId) {
  if (!sock) return 0;
  const cleanup = _socketCleanups.get(sock);
  if (cleanup) { cleanup(); return 1; }
  return _clearSocketQueues(userId, _socketIds.get(sock));
}

/**
 * يُلغي كل المهام المعلّقة لمستخدم محدد (استدعِه عند قطع اتصال المستخدم).
 * @param {string} userId
 * @returns {number} عدد المهام الملغاة
 */
export function teardown(userId) {
  let n = 0;
  n += LANE_COMMAND.clearByLabel(`cmd:${userId}:`);
  n += LANE_NOTIFY.clearByLabel(`ntf:${userId}:`);
  n += LANE_NEWSLETTER.clearByLabel(`nl:${userId}:`);
  _userStats.delete(userId);
  // المهام الجارية لا تُلغى عند قطع الاتصال، فلا نصفر عدادها.
  return n;
}

// أخطاء المعالجة كانت تُبتلع بصمت؛ نسجلها بمعدل محدود لتشخيص «البوت لا يرد».
let _handlerErrors = 0, _lastHandlerLog = 0;
function _logHandlerError(userId, stage, err) {
  _handlerErrors++;
  const now = Date.now();
  if (now - _lastHandlerLog < 15000) return;
  _lastHandlerLog = now;
  const detail = String(err?.stack || err?.message || err).split('\n').slice(0, 4).join(' | ');
  process.stderr.write(`[PIPELINE] خطأ في ${stage} للمستخدم ${String(userId).slice(0, 8)}… (المجموع ${_handlerErrors}): ${detail.slice(0, 500)}\n`);
}
export function getProcessingErrors() { return _handlerErrors; }

// ── [CMD-HEALTH v8.66.0] أثر آخر الأوامر ─────────────────────────
// «البوت لا يرد» بلا أثر يعني إحدى ثلاث: لم يُستدعَ mainHandler، أو رفض الأمر
// صامتاً، أو رُمي خطأ مُبتلع. نحتفظ بحلقة صغيرة من آخر الأوامر ونتيجتها.
const _cmdTrace = [];
const CMD_TRACE_MAX = 40;
let _cmdSeq = 0;

function _textOf(msg) {
  try {
    const m = msg?.message || {};
    return String(m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || "").slice(0, 80);
  } catch { return ""; }
}

function _traceCommand(entry) {
  _cmdTrace.push({ seq: ++_cmdSeq, at: Date.now(), ...entry });
  while (_cmdTrace.length > CMD_TRACE_MAX) _cmdTrace.shift();
}

// [CMD-HEALTH v8.66.0] نتيجة تنفيذ الأمر داخل mainHandler: هل بدأ العمل فعلاً؟
// نُسجّل «بداية/نهاية/فشل» بلا نص الرسالة الكامل، ونتيحها للتشخيص.
let _handlerFact = null;
export function noteHandlerStart(uid, stage = "mainHandler") {
  _handlerFact = { uid: String(uid), stage, startedAt: Date.now(), endedAt: 0, ok: null, error: null };
  return _handlerFact;
}
export function noteHandlerEnd(uid, error = null) {
  if (!_handlerFact || _handlerFact.uid !== String(uid)) _handlerFact = { uid: String(uid), stage: "mainHandler", startedAt: Date.now() };
  _handlerFact.endedAt = Date.now();
  _handlerFact.ms = _handlerFact.endedAt - (_handlerFact.startedAt || _handlerFact.endedAt);
  _handlerFact.ok = !error;
  _handlerFact.error = error ? String(error?.message || error).slice(0, 300) : null;
  return _handlerFact;
}
export function getHandlerFact() { return _handlerFact; }
export function _resetHandlerFactForTest() { _handlerFact = null; }

export function getCommandTrace(limit = 15) {
  const n = Math.max(1, Math.min(CMD_TRACE_MAX, Number(limit) || 15));
  return _cmdTrace.slice(-n).reverse();
}
export function _resetCommandTraceForTest() { _cmdTrace.length = 0; _cmdSeq = 0; }

// ── التوجيه الداخلي ──────────────────────────────────────────────

function _routeMessage(sock, userId, msg, type, isNewsletter, applyForward, mainHandler, socketId = _socketId(sock)) {
  const jid = msg.key?.remoteJid || "";
  noteIncoming(userId);
  if (!jid || !isMessageAfterCutoff(userId, msg)) {
    recordReplyTrace(userId, {phase:'route-skip',jid,messageId:msg?.key?.id,detail:!jid?'لا معرّف محادثة':getProcessingDiagnostics(userId).paused?'المعالجة موقوفة':'الرسالة أقدم من نقطة القطع'});
    // ═══ [v8.98.9] 🔴 أثر تشخيصي — كان الإسقاط صامتاً تماماً ═══
    // «البوت متصل ولا يقرأ» كان سببه هذا السطر: رسالة تُسقط بلا خطأ ولا سجل.
    // الآن نكتب كل إسقاط على stderr مع السبب (قطع/توقف) والعمر — فيظهر فوراً.
    try {
      const _d = getProcessingDiagnostics(userId);
      const _ts = Number(msg?.messageTimestamp) || 0;
      const _ageSec = _ts ? Math.round(Date.now() / 1000 - _ts) : -1;
      if (!jid) process.stderr.write("[MSG-DROP] لا معرّف محادثة\n");
      else process.stderr.write("[MSG-DROP] paused=" + _d.paused + " cutoff=" + (_d.cutoff ? new Date(_d.cutoff).toISOString() : "0") + " msgTs=" + (_ts ? new Date(_ts * 1000).toISOString() : "0") + " ageSec=" + _ageSec + " drops(paused=" + _d.pausedDrops + ",stale=" + _d.staleDrops + ")\n");
    } catch { }
    return;
  }

  const us = _uStat(userId);

  // أوامر المستخدم — [IMMORTAL-COMMANDS] تنفيذ مباشر خارج أي طابور
  // لا يمكن لأي تراكم رسائل أو مستخدمين آخرين أن يمنع أمرك من التنفيذ
  if (type === "notify" && msg.key?.fromMe) {
    _stats.commands++; us.commands++;
    // [CMD-HEALTH v8.66.0] نسجّل ما وصل وننتظر نتيجة mainHandler (بلا حجب التوجيه)
    const t0 = Date.now();
    const entry = { jid, id: String(msg.key?.id || ""), text: _textOf(msg) };
    const traced = Promise.resolve(_execCommandDirect(sock, userId, msg, applyForward, mainHandler, socketId));
    traced.then(
      () => _traceCommand({ ...entry, ok: true, ms: Date.now() - t0 }),
      (err) => _traceCommand({ ...entry, ok: false, ms: Date.now() - t0, error: String(err?.message || err).slice(0, 200) })
    ).catch(() => {});
    return;
  }

  // ═══ [HA-v8.99.0] المسار الجديد: بلا إسقاط، بلا انتظار في مستمع الحدث ═══
  const haQ = _haEnabled() ? _ensureHaQueue() : null;
  if (haQ) {
    _haRegister(socketId, { sock, userId, applyForward, mainHandler });
    const isMedia = (() => {
      try {
        const k = Object.keys(msg?.message || {});
        return k.some((x) => /image|video|audio|document|sticker|ptv/i.test(x));
      } catch { return false; }
    })();
    // الأولويات: القنوات أدنى من رسائل المجموعات؛ الوسائط أدنى من النصوص
    const prio = isNewsletter
      ? Q_PRIORITY.BACKGROUND + 5
      : (isMedia ? Q_PRIORITY.MEDIA : Q_PRIORITY.NOTIFY);

    if (isNewsletter) { _stats.newsletter++; us.newsletter++; }
    else { _stats.notify++; us.notify++; }

    // لا await هنا: المستمع يعود فوراً (استقبال سريع) — الإدخال نفسه microtask
    recordReplyTrace(userId,{phase:'queue-submit',jid,messageId:msg?.key?.id,detail:'HA'});
    void haQ.push({
      userId, jid, id: String(msg.key?.id || ""), priority: prio,
      payload: { socketId, msg },
    }).then((r) => {
      recordReplyTrace(userId,{phase:r.accepted?'queue-accepted':'queue-rejected',jid,messageId:msg?.key?.id,detail:String(r.reason||'HA')});
      if (!r.accepted) {
        // رفض صريح (امتلاء استحال معه الاستيعاب) — يُسجَّل ولا ندّعي النجاح
        _stats.dropped++; us.dropped++;
        process.stderr.write(
          `[HA-QUEUE] ⚠️ رُفضت رسالة (${r.reason}) jid=${jid} id=${msg.key?.id} — سُجّلت في DLQ\n`
        );
      }
    }).catch((err) => {
      recordReplyTrace(userId,{phase:'queue-error',jid,messageId:msg?.key?.id,detail:String(err?.message||err)});
      _stats.dropped++; us.dropped++;
      process.stderr.write(`[HA-QUEUE] خطأ إدخال: ${err?.message}\n`);
    });
    return;
  }

  // ── مسار احتياطي (WA_HA_QUEUE=0): الطوابير القديمة بلا تغيير ──
  if (isNewsletter) {
    _stats.newsletter++; us.newsletter++;
    LANE_NEWSLETTER.push(
      `nl:${userId}:${socketId}:${jid}`,
      () => _processMsg(sock, userId, msg, applyForward, mainHandler),
      1
    ).catch(() => {});
    return;
  }
  _stats.notify++; us.notify++;
  LANE_NOTIFY.push(
    `ntf:${userId}:${socketId}:${jid}`,
    () => _processMsg(sock, userId, msg, applyForward, mainHandler),
    5
  ).catch(() => {});
}

// ── معالجة رسالة واحدة ───────────────────────────────────────────

async function _processMsg(sock, userId, msg, applyForward, mainHandler, signal = null) {
  recordReplyTrace(userId,{phase:'queue-start',jid:msg?.key?.remoteJid,messageId:msg?.key?.id,detail:'بدأت المعالجة'});
  // [HA-v8.99.0] احترام الإلغاء: إن أُلغيت المهمة لا نبدأ عملاً ثقيلاً
  if (signal?.aborted) throw new Error("aborted-before-start");
  if (!isMessageAfterCutoff(userId, msg)) {
    recordReplyTrace(userId,{phase:'queue-skip',jid:msg?.key?.remoteJid,messageId:msg?.key?.id,detail:'المعالجة موقوفة أو تجاوزت نقطة القطع أثناء الانتظار'});
    try { const _d = getProcessingDiagnostics(userId); process.stderr.write("[MSG-DROP] (process) paused=" + _d.paused + " cutoff=" + (_d.cutoff || 0) + "\n"); } catch { }
    return;
  }
  const generation = getMessageCutoff(userId);
  const guardedSock = guardMessageSocket(sock, userId, msg, generation);
  try { await applyForward(guardedSock, msg); }
  catch (err) { _logHandlerError(userId, 'applyForward', err); }
  // [HA-v8.99.0] نقطة إلغاء بين المراحل: لا نُكلّف الـ handler إذا انتهت المهلة
  if (signal?.aborted) throw new Error("aborted-after-forward");
  if (generation !== getMessageCutoff(userId) || !isMessageAfterCutoff(userId, msg)) return;
  try {
    noteHandlerStart(userId);
    await mainHandler(msg, userId, guardedSock);
    noteHandlerEnd(userId);
  }
  catch (err) { recordReplyTrace(userId,{phase:'handler-error',jid:msg?.key?.remoteJid,messageId:msg?.key?.id,detail:String(err?.message||err)}); noteHandlerEnd(userId, err); _logHandlerError(userId, 'mainHandler', err); }
}

// ── إحصائيات ─────────────────────────────────────────────────────

/** إحصائيات عامة للـ pipeline */
export function getPipelineStats() {
  return {
    ha: getHaQueueMetrics(),
    media: getMediaGateMetrics(),
    ..._stats,
    handlerErrors: _handlerErrors,
    watchdogRecoveries: _wdRecoveries,
    commandsInflight: [..._cmdInflight.values()].reduce((a, b) => a + b, 0),
    lanes: {
      command:    LANE_COMMAND.getStats(),
      notify:     LANE_NOTIFY.getStats(),
      newsletter: LANE_NEWSLETTER.getStats(),
    },
  };
}

/**
 * إحصائيات مستخدم محدد.
 * @param {string} userId
 */
export function getUserStats(userId) {
  return _userStats.get(String(userId)) ?? { commands: 0, notify: 0, newsletter: 0, dropped: 0 };
}

/** تنظيف حالة التشخيص الخاملة دون لمس الطوابير أو المهام الجارية. */
export function prunePipelineState(now = Date.now()) {
  return _pruneUserStats(now);
}

/** للاختبار: إعادة تعيين */
export function _resetStatsForTest() {
  Object.keys(_stats).forEach(k => { _stats[k] = 0; });
  _userStats.clear();
  LANE_COMMAND.clear();
  LANE_NOTIFY.clear();
  LANE_NEWSLETTER.clear();
}
