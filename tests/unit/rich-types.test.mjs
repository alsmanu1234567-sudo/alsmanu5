import * as R from "../../services/reply-rich-types.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};

// ═══ poll ═══
ta("① poll: 3 خيارات صحيحة", ()=>{
  const c = R.validatePoll({name:'أي لون؟', options:['أحمر','أزرق','أخضر']});
  A(c.options.length===3); A(c.selectableCount===1);
  A(c.name==='أي لون؟');
});
ta("② poll: خيار واحد ⇒ يرمي", ()=>T(()=>R.validatePoll({name:'x',options:['a']})));
ta("③ poll: 13 خياراً ⇒ يرمي", ()=>T(()=>R.validatePoll({name:'x',options:Array.from({length:13},(_,i)=>'o'+i)})));
ta("④ poll: خيارات مكررة ⇒ يرمي", ()=>T(()=>R.validatePoll({name:'x',options:['a','a']})));
ta("⑤ poll: بلا سؤال ⇒ يرمي", ()=>T(()=>R.validatePoll({options:['a','b']})));
ta("⑥ poll: selectableCount مضبوط", ()=>{
  const c = R.validatePoll({name:'x',options:['a','b','c'],selectableCount:3});
  A(c.selectableCount===3);
});
ta("⑦ poll: content بالشكل الصحيح", ()=>{
  const c = R.validatePoll({name:'س',options:['a','b']});
  const k = R.pollContent(c);
  A(k.poll.name==='س', "name");
  A(Array.isArray(k.poll.values)&&k.poll.values.length===2, "values");
  A(k.poll.selectableCount===1, "selectableCount");
  A(Object.keys(k).length===1&&k.poll, "بنية زائدة");
});
ta("⑧ poll: fallback نصي", ()=>{
  const c = R.validatePoll({name:'سؤال',options:['أ','ب']});
  const t = R.pollFallback(c);
  A(t.includes('سؤال')); A(t.includes('أ')); A(t.includes('ب'));
});

// ═══ contact ═══
ta("⑨ contact: vCard صحيح", ()=>{
  const c = R.validateContact({name:'أحمد علي',phone:'+249912345678',org:'شركة',email:'a@b.com'});
  A(c.contacts.length===1);
  const v = R.buildVcard(c.contacts[0]);
  A(v.startsWith('BEGIN:VCARD'), "بداية");
  A(v.includes('VERSION:3.0'), "نسخة");
  A(v.includes('FN:أحمد علي'), "الاسم");
  A(v.includes('waid=249912345678'), "waid مطلوب لزر الحفظ: "+v);
  A(v.includes('TEL;type=CELL'), "الهاتف");
  A(v.endsWith('END:VCARD'), "نهاية");
  console.log("     📇 vCard:\n"+v.split('\n').map(l=>'        '+l).join('\n'));
});
ta("⑩ contact: رقم قصير ⇒ يرمي", ()=>T(()=>R.validateContact({name:'x',phone:'123'})));
ta("⑪ contact: بلا اسم ⇒ يرمي", ()=>T(()=>R.validateContact({phone:'+249912345678'})));
ta("⑫ contact: 3 جهات", ()=>{
  const c = R.validateContact({contacts:[
    {name:'أ',phone:'+249911111111'},{name:'ب',phone:'+249922222222'},{name:'ج',phone:'+249933333333'}
  ]});
  A(c.contacts.length===3);
  const k = R.contactContent(c);
  A(k.contacts.contacts.length===3, "content");
});

