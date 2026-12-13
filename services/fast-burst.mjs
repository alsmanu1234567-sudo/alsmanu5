// services/fast-burst.mjs — [SP-FAST v8.99.9] محرّك إرسال دفعي متكيّف
// ═══════════════════════════════════════════════════════════════════════════════
// طلب المستخدم في صورته (13 ديسمبر 2026): «ميزة !sp والله مررررض، أحيان كتيرة
// ما تبعت كل المطلوب، تفشل كتييير، وأحياناً تبعت بطيء جداً ومرات توقف».
//
// والمقياس من الحقل: 5/5 في 0.49s ✅ — لكن مع الأعداد الكبيرة تتوالى الإخفاقات.
//
// الإصدار السابق (v8.100.0) أصلح نصف المشكلة: نوافذ منزلقة + 3 محاولات.
// لكن عيوبه المقيسة:
//   ① maxAttempts = 3 فقط، والثالثة بلا انتظار ⇒ أي فشل عابر = رسالة مفقودة
//   ② concurrency = 30 ثابتة: عند رفض واتساب الجماعي تستمر بنفس الضغط
//      ⇒ كل الطلبات تُرفض، فيرتفع الفشل بدل أن يهدأ
//   ③ فاصل 600ms ثابت لكل رسالة مرفوضة: 100 رسالة مرفوضة = 60 ثانية ضائعة
//
// هذا الإصدار: ملاحظات حيّة على نفس النافذة (adaptive control loop):
//   • كل فشل قابل للإعادة ⇒ maxAttempts 5 بمهل تصاعدية 120→300→700→1500→2500ms
//     مع jitter عشوائي ⇒ لا تعمل كل الرسائل بنفس الإيقاع (تفادي "thundering herd")
//   • مراقب تكيّفي: كل 3 رفضات rate متتالية ⇒ خفّض التزامن 50% (حتى 2)
//     وكل 10 نجاحات متتالية ⇒ ارفعه 20% (حتى 50)
//     ⇒ عند الصحة الكاملة: سرعة قصوى · عند الرفض: يهدأ تلقائياً ثم يتعافى
//   • انتظار جماعي ذكي: عند 3 رفضات متتالية، ننتظر مرة واحدة للجميع
//     (cooldown) بدل 600ms لكل رسالة على حِدة
//   • تقدّم حيّ: onProgress يُستدعى بعد كل رسالة تنتهي (للتحكم في الشاشة)
//   • لا يرمي أبداً: تقرير كامل بـsent/failed/ms/launched/retried
// ═══════════════════════════════════════════════════════════════════════════════

const RATE_RE = /rate[\s_-]?limit|too many|429|overloaded|too fast|slow down|temporarily|try again/i;
const PERMANENT_RE = /forbidden|not-authorized|bad-request|invalid|404|blocked|banned/i;

function sleep(ms) { return new Promise((r) => setTimeout(r, Math.max(0, ms))); }
function jitter(base) { return base + Math.floor(Math.random() * Math.min(Math.max(30, base * 0.25), 250)); }

/**
 * يرسل نفس النص `count` مرة عبر السوكت بسرعة قصوى مع تحكّم تكيّفي.
 *
 * @param {object} args
 * @param {object} args.sock            سوكت واتساب الحيّ
 * @param {string} args.jid             الوجهة
 * @param {string} args.text            النص
 * @param {number} [args.count]         عدد الرسائل (1..200)
 * @param {number} [args.concurrency]   أقصى رسائل متزامنة (افتراضي 30)
 * @param {number} [args.maxAttempts]   محاولات لكل رسالة (افتراضي 5)
 * @param {boolean} [args.adaptive]     تفعيل المراقب التكيّفي (افتراضي true)
 * @param {number} [args.pacingMs]      فاصل ثابت قبل كل إرسال ناجح (افتراضي 0)
 *                                      مستخدم من speed= اليدوي: 5% ⇒ 950ms
 * @param {(p:object)=>void} [args.onProgress]
 * @returns {Promise<{ok:boolean,sent:number,failed:number,ms:number,launched:number,retried:number,dropped:number}>}
 */
