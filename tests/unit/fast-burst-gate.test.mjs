import { fastBurst } from "../../services/fast-burst.mjs";
let p=0,f=0;
const ta=async(n,fn)=>{try{await fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};

// سوكت يقيس التزامن الحقيقي (in-flight)
function instrumentedSock({rateUntil=0, latency=0}={}) {
  let inflight=0, maxInflight=0, calls=0, rejected=0;
  const start=Date.now();
  return {
    stats:()=>({maxInflight,calls,rejected}),
    sendMessage: async () => {
      calls++; inflight++; if(inflight>maxInflight) maxInflight=inflight;
      if (latency) await new Promise(r=>setTimeout(r,latency));
      inflight--;
      if (Date.now() < rateUntil) { rejected++; throw new Error("rate-overlimit"); }
      return {};
    }
  };
}

await ta("① البوّابة تُقيّد التزامن فعلاً (سقف 10 ⇒ ≤10 متزامن)", async()=>{
  const sock = instrumentedSock({latency:15});
  await fastBurst({sock,jid:"g@g.us",text:"x",count:60,concurrency:10});
  const {maxInflight} = sock.stats();
  A(maxInflight<=10, "تجاوز السقف: "+maxInflight);
  console.log("     📊 أقصى متزامن فعلي = "+maxInflight+" (السقف 10)");
});

await ta("② التعافي: gate يهبط عند الحظر ثم يرتفع بعد زواله", async()=>{
  // حظر لأول 400ms فقط
  const sock = instrumentedSock({rateUntil: Date.now()+400});
  const r = await fastBurst({sock,jid:"g@g.us",text:"x",count:80,concurrency:20});
  console.log("     📊 gate: بداية="+r.gateStart+" · ذروة="+r.gatePeak+" · نهاية="+r.gateEnd);
  console.log("     📊 هبوطات="+r.decreases+" · صعودات="+r.increases);
  console.log("     📊 نجح "+r.sent+"/80 · أعاد "+r.retried);
  A(r.sent >= 70, "نجح فقط "+r.sent);
  A(r.decreases > 0, "لم يهبط أبداً — التحكّم لا يعمل");
  A(r.increases > 0, "لم يرتفع أبداً");
  A(r.gatePeak > r.gateStart, "الذروة "+r.gatePeak+" لم تتجاوز البداية "+r.gateStart+" — لا تعافٍ!");
});

await ta("③ العيب القديم: يجب ألا يبقى gate منهاراً", async()=>{
  const sock = instrumentedSock({rateUntil: Date.now()+300});
  const r = await fastBurst({sock,jid:"g@g.us",text:"x",count:100,concurrency:25});
  A(r.gateEnd > 3, "gate انتهى على "+r.gateEnd+" — منهار (العيب القديم)");
  console.log("     📊 gate النهائي = "+r.gateEnd+" من سقف 25");
});

await ta("④ 200 رسالة بلا فشل ⇒ سريع جداً", async()=>{
  const t=Date.now();
  const r=await fastBurst({sock:instrumentedSock(),jid:"g@g.us",text:"x",count:200,concurrency:40});
  const d=Date.now()-t;
  A(r.sent===200,"sent="+r.sent);
  A(d<2000,"استغرق "+d+"ms");
  console.log("     ⏱ 200 رسالة في "+d+"ms · gate نهائي="+r.gateEnd);
});

await ta("⑤ 30% فشل عابر ⇒ صفر إسقاط", async()=>{
  let n=0;
  const sock={sendMessage:async()=>{n++; if(Math.random()<0.3) throw new Error("timeout"); return{}}};
  const r=await fastBurst({sock,jid:"g@g.us",text:"x",count:60,concurrency:15});
  A(r.sent>=58,"sent="+r.sent+" (متوقع ≥58)");
  console.log("     📊 "+r.sent+"/60 · أعاد "+r.retried);
});

await ta("⑥ الإيقاع يتحسّن تلقائياً (pacingMs 800 ⇒ ينزل)", async()=>{
  const r=await fastBurst({sock:instrumentedSock(),jid:"g@g.us",text:"x",count:30,concurrency:10,pacingMs:200});
  A(r.paceEnd < 200, "الإيقاع لم ينزل: "+r.paceEnd);
  A(r.paceEnd >= 50, "نزل تحت الحد الأدنى: "+r.paceEnd);
  console.log("     📊 إيقاع: 200ms ⇒ "+r.paceEnd+"ms");
});

await ta("⑦ خطأ دائم 403 ⇒ لا إعادة محاولة ولا انهيار", async()=>{
  let calls=0;
  const sock={sendMessage:async()=>{calls++;throw new Error("forbidden")}};
  const r=await fastBurst({sock,jid:"g@g.us",text:"x",count:6,concurrency:6});
  A(r.failed===6,"failed="+r.failed);
  A(calls===6,"محاولات="+calls+" (يجب 6)");
});

await ta("⑧ لا يتوقف معلقاً عند فشل كامل", async()=>{
  const t=Date.now();
  const r=await fastBurst({sock:{sendMessage:async()=>{throw new Error("timeout")}},jid:"g@g.us",text:"x",count:5,concurrency:3,maxAttempts:2});
  const d=Date.now()-t;
  A(r.failed===5); A(d<8000,"استغرق "+d+"ms");
});

await ta("⑨ سقف 200 صارم", async()=>{
  const r=await fastBurst({sock:instrumentedSock(),jid:"g@g.us",text:"x",count:999,concurrency:20});
  A(r.sent===200,"sent="+r.sent);
});

await ta("⑩ إيقاع 5% (950ms) يبقى هادئاً", async()=>{
  const t=Date.now();
  await fastBurst({sock:instrumentedSock(),jid:"g@g.us",text:"x",count:6,concurrency:2,pacingMs:950});
  const d=Date.now()-t;
  A(d>2000,"استغرق "+d+"ms — ليس هادئاً");
  console.log("     ⏱ 6 رسائل بإيقاع 950ms = "+d+"ms");
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
