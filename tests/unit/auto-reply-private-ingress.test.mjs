import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { setupMsgPipeline, teardownSocket } from '../../engine/msg-pipeline.mjs';
import { evaluateIncoming } from '../../services/messages-settings.mjs';
import * as routing from '../../services/auto-reply-routing.mjs';
import {ownedNumberForSocket} from '../../services/whatsapp-number-context.mjs';
import {matchesReplySchedule,matchesReplyLanguage} from '../../services/auto-reply-policy.mjs';
import {sendLongReplyText} from '../../services/auto-reply-long-text.mjs';
import { unwrapViewOnce } from '../../dist/lib/view-once.mjs';
import { setInteractiveBaileysForTests, extractInteractiveResponseId } from '../../services/interactive.js';
import { sendInteractiveAutoReply, formatInteractiveFallback, resolveInteractiveAction } from '../../services/auto-reply-interactive.mjs';
import { wantsTemplateLayout } from '../../services/button-template.mjs';
import {testSavedReply,listReplyTrace} from '../../services/developer/reply-diagnostics.mjs';

// Execute the actual bundled dispatcher, with its external dependencies injected.
const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
const start=source.indexOf('  async function _dispatchIncomingMsg(');
const end=source.indexOf('  // Track this socket’s synced named contacts',start);
assert.ok(start>0 && end>start);
const create=new Function('deps',`with(deps){${source.slice(start,end).replaceAll("import.meta.url", JSON.stringify(new URL("../../dist/index.mjs",import.meta.url).href)).replaceAll("import('../services/", "import('" + new URL("../../services/",import.meta.url).href)}; return _dispatchIncomingMsg;}`);
const tick=()=>new Promise(r=>setTimeout(r,80));
let seq=0;
function harness({settings={},rule={},uid=`ingress-${++seq}`,phone='111',getReplies=null,numbers=[],aiCalls=[]}={}) {
 const replies=[{id:'r',isActive:true,target:'all',scope:'both',trigger:'hi',triggerType:'exact',replyType:'text',replyContent:'hello',...rule}];
 const user={msgSettings:settings,numbers:[],messageStats:{received:0,sent:0}};
 const sent=[], relayed=[], errors=[]; const ev=new EventEmitter();
 const sock={ev,user:{id:`${phone}@s.whatsapp.net`},sendPresenceUpdate:async()=>{},sendMessage:async(j,c,o)=>{sent.push({j,c,o});return {key:{id:`out${sent.length}`}}},relayMessage:async(j,m,o)=>{relayed.push({j,m,o});ev.emit('messages.update',[{key:{id:o.messageId},update:{status:2}}]);return {}}};
 const logger={info(){},warn(){},error(...args){errors.push(args)}};
 const deps={userId:uid, logger, recordReplyTrace(){}, BOT_START_TS:Math.floor(Date.now()/1000),inMemoryDB:{},botRef:null,
  _isViewOnceIngress:()=>false,_chatLogMod:{recordMessage(){}},_voGroupSubject:()=>'',_viewOnceMod:{unwrapViewOnce},_voTracePush(){},
  getUser:()=>user,getUserNumbers:()=>numbers,saveUser(){},_recordGroupMemberMessage(){},cachePush(){},addContact(){},
  extractText:m=>m.message?.conversation || m.message?.imageMessage?.caption || '',extractInteractiveResponseId,
  evaluateIncoming,getBridgeRelays:()=>[], getUserReplies:getReplies||(()=>replies),...routing,ownedNumberForSocket,
  shouldAiReply:()=>true,getAiReply:async(...args)=>{aiCalls.push(args);return 'AI:'+args[1]},
  sendAiReply:async(s,j,t)=>s.sendMessage(j,{text:t}),init_text_editor(){},texts:{},
  typingSettings:()=>({enabled:false}),replyCutoff:()=>0,_isAutoReplyPaused:()=>false,_generalSettings:()=>({}),incrementReplyStat(){},_noteGlobalReply(){},
  renderReplyName:async({template})=>({text:template,mentions:[]}),_guardMod:{mentionFor(){}},
  _readReplyImage:async()=>null,sendInteractiveAutoReply,formatInteractiveFallback,wantsTemplateLayout,matchesReplySchedule,matchesReplyLanguage,resolveInteractiveAction,
  _arSendOrExec:async({sock,jid,text})=>sendLongReplyText(sock,jid,text)};
 const dispatch=create(deps);
 process.env.WA_HA_QUEUE='0';
 setupMsgPipeline(sock,uid,async()=>{},async(msg,id,s)=>{try {await dispatch(s,id,msg)} catch(e){errors.push(String(e));throw e}});
 return {sock,sent,relayed,errors,uid,replies,dispatch,close:()=>teardownSocket(sock,uid)};
}
function msg(jid,id='m1',body={conversation:'hi'}) {return {key:{remoteJid:jid,id,fromMe:false,...(jid.endsWith('@g.us')?{participant:'444@s.whatsapp.net'}:{})},messageTimestamp:Math.floor(Date.now()/1000),message:body};}
async function emit(h,m,type='notify') {h.sock.ev.emit('messages.upsert',{type,messages:[m]});await tick();}
test('رسالة خاصة ومجموعة تصلان للمرسل مع هدف الجميع ونطاقهما معاً',async()=>{
 const h=harness();try {await emit(h,msg('444@s.whatsapp.net'));await emit(h,msg('123@g.us','m2'));assert.deepEqual(h.errors,[]);assert.deepEqual(h.sent.map(x=>[x.j,x.c.text]),[['444@s.whatsapp.net','hello'],['123@g.us','hello']]);}finally{h.close();}
});
test('النطاق والاستثناء والصمت ومزامنة التاريخ لا تتجاوز السياسات',async()=>{
 for(const scenario of [
  {rule:{scope:'groups'},jid:'444@s.whatsapp.net'},
  {rule:{scope:'private'},jid:'123@g.us'},
  {rule:{blockedChats:['444']},jid:'444@s.whatsapp.net'},
  {settings:{silentMode:true},jid:'444@s.whatsapp.net'},
  {settings:{ignoreList:['444']},jid:'444@s.whatsapp.net'},
  {type:'append',jid:'444@s.whatsapp.net'},
 ]) {const h=harness(scenario);try{await emit(h,msg(scenario.jid),scenario.type);assert.deepEqual(h.errors,[]);assert.equal(h.sent.length,0,JSON.stringify(scenario));}finally{h.close();}}
});
test('وضع الغياب يعطي رده الخاص ويمنع إرسال رد القاعدة في الخاص',async()=>{
 const h=harness({settings:{awayMode:true,awayMessage:'away'}});try{await emit(h,msg('444@s.whatsapp.net'));assert.deepEqual(h.errors,[]);assert.deepEqual(h.sent.map(x=>x.c.text),['away']);}finally{h.close();}
});

