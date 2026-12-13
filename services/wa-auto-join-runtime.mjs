// services/wa-auto-join-runtime.mjs — [AUTO-JOIN v8.56.0]
// ═══════════════════════════════════════════════════════════════════════════════
// الجسر بين محرّك الانضمام (wa-auto-join.mjs) وبين البوت/الويب آب.
// المحرّك يعرف السياسة والقرار فقط؛ هذا الملف يعرف «من أين تأتي الرسالة» و«أين
// نجد السوكت» و«كيف نُبلغ المالك». فصله عن المحرّك يُبقي المحرّك قابلاً للاختبار
// بلا واتساب حقيقي، وهو سبب وجوده أصلاً.
// ═══════════════════════════════════════════════════════════════════════════════
import * as engine from "./wa-auto-join.mjs";

// آخر سوكت حيّ لكل مستخدم — يصل من مسار الرسائل في البوت، ويستخدمه الويب آب
// عندما يطلب «انضم الآن» يدوياً (لا يملك الويب آب سوكتاً في يده).
const liveSocks = new Map();

export function rememberSock(uid, sock) {
  const key = String(uid || "").trim();
  if (!key || !sock || typeof sock !== "object") return false;
  liveSocks.set(key, sock);
  return true;
}

export function sockForUid(uid) {
  return liveSocks.get(String(uid || "").trim()) || null;
}

/** نص الرسالة كما يراه مستخدم واتساب — نفس الحقول التي يفهمها المحرّك. */
export function textOfMessage(message) {
  const m = message?.message || message || {};
  const inner = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || {};
  return String(
    m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || inner.conversation
    || inner.extendedTextMessage?.text
    || "",
  );
}

async function notifyOwner(uid, card) {
  if (!card) return false;
  try {
    const mod = await import("../dist/lib/tg-send.mjs");
    await mod.sendText(uid, card);
    return true;
  } catch { return false; }
}

// ═══════════════════════════════════════════════════════════════════════════
// [v8.100.0] 👀 مراقبة الطلبات المعلّقة + رسالة التأكيد عند فتح الشات
//
// طلب المستخدم: «البوت أول ما يعمل طلب انضمام يحط مراقبة على القروب، أول ما
// يكون الشات فاتح يبعت الترحيب ويرسل رسالة تأكيد، وإذا القروب مقفول يبعت
// رسالة في تلجرام توضح المهم».
//
// التصميم:
//   • طلب معلّق ⇒ addPendingWatch + رسالة تلجرام توضح أن القروب مقفل والمراقبة بدأت.
//   • حلقة كل 12 ثانية تفحص groupMetadata: بمجرد أن يصبح البوت عضواً ⇒ أُزيل
//     من المراقبة ⇒ يُرسل الترحيب (مع فحص قفل الشات) ⇒ رسالة تأكيد في تلجرام.
//   • شات مقفل للمشرفين والبوت ليس مشرفاً ⇒ لا إرسال عبثي + تلجرام يوضح المهم.
//   • مهلة 48 ساعة ⇒ إزالة + إشعار.
// كل الرسائل مقيدة بـ notifyTelegram (نفس مفتاح الإشعارات القائم).
// ═══════════════════════════════════════════════════════════════════════════

const WATCH_INTERVAL_MS = 12000;
const WATCH_MAX_AGE_MS = 48 * 3600 * 1000;
const watchTimers = new Map();

async function notifyIfEnabled(uid, text) {
  try {
    if (!engine.getAutoJoinSettings(uid).notifyTelegram) return false;
    return await notifyOwner(uid, text);
  } catch { return false; }
}

/** مفاتيح هوية البوت (رقم جهاز + lid) للمقارنة مع participants. */
function selfKeys(sock) {
  const raw = String(sock?.user?.id || "");
  const phone = raw.split(":")[0].split("@")[0];
  const lid = String(sock?.user?.lid || "").split("@")[0].split(":")[0];
  return { phone, lid };
}

/** يبحث عن البوت داخل مشاركين المجموعة (يدعم @lid والأجهزة). */
function findSelf(meta, sock) {
  const { phone, lid } = selfKeys(sock);
  const parts = Array.isArray(meta?.participants) ? meta.participants : [];
  return parts.find((p) => {
    const id = String(p?.id || "");
    const ph = id.split(":")[0].split("@")[0];
    if (phone && ph === phone) return true;
    if (lid && id.split("@")[0].split(":")[0] === lid) return true;
    return false;
  }) || null;
}

