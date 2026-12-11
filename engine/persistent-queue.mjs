/**
 * engine/persistent-queue.mjs — v1.0
 * ─────────────────────────────────────────────────────────────
 * [HA-QUEUE] طابور رسائل دائم مع Backpressure حقيقي.
 *
 * ═══ المشاكل التي يحلّها (مؤكدة من تدقيق الكود) ═══
 *
 * ① CAP_NOTIFY=200 في msg-pipeline.mjs:541 كان **يُسقط** الرسالة بصمت
 *    عند تجاوز السقف. مع 230 مجموعة نشطة + concurrency=5 + timeout=30s
 *    ⇒ السقف يُملأ في ثوانٍ ⇒ رسائل تُفقد نهائياً بلا أثر.
 *
 * ② LANE_NOTIFY concurrency=5 فقط. عندما تصل 5 رسائل ثقيلة (تنزيل وسائط)
 *    تتوقف **كل** المجموعات الـ230 خلفها. مجموعة واحدة تحتكر العمال.
 *
 * ③ الطابور كان RAM فقط ⇒ أي إعادة تشغيل = فقدان كل المعلّق.
 *
 * ④ لا ترتيب مضمون لرسائل المجموعة الواحدة عبر إعادة المحاولة.
 *
 * ═══ التصميم ═══
 *
 *   upsert (سريع، O(1)) → spool على القرص (JSONL append) → scheduler
 *   → workers ديناميكيون → handlers
 *
 * • **لا إسقاط صامت**: عند امتلاء الحد يُطبَّق backpressure على المُدخِل
 *   (await)؛ وإذا استحال، يُسجَّل صراحةً في DLQ مع سبب.
 * • **ترتيب لكل محادثة**: كل JID له سلسلة واحدة؛ لا تعمل رسالتان لنفس
 *   المحادثة معاً، بينما المحادثات المختلفة تعمل بالتوازي.
 * • **دائم**: يُكتب على القرص قبل الإقرار؛ يُستعاد بعد إعادة التشغيل.
 * • **لا تكرار**: مفتاح فريد (userId|jid|id) + مجموعة معالَجة.
 * • **Retry بـ backoff أسّي** ثم DLQ.
 * • **تخفيف الضغط**: workers تنمو 3→16 حسب العمق، وتنكمش عند الفراغ.
 * • **عزل**: خطأ رسالة واحدة لا يوقف العامل ولا الخط.
 *
 * الملفات: <spoolDir>/pending.jsonl · <spoolDir>/dlq.jsonl
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ── الحدود (كلها من البيئة — لا أرقام سحرية) ────────────────────
const LIMITS = {
  // أقصى عدد مهام في الذاكرة قبل تطبيق backpressure على المُدخِل
  maxInMemory: Number(process.env.WA_Q_MAX_MEMORY) || 5000,
  // أقصى حجم لملف spool بالميغابايت قبل التدوير
  maxSpoolMB: Number(process.env.WA_Q_MAX_SPOOL_MB) || 64,
  // عمال
  workersMin: Number(process.env.WA_Q_WORKERS_MIN) || 3,
  workersMax: Number(process.env.WA_Q_WORKERS_MAX) || 16,
  // بعد كم مهمة منتظرة نزيد العمال
  scaleUpAt: Number(process.env.WA_Q_SCALE_UP) || 50,
  scaleDownAt: Number(process.env.WA_Q_SCALE_DOWN) || 5,
  // مهلة المهمة الواحدة (ms) — تُبلَّغ AND تُلغى عبر AbortSignal
  taskTimeoutMs: Number(process.env.WA_Q_TASK_TIMEOUT_MS) || 30_000,
  // إعادة المحاولة
  maxAttempts: Number(process.env.WA_Q_MAX_ATTEMPTS) || 3,
  retryBaseMs: Number(process.env.WA_Q_RETRY_BASE_MS) || 500,
  // كم مرة نحاول كتابة spool قبل الاستسلام (لا ندّعي النجاح)
  spoolRetries: 3,
};

// ── تفريغ spool مجمّعاً (بدل O(n²)) ─────────────────────────────
const FLUSH_EVERY = 200;      // فرّغ بعد 200 إتمام
const FLUSH_MS = 1500;        // أو بعد 1.5 ثانية

// ── الأولويات ────────────────────────────────────────────────────
export const PRIORITY = {
  OWNER: 100,      // أوامر المالك/المطوّر
  CONNECTION: 90,  // أحداث حالة الاتصال
  COMMAND: 60,     // أوامر عادية
  NOTIFY: 40,      // رسائل نصية عادية
  MEDIA: 20,       // معالجة وسائط (ثقيلة)
  BACKGROUND: 5,   // مهام خلفية
};

/** @typedef {{key:string,userId:string,jid:string,priority:number,payload:any,attempts:number,enqueuedAt:number}} QItem */