test('الأزرار السريعة والقوائم والروابط تصل لمرسل التفاعل الفعلي في الخاص والمجموعات',async()=>{
 const mk=()=>({create:x=>x}), I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();let n=0;
 setInteractiveBaileysForTests({proto:{Message:{InteractiveMessage:I}},generateWAMessageFromContent:(_j,c)=>({key:{id:`btn-${++n}`},message:c})});
 try{
  for(const type of ['button_quick','button_list','button_url']){
   const value=type==='button_url'?'https://example.com':'answer';
   const rule={replyType:type,replyContent:JSON.stringify({text:'choose',entries:[{label:'option',value}]})};
   const h=harness({rule});
   try{
    for(const [i,j] of ['444@s.whatsapp.net','555@lid','123@g.us'].entries()) await emit(h,msg(j,`${type}-${i}`));
    assert.deepEqual(h.errors,[]);assert.equal(h.relayed.length,3,type);assert.equal(h.sent.length,0,type);
    const expected=type==='button_list'?'single_select':type==='button_url'?'cta_url':'quick_reply';
    assert.ok(h.relayed.every(x=>x.m.viewOnceMessage.message.interactiveMessage.nativeFlowMessage.buttons[0].name===expected));
   }finally{h.close()}
  }
 }finally{setInteractiveBaileysForTests(null)}
});
test('عند فشل relay صراحةً تصل صيغة بديلة بدلاً من الفشل الصامت',async()=>{
 const mk=()=>({create:x=>x}), I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();
 setInteractiveBaileysForTests({proto:{Message:{InteractiveMessage:I}},generateWAMessageFromContent:(_j,c)=>({key:{id:'x'},message:c})});
 const h=harness({rule:{replyType:'button_quick',replyContent:JSON.stringify({text:'choose',entries:[{label:'option',value:'answer'}]})}});
 h.sock.relayMessage=async()=>{throw Error('relay rejected')};
 try{await emit(h,msg('444@s.whatsapp.net'));assert.equal(h.sent.length,1);assert.match(h.sent[0].c.text,/choose/);assert.match(h.sent[0].c.text,/answer/);}finally{h.close();setInteractiveBaileysForTests(null)}
});

