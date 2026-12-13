import { fastBurst } from "../../services/fast-burst.mjs";
let p=0,f=0;
const ta=async(n,fn)=>{try{await fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};

const mkSock=(failRate=0, failMsg="rate-overlimit")=>{
  let n=0;
  return { sendMessage: async()=>{ n++; if(Math.random()<failRate) throw new Error(failMsg); return {key:{id:"x"+n}} } };
};

await ta("① 200 رسالة كلها تنجح", async()=>{
  const sock = mkSock(0);
  const r = await fastBurst({sock,jid:"g@g.us",text:"تست",count:200,concurrency:40});
  A(r.sent===200, "sent="+r.sent);
  A(r.failed===0, "failed="+r.failed);
  A(r.launched===200, "launched="+r.launched);
  console.log("     ⏱ "+r.ms+"ms · "+r.sent+" رسالة");
});

await ta("② 30% فشل عابر ⇒ يعيد المحاولة وينجح", async()=>{
  const sock = mkSock(0.3);
  const r = await fastBurst({sock,jid:"g@g.us",text:"تست",count:50,concurrency:10});
  A(r.sent>=45, "sent="+r.sent+" (متوقع ≥45)");
  A(r.retried>0, "لم يُعِد المحاولة");
  console.log("     ⏱ "+r.ms+"ms · نجح "+r.sent+"/50 · أعاد "+r.retried);
});

await ta("③ 60% rate-limit ⇒ التكيّف يخفّض ويستمر", async()=>{
  const sock = mkSock(0.6,"rate-overlimit");
  const r = await fastBurst({sock,jid:"g@g.us",text:"تست",count:40,concurrency:20});
  A(r.sent>=30, "sent="+r.sent+" (متوقع ≥30)");
  console.log("     ⏱ "+r.ms+"ms · نجح "+r.sent+"/40 · أعاد "+r.retried);
});

await ta("④ خطأ دائم (403) ⇒ لا يعيد المحاولة", async()=>{
  let calls=0;
  const sock = { sendMessage: async()=>{ calls++; throw new Error("forbidden") } };
  const r = await fastBurst({sock,jid:"g@g.us",text:"x",count:5,concurrency:5});
  A(r.failed===5, "failed="+r.failed);
  A(calls===5, "يجب محاولة مرة واحدة لكل رسالة، لا: "+calls);
  A(r.retried===0, "retried="+r.retried);
});

await ta("⑤ count=1 يعمل", async()=>{
  const r = await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:1});
  A(r.sent===1);
});

await ta("⑥ بلا سوكت ⇒ فشل نظيف", async()=>{
  const r = await fastBurst({sock:null,jid:"g@g.us",text:"x",count:5});
  A(r.failed===1); A(r.sent===0);
});

await ta("⑦ count=500 يُقيَّد إلى 200", async()=>{
  const r = await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:500,concurrency:50});
  A(r.sent===200, "sent="+r.sent);
});

await ta("⑧ onProgress يُستدعى", async()=>{
  let updates=0;
  await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:10,concurrency:5,onProgress:()=>{updates++}});
  A(updates===10, "updates="+updates);
});

await ta("⑨ نص فارغ ⇒ فشل نظيف", async()=>{
  const r = await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"",count:5});
  A(r.failed===1);
});

await ta("⑩ 100% فشل عابر ⇒ لا يتوقف معلقاً", async()=>{
  const start=Date.now();
  const r = await fastBurst({sock:{sendMessage:async()=>{throw new Error("timeout")}},jid:"g@g.us",text:"x",count:3,concurrency:3,maxAttempts:2});
  const dur=Date.now()-start;
  A(r.failed===3, "failed="+r.failed);
  A(dur<8000, "استغرق "+dur+"ms — طويل جداً");
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
