/**
 * engine/media-gate.mjs — v1.0
 * ─────────────────────────────────────────────────────────────
 * [HA-MEDIA] حاجز عالمي للعمليات الثقيلة (تنزيل/فكّ تشفير/ffmpeg/yt-dlp).
 *
 * ═══ الثغرة التي يحلّها (مؤكدة من التدقيق) ═══
 * لا يوجد **أي** سقف لعدد التنزيلات المتزامنة في المشروع كله.
 * مع 16 عاملاً في الطابور الجديد ⇒ 16 تنزيلاً متزامناً. كل تنزيل فيديو
 * 40MB = 640MB في الرام لحظياً ⇒ OOM على حاوية 200-512MB.
 *
 * ═══ التصميم ═══
 * • حاجز واحد مشترك لكل العمليات الثقيلة (تنزيل/تحويل/تنزيل خارجي).
 * • **عزل بالمجموعة**: لا تستطيع مجموعة واحدة احتكار كل الخانات.
 * • **حد للحجم**: ملف أكبر من السقف يُرفض مع سبب صريح (لا تعليق).
 * • **مهلة**: عملية تتجاوز المهلة تُلغى عبر AbortSignal وتُحرَّر خانتُها.
 * • **إحصاءات حقيقية**: منتظرون، نشطون، مرفوضون، أعلى زمن انتظار.
 *
 * الواجهة:
 *   const gate = MediaGate.get();
 *   await gate.run({ key, label, bytes }, async (signal) => { ... }, { timeoutMs });
 */

const ENV = (k, d) => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && v > 0 ? v : d;
};

const LIMITS = {
  // أقصى عمليات ثقيلة متزامنة على مستوى البوت كله
  maxConcurrent: ENV("WA_MEDIA_CONCURRENCY", 4),
  // أقصى عمليات لمستخدم/مجموعة واحدة في الوقت نفسه (يمنع الاحتكار)
  maxPerKey: ENV("WA_MEDIA_PER_KEY", 2),
  // أقصى حجم ملف مقبول (بايت) — الافتراضي 80MB
  maxBytes: ENV("WA_MEDIA_MAX_BYTES", 80 * 1024 * 1024),
  // أقصى حجم إجمالي بايتات في الذاكرة من كل التنزيلات
  maxTotalBytes: ENV("WA_MEDIA_MAX_TOTAL_BYTES", 220 * 1024 * 1024),
  // مهلة العملية الواحدة
  timeoutMs: ENV("WA_MEDIA_TIMEOUT_MS", 90_000),
  // أقصى انتظار لدخول الحاجز قبل الرفض الصريح
  queueTimeoutMs: ENV("WA_MEDIA_QUEUE_TIMEOUT_MS", 60_000),
};

class MediaGate {
  constructor() {
    this._active = 0;
    this._bytesInFlight = 0;
    this._byKey = new Map();      // key -> عدد نشط
    this._waiters = [];           // {resolve, reject, key, timer}
    this.stats = {
      admitted: 0, rejected: 0, timedOut: 0, sizeRejected: 0,
      peakActive: 0, peakBytes: 0, waitingPeak: 0,
      maxWaitMs: 0, totalRunMs: 0, completed: 0, failed: 0,
    };
    // مراقبة تسريب الخانات كل 30 ثانية
    const wd = setInterval(() => this._audit(), 30_000);
    if (typeof wd.unref === "function") wd.unref();
  }

  /** يكتشف خانات عالقة (لو أخطأ مستدعٍ ونسي التحرير) */
  _audit() {
    if (this._active < 0) this._active = 0;
    if (this._active > LIMITS.maxConcurrent) {
      // حالة مستحيلة — نُسجّل ونصحّح بدل أن نتجمّد
      try {
        process.stderr.write(`[MEDIA-GATE] ⚠️ عدد نشط غير متسق (${this._active} > ${LIMITS.maxConcurrent}) — تصحيح\n`);
      } catch { }
      this._active = LIMITS.maxConcurrent;
    }
  }

  _canAdmit(key, bytes) {
    if (this._active >= LIMITS.maxConcurrent) return "gate-full";
    if ((this._byKey.get(key) || 0) >= LIMITS.maxPerKey) return "key-busy";
    if (bytes > 0 && this._bytesInFlight + bytes > LIMITS.maxTotalBytes) return "memory-full";
    return null;
  }

  _admit(key, bytes) {
    this._active++;
    this._bytesInFlight += Math.max(0, bytes);
    this._byKey.set(key, (this._byKey.get(key) || 0) + 1);
    if (this._active > this.stats.peakActive) this.stats.peakActive = this._active;
    if (this._bytesInFlight > this.stats.peakBytes) this.stats.peakBytes = this._bytesInFlight;
  }

  _release(key, bytes) {
    this._active = Math.max(0, this._active - 1);
    this._bytesInFlight = Math.max(0, this._bytesInFlight - Math.max(0, bytes));
    const n = (this._byKey.get(key) || 1) - 1;
    if (n <= 0) this._byKey.delete(key); else this._byKey.set(key, n);
    this._drain();
  }