function pushWelcomeLog(key, entry) {
  try {
    const cur = engine.getAutoJoinSettings(key);
    const log = Array.isArray(cur.welcomeLog) ? cur.welcomeLog.slice(-49) : [];
    log.push(entry);
    engine.saveAutoJoinSettings(key, { welcomeLog: log });
  } catch { }
}

/**
 * الترحيب بعد انضمام فعلي (أو قبول طلب معلّق) + رسالة التأكيد:
 *   ① فحص قفل الشات — مقفول للمشرفين والبوت غير مشرف ⇒ لا إرسال + تلجرام يوضح.
 *   ② غير مفعّل ⇒ إشعار قبول فقط.
 *   ③ مفعّل ⇒ دفعة الترحيب ثم تأكيد بعدد المُرسل و الزمن.
 */
async function welcomeAfterJoin({ uid, sock, groupId, groupName = "", noteIfDisabled = false } = {}) {
  const key = String(uid || "").trim();
  if (!key || !sock || !groupId) return null;
  // ① هل الشات مقفل للمشرفين؟
  try {
    const meta = await Promise.race([
      sock.groupMetadata(groupId),
      new Promise((_, rej) => setTimeout(() => rej(new Error("metadata-timeout")), 8000)),
    ]);
    const self = findSelf(meta, sock);
    const isAdmin = Boolean(self && (self.admin === "admin" || self.admin === "superadmin"));
    if (meta?.announce === true && !isAdmin) {
      const err = "الشات مقفل للمشرفين — لم يُرسل الترحيب";
      pushWelcomeLog(key, { at: Date.now(), groupId: String(groupId), groupName: String(groupName || ""), sent: 0, failed: 0, error: err });
      await notifyIfEnabled(key, `🔒 «${groupName || groupId}» — الشات مقفل للمشرفين فقط والبوت ليس مشرفاً، لذلك لم يُرسل الترحيب.\nاجعل البوت مشرفاً في المجموعة ليُرسل الترحيب فور فتح الشات.`);
      return { skipped: true, reason: "announce-locked" };
    }
  } catch { /* لا معلومات ⇒ نُكمل ونجرّب الإرسال */ }
  // ② الترحيب
  const cfg = engine.getAutoJoinSettings(key);
  if (!cfg.welcomeEnabled || !cfg.welcomeText) {
    // ملاحظة القبول تُرسل فقط من مسار المراقبة (بعد موافقة المشرف) — في
    // الانضمام المباشر يكفي بطاقة النتيجة القائمة فلا نضاعف الرسائل.
    if (noteIfDisabled) {
      await notifyIfEnabled(key, `✅ فُتح الشات في «${groupName || groupId}» — انضم البوت بنجاح. (الترحيب غير مفعّل)`);
    }
    return { skipped: true, reason: "disabled" };
  }
  const run = await engine.maybeSendWelcome({ uid: key, sock, groupId, groupName });
  // ③ رسالة التأكيد كما طلب المستخدم
  await notifyIfEnabled(
    key,
    `🎉 «${groupName || groupId}» — فُتح الشات ووصل البوت!\nأُرسل الترحيب: ${run.sent} رسالة` +
      (run.failed ? ` · فشلت ${run.failed}` : "") +
      (run.elapsedMs ? ` · خلال ${(run.elapsedMs / 1000).toFixed(1)} ث` : "") +
      (run.error ? `\n⚠️ ${run.error}` : "")
  );
  return run;
}

/**
 * فحص دورة واحدة لكل الطلبات المعلّقة — يُستدعى من مؤقّت الحلقة ومن الاختبارات.
 * لا يرمي أبداً: خطأ دورة واحدة لا يُسقط الحلقة.
 */