// ═══ location ═══
ta("⑬ location: إحداثيات صحيحة", ()=>{
  const c = R.validateLocation({latitude:15.5007,longitude:32.5599,name:'الخرطوم'});
  A(c.latitude===15.5007); A(c.longitude===32.5599); A(c.name==='الخرطوم');
});
ta("⑭ location: خط عرض 91 ⇒ يرمي", ()=>T(()=>R.validateLocation({latitude:91,longitude:32})));
ta("⑮ location: خط طول 181 ⇒ يرمي", ()=>T(()=>R.validateLocation({latitude:15,longitude:181})));
ta("⑯ location: content ثابت", ()=>{
  const c = R.validateLocation({lat:15.5,lng:32.5});
  const k = R.locationContent(c);
  A(k.location.degreesLatitude===15.5, "lat");
  A(k.liveLocation===undefined, "لا يجب أن يكون حيّاً");
});
ta("⑰ location: liveLocation غير مدعوم ⇒ يُحوَّل لموقع ثابت", ()=>{
  // ملاحظة مُقاسة: generateWAMessageContent في Baileys 7.2.1 لا يدعم
  // مفتاح liveLocation (صفر مطابقة) ⇒ نرسل location دائماً.
  const c = R.validateLocation({lat:15.5,lng:32.5,live:true,accuracyInMeters:50});
  const k = R.locationContent(c);
  A(k.liveLocation===undefined, "liveLocation يجب ألا يُستَخدم");
  A(k.location, "location مطلوب");
  A(k.location.degreesLatitude===15.5, "lat");
  A(k.location.address&&k.location.address.includes('حيّ'), "يجب ذكر أنه موقع حيّ");
});
ta("⑱ location: fallback فيه رابط الخريطة", ()=>{
  const c = R.validateLocation({lat:15.5,lng:32.5});
  A(R.locationFallback(c).includes('maps.google.com'));
});

// ═══ event ═══
ta("⑲ event: صحيح", ()=>{
  const c = R.validateEvent({name:'اجتماع',startDate:'2026-12-20T10:00:00Z'});
  A(c.name==='اجتماع'); A(c.startDate instanceof Date);
});
ta("⑳ event: بلا تاريخ ⇒ يرمي", ()=>T(()=>R.validateEvent({name:'x'})));
ta("㉑ event: نهاية قبل البداية ⇒ يرمي", ()=>T(()=>R.validateEvent({
  name:'x',startDate:'2026-12-20T10:00:00Z',endDate:'2026-12-19T10:00:00Z'
})));
ta("㉒ event: content صحيح", ()=>{
  const c = R.validateEvent({name:'ع',startDate:'2026-12-20T10:00:00Z',call:'video'});
  const k = R.eventContent(c);
  A(k.event.name==='ع'); A(k.event.call==='video');
  A(k.event.startDate instanceof Date, "startDate يجب أن يكون Date");
});

// ═══ product ═══
ta("㉓ product: السعر بالألف", ()=>{
  const c = R.validateProduct({title:'قهوة',price:25.5,currencyCode:'sar'});
  A(c.priceAmount1000==='25500', "priceAmount1000="+c.priceAmount1000);
  A(c.currencyCode==='SAR', "العملة يجب أن تُرفع");
});
ta("㉔ product: بلا سعر ⇒ يرمي", ()=>T(()=>R.validateProduct({title:'x'})));
ta("㉕ product: عملة خاطئة ⇒ يرمي", ()=>T(()=>R.validateProduct({title:'x',price:1,currencyCode:'SARAH'})));
ta("㉖ product: content", ()=>{
  const c = R.validateProduct({title:'ق',price:10,currencyCode:'USD'});
  const k = R.productContent(c, Buffer.from('img'));
  A(k.product.title==='ق'); A(k.product.priceAmount1000==='10000');
  A(Buffer.isBuffer(k.product.productImage), "الصورة");
});

// ═══ الواجهة الموحدة ═══
ta("㉗ RICH_TYPES = 5", ()=>{ A(R.RICH_TYPES.length===5, "العدد="+R.RICH_TYPES.length) });
ta("㉘ richTypeBuilder لكل نوع", ()=>{
  for(const t of R.RICH_TYPES){ const b=R.richTypeBuilder(t); A(b&&b.validate&&b.content&&b.fallback, t); }
});
ta("㉙ describeRich يعمل", ()=>{
  const d = R.describeRich('poll',{name:'س',options:['a','b']});
  A(d.ok===true); A(d.summary.includes('2'), "summary="+d.summary);
});
ta("㉚ نوع مجهول يرمي", ()=>T(()=>R.describeRich('nope',{})));

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
