import * as B from "../../services/button-layout.mjs";
import { makeInteractiveMessage } from "../../services/auto-reply-interactive.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};

const rule = (layout={}) => ({
  replyType:'button_quick',
  replyContent: JSON.stringify({text:'اختر', entries:[{label:'أ',id:'a'},{label:'ب',id:'b'},{label:'ج',id:'c'}], ...layout}),
});

ta("① auto ⇒ \"\" (لا كسر للقديم)", ()=>{
  A(B.buildMessageParams({buttonStyle:'auto'})==='', "ليس فارغاً");
  const m=makeInteractiveMessage(rule(),{});
  A(m.messageParams==='', "messageParams="+m.messageParams);
});
ta("② split ⇒ 2 داخل الفقاعة", ()=>{
  const j=JSON.parse(B.buildMessageParams({buttonStyle:'split'}));
  A(j.bottom_sheet.in_thread_buttons_limit===2, "limit="+j.bottom_sheet.in_thread_buttons_limit);
});
ta("③ compact ⇒ 10", ()=>{
  A(JSON.parse(B.buildMessageParams({buttonStyle:'compact'})).bottom_sheet.in_thread_buttons_limit===10);
});
ta("④ stacked ⇒ 1", ()=>{
  A(JSON.parse(B.buildMessageParams({buttonStyle:'stacked'})).bottom_sheet.in_thread_buttons_limit===1);
});
ta("⑤ sheet ⇒ 0", ()=>{
  A(JSON.parse(B.buildMessageParams({buttonStyle:'sheet'})).bottom_sheet.in_thread_buttons_limit===0);
});
ta("⑥ حد مخصص 3", ()=>{
  A(JSON.parse(B.buildMessageParams({buttonStyle:'compact',inThreadButtonsLimit:3})).bottom_sheet.in_thread_buttons_limit===3);
});
ta("⑦ حد 11 ⇒ يرمي", ()=>T(()=>B.buildMessageParams({buttonStyle:'compact',inThreadButtonsLimit:11})));
ta("⑧ حد -1 ⇒ يرمي", ()=>T(()=>B.buildMessageParams({buttonStyle:'compact',inThreadButtonsLimit:-1})));
ta("⑨ حد 2.5 ⇒ يرمي", ()=>T(()=>B.buildMessageParams({buttonStyle:'compact',inThreadButtonsLimit:2.5})));
ta("⑩ شكل مجهول ⇒ يرمي", ()=>T(()=>B.buildMessageParams({buttonStyle:'weird'})));
ta("⑪ فواصل تُطبَّع (ترتيب + تكرار)", ()=>{
  const j=JSON.parse(B.buildMessageParams({buttonStyle:'split',dividerIndices:[3,1,3,2]}));
  A(JSON.stringify(j.bottom_sheet.divider_indices)==='[1,2,3]', JSON.stringify(j.bottom_sheet.divider_indices));
});
ta("⑫ فواصل خارج النطاق تُسقَط", ()=>{
  const j=JSON.parse(B.buildMessageParams({buttonStyle:'split',dividerIndices:[0,1,999,1000,'x',-5]}));
  A(JSON.stringify(j.bottom_sheet.divider_indices)==='[1,999]', JSON.stringify(j.bottom_sheet.divider_indices));
});
ta("⑬ dividerIndices:true ⇒ فواصل تلقائية", ()=>{
  const j=JSON.parse(B.buildMessageParams({buttonStyle:'split',dividerIndices:true}));
  A(Array.isArray(j.bottom_sheet.divider_indices));
  A(j.bottom_sheet.divider_indices.includes(999));
});
ta("⑭ عناوين الورقة تُقصّ لـ40", ()=>{
  const long='x'.repeat(100);
  const j=JSON.parse(B.buildMessageParams({buttonStyle:'sheet',listTitle:long,buttonTitle:long}));
  A(j.bottom_sheet.list_title.length===40, "len="+j.bottom_sheet.list_title.length);
  A(j.bottom_sheet.button_title.length===40);
});
ta("⑮ عناوين فارغة لا تُضاف", ()=>{
  const j=JSON.parse(B.buildMessageParams({buttonStyle:'sheet',listTitle:'',buttonTitle:'  '}));
  A(!('list_title' in j.bottom_sheet));
  A(!('button_title' in j.bottom_sheet));
});
ta("⑯ messageParamsFromContent يقرأ من replyContent", ()=>{
  A(B.messageParamsFromContent(JSON.stringify({buttonStyle:'split'})).includes('in_thread_buttons_limit'));
});
ta("⑰ JSON تالف ⇒ \"\" بلا انفجار", ()=>{
  A(B.messageParamsFromContent('{{{تالف')==='');
});
ta("⑱ makeInteractiveMessage يمرّر الإعداد فعلياً", ()=>{
  const m=makeInteractiveMessage(rule({buttonStyle:'split',listTitle:'القائمة',buttonTitle:'اعرض'}),{});
  const j=JSON.parse(m.messageParams);
  A(j.bottom_sheet.in_thread_buttons_limit===2);
  A(j.bottom_sheet.list_title==='القائمة');
  A(m.buttons.length===3, "الأزرار تأثرت!");
});
ta("⑲ الأزرار نفسها لم تتغير (لا انحدار)", ()=>{
  const m=makeInteractiveMessage(rule(),{});
  A(m.buttons.length===3);
  A(m.text==='اخر'+'تر' || m.text==='اختر');
  A(m.footer.length<=60);
});
ta("⑳ describeLayout", ()=>{
  A(B.describeLayout({buttonStyle:'split'}).label==='زرّان جنب بعض');
  A(B.describeLayout({}).style==='auto');
});
ta("㉑ button_list يعمل مع الإعداد", ()=>{
  const r={replyType:'button_list',replyContent:JSON.stringify({text:'قائمة',entries:[{label:'أ',id:'a'},{label:'ب',id:'b'}],buttonStyle:'sheet'})};
  const m=makeInteractiveMessage(r,{});
  A(JSON.parse(m.messageParams).bottom_sheet.in_thread_buttons_limit===0);
});
ta("㉒ الخطوات لا تنكسر", ()=>{
  const r={replyType:'button_quick',replyContent:JSON.stringify({text:'مرحبا',entries:[{label:'أ',id:'a'}],buttonStyle:'split',steps:{s1:{title:'خطوة',text:'نص',entries:[{label:'ب',id:'b'}]}}})};
  const m=makeInteractiveMessage(r,{stepKey:'s1'});
  A(m.buttons.length===1);
  A(JSON.parse(m.messageParams).bottom_sheet.in_thread_buttons_limit===2);
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