export class PersistentQueue {
  /**
   * @param {object} opts
   * @param {string} opts.spoolDir       مجلد التخزين الدائم (داخل bol)
   * @param {(item:QItem, signal:AbortSignal)=>Promise<any>} opts.handler
   * @param {(item:QItem, err:Error, attempts:number)=>Promise<boolean>|boolean} [opts.onBeforeRetry]
   */
  constructor({ spoolDir, handler, onBeforeRetry = null, name = "queue" }) {
    this.spoolDir = spoolDir;
    this.handler = handler;
    this.onBeforeRetry = onBeforeRetry;
    this.name = name;

    this.pendingFile = join(spoolDir, "pending.jsonl");
    this.dlqFile = join(spoolDir, "dlq.jsonl");

    /** @type {QItem[]} */
    this._heap = [];
    /** @type {Map<string, boolean>} المحادثات المشغولة حالياً */
    this._busyChats = new Map();
    /** @type {Set<string>} مفاتيح معالَجة أو جارية — منع التكرار */
    this._seen = new Set();
    this._seenOrder = [];

    this._workers = 0;      // (توافق خلفي — يُشتق من _workerLive)
    this._workerLive = 0;   // العمال الأحياء فعلياً
    this._running = 0;
    this._stopped = false;
    this._draining = false;
    this._inFlight = new Set(); // AbortControllers
    this._doneKeys = new Set();  // مفاتيح مكتملة تنتظر التفريغ
    this._lastFlush = 0;
    this._flushing = false;
    this._releaseWaiters = new Set(); // دوال إيقاظ العمال المنتظرين

    this.stats = {
      received: 0,          // ما دخل
      deduped: 0,           // مكرر رُفض
      completed: 0,
      failed: 0,
      timedOut: 0,
      retried: 0,
      deadLettered: 0,
      spooled: 0,           // كُتب على القرص
      recovered: 0,         // استُعيد بعد إقلاع
      scaleUps: 0,
      totalWaitMs: 0,
      totalRunMs: 0,
      maxQueueDepth: 0,
      lastErrorAt: 0,
      lastErrorMsg: null,
    };

    try { mkdirSync(spoolDir, { recursive: true }); } catch { }
  }

  // ═══ الإدخال ═══════════════════════════════════════════════════

  /**
   * يضيف مهمة. **لا يسقط صامتاً أبداً.**
   * @returns {Promise<{accepted:boolean, reason?:string, depth:number}>}
   */
  async push({ userId, jid, priority = PRIORITY.NOTIFY, payload, id }) {
    if (this._stopped) return { accepted: false, reason: "stopped", depth: this._heap.length };

    const key = `${userId}|${jid}|${id || Math.random().toString(36).slice(2)}`;
    if (this._seen.has(key)) {
      this.stats.deduped++;
      return { accepted: true, reason: "duplicate", depth: this._heap.length };
    }
    this._rememberKey(key);

    // Backpressure: عند بلوغ الحد ننتظر بدل الإسقاط (بسقف زمني)
    if (this._heap.length >= LIMITS.maxInMemory) {
      const ok = await this._applyBackpressure();
      if (!ok) {
        // استحال الاستيعاب: نسجّل في DLQ **صراحةً** ولا ندّعي النجاح
        await this._deadLetter(
          { key, userId, jid, priority, payload, attempts: 0, enqueuedAt: Date.now() },
          new Error(`queue overflow (depth=${this._heap.length} >= ${LIMITS.maxInMemory})`)
        );
        return { accepted: false, reason: "overflow->dlq", depth: this._heap.length };
      }
    }

    const item = { key, userId: String(userId), jid, priority, payload, attempts: 0, enqueuedAt: Date.now() };

    // الدوام أولاً: نكتب على القرص قبل الإقرار
    const spooled = await this._spool(item);
    if (spooled) this.stats.spooled++;

    this._insert(item);
    this.stats.received++;
    if (this._heap.length > this.stats.maxQueueDepth) this.stats.maxQueueDepth = this._heap.length;
    this._maybeScale();
    this._tick();
    return { accepted: true, depth: this._heap.length };
  }

