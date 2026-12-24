// Production HTTP group routes and resolver, with fake WhatsApp transports.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'group-chat-http-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.BOT_DATA_DIR=join(dir,'bot-data');process.env.BOT_BASE_DIR=dir;mkdirSync(join(dir,'bot-data'));
const uid='101',A='249100000001',B='249100000002',group='120363000000000001@g.us',old='120363000000000002@g.us';
writeFileSync(join(dir,'bot-data','forward-chats.json'),JSON.stringify({groups:[{id:group,name:'A group',ownerUid:uid,phoneNumber:A},{id:group,name:'B group',ownerUid:uid,phoneNumber:B},{id:old,name:'Old unbound',ownerUid:uid}],channels:[]}));writeFileSync(join(dir,'bot-data','forward-rules.json'),'[]');
const express=createRequire(import.meta.url)('express'),fw=await import('../../dist/forward.mjs'),CL=await import('../../dist/lib/chat-log.mjs');const {createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs'),{registerWebApp}=await import('../../dist/webapp.mjs'),{tokenForUser}=await import('../../dist/webapp-auth.mjs');
const sent=[];const make=phone=>({user:{id:phone+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(jid,payload,options)=>{sent.push({phone,jid,payload,options});return {key:{id:payload.image?'MEDIA_ID':'TEXT_'+phone,remoteJid:jid,fromMe:true}}}});const a=make(A),b=make(B);fw.registerForwardSock('+'+A,a,uid);fw.registerForwardSock('+'+B,b,uid);
const sessions=new Map([[uid,a],[uid+'_+'+A,a],[uid+'_+'+B,b]]),numbers={[uid]:[{id:'num_A',number:'+'+A},{id:'num_B',number:'+'+B}]};const resolver=createWhatsAppNumberResolver({getUserNumbers:id=>numbers[id] || [],sessions});const app=express();registerWebApp(app,{chatNumberResolver:resolver});globalThis.__CHATLOG__=CL;
const server=await new Promise(done=>{const s=app.listen(0,'127.0.0.1',()=>done(s))});const base='http://127.0.0.1:'+server.address().port;
async function post(user,path,body){const r=await fetch(base+path,{method:'POST',headers:{'x-webapp-token':tokenForUser(user),'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
async function media(id){const r=await fetch(base+'/api/wa/chat/send-media?jid='+encodeURIComponent(group)+'&sourceNumberId='+id+'&kind=image',{method:'POST',headers:{'x-webapp-token':tokenForUser(uid),'content-type':'application/octet-stream','x-mime':'image/jpeg'},body:Buffer.from('group B image')});return {status:r.status,body:await r.json()}}
test.after(async()=>{delete globalThis.__CHATLOG__;await new Promise(done=>{server.close(done);server.closeAllConnections?.()});fw.unregisterForwardSock('+'+A,uid);fw.unregisterForwardSock('+'+B,uid);rmSync(dir,{recursive:true,force:true})});
test('group HTTP text A, media B, scoped history, no fallback and no unbound legacy evidence',async()=>{
 const first=await post(uid,'/api/wa/chat/send',{jid:group,text:'hello A',sourceNumberId:'num_A'});assert.equal(first.status,200);assert.equal(sent[0].phone,A);
 const second=await media('num_B');assert.equal(second.status,200);assert.equal(sent[1].phone,B);
 assert.equal(CL.listMessages(uid,group,10,{sourceNumberId:'num_A'})[0].text,'hello A');assert.equal(CL.listMessages(uid,group,10,{sourceNumberId:'num_B'})[0].id,'MEDIA_ID');assert.equal(CL.listMessages(uid,group).length,0);
 const img=await fetch(base+'/api/wa/chat/media?jid='+encodeURIComponent(group)+'&sourceNumberId=num_B&id=MEDIA_ID',{headers:{'x-webapp-token':tokenForUser(uid)}});assert.equal(await img.text(),'group B image');
 const n=sent.length;b.ws.isOpen=false;assert.notEqual((await media('num_B')).status,200);assert.equal(sent.length,n);b.ws.isOpen=true;
 assert.notEqual((await post(uid,'/api/wa/chat/send',{jid:old,text:'legacy',sourceNumberId:'num_A'})).status,200);assert.equal(sent.length,n);
 assert.notEqual((await post(uid,'/api/wa/chat/send',{jid:group,text:'missing'})).status,200);assert.notEqual((await post('202','/api/wa/chat/send',{jid:group,text:'foreign',sourceNumberId:'num_A'})).status,200);assert.equal(sent.length,n);
});

test('group picture caches are separated and require selected number ownership',async()=>{
 const realFetch=globalThis.fetch;a.profilePictureUrl=async()=> 'https://group-pic.invalid/A';b.profilePictureUrl=async()=> 'https://group-pic.invalid/B';
 globalThis.fetch=async(url,init)=>String(url).startsWith('https://group-pic.invalid/')?new Response(String(url).endsWith('/A')?'group pic A':'group pic B',{headers:{'content-type':'image/jpeg'}}):realFetch(url,init);
 try{
  const get=async(user,id)=>{const r=await fetch(base+'/api/wa/chat/group/pic?jid='+encodeURIComponent(group)+'&sourceNumberId='+id,{headers:{'x-webapp-token':tokenForUser(user)}});return {status:r.status,text:await r.text()}};
  assert.equal((await get(uid,'num_A')).text,'group pic A');assert.equal((await get(uid,'num_B')).text,'group pic B');assert.equal((await get(uid,'num_A')).text,'group pic A');
  assert.notEqual((await get('202','num_A')).status,200);b.ws.isOpen=false;assert.notEqual((await get(uid,'num_B')).status,200);b.ws.isOpen=true;
 }finally{globalThis.fetch=realFetch;delete a.profilePictureUrl;delete b.profilePictureUrl;}
});

test('group profiles, group edits and member actions use the verified selected socket',async()=>{
 const events=[];
 for(const [sock,label] of [[a,'A'],[b,'B']]){
  sock.groupMetadata=async jid=>({id:jid,subject:'private '+label,participants:[{id:'249888888888@s.whatsapp.net',name:'member '+label,admin:'admin'}]});
  sock.updateSubject=async(jid,name)=>events.push({label,jid,name});
  sock.groupParticipantsUpdate=async(jid,ids,action)=>{events.push({label,jid,ids,action});return [{status:'200'}]};
  sock.fetchStatus=async()=>({status:'about '+label});
 }
 try {
  const profileA=await post(uid,'/api/wa/chat/group/profile',{jid:group,sourceNumberId:'num_A'}),profileB=await post(uid,'/api/wa/chat/group/profile',{jid:group,sourceNumberId:'num_B'});
  assert.equal(profileA.status,200);assert.equal(profileA.body.name,'private A');assert.equal(profileB.body.name,'private B');assert.equal(profileA.body.guard,null);assert.equal(profileA.body.guardIsolationPending,true);
  assert.equal((await post(uid,'/api/wa/chat/group/action',{jid:group,sourceNumberId:'num_B',action:'subject',subject:'new subject'})).status,200);assert.equal(events.at(-1).label,'B');
  const member='249888888888@s.whatsapp.net';const call=await post(uid,'/api/wa/chat/member/action',{jid:group,id:member,sourceNumberId:'num_A',action:'promote'});assert.equal(call.status,200);assert.equal(events.at(-1).label,'A');
  const count=events.length;b.ws.isOpen=false;assert.notEqual((await post(uid,'/api/wa/chat/group/action',{jid:group,sourceNumberId:'num_B',action:'subject',subject:'wrong'})).status,200);assert.equal(events.length,count);b.ws.isOpen=true;
  assert.notEqual((await post(uid,'/api/wa/chat/group/action',{jid:group,sourceNumberId:'num_A',action:'guard',patch:{enabled:true}})).status,200);assert.equal(events.length,count);
  assert.notEqual((await post(uid,'/api/wa/chat/group/profile',{jid:old,sourceNumberId:'num_A'})).status,200);
 } finally{for(const sock of [a,b]){delete sock.groupMetadata;delete sock.updateSubject;delete sock.groupParticipantsUpdate;delete sock.fetchStatus;}}
});
