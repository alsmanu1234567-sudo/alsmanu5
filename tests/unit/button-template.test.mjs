import * as T from "../../services/button-template.mjs";
import { makeInteractiveMessage } from "../../services/auto-reply-interactive.mjs";
import { validateWebReply } from "../../dist/auto-reply-web.mjs";
import { createRequire } from 'node:module';
const require = createRequire('/tmp/x.js');
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const TH=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};

// ═══ ① البنية الأساسية ═══
ta("① buildTemplateMessage كامل", ()=>{
  const h=T.buildTemplateMessage({text:'اختر',title:'عنوان',footer:'ت',buttons:[{label:'نعم',id:'y'},{label:'لا',id:'n'}]}).templateMessage.hydratedFourRowTemplate;
  A(h.hydratedContentText==='اختر'); A(h.hydratedButtons.length===2);
});
ta("② 3 أزرار الحد الأقصى", ()=>{
  A(T.buildHydratedButtons([{label:'أ',id:'1'},{label:'ب',id:'2'},{label:'ج',id:'3'}]).length===3);
});
ta("③ 4 أزرار ⇒ يرمي", ()=>TH(()=>T.buildHydratedButtons([{label:'أ',id:'1'},{label:'ب',id:'2'},{label:'ج',id:'3'},{label:'د',id:'4'}])));
ta("④ رابط", ()=>{
  const b=T.buildHydratedButtons([{label:'موقع',type:'url',value:'https://a.com'}]);
  A(b[0].urlButton.url==='https://a.com/');
});
ta("⑤ اتصال", ()=>{
  A(T.buildHydratedButtons([{label:'اتصل',type:'call',value:'249912345678'}])[0].callButton.phoneNumber==='+249912345678');
});
ta("⑥ ftp مرفوض", ()=>TH(()=>T.buildHydratedButtons([{label:'x',type:'url',value:'ftp://a'}])));

// ═══ ② النوع القديم لا يُكسر ═══
ta("⑦ modern (افتراضي) — useTemplate=false", ()=>{
  const r={replyType:'button_quick',replyContent:JSON.stringify({text:'x',entries:[{label:'أ',id:'1'}]})};
  const m=makeInteractiveMessage(r,{});
  A(m.useTemplate===false, "useTemplate="+m.useTemplate);
  A(m.buttons.length===1);
});
ta("⑧ template — useTemplate=true", ()=>{
  const r={replyType:'button_quick',replyContent:JSON.stringify({text:'x',buttonStyle:'template',entries:[{label:'أ',id:'1'},{label:'ب',id:'2'}]})};
  A(makeInteractiveMessage(r,{}).useTemplate===true);
});
ta("⑨ الخطوات لا تنكسر مع template", ()=>{
  const r={replyType:'button_quick',replyContent:JSON.stringify({text:'x',buttonStyle:'template',entries:[{label:'أ',id:'1'}],steps:{s1:{title:'خ',text:'ن',entries:[{label:'ب',id:'2'}]}}})};
  const m=makeInteractiveMessage(r,{stepKey:'s1'});
  A(m.buttons.length===1);
});

// ═══ ③ الحفظ ═══
const UID='u1';
const base=(extra={})=>({trigger:'x',triggerType:'exact',replyType:'button_quick',target:'all',scope:'both',isActive:true,dailyLimit:0,perUserLimit:0,
  replyContent:JSON.stringify({text:'اختر',entries:[{label:'أ',id:'a'},{label:'ب',id:'b'}],...extra})});

ta("⑩ modern يُحفظ", ()=>{
  const c=JSON.parse(validateWebReply(UID,base(),{}).replyContent);
  A(!c.buttonStyle);
});
ta("⑪ template يُحفظ", ()=>{
  const c=JSON.parse(validateWebReply(UID,base({buttonStyle:'template'}),{}).replyContent);
  A(c.buttonStyle==='template');
});
ta("⑫ template بـ4 أزرار ⇒ يُرفض عند الحفظ", ()=>{
  const r=base({buttonStyle:'template',entries:[{label:'أ',id:'1'},{label:'ب',id:'2'},{label:'ج',id:'3'},{label:'د',id:'4'}]});
  TH(()=>validateWebReply(UID,r,{}));
});
ta("⑬ template بـ3 أزرار ⇒ يُحفظ", ()=>{
  const r=base({buttonStyle:'template',entries:[{label:'أ',id:'1'},{label:'ب',id:'2'},{label:'ج',id:'3'}]});
  A(validateWebReply(UID,r,{}).replyType==='button_quick');
});

// ═══ ④ 🔍 التحقق الحاسم: protobuf حقيقي ═══
ta("⑭ 🔍 encode→decode يحفظ hydratedButtons", ()=>{
  const proto=require('/tmp/proto_real.js');
  const m=T.buildTemplateMessage({text:'اختر',title:'ع',footer:'ت',buttons:[
    {label:'نعم',id:'yes'},{label:'لا',id:'no'}]});
  const dec=proto.Message.decode(proto.Message.encode(proto.Message.create(m)).finish());
  const h=dec.templateMessage?.hydratedFourRowTemplate;
  A(h, "القالب مفقود");
  A(h.hydratedContentText==='اختر');
  A(h.hydratedButtons.length===2, "buttons="+h.hydratedButtons?.length);
  A(h.hydratedButtons[0].quickReplyButton.displayText==='نعم');
  A(h.hydratedButtons[1].quickReplyButton.id==='no');
});
ta("⑮ 🔍 رابط+اتصال بعد الترميز", ()=>{
  const proto=require('/tmp/proto_real.js');
  const m=T.buildTemplateMessage({text:'x',buttons:[
    {label:'ر',type:'url',value:'https://a.com'},
    {label:'ت',type:'call',value:'249912345678'},
    {label:'رد',id:'ok'}]});
  const dec=proto.Message.decode(proto.Message.encode(proto.Message.create(m)).finish());
  const b=dec.templateMessage.hydratedFourRowTemplate.hydratedButtons;
  A(b.length===3, "len="+b.length);
  A(b[0].urlButton?.url==='https://a.com/');
  A(b[1].callButton?.phoneNumber==='+249912345678');
  A(b[2].quickReplyButton?.id==='ok');
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
