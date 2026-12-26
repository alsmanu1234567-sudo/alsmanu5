// Actual Express HTTP + production routes, resolver, chat log and dm sender.
// WhatsApp transports are simulated; this is not a live WhatsApp test.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {mkdtempSync,rmSync} from 'node:fs';import {EventEmitter} from 'node:events';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'chat-number-http-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.BOT_DATA_DIR=dir;process.env.BOT_BASE_DIR=dir;
const express=createRequire(import.meta.url)('express');const {createWhatsAppNumberResolver,createIngressNumberSelector}=await import('../../services/whatsapp-number-context.mjs');
const CL=await import('../../dist/lib/chat-log.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const uid='101',jid='249999999999@s.whatsapp.net',A='249100000001',B='249100000002',sent=[];
const numbers={'101':[{id:'num_A',userId:uid,number:'+'+A},{id:'num_B',userId:uid,number:'+'+B}],'202':[{id:'num_C',userId:'202',number:'+249100000003'}]};
const sock=number=>({ev:new EventEmitter(),user:{id:number+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(to,payload,options)=>{sent.push({number,to,payload,options});return {key:{id:payload.image ? 'SHARED_MEDIA' : 'OUT_'+number+'_'+sent.length,remoteJid:to,fromMe:true}}}}),a=sock(A),b=sock(B);
const sessions=new Map([['101',a],['101_+'+A,a],['101_+'+B,b]]),resolver=createWhatsAppNumberResolver({getUserNumbers:u=>numbers[u]||[],sessions});
const app=express();registerWebApp(app,{chatNumberResolver:resolver});globalThis.__CHATLOG__=CL;
const interact=await import('../../dist/lib/chat-interact.mjs'),{attachChatIngress}=await import('../../dist/lib/chat-ingress.mjs');
const selectIngress=createIngressNumberSelector({getUserNumbers:u=>numbers[u]||[],sessions});
for(const socket of [a,b])attachChatIngress({on:socket.ev.on.bind(socket.ev),uid,sock:socket,getSourceNumberId:selectIngress,log:CL,interact,isExcluded:()=>false});
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
const tokens={'101':tokenForUser('101'),'202':tokenForUser('202')};
async function req(user,route,{method='GET',body}={}){const response=await fetch(base+route,{method,headers:{'x-webapp-token':tokens[user],...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,body:await response.json()}}
const query=(id)=>'?jid='+encodeURIComponent(jid)+'&sourceNumberId='+encodeURIComponent(id);
const incoming=text=>({key:{id:'SAME_ID',remoteJid:jid,fromMe:false},message:{conversation:text},messageTimestamp:Math.floor(Date.now()/1000)});
test.after(async()=>{delete globalThis.__CHATLOG__;await new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.()});rmSync(dir,{recursive:true,force:true})});

test('two number ids on one Telegram account read and receive only their own log events',async()=>{
 CL._resetChatLog();await req(uid,'/api/wa/chat/messages'+query('num_A'));
 CL.recordMessage(uid,jid,incoming('legacy unassigned'));
 a.ev.emit('messages.upsert',{messages:[incoming('incoming A')]});b.ev.emit('messages.upsert',{messages:[incoming('incoming B')]});
 const ra=await req(uid,'/api/wa/chat/messages'+query('num_A')),rb=await req(uid,'/api/wa/chat/messages'+query('num_B'));
 assert.deepEqual(ra.body.messages.map(x=>x.text),['incoming A']);assert.deepEqual(rb.body.messages.map(x=>x.text),['incoming B']);assert.equal(CL.listMessages(uid,jid)[0].text,'legacy unassigned');
 assert.equal(ra.body.group.number,'249999999999');assert.equal(ra.body.group.phoneNumber,null);assert.equal(ra.body.sourceNumberId,'num_A');
 const wa=await req(uid,'/api/wa/chat/wait'+query('num_A')+'&since=0'),wb=await req(uid,'/api/wa/chat/wait'+query('num_B')+'&since=0');
 assert.deepEqual(wa.body.events.map(x=>x.message?.text),['incoming A']);assert.deepEqual(wb.body.events.map(x=>x.message?.text),['incoming B']);
 const other=await req('202','/api/wa/chat/messages'+query('num_A'));assert.notEqual(other.status,200);
 const none=await req(uid,'/api/wa/chat/messages?jid='+encodeURIComponent(jid));assert.notEqual(none.status,200);
});

test('HTTP text sends from selected owned source only; offline and unknown do not fall back',async()=>{
 const send=(id,text)=>req(uid,'/api/wa/chat/send',{method:'POST',body:{jid,text,sourceNumberId:id}});
 assert.equal((await send('num_A','sent from A')).status,200);assert.equal((await send('num_B','sent from B')).status,200);assert.deepEqual(sent.map(x=>x.number),[A,B]);
 const ra=await req(uid,'/api/wa/chat/messages'+query('num_A')),rb=await req(uid,'/api/wa/chat/messages'+query('num_B'));
 assert.ok(ra.body.messages.some(x=>x.text==='sent from A'));assert.ok(!ra.body.messages.some(x=>x.text==='sent from B'));
 assert.ok(rb.body.messages.some(x=>x.text==='sent from B'));assert.ok(!rb.body.messages.some(x=>x.text==='sent from A'));
 b.ws.isOpen=false;let fail=await send('num_B','offline');assert.notEqual(fail.status,200);assert.deepEqual(sent.map(x=>x.number),[A,B]);
 fail=await send('num_C','foreign');assert.notEqual(fail.status,200);fail=await send(undefined,'missing');assert.notEqual(fail.status,200);assert.deepEqual(sent.map(x=>x.number),[A,B]);b.ws.isOpen=true;
});

test('options and typing are partitioned; legacy options are not assigned',async()=>{
 const options=await import('../../dist/lib/chat-options.mjs');const typing=await import('../../dist/lib/typing.mjs');
 options.patchOptions(uid,jid,{incoming:{enabled:true,lang:'fr'}});
 const edit=await req(uid,'/api/wa/chat/options',{method:'POST',body:{jid,sourceNumberId:'num_A',incoming:{enabled:true,lang:'ar'}}});assert.equal(edit.body.options.incoming.lang,'ar');
 const oa=await req(uid,'/api/wa/chat/options'+query('num_A')),ob=await req(uid,'/api/wa/chat/options'+query('num_B'));
 assert.equal(oa.body.options.incoming.lang,'ar');assert.equal(ob.body.options.incoming.enabled,false);assert.equal(options.getOptions(uid,jid).incoming.lang,'fr');
 typing.notePresence({uid,jid,participant:'someone',state:'composing',sourceNumberId:'num_A'});
 const ta=await req(uid,'/api/wa/chat/typing'+query('num_A')),tb=await req(uid,'/api/wa/chat/typing'+query('num_B'));
 assert.equal(ta.body.typing.length,1);assert.equal(tb.body.typing.length,0);
});

test('HTTP direct media uses B only, and a disconnected B cannot fall back',async()=>{
 const dm=await import('../../dist/lib/dm-send.mjs');dm._resetDmSendForTest();
 const sendMedia=async()=>{const response=await fetch(base+'/api/wa/chat/send-media'+query('num_B')+'&kind=image',{method:'POST',headers:{'x-webapp-token':tokens[uid],'content-type':'application/octet-stream','x-mime':'image/jpeg'},body:Buffer.from('mock image')});return {status:response.status,body:await response.json()}};
 const previous=sent.length,ok=await sendMedia();assert.equal(ok.status,200);assert.equal(sent[previous].number,B);assert.equal(sent[previous].payload.image.toString(),'mock image');
 const rb=await req(uid,'/api/wa/chat/messages'+query('num_B'));assert.ok(rb.body.messages.some(x=>x.id===ok.body.id && x.type==='image'));
 dm._resetDmSendForTest();b.ws.isOpen=false;assert.notEqual((await sendMedia()).status,200);assert.equal(sent.length,previous+1);b.ws.isOpen=true;
});

test('contact names, hidden flags and manual contacts belong to one source; LIDs are not phone numbers',async()=>{
 const contacts=await import('../../dist/lib/contacts.mjs');
 contacts.setName(uid,jid,'old name');
 const name=(id,value)=>req(uid,'/api/wa/chats/name',{method:'POST',body:{jid,name:value,sourceNumberId:id}});
 assert.equal((await name('num_A','A name')).status,200);assert.equal((await name('num_B','B name')).status,200);
 const list=id=>req(uid,'/api/wa/chats?sourceNumberId='+id);
 let la=await list('num_A'),lb=await list('num_B');
 assert.equal(la.body.chats.find(x=>x.jid===jid).name,'A name');assert.equal(lb.body.chats.find(x=>x.jid===jid).name,'B name');
 assert.equal(contacts.getContact(uid,jid).name,'old name');
 assert.equal((await req(uid,'/api/wa/chats/hide',{method:'POST',body:{jid,sourceNumberId:'num_A'}})).status,200);
 la=await list('num_A');lb=await list('num_B');assert.ok(!la.body.chats.some(x=>x.jid===jid));assert.ok(lb.body.chats.some(x=>x.jid===jid));
 const lid='123456789012345@lid';CL.recordMessage(uid,lid,{key:{id:'LID',remoteJid:lid},message:{conversation:'LID incoming'}},{sock:a,sourceNumberId:'num_A'});
 la=await list('num_A');assert.equal(la.body.chats.find(x=>x.jid===lid).number,null);
 assert.notEqual((await req('202','/api/wa/chats?sourceNumberId=num_A')).status,200);
 assert.notEqual((await req(uid,'/api/wa/chats')).status,200);
 const added=await req(uid,'/api/wa/chats/add',{method:'POST',body:{phone:'249123456789',name:'new B',sourceNumberId:'num_B'}});
 assert.equal(added.status,200);la=await list('num_A');lb=await list('num_B');assert.ok(!la.body.chats.some(x=>x.jid===added.body.chat.jid));assert.ok(lb.body.chats.some(x=>x.jid===added.body.chat.jid));
});

test('HTTP reactions and local edits touch only selected number, even with same message id',async()=>{
 const interact=(route,id,rest)=>req(uid,route,{method:'POST',body:{jid,id:'SAME_ID',sourceNumberId:id,...rest}});
 const before=sent.length;let r=await interact('/api/wa/chat/react','num_A',{emoji:'👍'});assert.equal(r.status,200);assert.equal(sent[before].number,A);
 let ra=await req(uid,'/api/wa/chat/messages'+query('num_A')),rb=await req(uid,'/api/wa/chat/messages'+query('num_B'));
 assert.equal(ra.body.messages.find(x=>x.id==='SAME_ID').reactions[0].emoji,'👍');assert.equal(rb.body.messages.find(x=>x.id==='SAME_ID').reactions?.length || 0,0);
 r=await interact('/api/wa/chat/edit','num_A',{text:'A edited'});assert.equal(r.status,200);
 ra=await req(uid,'/api/wa/chat/messages'+query('num_A'));rb=await req(uid,'/api/wa/chat/messages'+query('num_B'));
 assert.equal(ra.body.messages.find(x=>x.id==='SAME_ID').text,'A edited');assert.equal(rb.body.messages.find(x=>x.id==='SAME_ID').text,'incoming B');
 b.ws.isOpen=false;const count=sent.length;r=await interact('/api/wa/chat/react','num_B',{emoji:'💚'});assert.notEqual(r.status,200);assert.equal(sent.length,count);b.ws.isOpen=true;
 r=await req('202','/api/wa/chat/edit',{method:'POST',body:{jid,id:'SAME_ID',text:'bad',sourceNumberId:'num_A'}});assert.notEqual(r.status,200);
});

test('same media message id does not merge cached bytes across number scopes',async()=>{
 const dm=await import('../../dist/lib/dm-send.mjs');dm._resetDmSendForTest();
 const upload=async(id,bytes)=>{const response=await fetch(base+'/api/wa/chat/send-media'+query(id)+'&kind=image',{method:'POST',headers:{'x-webapp-token':tokens[uid],'content-type':'application/octet-stream','x-mime':'image/jpeg'},body:Buffer.from(bytes)});return {status:response.status,body:await response.json()}};
 assert.equal((await upload('num_A','bytes for A')).status,200);assert.equal((await upload('num_B','bytes for B')).status,200);
 async function get(user,id){const r=await fetch(base+'/api/wa/chat/media'+query(id)+'&id=SHARED_MEDIA',{headers:{'x-webapp-token':tokens[user]}});return {status:r.status,text:await r.text()}}
 const aResult=await get(uid,'num_A'),bResult=await get(uid,'num_B');assert.equal(aResult.text,'bytes for A');assert.equal(bResult.text,'bytes for B');
 assert.notEqual((await get('202','num_A')).status,200);assert.notEqual((await get(uid,'missing')).status,200);
});

test('HTTP picture caches and profile picture endpoints use the requested socket',async()=>{
 const actualFetch=globalThis.fetch;a.profilePictureUrl=async()=> 'https://picture.invalid/A';b.profilePictureUrl=async()=> 'https://picture.invalid/B';
 globalThis.fetch=async (url,options)=>String(url).startsWith('https://picture.invalid/')
  ? new Response(String(url).endsWith('/A')?'picture bytes A':'picture bytes B',{headers:{'content-type':'image/jpeg'}})
  : actualFetch(url,options);
 try{
  const get=async(user,id,path='/api/wa/chats/pic')=>{const r=await fetch(base+path+query(id),{headers:{'x-webapp-token':tokens[user]}});return {status:r.status,text:await r.text()}};
  assert.equal((await get(uid,'num_A')).text,'picture bytes A');assert.equal((await get(uid,'num_B')).text,'picture bytes B');
  assert.equal((await get(uid,'num_B','/api/wa/chat/profile/pic')).text,'picture bytes B');
  assert.equal((await get(uid,'num_A')).text,'picture bytes A');assert.notEqual((await get('202','num_A')).status,200);
  b.ws.isOpen=false;assert.notEqual((await get(uid,'num_B')).status,200);b.ws.isOpen=true;
 } finally{globalThis.fetch=actualFetch;delete a.profilePictureUrl;delete b.profilePictureUrl;}
});

test('spam respects selected source and fails without connected identity',async()=>{
 const n=sent.length,spam=(id)=>req(uid,'/api/wa/chat/spam',{method:'POST',body:{jid,text:'hello',count:1,sourceNumberId:id}});
 assert.equal((await spam('num_B')).status,200);assert.equal(sent[n].number,B);b.ws.isOpen=false;assert.notEqual((await spam('num_B')).status,200);assert.equal(sent.length,n+1);b.ws.isOpen=true;
 assert.notEqual((await spam(undefined)).status,200);assert.equal(sent.length,n+1);
});

test('a quote must exist in the selected number scope',async()=>{
 const dm=await import('../../dist/lib/dm-send.mjs');dm._resetDmSendForTest();
 CL.recordMessage(uid,jid,{key:{id:'ONLY_A_QUOTE',remoteJid:jid},message:{conversation:'quote A'},messageTimestamp:Math.floor(Date.now()/1000)},{sourceNumberId:'num_A',sock:a});
 const send=(number)=>req(uid,'/api/wa/chat/send',{method:'POST',body:{jid,sourceNumberId:number,text:'quoted reply',replyTo:'ONLY_A_QUOTE'}});
 const n=sent.length;assert.notEqual((await send('num_B')).status,200);assert.equal(sent.length,n);
 assert.equal((await send('num_A')).status,200);assert.equal(sent[n].number,A);assert.equal(sent[n].options.quoted.message.conversation,'quote A');
});

test('diagnostics do not disclose other account or other number content',async()=>{
 const debugA=await req(uid,'/api/wa/chat/debug'+query('num_A')),debugB=await req(uid,'/api/wa/chat/debug'+query('num_B'));
 assert.equal(debugA.status,200);assert.equal(debugB.status,200);assert.equal(debugA.body.sourceNumberId,'num_A');assert.equal(debugB.body.sourceNumberId,'num_B');assert.equal(debugA.body.uids,undefined);
 const diag=await req(uid,'/api/wa/chat/diag'+query('num_B'));assert.equal(diag.status,200);assert.equal(diag.body.lastMessages.some(x=>x.text==='A edited'),false);
 assert.notEqual((await req('202','/api/wa/chat/debug'+query('num_A'))).status,200);
 assert.notEqual((await req(uid,'/api/wa/chat/selftest')).status,200);
});

test('number listing returns only the authenticated owner records',async()=>{
 const aList=await req('101','/api/wa/chat/numbers'),bList=await req('202','/api/wa/chat/numbers');
 assert.deepEqual(aList.body.numbers.map(x=>x.id),['num_A','num_B']);assert.deepEqual(bList.body.numbers.map(x=>x.id),['num_C']);
});

test('empty reaction removes the existing reaction without crossing scopes',async()=>{
 const react=(id,emoji)=>req(uid,'/api/wa/chat/react',{method:'POST',body:{jid,id:'SAME_ID',sourceNumberId:id,emoji}});
 assert.equal((await react('num_B','💚')).status,200);assert.equal((await react('num_B','')).status,200);
 const mb=await req(uid,'/api/wa/chat/messages'+query('num_B'));assert.equal(mb.body.messages.find(x=>x.id==='SAME_ID').reactions?.length || 0,0);
 assert.notEqual((await req(uid,'/api/wa/chat/react',{method:'POST',body:{jid,id:'SAME_ID',sourceNumberId:'num_B'}})).status,200);
});

test('production socket ingress refuses unknown identities and isolates incoming reaction events',async()=>{
 const jid2='249777777777@s.whatsapp.net',message=id=>({key:{id,remoteJid:jid2},message:{conversation:'private source'},messageTimestamp:Math.floor(Date.now()/1000)});
 a.ev.emit('messages.upsert',{messages:[message('TARGET')]});b.ev.emit('messages.upsert',{messages:[message('TARGET')]});
 const reaction={key:{id:'REACTION',remoteJid:jid2},message:{reactionMessage:{key:{id:'TARGET',remoteJid:jid2},text:'💚'}}};
 a.ev.emit('messages.upsert',{messages:[reaction]});
 assert.equal(CL.getMessage(uid,jid2,'TARGET',{sourceNumberId:'num_A'}).reactions[0].emoji,'💚');
 assert.equal(CL.getMessage(uid,jid2,'TARGET',{sourceNumberId:'num_B'}).reactions?.length || 0,0);
 const legacyBefore=CL.listMessages(uid,jid2).length;b.ws.isOpen=false;b.ev.emit('messages.upsert',{messages:[message('OFFLINE')]});
 assert.equal(CL.getMessage(uid,jid2,'OFFLINE',{sourceNumberId:'num_B'}),null);assert.equal(CL.listMessages(uid,jid2).length,legacyBefore);b.ws.isOpen=true;
});

test('a confirmed LID and an empty phone card collapse without mixing numbers or dropping chat history',async()=>{
 const lid='777888999000@lid',pn='249188877766',numberJid=pn+'@s.whatsapp.net';
 a.signalRepository={lidMapping:{getPNsForLIDs:async ids=>ids.includes(lid)?[{lid,pn:numberJid}]:[]}};
 try{
  CL.recordMessage(uid,lid,{key:{id:'LID_HISTORY',remoteJid:lid},message:{conversation:'real message'},messageTimestamp:Math.floor(Date.now()/1000)},{sock:a,sourceNumberId:'num_A'});
  const added=await req(uid,'/api/wa/chats/add',{method:'POST',body:{phone:pn,name:'شخص معروف',sourceNumberId:'num_A'}});assert.equal(added.status,200);
  const result=await req(uid,'/api/wa/chats?sourceNumberId=num_A'),cards=result.body.chats.filter(c=>c.number===pn);assert.equal(cards.length,1);assert.equal(cards[0].jid,lid);assert.equal(cards[0].name,'شخص معروف');assert.equal(cards[0].preview,'real message');
  const history=await req(uid,'/api/wa/chat/messages?jid='+encodeURIComponent(cards[0].jid)+'&sourceNumberId=num_A');assert.ok(history.body.messages.some(m=>m.id==='LID_HISTORY'));
  const other=await req(uid,'/api/wa/chats?sourceNumberId=num_B');assert.equal(other.body.chats.some(c=>c.number===pn),false);
  CL.recordMessage(uid,numberJid,{key:{id:'PN_HISTORY',remoteJid:numberJid},message:{conversation:'second real history'},messageTimestamp:Math.floor(Date.now()/1000)},{sock:a,sourceNumberId:'num_A'});
  const both=await req(uid,'/api/wa/chats?sourceNumberId=num_A');assert.equal(both.body.chats.filter(c=>c.number===pn).length,2,'keep both non-empty histories available');
 }finally{delete a.signalRepository}
});
