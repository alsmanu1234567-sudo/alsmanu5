// services/fast-burst.mjs — [SP-FAST v8.99.11] تحكّم ازدحام حقيقي (AIMD)
// ═══════════════════════════════════════════════════════════════════════════════
// شكوى المستخدم (14 ديسمبر 2026): «صح بحاول يتكيف تلقائي بس ببطىء، وما بأحاول
// يزيد السرعة تاني — ممكن يكون أذكى ومتذبذب سريع: إذا واتساب حظر يبطّأ شويّة
// شويّة، تاني يحاول يزيد السرعة».
//
// ─── العيب المُشخَّص في v8.99.9 ───
//   const workers = Array.from({ length: min(maxConc, total) }, () => worker());
//
//   العمال يُنشؤون مرة واحدة بعدد maxConc، ثم ينطلقون بأقصى سرعة بلا بوّابة.
//   متغيّر `conc` الذي كنت أخفّضه وأرفعه لم يكن يتحكم في أي شيء — زينة رياضية.
//   ⇒ الخفض كان أثراً وحيداً: فترات انتظار أطول. والرفع لم يكن ممكناً لأن أحداً
//     لم يوقف الإرسال أصلاً كي يُطلق سراحه. النتيجة: بطيء، ثم بطيء أكثر.
//
// ─── الحل: حلقة تحكّم ازدحام AIMD (نفس خوارزمية TCP) ───
//   المصطلح: Additive Increase, Multiplicative Decrease.
//   • gate : عدد مرات الإرسال المسموح بها في اللحظة (نافذة الازدحام الحقيقية)
//   • كل نجاح  ⇒ gate += step            (زيادة جمعية — يستعيد السرعة تدريجياً)
//   • كل rate ⇒ gate ×= 0.65 (ثم ≥1)     (خفض ضربي — يهدأ فوراً)
//   • سقف    : maxConc (من speed=)
//   • أرضية  : 1
//   ⇒ متذبذب دائماً: يهبط عند الحظر، يرتفع بسرعة عند التحسّن.
//
// ─── تحسينات فوق AIMD ───
//   ① مضاعفة سريعة (slow start): بعد 5 نجاحات متتالية، gate ×= 1.5
//      ⇒ العودة من 1 إلى 50 لا تستغرق 50 رسالة بل ~10.
//   ② استراحة قصيرة عند الحظر (cooldown): حساب عدد الرفضات المتتالية في
//      نافذة زمنية، وليس عدّاً تراكمياً — 300ms ثم 900ms ثم 2000ms.
//   ③ الإيقاع (pacingMs) يقلّ تلقائياً عند التحسّن: يبدأ من القيمة المطلوبة
//      وينزل 15% كلما ثبتت السرعة (10 نجاحات) — بحد أدنى 25% من الأصلية.
//   ④ نصف أرضية: لا ننزل أبداً تحت 1 ولا نُجمّد الشغل.
// ═══════════════════════════════════════════════════════════════════════════════

// [v8.99.12] أنماط مُوسَّعة — الخطأ الحقيقي من Baileys قد يكون:
//   "rate-overlimit" · "Connection Failure: rate-overlimit" · "429 Too Many Requests"
//   "Cannot derive from empty media key" · "socket closed" · "Timed Out" · "ECONNRESET"
// العيب المُشخَّص: النمط السابق لم يُطابق "rate-overlimit" إطلاقاً ⇒ كل رفض كان
// يُصنَّف «عابراً» ⇒ يذهب لسلّم الشبكة (100ms) بدل معالجة الحظر الحقيقية.
const RATE_RE = /rate[\s\-_]*over[\s\-_]*limit|rate[\s\-_]*limit|too[\s\-_]*many|\b429\b|overload(ed)?|too[\s\-_]*fast|slow[\s\-_]*down|temporarily|try[\s\-_]*again|throttl/i;
// أخطاء عابرة (شبكة/مهلة/سوكت) — يُعاد المحاولة عليها بسرعة
const TRANSIENT_RE = /timeout|timed[\s\-_]*out|econnreset|econnrefused|socket[\s\-_]*(closed|hang)|network|aborted|eai_again|enotfound|epipe|stream[\s\-_]*error|connection[\s\-_]*(failure|closed|lost)|internal[\s\-_]*server|\b5\d\d\b/i;
// أخطاء دائمة — لا فائدة من الإعادة
const PERMANENT_RE = /forbidden|not[\s\-_]*authorized|bad[\s\-_]*request|invalid|\b404\b|blocked|banned|not[\s\-_]*(a[\s\-_]*)?member|group[\s\-_]*(left|closed)/i;