test('HTML يصل لمرسل الرسالة الغنية فعلياً في الخاص والمجموعة',async()=>{
 const h=harness({rule:{replyType:'html',replyContent:'<p>Hello</p>'}});
 try {await emit(h,msg('444@s.whatsapp.net','html1'));await emit(h,msg('123@g.us','html2'));assert.deepEqual(h.errors,[]);assert.equal(h.relayed.length,2);assert.ok(h.relayed.every(x=>x.m.botForwardedMessage?.message?.richResponseMessage));assert.equal(h.sent.length,0);} finally {h.close();}
});
test('عند رفض الخادم الأزرار الخاصة يحاول البديل بعد الرفض فقط ويمنع حلقات الرد',async()=>{
 const mk=()=>({create:x=>x}),I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();let id=0;
 setInteractiveBaileysForTests({proto:{Message:{InteractiveMessage:I}},generateWAMessageFromContent:(_j,c)=>({key:{id:`retry-${++id}`},message:c})});
 const h=harness({rule:{replyType:'button_quick',replyContent:JSON.stringify({text:'choose',entries:[{label:'option',value:'answer'}]})}});
 h.sock.relayMessage=async(j,m,o)=>{h.relayed.push({j,m,o});h.sock.ev.emit('messages.update',[{key:{id:o.messageId},update:{status:h.relayed.length===1?0:2}}])};
 try{await emit(h,msg('444@s.whatsapp.net'));assert.equal(h.relayed.length,2);assert.ok(h.relayed.every(x=>routing.isGeneratedAutoReply(x.o.messageId)));const echo=msg('444@s.whatsapp.net',h.relayed[1].o.messageId);echo.key.fromMe=true;await emit(h,echo);assert.equal(h.relayed.length,2);assert.deepEqual(h.errors,[]);assert.equal(h.sent.length,0);}finally{h.close();setInteractiveBaileysForTests(null)}
});

test('التفاعل والرد المتناوب يستخدمان نفس مسار الخاص والمجموعة',async()=>{
 for(const rule of [{replyType:'reaction',replyContent:'👍'},{replyType:'rotating',rotatingMessages:['one','two']}]){
  const h=harness({rule});try{await emit(h,msg('444@s.whatsapp.net','x1'));await emit(h,msg('123@g.us','x2'));assert.deepEqual(h.errors,[]);assert.equal(h.sent.length,2);if(rule.replyType==='reaction')assert.ok(h.sent.every(x=>x.c.react?.text==='👍'));else assert.deepEqual(h.sent.map(x=>x.c.text),['one','two']);}finally{h.close()}
 }
});


test('اختبار الرد المحفوظ يستخدم المعالج الحقيقي ولا يقتبس رسالة وهمية',async()=>{
 const h=harness();try{
   const out=await testSavedReply({sock:h.sock,to:'4441234567',reply:h.replies[0],confirm:true,timeoutMs:10,
     invoke:(s,j,r)=>h.dispatch(s,h.uid,{key:{remoteJid:j,fromMe:false,id:'DEV_TEST'},message:{conversation:'hi'},messageTimestamp:Math.floor(Date.now()/1000)},{reply:r})});
   assert.equal(h.sent.length,1);assert.equal(h.sent[0].c.text,'hello');assert.equal(h.sent[0].o.quoted,undefined);
   assert.equal(out.outcome,'unknown');assert.equal(out.attempts.length,1);assert.deepEqual(h.errors,[]);
 }finally{h.close()}
});


