import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPrivatePushNotifications} from '../../services/private-push-notifications.mjs';

const endpoint='https://fcm.googleapis.com/fcm/send/test-device';
const sub={endpoint,keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}};
const hash='a'.repeat(64);
const entry={id:'msg1',fromMe:false,name:'أحمد',text:'أهلاً بك',type:'text',ts:1700000000000,silent:false};

test('private push is scoped, opt-in, persisted, revocable and filters historical or non-message events',async()=>{
 const root=mkdtempSync(join(tmpdir(),'push-store-')),sent=[];let valid=true,fail410=false;
 const adapter={generateVAPIDKeys:()=>({publicKey:'A'.repeat(87),privateKey:'B'.repeat(43)}),sendNotification:async(subscription,payload,options)=>{if(fail410){const e=Error('expired');e.statusCode=410;throw e}sent.push({subscription,payload:JSON.parse(payload),options})}};
 const resolver={resolve(uid,id){if(uid!=='101'||id!=='n1')throw Error('not owned');return {numberId:id}}};
 const make=()=>createPrivatePushNotifications({root,numberResolver:resolver,tokenHashValid:(h,uid)=>valid&&h===hash&&uid==='101',pushAdapter:adapter,now:()=>1700000000000});
 try{
  let svc=make();assert.equal(await svc.publicKey(),'A'.repeat(87));await svc.subscribe('101',hash,sub);assert.equal(svc.subscribed('101',hash,endpoint),true);assert.equal(svc.subscribed('102',hash,endpoint),false);
  assert.equal(readFileSync(join(root,'devices.json'),'utf8').includes('أهلاً'),false);assert.equal(readFileSync(join(root,'devices.json'),'utf8').includes('bearer'),false);
  svc=make();assert.equal(svc.subscribed('101',hash,endpoint),true);
  const push=(patch={},base={})=>svc.handleEntry({uid:'101',sourceNumberId:'n1',jid:'123@s.whatsapp.net',entry:{...entry,...patch},...base});
  await push();assert.equal(sent.length,1);assert.equal(sent[0].payload.title,'أحمد');assert.equal(sent[0].payload.body,'أهلاً بك');assert.equal(sent[0].options.TTL,120);
  await push();assert.equal(sent.length,1,'duplicate suppressed');
  for(const [p,b] of [[{id:'m2',fromMe:true},{}],[{id:'m3',updated:true},{}],[{id:'m4',silent:true},{}],[{id:'m5',viewOnce:true},{}],[{id:'m6',ts:1699999000000},{}],[{id:'m7'},{jid:'5@g.us'}],[{id:'m8'},{uid:'102'}],[{id:'m9'},{sourceNumberId:'other'}]])await push(p,b);
  assert.equal(sent.length,1,'groups, other owners, outgoing, edits, silent, view-once and old entries do not notify');
  valid=false;await push({id:'m10'});assert.equal(sent.length,1,'revoked session cannot keep receiving');valid=true;
  await assert.rejects(svc.subscribe('101',hash,{...sub,endpoint:'https://127.0.0.1/internal'}));
  await assert.rejects(svc.subscribe('102',hash,sub));
  await svc.sendTest('101',hash,endpoint);assert.equal(sent.length,2);assert.match(sent[1].payload.body,/شغالة/);
  fail410=true;await push({id:'m11'});assert.equal(svc.subscribed('101',hash,endpoint),false,'expired endpoints removed');
  fail410=false;await svc.subscribe('101',hash,sub);svc.unsubscribe('101',endpoint);await push({id:'m12'});assert.equal(sent.length,2);assert.equal(svc.subscribed('101',hash,endpoint),false);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('real chat-log incoming events deliver sender and media without re-notifying edits or stubs',async()=>{
 const {chatEvents,recordMessage}=await import('../../dist/lib/chat-log.mjs');
 const root=mkdtempSync(join(tmpdir(),'push-real-event-')),sent=[];
 const adapter={generateVAPIDKeys:()=>({publicKey:'A'.repeat(87),privateKey:'B'.repeat(43)}),sendNotification:async(_s,p)=>sent.push(JSON.parse(p))};
 const svc=createPrivatePushNotifications({root,numberResolver:{resolve(){return {numberId:'n1'}}},tokenHashValid:()=>true,pushAdapter:adapter});
 const promises=[],listener=event=>promises.push(svc.handleEntry(event));chatEvents.on('entry',listener);
 try {
  await svc.subscribe('101',hash,sub);
  const push=(id,message,pushName='أحمد')=>recordMessage('101','123@s.whatsapp.net',{key:{id,remoteJid:'123@s.whatsapp.net',fromMe:false},messageTimestamp:Math.floor(Date.now()/1000),pushName,message},{sourceNumberId:'n1'});
  assert.equal(push('live1',{conversation:'رسالة حقيقية'}),true);await Promise.all(promises.splice(0));assert.equal(sent.at(-1).title,'أحمد');assert.equal(sent.at(-1).body,'رسالة حقيقية');
  push('live2',{imageMessage:{mimetype:'image/jpeg',url:'https://example.invalid/a'}});await Promise.all(promises.splice(0));assert.equal(sent.at(-1).body,'صورة');
  push('stub',{});await Promise.all(promises.splice(0));assert.equal(sent.length,2);
  push('stub',{conversation:'وصل محتوى مؤجل'});await Promise.all(promises.splice(0));assert.equal(sent.length,3);assert.equal(sent.at(-1).body,'وصل محتوى مؤجل');
 } finally {chatEvents.off('entry',listener);rmSync(root,{recursive:true,force:true})}
});