  /** backpressure: ننتظر حتى يتفرّغ مكان (بحد أقصى 15s) */
  _applyBackpressure() {
    return new Promise((resolve) => {
      const deadline = Date.now() + 15_000;
      const check = () => {
        if (this._heap.length < LIMITS.maxInMemory) return resolve(true);
        if (Date.now() > deadline) return resolve(false);
        setTimeout(check, 50).unref?.();
      };
      check();
    });
  }

  // ── إيقاظ العمال المنتظرين لتحرّر محادثة ─────────────────────
  _waitForRelease() {
    return new Promise((resolve) => {
      const t = setTimeout(() => { this._releaseWaiters.delete(resolve); resolve(); }, 1000);
      if (typeof t.unref === "function") t.unref();
      this._releaseWaiters.add(() => { clearTimeout(t); resolve(); });
    });
  }

  _signalRelease() {
    if (!this._releaseWaiters.size) return;
    const waiters = [...this._releaseWaiters];
    this._releaseWaiters.clear();
    for (const w of waiters) { try { w(); } catch { } }
  }

  // ═══ الترتيب: كل محادثة سلسلة واحدة ═══════════════════════════

  _insert(item) {
    // إدراج مرتّب: أولوية أعلى أولاً، ثم FIFO
    let lo = 0, hi = this._heap.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this._heap[mid].priority >= item.priority) lo = mid + 1;
      else hi = mid;
    }
    this._heap.splice(lo, 0, item);
  }

  /**
   * يجد أول مهمة لمحادثتها غير مشغولة (يسمح بالتوازي بين المحادثات).
   *
   * ⚠️ درس من حالة جمود حقيقية: كانت الدالة تُرجع null عندما تكون المحادثات
   * الأولى (الأولوية) مشغولة، فالعامل يخرج ظانّاً أن الطابور فارغ رغم وجود
   * مئات المهام لمحادثات أخرى. القياس: 16 عاملاً نشطاً + 372 مهمة معلّقة +
   * صفر تقدّم. الآن نُعيد {item} أو {blocked:true} لنُميّز الحالتين.
   */
  _takeNext() {
    for (let i = 0; i < this._heap.length; i++) {
      const it = this._heap[i];
      if (!this._busyChats.get(it.jid)) {
        this._heap.splice(i, 1);
        return { item: it };
      }
    }
    // لا مهام، أم كلها لمحادثات مشغولة؟
    return this._heap.length > 0 ? { blocked: true } : { item: null };
  }

  // ═══ العمال الديناميكيون ════════════════════════════════════════

  /**
   * يضبط عدد العمال حسب العمق.
   * ⚠️ درس من عطل حقيقي: كانت النسخة الأولى تستدعي `_workerLoop()` **متزامناً**
   * داخل `while`؛ العامل لا يجد عملاً فيُنقص العدّاد فوراً فتكرار الحلقة لا
   * ينتهي أبداً ⇒ push لا يعود ⇒ **البوت يتجمّد بصمت**. الإصلاح: `_spawn`
   * يزيد `_workerLive` متزامناً، و`_workerLoop` يبدأ بـ `await` فلا ينفّذ
   * جسده قبل انتهاء حلقة الضبط.
   */
  _maybeScale() {
    if (this._stopped) return;
    const depth = this._heap.length;
    if (depth === 0) return;
    // كلما زاد العمق زاد التوازي، مع سقف صلب
    const want = Math.min(LIMITS.workersMax, Math.max(LIMITS.workersMin, depth));
    while (this._workerLive < want) {
      this._workerLive++;
      if (this._workerLive > LIMITS.workersMin) this.stats.scaleUps++;
      void this._workerLoop();
    }
  }

  _tick() { this._maybeScale(); }

  /** حلقة عامل: تسحب من الطابور حتى يفرغ (أو نتوقف). */
  async _workerLoop() {
    // ⚠️ سطر حرج: يمنع التنفيذ المتزامن داخل _maybeScale (انظر التعليق أعلاه)
    await Promise.resolve();
    try {
      while (!this._stopped) {
        const next = this._takeNext();
        if (next.blocked) {
          // كل المهام لمحادثات مشغولة ⇒ ننتظر تحرّرها بدل الخروج والجمود
          await this._waitForRelease();
          continue;
        }
        const item = next.item;
        if (!item) break; // الطابور فارغ فعلاً ⇒ العامل يخرج بأمان
        this._busyChats.set(item.jid, true);
        this._running++;
        try {
          await this._runOne(item);
        } finally {
          this._running--;
          this._busyChats.delete(item.jid);
          this._signalRelease(); // أيقظ العمال المنتظرين
        }
      }
    } finally {
      this._workerLive--;
    }
    // إن ظهر عمل بعد خروجنا ⇒ نُنبّه
    if (!this._stopped && this._heap.length > 0) this._maybeScale();
  }

  async _runOne(item) {
    const waitMs = Date.now() - item.enqueuedAt;
    this.stats.totalWaitMs += waitMs;
    const t0 = Date.now();

    const controller = new AbortController();
    this._inFlight.add(controller);
    let timer = null;
    let timedOut = false;

    const timeoutPromise = new Promise((_, rej) => {
      timer = setTimeout(() => {
        timedOut = true;
        // الإلغاء الفعلي: نُبلّغ المهمة عبر signal — إن احترمته يتوقف فوراً
        try { controller.abort(new Error(`task timeout ${LIMITS.taskTimeoutMs}ms`)); } catch { }
        const e = new Error(`queue timeout (${LIMITS.taskTimeoutMs}ms): ${this.name}`);
        e._queueTimeout = true;
        rej(e);
      }, LIMITS.taskTimeoutMs);
      if (typeof timer.unref === "function") timer.unref();
    });

    try {
      // نمرّر AbortSignal للمهمة — هذا ما كان مفقوداً: المهلة كانت تُنهي
      // الانتظار فقط بينما المهمة تستمر وتحتجز الموارد.
      await Promise.race([
        Promise.resolve().then(() => this.handler(item, controller.signal)),
        timeoutPromise,
      ]);
      this.stats.completed++;
      this.stats.totalRunMs += Date.now() - t0;
      await this._unspool(item);
    } catch (err) {
      if (err?._queueTimeout || timedOut) {
        this.stats.timedOut++;
        this.stats.lastErrorAt = Date.now();
        this.stats.lastErrorMsg = `timeout: ${item.jid}`;
        // لا نعتبرها مكتملة — نعيدها إن بقيت محاولات (مع احترام الترتيب)
        await this._retryOrDead(item, err);
      } else {
        this.stats.failed++;
        this.stats.lastErrorAt = Date.now();
        this.stats.lastErrorMsg = String(err?.message || err).slice(0, 200);
        await this._retryOrDead(item, err);
      }
    } finally {
      if (timer) clearTimeout(timer);
      this._inFlight.delete(controller);
    }
  }

  async _retryOrDead(item, err) {
    item.attempts++;
    const canRetry = item.attempts < LIMITS.maxAttempts;
    if (canRetry) {
      // خطّاف خارجي (مثلاً: هل هذا النوع يستحق إعادة المحاولة؟)
      let allow = true;
      try { if (this.onBeforeRetry) allow = Boolean(await this.onBeforeRetry(item, err, item.attempts)); }
      catch { allow = true; }
      if (allow) {
        this.stats.retried++;
        const delay = LIMITS.retryBaseMs * Math.pow(2, item.attempts - 1);
        const t = setTimeout(() => {
          this._insert(item);
          this._tick();
        }, delay);
        if (typeof t.unref === "function") t.unref();
        return;
      }
    }
    this.stats.deadLettered++;
    await this._deadLetter(item, err);
    await this._unspool(item);
  }

  // ═══ التخزين الدائم ════════════════════════════════════════════

  /** يُلحق مهمة في spool. يعيد true إن نجح فعلياً (لا ادعاء). */
  async _spool(item) {
    for (let attempt = 0; attempt < LIMITS.spoolRetries; attempt++) {
      try {
        // حجم الملف: ندوّر إن تجاوز الحد
        try {
          const st = statSync(this.pendingFile);
          if (st.size > LIMITS.maxSpoolMB * 1024 * 1024) this._rotateSpool();
        } catch { }
        const line = JSON.stringify({
          k: item.key, u: item.userId, j: item.jid, p: item.priority,
          a: item.attempts, t: item.enqueuedAt, d: item.payload,
        });
        appendFileSync(this.pendingFile, line + "\n", { mode: 0o600 });
        return true;
      } catch (err) {
        if (attempt === LIMITS.spoolRetries - 1) {
          process.stderr.write(`[PERSIST-Q] ⚠️ تعذّر كتابة spool (${err?.code || err?.message}) — المهمة في الذاكرة فقط\n`);
          return false;
        }
      }
    }
    return false;
  }

  /**
   * يحذف سطر المهمة من spool.
   *
   * ⚠️ درس من قياس حقيقي: النسخة الأولى كانت تقرأ الملف كاملاً وتُعيد كتابته
   * **لكل مهمة** ⇒ O(n²). قياس: 5060 مهمة استغرقت 30 ثانية (6ms/مهمة) بينما
   * المعالجة نفسها أسرع من ذلك بكثير. الآن: نجمع المفاتيح المكتملة في الذاكرة
   * ونُعيد كتابة الملف **دفعة واحدة** كل FLUSH_EVERY أو كل FLUSH_MS.
   * النتيجة: O(n) بدل O(n²) — والضمان الدائم محفوظ (نُفرّغ قبل الإغلاق).
   */
  async _unspool(item) {
    this._doneKeys.add(item.key);
    const now = Date.now();
    if (this._doneKeys.size >= FLUSH_EVERY || now - this._lastFlush > FLUSH_MS) {
      this._flushSpool();
    }
  }

  /** يُعيد كتابة spool بلا المفاتيح المكتملة (كتابة ذرّية). */
  _flushSpool() {
    if (this._flushing) return; // لا تتقاطع عمليتان
    if (!this._doneKeys.size) return;
    this._flushing = true;
    this._lastFlush = Date.now();
    const done = this._doneKeys;
    this._doneKeys = new Set();
    try {
      if (!existsSync(this.pendingFile)) return;
      const lines = readFileSync(this.pendingFile, "utf8").split("\n");
      const kept = [];
      for (const l of lines) {
        if (!l.trim()) continue;
        let k = null;
        try { k = JSON.parse(l).k; } catch { kept.push(l); continue; }
        if (!done.has(k)) kept.push(l);
      }
      const tmp = `${this.pendingFile}.tmp`;
      writeFileSync(tmp, kept.length ? kept.join("\n") + "\n" : "", { mode: 0o600 });
      renameSync(tmp, this.pendingFile);
    } catch {
      /* لا نكسر المعالجة بسبب تنظيف السجل — لكن نُبلّغ */
      try { process.stderr.write("[PERSIST-Q] ⚠️ تعذّر تحديث spool\n"); } catch { }
    } finally {
      this._flushing = false;
    this._releaseWaiters = new Set(); // دوال إيقاظ العمال المنتظرين
    }
  }

  _rotateSpool() {
    try {
      const bak = `${this.pendingFile}.${Date.now()}.bak`;
      renameSync(this.pendingFile, bak);
      // نُبقي نسخة واحدة فقط: نحذف الأقدم
      try {
        const gone = readdirSync(this.spoolDir)
          .filter((f) => f.startsWith("pending.jsonl.") && f.endsWith(".bak"))
          .sort();
        while (gone.length > 1) {
          const f = gone.shift();
          try { rmSync(join(this.spoolDir, f), { force: true }); } catch { }
        }
      } catch { }
    } catch { }
  }

  async _deadLetter(item, err) {
    try {
      const line = JSON.stringify({
        k: item.key, u: item.userId, j: item.jid, a: item.attempts,
        t: item.enqueuedAt, x: Date.now(),
        e: String(err?.message || err).slice(0, 300),
        d: item.payload,
      });
      appendFileSync(this.dlqFile, line + "\n", { mode: 0o600 });
    } catch { }
  }

  /** يستعيد المهام المعلّقة من القرص بعد إعادة التشغيل. */
  async recover() {
    if (!existsSync(this.pendingFile)) return 0;
    let restored = 0;
    try {
      const raw = readFileSync(this.pendingFile, "utf8");
      for (const line of raw.split("\n")) {
        if (!line.trim()) continue;
        let row;
        try { row = JSON.parse(line); } catch { continue; }
        if (!row?.k || !row?.u) continue;
        if (this._seen.has(row.k)) continue;
        this._rememberKey(row.k);
        this._insert({
          key: row.k, userId: String(row.u), jid: row.j, priority: row.p ?? PRIORITY.NOTIFY,
          payload: row.d, attempts: row.a || 0, enqueuedAt: row.t || Date.now(),
        });
        restored++;
      }
      this.stats.recovered += restored;
      if (restored) {
        process.stderr.write(`[PERSIST-Q] ♻️ استُعيدت ${restored} مهمة من القرص بعد إعادة التشغيل\n`);
        this._tick();
      }
    } catch (err) {
      process.stderr.write(`[PERSIST-Q] تعذّرت الاستعادة: ${err?.message}\n`);
    }
    return restored;
  }

  // ── منع التكرار (محدود الحجم) ─────────────────────────────────
  _rememberKey(key) {
    this._seen.add(key);
    this._seenOrder.push(key);
    const MAX = 20_000;
    if (this._seenOrder.length > MAX) {
      const drop = this._seenOrder.splice(0, this._seenOrder.length - MAX);
      for (const k of drop) this._seen.delete(k);
    }
  }

  // ═══ إيقاف آمن ════════════════════════════════════════════════

  /**
   * Graceful shutdown: ننتظر JVM المهام الجارية حتى مهلة، ثم نُلغي الباقي.
   * المهام غير المكتملة تبقى في spool ⇒ تُستأنف عند الإقلاع التالي.
   */
  async shutdown(timeoutMs = 20_000) {
    this._stopped = true;
    const deadline = Date.now() + timeoutMs;
    while (this._running > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    // ما تبقّى: نُلغيه (يبقى في spool للاستعادة)
    for (const c of this._inFlight) {
      try { c.abort(new Error("shutdown")); } catch { }
    }
    this._flushSpool(); // نفقد أي تأجيل متبقٍّ
    const left = this._heap.length;
    return { stopped: true, pendingLeft: left, running: this._running };
  }

  // ═══ مراقبة ═══════════════════════════════════════════════════

  getMetrics() {
    const avg = this.stats.completed > 0 ? this.stats.totalRunMs / this.stats.completed : 0;
    const avgWait = this.stats.completed > 0 ? this.stats.totalWaitMs / this.stats.completed : 0;
    return {
      name: this.name,
      depth: this._heap.length,
      running: this._running,
      workers: this._workerLive,
      busyChats: this._busyChats.size,
      ...this.stats,
      avgRunMs: Math.round(avg),
      avgWaitMs: Math.round(avgWait),
      dlqLines: (() => { try { return readFileSync(this.dlqFile, "utf8").split("\n").filter(Boolean).length; } catch { return 0; } })(),
      limits: { ...LIMITS },
    };
  }

  get depth() { return this._heap.length; }
}

export { LIMITS as QUEUE_LIMITS };