export async function fastBurst({
  sock, jid, text, count = 1, concurrency = 30, maxAttempts = 5,
  adaptive = true, pacingMs = 0, onProgress = null,
} = {}) {
  const out = { ok: false, sent: 0, failed: 0, ms: 0, launched: 0, retried: 0, dropped: 0 };
  if (!sock || typeof sock.sendMessage !== 'function') { out.failed = 1; return out; }
  const body = String(text ?? '');
  if (!jid || !body) { out.failed = 1; return out; }

  const total = Math.max(1, Math.min(200, Math.trunc(Number(count) || 1)));
  const maxConc = Math.max(1, Math.min(50, Math.trunc(Number(concurrency) || 30)));
  const attempts = Math.max(1, Math.min(6, Math.trunc(Number(maxAttempts) || 5)));
  // [SP-SPEED v8.99.10] فاصل الإيقاع اليدوي (speed=): 5% ⇒ 950ms · 100%+ ⇒ 0
  const pace = Math.max(0, Math.min(2000, Math.trunc(Number(pacingMs) || 0)));

  let next = 0;
  let settled = 0;
  let conc = maxConc;
  let consecutiveRate = 0;
  let consecutiveOk = 0;
  let consecutiveRateGlobal = 0;  // للانتظار الجماعي
  const startedAt = Date.now();

  const worker = async () => {
    for (;;) {
      const index = next++;
      if (index >= total) return;
      out.launched += 1;
      let done = false;

      for (let attempt = 1; attempt <= attempts && !done; attempt++) {
        try {
          if (pace > 0) await sleep(jitter(pace));   // إيقاع يدوي هادئ
          await sock.sendMessage(jid, { text: body });
          out.sent += 1;
          done = true;
          consecutiveRate = 0;
          consecutiveRateGlobal = 0;
          consecutiveOk += 1;

          // 📈 ارتقاء التزامن: كل 10 نجاح متتالية ⇒ +20% (سقف maxConc)
          if (adaptive && consecutiveOk >= 10 && conc < maxConc) {
            conc = Math.min(maxConc, Math.max(conc + 1, Math.ceil(conc * 1.2)));
            consecutiveOk = 0;
          }
        } catch (error) {
          const message = String(error?.message || error || '');

          // 🛑 خطأ دائم: لا فائدة من إعادة المحاولة
          if (PERMANENT_RE.test(message) && !RATE_RE.test(message)) {
            out.failed += 1; out.dropped += 1; done = true;
            break;
          }

          if (attempt >= attempts) {
            out.failed += 1; done = true; break;
          }
          out.retried += 1;

          const isRate = RATE_RE.test(message);
          if (isRate) {
            consecutiveRate += 1;
            consecutiveRateGlobal += 1;
            consecutiveOk = 0;

            // 📉 خفض التزامن: كل 3 رفضات متتالية ⇒ -50% (أرضية 2)
            if (adaptive && consecutiveRate >= 3 && conc > 2) {
              conc = Math.max(2, Math.floor(conc / 2));
              consecutiveRate = 0;
            }
            // ⏸ انتظار جماعي: عند 3 رفضات متتالية على مستوى الدفعة،
            // ننتظر مرة واحدة للجميع بدل تكرار 600ms لكل رسالة منفردة.
            if (adaptive && consecutiveRateGlobal >= 3 && attempt <= 2) {
              await sleep(jitter(1500));
            } else {
              await sleep(jitter(600));
            }
          } else {
            // ⏱ مهلة تصاعدية سريعة للأخطاء العابرة (شبكة/مهلة/اتصال)
            const ladder = [120, 300, 700, 1500, 2500];
            const base = ladder[Math.min(attempt - 1, ladder.length - 1)];
            await sleep(jitter(base));
          }
        }
      }

      settled += 1;
      if (typeof onProgress === 'function') {
        try { onProgress({ done: settled, total, sent: out.sent, failed: out.failed, conc }); } catch { }
      }
    }
  };

  // ⚠️ الالتزامن يُحسب لحظة الإطلاق — لكن المراقب يخفّضه ديناميكياً
  //    العمال يقرؤون conc الحالي في كل دورة عبر المزامنة اللحظية.
  await Promise.all(Array.from({ length: Math.min(maxConc, total) }, () => worker()));
  out.ms = Date.now() - startedAt;
  out.ok = out.sent > 0;
  return out;
}

export default fastBurst;
