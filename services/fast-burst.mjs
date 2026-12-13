// services/fast-burst.mjs — [SP-FAST v8.100.0] إرسال دفعي سريع مع إعادة محاولة فورية
// ═══════════════════════════════════════════════════════════════════════════════
// طلب المستخدم (أمر !sp): «بتfailed بعض الرسايل وبطيء — عاوز قوة اكتر، وإذا
// صار أي خلل بيبعت اسرع محاولة».
//
// ما الذي تغيّر عن الحل القديم (موجات ثابتة بلا إعادة محاولة):
//   ① نوافذ منزلقة (sliding window): لا ننتظر أبطأ رسالة في الموجة قبل إطلاق
//      التالية — الإرسال يستمر بلا فجوات انتظار صناعية.
//   ② إعادة محاولة سريعة لكل رسالة فاشلة: حتى 3 محاولات، فاصل 120ms ثم 350ms
//      (+ jitter صغير) — «بسرعة» كما طلب المستخدم.
//   ③ تمييز أخطاء الحظر (rate/429/overloaded): لها فاصل أطول قليلاً (600ms)
//      حتى لا نضرب الواتساب بجولة رفض متتالية.
//   ④ لا يرمي أبداً: النتيجة تُحصي sent/failed ويُبلَّغ المستخدم بها.
//
// الوحدة مستوردة فعلياً من الحزمة (dist/index.mjs) وتُختبر مباشرة بلا واتساب.
// ═══════════════════════════════════════════════════════════════════════════════

const RATE_RE = /rate[\s_-]?limit|too many|429|overloaded|too fast|slow down|temporarily/i;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function jitter(base) {
  return base + Math.floor(Math.random() * Math.min(base, 80));
}

/**
 * يرسل نفس النص `count` مرة عبر السوكت بسرعة قصوى مع إعادة محاولة فورية.
 *
 * @param {object} args
 * @param {object} args.sock          سوكت واتساب الحيّ (يجب أن يملك sendMessage)
 * @param {string} args.jid           معرّف الوجهة (مجموعة أو شخص)
 * @param {string} args.text          النص المرسل
 * @param {number} [args.count]       عدد الرسائل (1..200)
 * @param {number} [args.concurrency] أقصى رسائل متزامنة (افتراضي 30)
 * @param {number} [args.maxAttempts] محاولات لكل رسالة (افتراضي 3)
 * @param {(p:object)=>void} [args.onProgress]
 * @returns {Promise<{ok:boolean,sent:number,failed:number,ms:number,launched:number}>}
 */
export async function fastBurst({
  sock,
  jid,
  text,
  count = 1,
  concurrency = 30,
  maxAttempts = 3,
  onProgress = null,
} = {}) {
  const out = { ok: false, sent: 0, failed: 0, ms: 0, launched: 0 };
  if (!sock || typeof sock.sendMessage !== 'function') {
    out.failed = 1;
    return out;
  }
  const body = String(text ?? '');
  if (!jid || !body) {
    out.failed = 1;
    return out;
  }
  const total = Math.max(1, Math.min(200, Math.trunc(Number(count) || 1)));
  const conc = Math.max(1, Math.min(50, Math.trunc(Number(concurrency) || 30)));
  const attempts = Math.max(1, Math.min(5, Math.trunc(Number(maxAttempts) || 3)));

  // [v8.100.0] تجاوز أخطاء الحظر/الامتلاء أولاً: نوافذ منزلقة بلا انتظار موجة
  let next = 0;
  let settled = 0;
  const startedAt = Date.now();

  const worker = async () => {
    for (;;) {
      const index = next++;
      if (index >= total) return;
      out.launched += 1;
      let done = false;
      for (let attempt = 1; attempt <= attempts && !done; attempt++) {
        try {
          await sock.sendMessage(jid, { text: body });
          out.sent += 1;
          done = true;
        } catch (error) {
          if (attempt >= attempts) {
            out.failed += 1;
            done = true;
          } else {
            const message = String(error?.message || error || '');
            // إعادة محاولة «سريعة»: 120ms ثم 350ms — وحظر لواتساب فاصل أطول
            const base = RATE_RE.test(message) ? 600 : 120 * attempt;
            await sleep(jitter(base));
          }
        }
      }
      settled += 1;
      if (typeof onProgress === 'function') {
        try { onProgress({ done: settled, total, sent: out.sent, failed: out.failed }); } catch { }
      }
    }
  };

  const workers = Array.from({ length: Math.min(conc, total) }, () => worker());
  await Promise.all(workers);
  out.ms = Date.now() - startedAt;
  out.ok = out.sent > 0;
  return out;
}

export default fastBurst;
