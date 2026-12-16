import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {protectAutoReplySocket} from '../../services/auto-reply-routing.mjs';
import {repeatNamedReply} from '../../services/named-reply-burst.mjs';
import {sendInteractiveAutoReply} from '../../services/auto-reply-interactive.mjs';
import {setInteractiveBaileysForTests} from '../../services/interactive.js';

// Exercise the real live dispatcher body with controlled dependencies rather
// than re-implementing a fake version of the reply routing logic.
const bundle=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
const start=bundle.indexOf('      async function runAutoReplies(');
const end=bundle.indexOf('      async function handleAutoReplyInteraction(',start);
assert.ok(start>0 && end>start);
const createDispatcher=new Function('deps',`with (deps) { ${bundle.slice(start,end)} return runAutoReplies; }`);
function harness(overrides={}){
 const log={info(){},warn(){},error(){}};
 const deps={jid:'123@g.us',userId:'owner',isGroup:true,logger:log,inMemoryDB:{},
  isGeneratedAutoReply:()=>false,protectAutoReplySocket,getUserReplies:()=>[],
  _isAutoReplyPaused:()=>false,_generalSettings:()=>({}),incrementReplyStat:()=>{},_noteGlobalReply:()=>{},
  renderReplyName:async({template})=>({text:String(template||''),mentions:[]}),_guardMod:{mentionFor:()=>{}},
  _readReplyImage:async()=>null,wantsTemplateLayout:()=>false,sendInteractiveAutoReply,
  ...overrides};
 const run=createDispatcher(deps);
 const msg={key:{id:'command',fromMe:true,remoteJid:deps.jid},message:{conversation:'!sp اسمي 3'}};
 return {deps,msg,sendReply:(sock,reply)=>run(sock,msg,'!sp اسمي 3','المالك',reply)};
}
test('النص المسمى يستخدم مرسل الرد الأصلي لثلاث نسخ',async()=>{
 const h=harness(),sent=[];const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(j,c,o)=>sent.push({j,c,o})};
 const r=await repeatNamedReply({sock,jid:h.deps.jid,reply:{id:'t',replyType:'text',replyContent:'أهلا {number}'},count:3,sendReply:h.sendReply});
 assert.equal(r.sent,3);assert.equal(r.failed,0);assert.equal(sent.length,3);assert.equal(sent[0].c.text,'أهلا 123');
});
test('الوسائط المحلية تتكرر بمحتواها الحقيقي لا اسم الملف أو النص',async()=>{
 const h=harness(),sent=[];const dir=await mkdtemp(join(tmpdir(),'named-reply-'));const file=join(dir,'media.bin');await writeFile(file,Buffer.from('test-image'));
 try{
  const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(j,c,o)=>sent.push({j,c,o})};
  for(const type of ['image','video','audio','document','sticker']){
   sent.length=0;
   const r=await repeatNamedReply({sock,jid:h.deps.jid,reply:{id:'m',replyType:type,replyContent:'local:'+file,_fileName:'test.bin'},count:2,sendReply:h.sendReply});
   assert.equal(r.sent,2,type);assert.equal(sent.length,2,type);assert.deepEqual(sent[0].c[type],Buffer.from('test-image'),type);assert.equal(sent[0].c.text,undefined,type);
  }
 } finally {await rm(dir,{recursive:true,force:true})}
});
test('الرد ذو الأزرار يعاد إرساله كرسالة تفاعلية لا كنص',async()=>{
 const mk=()=>({create:x=>x});const I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();let id=0;
 setInteractiveBaileysForTests({proto:{Message:{InteractiveMessage:I}},generateWAMessageFromContent:(_jid,content)=>({key:{id:`id${++id}`},message:content})});
 try{
  const h=harness(),sent=[];const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(...a)=>sent.push({text:a}),relayMessage:async(j,m)=>sent.push({j,m})};
  const reply={id:'btn',replyType:'button_quick',replyContent:JSON.stringify({text:'اختار',entries:[{label:'ابدأ',value:'اهلاً'}]})};
  const r=await repeatNamedReply({sock,jid:h.deps.jid,reply,count:2,sendReply:h.sendReply});
  assert.equal(r.sent,2);assert.equal(sent.length,2);assert.ok(sent.every(x=>x.m));
  const body=sent[0].m.viewOnceMessage.message.interactiveMessage;
  assert.equal(body.body.text,'اختار');assert.equal(body.nativeFlowMessage.buttons[0].name,'quick_reply');
 } finally {setInteractiveBaileysForTests(null)}
});
test('فشل الإرسال أو وسيط مفقود يظهر فشلاً ولا يتحول لرسالة نصية',async()=>{
 const h=harness(),sent=[];const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(j,c)=>sent.push(c),relayMessage:async()=>{throw Error('forbidden')}};
 const reply={id:'btn',replyType:'button_quick',replyContent:JSON.stringify({text:'اختار',entries:[{label:'ابدأ',value:'اهلاً'}]})};
 const r=await repeatNamedReply({sock,jid:h.deps.jid,reply,count:2,sendReply:async(s,rule)=>{await s.relayMessage('123@g.us',{interactive:rule.replyContent})}});
 assert.equal(r.failed,2);assert.equal(r.sent,0);assert.match(r.firstError.message,/forbidden/);assert.equal(sent.length,0);
 const missing=await repeatNamedReply({sock,jid:h.deps.jid,reply:{id:'m',replyType:'image',replyContent:'local:/file-not-found'},count:1,sendReply:h.sendReply});
 assert.equal(missing.failed,1);assert.equal(sent.length,0);
});
test('الأنواع غير المدعومة والتفاعل المتكرر لا يُحسبان نجاحاً كاذباً',async()=>{
 const h=harness(),sent=[];const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(j,c)=>sent.push(c)};
 const res=await repeatNamedReply({sock,jid:h.deps.jid,reply:{replyType:'unknown',replyContent:'data'},count:1,sendReply:h.sendReply});
 assert.equal(res.failed,1);assert.equal(sent.length,0);
 await assert.rejects(()=>repeatNamedReply({sock,jid:h.deps.jid,reply:{replyType:'reaction'},count:3,sendReply:h.sendReply}),/التفاعل/);
});
test('الإيقاف العام وحدود الردود لا تُتجاوز',async()=>{
 const h=harness({_isAutoReplyPaused:()=>true}),sock={user:{id:'111@s.whatsapp.net'},sendMessage:async()=>{throw Error('unexpected')}};
 const r=await repeatNamedReply({sock,jid:h.deps.jid,reply:{replyType:'text',replyContent:'x'},count:1,sendReply:h.sendReply});
 assert.equal(r.failed,1);assert.match(r.firstError.message,/موقوف/);
});
test('فشل إرسال الأزرار في المسار الفعلي لا يُرسل بديلاً نصياً',async()=>{
 const mk=()=>({create:x=>x});const I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();
 setInteractiveBaileysForTests({proto:{Message:{InteractiveMessage:I}},generateWAMessageFromContent:(_jid,content)=>({key:{id:'id'},message:content})});
 try{
  const h=harness(),sent=[];const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(j,c)=>sent.push(c),relayMessage:async()=>{throw Error('network down')}};
  const reply={id:'btn',replyType:'button_quick',replyContent:JSON.stringify({text:'اختار',entries:[{label:'ابدأ',value:'اهلاً'}]})};
  const r=await repeatNamedReply({sock,jid:h.deps.jid,reply,count:1,sendReply:h.sendReply});
  assert.equal(r.failed,1);assert.match(r.firstError.message,/network down/);assert.equal(sent.length,0);
 } finally {setInteractiveBaileysForTests(null)}
});
test('الحد اليومي العام يمنع تجاوز العدد المسموح',async()=>{
 const h=harness({_generalSettings:()=>({dailyGlobalLimit:1})}),sent=[];
 const sock={user:{id:'111@s.whatsapp.net'},sendMessage:async(j,c)=>sent.push(c)};
 const r=await repeatNamedReply({sock,jid:h.deps.jid,reply:{id:'x',replyType:'text',replyContent:'hello'},count:3,sendReply:h.sendReply});
 assert.equal(r.sent,1);assert.equal(r.failed,2);assert.equal(sent.length,1);assert.match(r.firstError.message,/الحد اليومي/);
});