export async function tickPendingWatch(uid) {
  const key = String(uid || "").trim();
  if (!key) return { checked: 0, approved: 0 };
  const entries = engine.getPendingWatch(key);
  if (!entries.length) {
    stopWatchLoop(key);
    return { checked: 0, approved: 0 };
  }
  const sock = sockForUid(key);
  let checked = 0;
  let approved = 0;
  for (const entry of [...entries]) {
    // مهلة 48 ساعة ⇒ إزالة + إشعار
    if (entry.at && Date.now() - entry.at > WATCH_MAX_AGE_MS) {
      engine.removePendingWatch(key, entry.jid);
      await notifyIfEnabled(key, `⌛ انتهت مهلة مراقبة «${entry.name || entry.jid}» (48 ساعة) — لم يصل قبول من المشرفين. أرسل رابط الدعوة مجدداً لبدء مراقبة جديدة.`);
      continue;
    }
    if (!sock) continue; // لا سوكت حيّ — نُكمل في الدورة القادمة
    checked += 1;
    let meta = null;
    try {
      meta = await Promise.race([
        sock.groupMetadata(entry.jid),
        new Promise((_, rej) => setTimeout(() => rej(new Error("metadata-timeout")), 8000)),
      ]);
    } catch { continue; } // خطأ مؤقت ⇒ نعيد الفحص لاحقاً
    if (!meta) continue;
    if (!findSelf(meta, sock)) continue; // ما زلنا بانتظار موافقة المشرف
    // ✅ القبول وقع — الشات «فاتح» لنا الآن: نُزيل المراقبة ونُرسل الترحيب + التأكيد
    engine.removePendingWatch(key, entry.jid);
    approved += 1;
    try {
      await welcomeAfterJoin({ uid: key, sock, groupId: entry.jid, groupName: entry.name || String(meta.subject || ""), noteIfDisabled: true });
    } catch { }
  }
  return { checked, approved };
}

/** يضمن وجود حلقة مراقبة واحدة لكل مستخدم (idempotent). */
export function ensureWatchLoop(uid) {
  const key = String(uid || "").trim();
  if (!key) return false;
  if (watchTimers.has(key)) return true;
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await tickPendingWatch(key); } catch { } finally { running = false; }
  }, WATCH_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();
  watchTimers.set(key, timer);
  return true;
}

/** يوقف حلقة مراقبة مستخدم (عند انتهاء القائمة أو في الاختبارات). */
export function stopWatchLoop(uid) {
  const key = String(uid || "").trim();
  const timer = watchTimers.get(key);
  if (timer) {
    clearInterval(timer);
    watchTimers.delete(key);
    return true;
  }
  return false;
}

/**
 * يعالج نصاً واردا (من واتساب أو من الويب آب) ويُنفّذ سياسة الانضمام.
 * لا يرمي أبداً: رسالة واحدة لا يجوز أن تُسقِط مستمع الرسائل.
 */
export async function handleText({ uid, sock, text, source = "whatsapp" } = {}) {
  const key = String(uid || "").trim();
  if (!key || !sock) return { ok: false, error: "لا يوجد سوكت أو مستخدم" };
  // [v8.100.0] أي رسالة من المستخدم تُعيد تشغيل حلقة مراقبة طلباته المعلّقة
  // (الحلقة تنجو من إعادة التشغيل لأن pendingWatch محفوظ في الإعدادات).
  try { if (engine.getPendingWatch(key).length) ensureWatchLoop(key); } catch { }
  const body = String(text || "");
  if (!engine.extractInviteCodes(body).length) return { ok: true, ignored: true, accepted: [], skipped: [], failed: [] };

  const settings = engine.getAutoJoinSettings(key);
  if (!settings.enabled) {
    // نسجّل السبب في السجل حتى يظهر في الواجهة لماذا لم ينضم
    const skipped = engine.extractInviteCodes(body).map((code) => {
      const row = { code, status: "skipped", reasonCode: "disabled" };
      try { engine.recordAutoJoinResult(key, row); } catch { }
      return row;
    });
    return { ok: true, disabled: true, accepted: [], skipped, failed: [], source };
  }

  rememberSock(key, sock);
  const out = await engine.autoJoinFromMessage({
    uid: key,
    sock,
    text: body,
    settings,
    save: (next) => engine.saveAutoJoinSettings(key, next),
    onResult: async ({ card, result, type }) => {
      try { if (engine.getAutoJoinSettings(key).notifyTelegram) await notifyOwner(key, card?.text || card); } catch { }
      // ═══ [v8.100.0] 👀 طلب معلّق ⇒ مراقبة القروب + رسالة تلجرام توضح المهم ═══
      try {
        const _grpP = card?.group || {};
        const _gidP = _grpP.jid || _grpP.id || result?.jid || card?.jid
          || card?.metadata?.jid || card?.metadata?.id || null;
        const _gnameP = _grpP.name || _grpP.subject || card?.metadata?.subject
          || card?.metadata?.name || "";
        if (type === "success" && result?.status === "pending" && _gidP && String(_gidP).endsWith("@g.us")) {
          engine.addPendingWatch(key, { jid: _gidP, name: _gnameP, code: result?.code || "" });
          ensureWatchLoop(key);
          process.stderr.write("[AUTOJOIN-WATCH] start " + _gidP + " " + _gnameP + "\n");
          await notifyIfEnabled(key,
            `⏳ «${_gnameP || _gidP}» — الانضمام بموافقة المشرفين (الشات مقفل).\n` +
            `👀 أُرسل الطلب وبدأنا مراقبة القروب الآن.\n` +
            `أول ما يُقبل الطلب ويفتح الشات: يُرسل الترحيب فوراً + رسالة تأكيد هنا.`);
        }
      } catch (e) { process.stderr.write("[AUTOJOIN-WATCH] ERR " + String(e?.message || e).slice(0, 120) + "\n"); }
      // ═══ [v8.98.9] 🔴 إصلاح: الترحيب لم يكن يُستدعى في مسار الانضمام الحقيقي ═══
      // [v8.100.0] بُني على welcomeAfterJoin: فحص قفل الشات + الترحيب + التأكيد.
      try {
        const _cfg = engine.getAutoJoinSettings(key);
        const _grp = card?.group || {};
        const _gid = _grp.jid || _grp.id || result?.jid || card?.jid
          || card?.metadata?.jid || card?.metadata?.id || null;
        const _gname = _grp.name || _grp.subject || card?.metadata?.subject
          || card?.metadata?.name || card?.groupName || "";
        if (type === "success" && result?.status === "pending") {
          // طلب معلّق: لا إرسال قبل القبول — المراقبة تتولّى لاحقاً
          process.stderr.write("[AUTOJOIN-WELCOME] pending → watch " + String(_gid) + "\n");
        } else if (_cfg.welcomeEnabled && _cfg.welcomeText) {
          if (_gid && String(_gid).endsWith("@g.us")) {
            const _w = await welcomeAfterJoin({ uid: key, sock, groupId: _gid, groupName: _gname });
            process.stderr.write("[AUTOJOIN-WELCOME] " + _gid + " sent=" + (_w?.sent || 0) + " failed=" + (_w?.failed || 0) + " skip=" + (_w?.skipped ? (_w.reason || "yes") : "no") + "\n");
          } else {
            process.stderr.write("[AUTOJOIN-WELCOME] skip gid=" + String(_gid) + "\n");
          }
        } else {
          process.stderr.write("[AUTOJOIN-WELCOME] disabled enabled=" + !!_cfg.welcomeEnabled + " hasText=" + !!_cfg.welcomeText + "\n");
        }
      } catch (e) { process.stderr.write("[AUTOJOIN-WELCOME] ERR " + String(e?.message || e).slice(0, 120) + "\n"); }
    },
  });
  return { ok: true, source, ...out };
}