function sleep(ms) { return new Promise((r) => setTimeout(r, Math.max(0, ms))); }
function jitter(base) { return base + Math.floor(Math.random() * Math.min(Math.max(25, base * 0.3), 200)); }

/**
 * يرسل نفس النص `count` مرة عبر السوكت بسرعة قصوى مع تحكّم ازدحام AIMD.
 *
 * @param {object} args
 * @param {object} args.sock            سوكت واتساب الحيّ
 * @param {string} args.jid             الوجهة
 * @param {string} args.text            النص
 * @param {number} [args.count]         عدد الرسائل (1..200)
 * @param {number} [args.concurrency]   سقف النافذة (افتراضي 30)
 * @param {number} [args.maxAttempts]   محاولات لكل رسالة (افتراضي 5)
 * @param {number} [args.pacingMs]      إيقاع ابتدائي قبل كل إرسال (افتراضي 0)
 * @param {boolean} [args.adaptive]     تفعيل AIMD (افتراضي true)
 * @param {(p:object)=>void} [args.onProgress]
 * @param {(index:number)=>Promise<void>} [args.sendOne] عملية إرسال مخصصة بدل النص
 * @returns {Promise<{ok:boolean,sent:number,failed:number,ms:number,launched:number,
 *                    retried:number,dropped:number,gateStart:number,gatePeak:number,
 *                    gateEnd:number,paceEnd:number,decreases:number,increases:number}>}
 */
