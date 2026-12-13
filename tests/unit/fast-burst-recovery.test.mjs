import { fastBurst } from "../../services/fast-burst.mjs";

let t0=Date.now();
const blockedAt=(t)=>{
  const e=t-t0;
  if(e<500) return false;
  if(e<1100) return true;
  if(e<1800) return false;
  if(e<2500) return true;
  if(e<3200) return false;
  return false;
};
const sock={sendMessage:async()=>{
  await new Promise(r=>setTimeout(r,60));   // زمن استجابة ثقيل — إرسال حقيقي
  if(blockedAt(Date.now())) throw new Error("rate-overlimit");
  return {};
}};

const t=Date.now();
const r = await fastBurst({sock,jid:"g@g.us",text:"x",count:200,concurrency:20});
const ratio = r.gatePeak>0 ? Math.round(r.gateEnd/r.gatePeak*100) : 100;
console.log("النتيجة: نجح "+r.sent+"/200 · فشل "+r.failed+" · أعاد "+r.retried);
console.log("البوابة: "+r.gateStart+" → ذروة "+r.gatePeak+" → نهاية "+r.gateEnd+"  ("+ratio+"% من الذروة)");
console.log("تحكّم: هبوطات="+r.decreases+" · صعودات="+r.increases);
console.log("الزمن: "+r.ms+"ms");
const ok = r.sent>=195 && r.decreases>0 && r.gateEnd>=Math.ceil(r.gatePeak*0.4);
console.log(ok ? "✅ صمد + هبط عند الحظر + استعاد ≥40% من الذروة" : "❌ إخفاق");
process.exit(ok?0:1);
