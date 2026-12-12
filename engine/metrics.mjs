/**
 * engine/metrics.mjs — v1.0
 * ─────────────────────────────────────────────────────────────
 * [HA-METRICS] مراقبة حقيقية — كل رقم يُقاس فعلياً، لا تقديرات.
 *
 * ═══ ما كان ناقصاً ═══
 * التشخيص السابق يعرض أعداداً (received/dropped) لكن **لا شيء** عن:
 *   • Event Loop Lag ⇒ السبب الأول لتأخّر المعالجة (الحلقة مشغولة = لا شيء يتحرك)
 *   • استهلاك CPU الفعلي
 *   • RSS مقابل heapLimit
 *   • زمن قاعدة البيانات
 *   • تنبيهات استباقية قبل الانهيار
 *
 * ═══ المقاييس (كلها من مصادر Node الحقيقية) ═══
 *   lagP50/lagP95/lagMax  — قياس فعلي بـ performance.now() مقابل setTimeout
 *   cpuPercent            — process.cpuUsage() فرق / زمن فعلي
 *   rssMB/heapMB/external — process.memoryUsage()
 *   handles               — process._getActiveHandles().length (كشف التسريب)
 *   dbLatencyMs           — يُقاس عبر markDb()/endDb() من طبقة البيانات
 */

import { cpus } from "node:os";

const RING = 120; // آخر 120 قياس (~دقيقتين عند قياس كل ثانية)

class Metrics {
  constructor() {
    this._lag = new Float64Array(RING);
    this._lagIdx = 0;
    this._lagCount = 0;

    this._cpuPrev = process.cpuUsage();
    this._cpuPrevAt = Date.now();
    this._cpuPercent = 0;

    this._dbSamples = [];
    this._dbMax = 60;
    this._dbLatencyMs = null;
    this._dbSlowCount = 0;

    this._startedAt = Date.now();
    this._alerts = [];       // آخر التنبيهات
    this._alertCounts = {};
    this._lastAlertAt = {};

    // عدّاد الأحداث: يكتشف "الحلقة متجمدة" (lag > 2s)
    this._stallDetected = 0;
    this._lastTickAt = Date.now();

    this._tick = this._tick.bind(this);
    // القياس كل ثانية — نبضة حقيقية تدور مع الحلقة
    this._timer = setInterval(this._tick, 1000);
    if (typeof this._timer.unref === "function") this._timer.unref();
  }

  _tick() {
    const now = Date.now();
    const expected = this._lastTickAt + 1000;
    const lag = Math.max(0, now - expected);
    this._lastTickAt = now;

    this._lag[this._lagIdx] = lag;
    this._lagIdx = (this._lagIdx + 1) % RING;
    this._lagCount = Math.min(this._lagCount + 1, RING);
    if (lag > 2000) this._stallDetected++;

    // CPU فعلي (فرق cpuUsage على زمن فعلي)
    try {
      const cur = process.cpuUsage();
      const dt = now - this._cpuPrevAt;
      if (dt > 0) {
        const usedUs = (cur.user - this._cpuPrev.user) + (cur.system - this._cpuPrev.system);
        this._cpuPercent = Math.min(999, Math.round((usedUs / (dt * 1000)) * 100));
      }
      this._cpuPrev = cur;
      this._cpuPrevAt = now;
    } catch { }

    this._checkAlerts();
  }

  // ── قاعدة البيانات ────────────────────────────────────────────
  /** يبدأ قياس عملية DB. */
  markDb() { return performance.now(); }

  /** يُنهي القياس ويسجّله. */
  endDb(t0, label = "") {
    try {
      const ms = performance.now() - t0;
      this._dbSamples.push(ms);
      if (this._dbSamples.length > this._dbMax) this._dbSamples.shift();
      if (ms > 500) this._dbSlowCount++;
      this._dbLatencyMs = ms;
      return ms;
    } catch { return 0; }
  }

  // ── التنبيهات ───────────────────────────────────────────────
  _alert(code, message, cooldownMs = 60_000) {
    const now = Date.now();
    if (now - (this._lastAlertAt[code] || 0) < cooldownMs) return;
    this._lastAlertAt[code] = now;
    this._alertCounts[code] = (this._alertCounts[code] || 0) + 1;
    this._alerts.push({ at: now, code, message });
    if (this._alerts.length > 40) this._alerts.shift();
    try { process.stderr.write(`[ALERT] ${code}: ${message}\n`); } catch { }
  }

