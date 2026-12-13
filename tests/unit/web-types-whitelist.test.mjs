import { validateWebReply } from "../../dist/auto-reply-web.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};
const UID='u1';
const base = (type, content) => ({
  trigger:'اختبار', triggerType:'exact', replyType:type, replyContent:content,
  target:'all', scope:'both', isActive:true, dailyLimit:0, perUserLimit:0,
});

// ═══ الأنواع الخمسة عشر الجديدة يجب أن تُقبل ═══
const valid = {
  poll: JSON.stringify({name:'أي لون؟',options:['أحمر','أزرق'],selectableCount:1}),
  contact: JSON.stringify({contacts:[{name:'أحمد',phone:'+249912345678'}]}),
  location: JSON.stringify({latitude:15.5,longitude:32.5,name:'الخرطوم'}),
  event: JSON.stringify({name:'اجتماع',startDate:new Date(Date.now()+86400000).toISOString()}),
  product: JSON.stringify({title:'قهوة',price:25.5,currencyCode:'SAR'}),
  album: JSON.stringify({items:[{ref:'https://a.com/1.jpg'},{ref:'https://a.com/2.jpg'}]}),
  group_invite: JSON.stringify({link:'https://chat.whatsapp.com/ABC123def456',subject:'مجموعة'}),
  ptv: JSON.stringify({ref:'https://a.com/v.mp4'}),
  share_phone: JSON.stringify({message:'شارك رقمك'}),
  request_phone: JSON.stringify({message:'أرسل رقمك'}),
  gif: JSON.stringify({ref:'https://a.com/v.mp4',caption:'متحرك'}),
  voice_note: JSON.stringify({ref:'https://a.com/a.ogg'}),
  view_once: JSON.stringify({kind:'image',ref:'https://a.com/i.jpg'}),
  audio_once: JSON.stringify({ref:'https://a.com/a.ogg'}),
  video_msg: JSON.stringify({ref:'https://a.com/v.mp4',caption:'فيديو'}),
  poll_result: JSON.stringify({name:'نتيجة',options:[{option:'أ',votes:10},{option:'ب',votes:20}]}),
};

for (const [type, content] of Object.entries(valid)) {
  ta(`${type}: يُقبل ويُحفظ`, ()=>{
    const r = validateWebReply(UID, base(type, content), {});
    A(r.replyType===type, "replyType="+r.replyType);
    A(r.replyContent, "replyContent فارغ");
    JSON.parse(r.replyContent); // يجب أن يكون JSON صالحاً
  });
}

// ═══ يجب أن ترفض المحتوى الخاطئ (لا تُحفظ بيانات فاسدة) ═══
ta("poll بخيار واحد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('poll', JSON.stringify({name:'x',options:['a']})), {})));
ta("contact برقم قصير ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('contact', JSON.stringify({contacts:[{name:'x',phone:'123'}]})), {})));
ta("location بخط عرض 91 ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('location', JSON.stringify({latitude:91,longitude:32})), {})));
ta("event بلا تاريخ ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('event', JSON.stringify({name:'x'})), {})));
ta("product بلا سعر ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('product', JSON.stringify({title:'x'})) , {})));
ta("album بوسيط واحد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('album', JSON.stringify({items:[{ref:'https://a/1.jpg'}]})), {})));
ta("group_invite برابط خاطئ ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('group_invite', JSON.stringify({link:'https://x.com/a',subject:'x'})), {})));
ta("poll_result بخيار واحد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('poll_result', JSON.stringify({name:'x',options:['a']})), {})));

// ═══ نوع مجهول لا يزال مرفوضاً (القائمة البيضاء تعمل) ═══
ta("نوع مجهول ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('evil_type', '{}'), {})));
ta("order غير مدعوم بعد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('order', '{}'), {})));

// ═══ الأنواع القديمة لا تنحدر ═══
ta("text ما زال يعمل", ()=>{ A(validateWebReply(UID, base('text','مرحبا'),{}).replyContent==='مرحبا') });
ta("carousel ما زال يعمل", ()=>{
  const c=JSON.stringify({cards:[{title:'أ',body:'1'},{title:'ب',body:'2'}]});
  A(validateWebReply(UID, base('carousel',c),{}).replyType==='carousel');
});

// ═══ الحماية الأمنية: مسار محلي خارج مجلد المستخدم ═══
ta("gif بمسار خارج المجلد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('gif', JSON.stringify({ref:'local:/etc/passwd'})), {})));
ta("voice بمسار خارج المجلد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('voice_note', JSON.stringify({ref:'local:../../secret.ogg'})), {})));
ta("album بوسيط خارج المجلد ⇒ يُرفض", ()=>T(()=>validateWebReply(UID, base('album', JSON.stringify({items:[{ref:'local:/etc/passwd'},{ref:'https://a/2.jpg'}]})), {})));

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