test('التتبّع يربط استلام الرسالة ببداية معالجتها دون تغيير الإرسال',async()=>{
 const h=harness();try {await emit(h,msg('444@s.whatsapp.net','trace-test'));
 const rows=listReplyTrace(h.uid).filter(x=>x.messageId==='trace-test');
 assert.ok(rows.some(x=>x.phase==='ingress'));assert.ok(rows.some(x=>x.phase==='queue-start'));assert.equal(h.sent.length,1);
 }finally{h.close()}
});

// Documents a present migration blocker, not multi-number isolation: the live
// dispatcher currently requests the same account-scoped replies on both sockets.
test('baseline: bundled dispatcher reads replies by user for both numbers',async()=>{
 const requested=[],shared=[{id:'r',isActive:true,target:'all',scope:'both',trigger:'hi',triggerType:'exact',replyType:'text',replyContent:'shared legacy reply'}];
 const getReplies=(...args)=>{requested.push(args);return shared};
 const a=harness({uid:'88001',phone:'249100000001',getReplies}),b=harness({uid:'88001',phone:'249100000002',getReplies});
 try{
  await a.dispatch(a.sock,'88001',msg('444@s.whatsapp.net','ma'));
  await b.dispatch(b.sock,'88001',msg('444@s.whatsapp.net','mb'));
  assert.equal(a.sent[0]?.c.text,'shared legacy reply');assert.equal(b.sent[0]?.c.text,'shared legacy reply');
  assert.deepEqual(requested,[['88001'],['88001']]);
 }finally{a.close();b.close()}
});


test('incoming AI binds prompt, memory and Meta fallback to the receiving socket number',async()=>{
 const numbers=[{id:'num_a',userId:'88001',number:'+249100000001',aiEnabled:true,aiPrompt:'prompt-A',status:'active'},{id:'num_b',userId:'88001',number:'+249100000002',aiEnabled:true,aiPrompt:'prompt-B',status:'active'}];
 const calls=[],a=harness({uid:'88001',phone:'249100000001',numbers,aiCalls:calls}),b=harness({uid:'88001',phone:'249100000002',numbers,aiCalls:calls});
 try{
  await a.dispatch(a.sock,'88001',msg('444@s.whatsapp.net','ma'));await b.dispatch(b.sock,'88001',msg('444@s.whatsapp.net','mb'));
  assert.deepEqual(calls.map(c=>c[1]),['prompt-A','prompt-B']);assert.notEqual(calls[0][4],calls[1][4]);
  assert.equal(calls[0][5].sock,a.sock);assert.equal(calls[1][5].sock,b.sock);
  assert.equal(a.sent[0].c.text,'AI:prompt-A');assert.equal(b.sent[0].c.text,'AI:prompt-B');
 }finally{a.close();b.close()}
});

test('unknown or LID-only incoming socket never borrows another number AI settings',async()=>{
 const calls=[],numbers=[{id:'num_a',userId:'88001',number:'+249100000001',aiEnabled:true,aiPrompt:'A',status:'active'}];
 const h=harness({uid:'88001',phone:'999999',numbers,aiCalls:calls});h.sock.user.id='249100000001@lid';
 try{await h.dispatch(h.sock,'88001',msg('444@s.whatsapp.net'));assert.equal(calls.length,0);assert.equal(h.sent[0]?.c.text,'hello')}finally{h.close()}
});

test('incoming LID socket with an explicit PN field selects its own number AI',async()=>{
 const calls=[],numbers=[{id:'num_a',userId:'88001',number:'+249100000001',aiEnabled:true,aiPrompt:'A',status:'active'},{id:'num_b',userId:'88001',number:'+249100000002',aiEnabled:true,aiPrompt:'B',status:'active'}];
 const h=harness({uid:'88001',phone:'999999',numbers,aiCalls:calls});h.sock.user={id:'9191919191@lid',pn:'249100000002:3@s.whatsapp.net'};
 try{await h.dispatch(h.sock,'88001',msg('444@s.whatsapp.net'));assert.equal(calls[0]?.[1],'B');assert.equal(calls[0]?.[5].sock,h.sock)}finally{h.close()}
});