/** يستقبل رسالة Baileys كاملة (upsert) ويعالج روابط الدعوة فيها. */
export async function handleIncoming({ uid, sock, msg, notify = true } = {}) {
  try {
    const key = String(uid || "").trim();
    if (!key) return { ok: false, error: "uid مفقود" };
    if (!sock) return { ok: false, error: "sock مفقود" };
    if (!msg?.message || msg?.key?.fromMe) return { ok: true, ignored: true };
    // لا انضمام من الحالات أو النشرات: ليست رسائل محادثة حقيقية
    const remote = String(msg?.key?.remoteJid || "").toLowerCase();
    if (remote === "status@broadcast" || remote.endsWith("@newsletter") || remote.endsWith("@broadcast")) {
      return { ok: true, ignored: true };
    }
    rememberSock(key, sock);
    const text = textOfMessage(msg);
    if (!text) return { ok: true, ignored: true };
    const result = await handleText({ uid: key, sock, text, source: "whatsapp" });
    if (notify && result.accepted?.length) {
      try { if (engine.getAutoJoinSettings(key).notifyTelegram) await notifyOwner(key, result.accepted.map((item) => engine.buildGroupCard({ code: item.code, metadata: item.metadata || {}, status: item.status })).join("\n\n")); } catch { }
    }
    return result;
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

/** «انضم الآن» يدوياً من الويب آب: نحتاج سوكتاً حياً لنفس المستخدم. */
export async function processNow({ uid, text, sock = null, welcome = true } = {}) {
  const key = String(uid || "").trim();
  const live = sock || sockForUid(key);
  if (!live) return { ok: false, error: "واتساب غير متصل الآن — لا يوجد سوكت حيّ لهذا الحساب. أرسل رسالة من البوت أولاً ثم أعد المحاولة." };
  const settings = engine.saveAutoJoinSettings(key, { enabled: true });
  const out = await engine.autoJoinFromMessage({ uid: key, sock: live, text, settings, save: (next) => engine.saveAutoJoinSettings(key, next) });

  // ── [v8.98.8] 🎉 الترحيب المتكرر بعد الانضمام الناجح ──────────────────────
  //
  // شرط التشغيل (مهم): البوت يجب أن يكون **عضواً فعلياً** في المجموعة.
  // واتساب يرفض الإرسال قبل القبول، ولذلك:
  //   • `status === "joined"` ⇒ انضم فعلاً ⇒ نرسل فوراً.
  //   • `status === "pending"` (طلب انضمام بانتظار المشرف) ⇒ **لا إرسال**،
  //     ونُبلّغ المستخدم بالسبب بدل صمت أو فشل 50 محاولة.
  // هذا هو «التأكد» الذي طلبته: لا نُطلق الـ50 إلا بعد دخول حقيقي.
  const welcomes = [];
  if (welcome !== false && Array.isArray(out?.accepted)) {
    for (const item of out.accepted) {
      const gid = item?.jid || item?.metadata?.jid || null;
      const gname = item?.metadata?.subject || item?.metadata?.name || "";
      if (!gid || !String(gid).endsWith("@g.us")) {
        welcomes.push({ jid: gid, ok: false, sent: 0, skipped: true, reason: "معرّف المجموعة غير معروف" });
        continue;
      }
      if (item.status === "pending") {
        // [v8.100.0] نربط القروب بالمراقبة فوراً — أول ما يفتح الشات يُرسل
        // الترحيب + رسالة التأكيد تلقائياً (الشرط الذي طلبه المستخدم).
        try {
          engine.addPendingWatch(key, { jid: gid, name: gname, code: item?.code || "" });
          ensureWatchLoop(key);
        } catch { }
        welcomes.push({
          jid: gid, ok: false, sent: 0, skipped: true,
          reason: "الطلب بانتظار موافقة المشرف — رُبط القروب بالمراقبة، سيُرسل الترحيب فور القبول",
          pending: true,
        });
        continue;
      }
      try {
        const r = await welcomeAfterJoin({ uid: key, sock: live, groupId: gid, groupName: gname });
        welcomes.push({ jid: gid, groupName: gname, ...(r || { ok: false }) });
      } catch (e) {
        welcomes.push({ jid: gid, ok: false, sent: 0, error: String(e?.message || e).slice(0, 160) });
      }
    }
  }

  return { ok: true, ...out, welcomes };
}

/**
 * [v8.98.8] 🎉 إرسال ترحيب **مباشر** إلى مجموعة محددة — للاختبار وللطلبات المعلّقة
 * التي قُبلت لاحقاً. لا يمرّ بمسار الانضمام.
 */
export async function sendWelcomeNow({ uid, groupId, sock = null, count = null, text = null } = {}) {
  const key = String(uid || "").trim();
  const live = sock || sockForUid(key);
  if (!live) return { ok: false, error: "واتساب غير متصل الآن" };
  const cfg = engine.getAutoJoinSettings(key);
  const body = text != null ? String(text) : cfg.welcomeText;
  if (!String(body || "").trim()) return { ok: false, error: "اكتب رسالة الترحيب أولاً" };
  const run = await engine.sendWelcomeBurst({
    sock: live,
    groupId,
    text: body,
    count: count != null ? Number(count) : cfg.welcomeCount,
    delayMs: cfg.welcomeDelayMs,
  });
  // سجّل
  try {
    const log = Array.isArray(cfg.welcomeLog) ? cfg.welcomeLog.slice(-49) : [];
    log.push({ at: Date.now(), groupId: String(groupId || ""), groupName: "", sent: run.sent, failed: run.failed, error: run.error || null });
    engine.saveAutoJoinSettings(key, { welcomeLog: log });
  } catch { }
  return run;
}

export function counts(uid, rows = []) {
  const out = { joined: 0, pending: 0, skipped: 0, failed: 0 };
  for (const row of rows) if (out[row.status] !== undefined) out[row.status] += 1;
  return out;
}

export function snapshot(uid) {
  const key = String(uid || "").trim();
  const settings = engine.getAutoJoinSettings(key);
  const rows = engine.getAutoJoinHistory(key, { limit: 200 });
  return {
    settings: { ...settings, seenCodes: settings.seenCodes.slice(-10) },
    decision: engine.autoJoinDecision(settings),
    counts: counts(key, rows),
    history: rows,
    hasLiveSocket: Boolean(sockForUid(key)),
    limits: {
      daily: engine.AUTO_JOIN_MAX_DAILY_LIMIT,
      members: engine.AUTO_JOIN_MAX_MEMBER_THRESHOLD,
      history: engine.AUTO_JOIN_MAX_HISTORY,
    },
  };
}

export { engine };
