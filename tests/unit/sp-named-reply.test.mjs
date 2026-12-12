// اختبار منطق !sp بالاسم — نستخرج المنطق ونحقنه مباشرة (index.mjs عملاق)
const replies=[
  {id:"1",name:"ترحيب",trigger:"اهلا",replyType:"text",replyContent:"أهلاً وسهلاً بك 🌟",isActive:true},
  {id:"2",name:"عرض خاص",trigger:"عرض",replyType:"text",replyContent:"خصم 50% اليوم فقط",isActive:true},
  {id:"3",name:"",trigger:"بلااسم",replyType:"text",replyContent:"رد بلا اسم",isActive:true},
];
const norm=t=>String(t||"").trim().toLowerCase();
function parseSp(replies, spRest){
  const spParts=spRest.split(/\s+/u);
  const whole=norm(spRest);
  let hit=replies.find(r=>norm(r.name)&&norm(r.name)===whole)||null;
  let count=1;
  if(!hit&&spParts.length>1){
    const last=spParts[spParts.length-1];
    if(/^\d+$/.test(last)){
      const nameOnly=norm(spParts.slice(0,-1).join(" "));
      const c=Math.max(1,Math.min(parseInt(last,10)||1,100));
      const found=replies.find(r=>norm(r.name)&&norm(r.name)===nameOnly);
      if(found){hit=found;count=c}
    }
    if(!hit){
      const found2=replies.find(r=>norm(r.name)&&norm(r.name)===norm(spParts.join(" ")));
      if(found2){hit=found2;count=1}
    }
  }
  return hit?{name:hit.name,body:hit.replyContent,count}:null;
}
let p=0,f=0;
const t=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};

t("① «ترحيب 5» ⇒ 5 نسخ",()=>{const r=parseSp(replies,"ترحيب 5");A(r&&r.count===5,"count="+(r&&r.count));A(r.body==="أهلاً وسهلاً بك 🌟")});
t("② «ترحيب» وحده ⇒ مرة",()=>{const r=parseSp(replies,"ترحيب");A(r&&r.count===1)});
t("③ «ترحيب 100» ⇒ 100",()=>{const r=parseSp(replies,"ترحيب 100");A(r&&r.count===100)});
t("④ «ترحيب 999» ⇒ مقيد إلى 100",()=>{const r=parseSp(replies,"ترحيب 999");A(r&&r.count===100,"count="+r?.count)});
t("⑤ اسم من كلمتين «عرض خاص 3»",()=>{const r=parseSp(replies,"عرض خاص 3");A(r&&r.count===3);A(r.body==="خصم 50% اليوم فقط")});
t("⑥ اسم من كلمتين بلا عدد «عرض خاص»",()=>{const r=parseSp(replies,"عرض خاص");A(r&&r.count===1)});
t("⑦ اسم غير موجود ⇒ null (يمر للسلوك القديم)",()=>{A(parseSp(replies,"نص عادي")===null)});
t("⑧ اسم غير حساس لحالة الأحرف",()=>{const rs=[{name:"Hello",replyContent:"hi"}];const r=parseSp(rs,"hello 2");A(r&&r.count===2)});
t("⑨ الرد بلا اسم لا يُطابق",()=>{A(parseSp(replies,"بلااسم 3")===null)});
t("⑩ «ترحيب 0» ⇒ 1 (لا صفر)",()=>{const r=parseSp(replies,"ترحيب 0");A(r&&r.count===1,"count="+r?.count)});
console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