  _drain() {
    while (this._waiters.length) {
      const w = this._waiters[0];
      if (this._canAdmit(w.key, w.bytes)) break; // لا مكان — ننتظر
      this._waiters.shift();
      clearTimeout(w.timer);
      this._admit(w.key, w.bytes);
      w.resolve();
    }
  }

  /**
   * يُشغّل عملية ثقيلة تحت الحاجز.
   * @param {{key?:string, label?:string, bytes?:number}} meta
   * @param {(signal:AbortSignal)=>Promise<any>} fn
   * @param {{timeoutMs?:number}} [opts]
   */
  async run(meta, fn, opts = {}) {
    const key = String(meta?.key || "global");
    const label = String(meta?.label || "media");
    const bytes = Math.max(0, Number(meta?.bytes) || 0);
    const timeoutMs = Number(opts.timeoutMs) || LIMITS.timeoutMs;

    // ① الحد الأقصى للحجم — رفض صريح فوري (لا تعليق ولا محاولة فاشلة)
    if (bytes > LIMITS.maxBytes) {
      this.stats.sizeRejected++;
      const err = new Error(`media too large: ${(bytes / 1048576).toFixed(1)}MB > ${(LIMITS.maxBytes / 1048576).toFixed(0)}MB`);
      err._mediaReject = "too-large";
      throw err;
    }

    // ② انتظار خانة (بسقف زمني — ثم رفض صريح لا تعليق أبدي)
    const waitStart = Date.now();
    const reason = this._canAdmit(key, bytes);
    if (reason) {
      await new Promise((resolve, reject) => {
        const w = { resolve, key, bytes };
        w.timer = setTimeout(() => {
          const i = this._waiters.indexOf(w);
          if (i >= 0) this._waiters.splice(i, 1);
          this.stats.rejected++;
          const e = new Error(`media gate queue timeout (${reason}) after ${LIMITS.queueTimeoutMs}ms`);
          e._mediaReject = "queue-timeout";
          reject(e);
        }, LIMITS.queueTimeoutMs);
        if (typeof w.timer.unref === "function") w.timer.unref();
        this._waiters.push(w);
        if (this._waiters.length > this.stats.waitingPeak) this.stats.waitingPeak = this._waiters.length;
        // ربما تحرّرت خانة بين الفحص والإضافة
        this._drain();
        // إن دخلنا فوراً في _drain فسيكون w محذوفاً — نتأكد
        if (!this._waiters.includes(w)) { clearTimeout(w.timer); resolve(); }
      });
      const waited = Date.now() - waitStart;
      if (waited > this.stats.maxWaitMs) this.stats.maxWaitMs = waited;
    } else {
      this._admit(key, bytes);
    }

    this.stats.admitted++;

    // ③ التنفيذ مع إلغاء حقيقي
    const controller = new AbortController();
    let timer = null;
    let timedOut = false;
    const t0 = Date.now();
    try {
      const timeoutP = new Promise((_, rej) => {
        timer = setTimeout(() => {
          timedOut = true;
          try { controller.abort(new Error("media timeout")); } catch { }
          const e = new Error(`media timeout (${label}) ${timeoutMs}ms`);
          e._mediaTimeout = true;
          rej(e);
        }, timeoutMs);
        if (typeof timer.unref === "function") timer.unref();
      });
      const result = await Promise.race([
        Promise.resolve().then(() => fn(controller.signal)),
        timeoutP,
      ]);
      this.stats.completed++;
      this.stats.totalRunMs += Date.now() - t0;
      return result;
    } catch (err) {
      if (timedOut) this.stats.timedOut++;
      else this.stats.failed++;
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      this._release(key, bytes);
    }
  }

  /** يقيس حجم بايتات فعلي (للتحرير الدقيق بعد التنزيل). */
  adjustBytes(delta) {
    this._bytesInFlight = Math.max(0, this._bytesInFlight + Number(delta || 0));
  }

  getMetrics() {
    return {
      active: this._active,
      waiting: this._waiters.length,
      bytesInFlightMB: +(this._bytesInFlight / 1048576).toFixed(1),
      keysBusy: this._byKey.size,
      ...this.stats,
      avgRunMs: this.stats.completed ? Math.round(this.stats.totalRunMs / this.stats.completed) : 0,
      limits: { ...LIMITS },
    };
  }
}

let _instance = null;
export function getMediaGate() {
  if (!_instance) _instance = new MediaGate();
  return _instance;
}

/** مساعد: يستخرج حجم ملف من عقدة وسائط Baileys إن وُجد. */
export function bytesOfMediaNode(node) {
  try { return Number(node?.fileLength) || 0; } catch { return 0; }
}

/** مساعد: يشغّل مهمة تحت الحاجز بمفتاح المحادثة تلقائياً. */
export function runMedia(jid, label, bytes, fn, opts) {
  return getMediaGate().run({ key: String(jid || "global"), label, bytes }, fn, opts);
}

export { LIMITS as MEDIA_LIMITS };