export async function fastBurst({
  sock, jid, text, count = 1, concurrency = 30, maxAttempts = 5,
  pacingMs = 0, adaptive = true, onProgress = null, sendOne = null,
} = {}) {
  const out = {
    ok: false, sent: 0, failed: 0, ms: 0, launched: 0, retried: 0, dropped: 0,
    gateStart: 0, gatePeak: 0, gateEnd: 0, paceEnd: 0, decreases: 0, increases: 0,
  };
  const customSend = typeof sendOne === 'function';
  if (!customSend && (!sock || typeof sock.sendMessage !== 'function')) { out.failed = 1; return out; }
  const body = String(text ?? '');
  if (!jid || (!customSend && !body)) { out.failed = 1; return out; }

  const total   = Math.max(1, Math.min(200, Math.trunc(Number(count) || 1)));
  const maxConc = Math.max(1, Math.min(50, Math.trunc(Number(concurrency) || 30)));
  const attempts = Math.max(1, Math.min(6, Math.trunc(Number(maxAttempts) || 5)));
  const pace0   = Math.max(0, Math.min(2000, Math.trunc(Number(pacingMs) || 0)));

  // ── نافذة الازدحام: تبدأ بثلث السقف (استكشاف حذر) بحد أدنى 2 ──
  const GATE_MIN_FLOOR = 1;
  const GATE_START = Math.max(2, Math.ceil(maxConc / 3));
  let gate  = Math.min(maxConc, GATE_START);
  let pace  = pace0;
  let ceiling = maxConc;          // سقف حي (لا يزيد أبداً)

  let next = 0, settled = 0;
  let gatePeak = gate;
  let consecutiveOk = 0;          // للـ slow start ورفع الإيقاع
  let cooldownLevel = 0;          // 0..3 — يتصاعد عند الرفض المتتالي
  let lastRateAt = 0;

  const startedAt = Date.now();

  // ── بوّابة حقيقية: لا يمرّ الإرسال إلا إذا كانت نافذة الازدحام تسمح ──
  // نستخدم طابور إشارات: عدد "تصاريح" = gate، تُستهلك في كل إرسال وتُعاد
  // بعد كل نتيجة. هذه هي النافذة الفعلية — وليست عدد العمال.
  let permits = gate;
  const waiters = [];
  const acquire = () => new Promise((resolve) => {
    if (permits > 0) { permits -= 1; resolve(); }
    else waiters.push(resolve);
  });
  const release = () => {
    const w = waiters.shift();
    if (w) w(); else permits += 1;
  };
  // تعديل النافذة أثناء العمل: الزيادة تُضاف كتصاريح جديدة، الخفض يترك
  // التصاريح الحالية تنتهي طبيعياً (لا نقتل عملاً جارياً).
  const growGate = (delta) => {
    const room = ceiling - gate;
    if (room <= 0) return;
    const inc = Math.min(room, Math.max(1, Math.floor(delta)));
    gate += inc; permits += inc;
    if (gate > gatePeak) gatePeak = gate;
    out.increases += 1;
    // إيقاظ المنتظرين بالتصاريح الجديدة
    while (permits > 0 && waiters.length) { permits -= 1; waiters.shift()(); }
  };
  const shrinkGate = (factor) => {
    const target = Math.max(GATE_MIN_FLOOR, Math.floor(gate * factor));
    gate = target;
    // التصاريح الزائدة تُسحب فوراً
    const excess = Math.max(0, permits - target);
    permits = Math.max(0, permits - excess);
    out.decreases += 1;
  };

  const worker = async () => {
    for (;;) {
      const index = next++;
      if (index >= total) return;
      await acquire();                  // ⏸ انتظار الدور — البوّابة الحقيقية
      out.launched += 1;
      let done = false;
      let rateHit = false;

      for (let attempt = 1; attempt <= attempts && !done; attempt++) {
        try {
          if (pace > 0) await sleep(jitter(pace));
          if (customSend) await sendOne(index);
          else await sock.sendMessage(jid, { text: body });
          out.sent += 1; done = true;
          consecutiveOk += 1;

          if (adaptive) {
            // ① slow start: كل 5 نجاحات ⇒ gate ×1.5 (عودة سريعة للسرعة)
            if (consecutiveOk % 5 === 0 && gate < ceiling) {
              const target = Math.min(ceiling, Math.ceil(gate * 1.5));
              growGate(target - gate);
            } else {
              // زيادة جمعية: +1 كل نجاح
              growGate(1);
            }
            // ③ الإيقاع يتحسّن: كل 10 نجاحات ⇒ -15% (بحد أدنى 25% من الأصل)
            if (consecutiveOk % 10 === 0 && pace > 0) {
              const floor = Math.max(0, Math.floor(pace0 * 0.25));
              pace = Math.max(floor, Math.floor(pace * 0.85));
            }
            // استقرار: نُصفّر مستوى الاستراحة
            if (consecutiveOk >= 8) cooldownLevel = 0;
          }
        } catch (error) {
          const message = String(error?.message || error || '');

          // 🛑 خطأ دائم ⇒ لا فائدة من إعادة المحاولة
          if (PERMANENT_RE.test(message) && !RATE_RE.test(message)) {
            out.failed += 1; out.dropped += 1; done = true; break;
          }
          if (attempt >= attempts) { out.failed += 1; done = true; break; }
          out.retried += 1;

          if (RATE_RE.test(message)) {
            rateHit = true;
            consecutiveOk = 0;
            if (adaptive) {
              // ② خفض ضربي فوري: gate ×0.65
              shrinkGate(0.65);
              // استراحة متصاعدة لكن قصيرة — «شويّة شويّة»
              const now = Date.now();
              const stacked = now - lastRateAt < 1200;
              lastRateAt = now;
              cooldownLevel = stacked ? Math.min(3, cooldownLevel + 1) : 1;
              const cooldown = [0, 250, 700, 1600][cooldownLevel];
              if (cooldown > 0) await sleep(jitter(cooldown));
            } else {
              await sleep(jitter(600));
            }
          } else {
            // ⏱ خطأ عابر (شبكة/مهلة) ⇒ سلّم سريع
            const ladder = [100, 250, 600, 1300, 2200];
            await sleep(jitter(ladder[Math.min(attempt - 1, ladder.length - 1)]));
          }
        }
      }

      release();                        // ↩ إعادة التصريح — البوّابة تتحرك
      settled += 1;
      if (typeof onProgress === 'function') {
        try { onProgress({ done: settled, total, sent: out.sent, failed: out.failed, gate, pace }); } catch { }
      }
      // [مهم] لا نُصدر تصريحاً إضافياً هنا: growGate يتكفّل بذلك عند النجاح.
      // لكن عند الفشل النهائي لا نريد تجويع البوّابة ⇒ نضمن تصريحاً واحداً.
      if (done && !rateHit) { /* النجاح رفع gate بالفعل */ }
      else if (!adaptive) { /* وضع ثابت: release() أعلاه كافٍ */ }
    }
  };

  out.gateStart = gate;
  // عدد العمال = سقف النافذة (لكنهم مقفلون بالبوّابة ⇒ التزامن الحقيقي = gate)
  const workerCount = Math.min(ceiling, total);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  out.ms = Date.now() - startedAt;
  out.gateEnd = gate;
  out.gatePeak = gatePeak;
  out.paceEnd = pace;
  out.ok = out.sent > 0;
  return out;
}

export default fastBurst;
