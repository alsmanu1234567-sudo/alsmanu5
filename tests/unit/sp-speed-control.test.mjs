import { fastBurst } from "../../services/fast-burst.mjs";
let p=0,f=0;
const ta=async(n,fn)=>{try{await fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};

// ═══ محلّل speed= (نسخة مطابقة للمنطق في index.mjs) ═══
function parseSp(raw){
  let rest=raw, pct=100;
  const m=raw.match(/(?:^|\s)(?:speed|سرعة)\s*=\s*(\d{1,3})\s*%?/iu);
  if(m){ pct=Math.max(5,Math.min(200,parseInt(m[1],10)||100)); rest=raw.replace(m[0]," ").replace(/\s+/gu," ").trim(); }
  return {rest,pct, concurrency:Math.max(1,Math.min(50,Math.round(30*pct/100))), pacingMs: pct>=100?0:Math.round((100-pct)*10)};
}

await ta("① !sp وحدها ⇒ rest فارغ (يُظهر الدليل)", ()=>{ const r=parseSp(""); A(r.rest===""); A(r.pct===100) });
await ta("② speed=50% ⇒ تزامن 15 · إيقاع 500ms", ()=>{ const r=parseSp("ترحيب 100 speed=50%"); A(r.rest==="ترحيب 100","rest="+r.rest); A(r.pct===50); A(r.concurrency===15,"conc="+r.concurrency); A(r.pacingMs===500,"pace="+r.pacingMs) });
await ta("③ speed=200% ⇒ تزامن 50 · بلا إيقاع", ()=>{ const r=parseSp("مرحبا 200 speed=200%"); A(r.pct===200); A(r.concurrency===50,"conc="+r.concurrency); A(r.pacingMs===0) });
await ta("④ speed=5% ⇒ تزامن 2 · إيقاع 950ms", ()=>{ const r=parseSp("ترحيب 10 speed=5%"); A(r.concurrency===2,"conc="+r.concurrency); A(r.pacingMs===950,"pace="+r.pacingMs) });
await ta("⑤ speed=999 ⇒ يُقيَّد إلى 200", ()=>{ A(parseSp("x 5 speed=999%").pct===200) });
await ta("⑥ speed=1 ⇒ يُرفع إلى 5", ()=>{ A(parseSp("x 5 speed=1%").pct===5) });
await ta("⑦ «سرعة=75%» بالعربية يعمل", ()=>{ const r=parseSp("ترحيب 50 سرعة=75%"); A(r.pct===75,"pct="+r.pct); A(r.rest==="ترحيب 50","rest="+r.rest); A(r.concurrency===23,"conc="+r.concurrency) });
await ta("⑧ speed بدون % يعمل", ()=>{ A(parseSp("x 5 speed=60").pct===60) });
await ta("⑨ speed في الوسط", ()=>{ const r=parseSp("speed=40% ترحيب 20"); A(r.pct===40); A(r.rest==="ترحيب 20","rest="+r.rest) });
await ta("⑩ بلا speed ⇒ 100% افتراضي", ()=>{ const r=parseSp("ترحيب 100"); A(r.pct===100); A(r.rest==="ترحيب 100"); A(r.concurrency===30) });

// ═══ المحرّك ═══
const mkSock=(fail=0)=>({sendMessage:async()=>{if(Math.random()<fail)throw new Error("rate-limit");return{}}});

await ta("⑪ الإيقاع يُبطئ فعلاً (6 رسائل · تزامن 2 · إيقاع 150ms ⇒ ≥450ms)", async()=>{
  const t0=Date.now();
  await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:6,concurrency:2,pacingMs:0});
  const fast=Date.now()-t0;
  const t=Date.now();
  const r=await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:6,concurrency:2,pacingMs:150});
  const slow=Date.now()-t;
  A(r.sent===6);
  // 6 رسائل / تزامن 2 = 3 دورات × 150ms = 450ms (حد أدنى)
  A(slow>=440,"الإيقاع لم يُبطئ: "+slow+"ms");
  A(slow>fast+300,"فرق غير كافٍ: بطيء="+slow+" سريع="+fast);
  console.log("     ⏱ إيقاع 150ms: "+slow+"ms · بلا إيقاع: "+fast+"ms");
});
await ta("⑫ إيقاع 0 ⇒ سريع جداً (<300ms)", async()=>{
  const t=Date.now();
  await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:20,concurrency:20,pacingMs:0});
  const d=Date.now()-t;
  A(d<300,"استغرق "+d+"ms");
});
await ta("⑬ تزامن 2 هادئ: 20 رسالة تنجح", async()=>{
  const r=await fastBurst({sock:mkSock(0),jid:"g@g.us",text:"x",count:20,concurrency:2});
  A(r.sent===20,"sent="+r.sent);
});
await ta("⑭ تزامن 2 + 40% فشل ⇒ يستمر", async()=>{
  const r=await fastBurst({sock:mkSock(0.4),jid:"g@g.us",text:"x",count:15,concurrency:2});
  A(r.sent>=14,"sent="+r.sent);
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
