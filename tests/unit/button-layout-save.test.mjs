import { validateWebReply } from "../../dist/auto-reply-web.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};
const UID='u1';
const base=(extra={})=>({trigger:'x',triggerType:'exact',replyType:'button_quick',target:'all',scope:'both',isActive:true,dailyLimit:0,perUserLimit:0,
  replyContent:JSON.stringify({text:'اختر',entries:[{label:'أ',id:'a'},{label:'ب',id:'b'},{label:'ج',id:'c'}],...extra})});

ta("① auto يُحفظ", ()=>A(JSON.parse(validateWebReply(UID,base(),{}).replyContent).buttonStyle===undefined));
ta("② split يُحفظ", ()=>{
  const c=JSON.parse(validateWebReply(UID,base({buttonStyle:'split'}),{}).replyContent);
  A(c.buttonStyle==='split');
});
ta("③ حد 11 ⇒ يُرفض عند الحفظ", ()=>T(()=>validateWebReply(UID,base({buttonStyle:'compact',inThreadButtonsLimit:11}),{})));
ta("④ حد 5 مع compact ⇒ يُحفظ", ()=>{
  const c=JSON.parse(validateWebReply(UID,base({buttonStyle:'compact',inThreadButtonsLimit:5}),{}).replyContent);
  A(c.inThreadButtonsLimit===5);
});
ta("⑤ شكل مجهول ⇒ يُرفض", ()=>T(()=>validateWebReply(UID,base({buttonStyle:'bogus'}),{})));
ta("⑥ الأزرار لم تُفقد", ()=>{
  const c=JSON.parse(validateWebReply(UID,base({buttonStyle:'split'}),{}).replyContent);
  A(c.entries.length===3, "entries="+c.entries.length);
});
ta("⑦ button_list مع sheet", ()=>{
  const r={...base({buttonStyle:'sheet'}),replyType:'button_list'};
  const c=JSON.parse(validateWebReply(UID,r,{}).replyContent);
  A(c.buttonStyle==='sheet');
});
ta("⑧ button_url لا ينكسر", ()=>{
  const r={...base(),replyType:'button_url',replyContent:JSON.stringify({text:'اختر',entries:[{label:'أ',type:'url',value:'https://a.com'},{label:'ب',type:'url',value:'https://b.com'}]})};
  A(validateWebReply(UID,r,{}).replyType==='button_url');
});
ta("⑨ الخطوات محفوظة", ()=>{
  const c=JSON.parse(validateWebReply(UID,base({buttonStyle:'split',steps:{s1:{title:'خ',text:'ن',entries:[{label:'ز',id:'z'}]}}}),{}).replyContent);
  A(c.steps && c.steps.s1);
});
ta("⑩ عربي في العنوان", ()=>{
  const c=JSON.parse(validateWebReply(UID,base({buttonStyle:'sheet',listTitle:'قائمة الخيارات'}),{}).replyContent);
  A(c.listTitle==='قائمة الخيارات');
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