  _checkAlerts() {
    const p95 = this._pct(this._lag, this._lagCount, 0.95);
    if (p95 > 500) {
      this._alert("event-loop-lag", `تأخّر الحلقة p95=${Math.round(p95)}ms — معالجات ثقيلة تحجب الاستقبال`);
    }
    const mem = process.memoryUsage();
    const heapMB = mem.heapUsed / 1048576;
    const rssMB = mem.rss / 1048576;
    if (heapMB > 300) {
      this._alert("heap-high", `heap=${Math.round(heapMB)}MB — قريب من الحد`);
    }
    if (rssMB > 420) {
      this._alert("rss-high", `RSS=${Math.round(rssMB)}MB — خطر OOM على حاوية صغيرة`);
    }
    if (this._cpuPercent > 85) {
      this._alert("cpu-high", `CPU=${this._cpuPercent}% — ضغط مستمر`);
    }
    if (this._dbLatencyMs != null && this._dbLatencyMs > 1000) {
      this._alert("db-slow", `استعلام DB استغرق ${Math.round(this._dbLatencyMs)}ms`);
    }
    // كشف تسريب المقابض (handles):
    try {
      const handles = process._getActiveHandles?.()?.length;
      if (handles > 200) {
        this._alert("handles-leak", `عدد المقابض النشطة=${handles} — تسرّب محتمل (مستمعون/مؤقتات)`);
      }
    } catch { }
  }

  _pct(arr, count, p) {
    if (!count) return 0;
    const vals = Array.from(arr.slice(0, count)).sort((a, b) => a - b);
    const i = Math.min(vals.length - 1, Math.floor(vals.length * p));
    return vals[i] || 0;
  }

  /** يُصفّر عينات DB (للاختبار أو بعد إعادة الاتصال) — لا يمسح التنبيهات. */
  resetDbSamples() {
    this._dbSamples = [];
    this._dbLatencyMs = null;
    this._dbSlowCount = 0;
  }

  // ── التقرير ──────────────────────────────────────────────────
  snapshot() {
    const mem = process.memoryUsage();
    const dbAvg = this._dbSamples.length
      ? this._dbSamples.reduce((a, b) => a + b, 0) / this._dbSamples.length
      : null;
    return {
      uptimeSec: Math.round((Date.now() - this._startedAt) / 1000),
      eventLoop: {
        lagP50: Math.round(this._pct(this._lag, this._lagCount, 0.5)),
        lagP95: Math.round(this._pct(this._lag, this._lagCount, 0.95)),
        lagMax: Math.round(Math.max(0, ...Array.from(this._lag.slice(0, this._lagCount)))),
        stalls: this._stallDetected,
        samples: this._lagCount,
      },
      cpu: { percent: this._cpuPercent, cores: (() => { try { return cpus().length; } catch { return null; } })() },
      memory: {
        rssMB: +(mem.rss / 1048576).toFixed(1),
        heapUsedMB: +(mem.heapUsed / 1048576).toFixed(1),
        heapTotalMB: +(mem.heapTotal / 1048576).toFixed(1),
        externalMB: +(mem.external / 1048576).toFixed(1),
        arrayBuffersMB: +(mem.arrayBuffers / 1048576).toFixed(1),
      },
      db: {
        lastMs: this._dbLatencyMs == null ? null : +this._dbLatencyMs.toFixed(1),
        avgMs: dbAvg == null ? null : +dbAvg.toFixed(1),
        slowCount: this._dbSlowCount,
        samples: this._dbSamples.length,
      },
      handles: (() => { try { return process._getActiveHandles?.()?.length ?? null; } catch { return null; } })(),
      alerts: {
        counts: { ...this._alertCounts },
        recent: this._alerts.slice(-8),
      },
    };
  }
}

// مساعد صغير: لا نُعطّل التقرير إن فشل الحصول على عدد الأنوية
function await0(fn) { try { return fn(); } catch { return null; } }

let _instance = null;
export function getMetrics() {
  if (!_instance) _instance = new Metrics();
  return _instance;
}

export const markDb = () => getMetrics().markDb();
export const endDb = (t0, label) => getMetrics().endDb(t0, label);
export const metricsSnapshot = () => getMetrics().snapshot();
export const resetDbSamples = () => getMetrics().resetDbSamples();
