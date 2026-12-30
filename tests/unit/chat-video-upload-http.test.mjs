// Actual HTTP route and raw parser with simulated WhatsApp sockets, not a live WhatsApp test.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import http from 'node:http';
const dir=mkdtempSync(join(tmpdir(),'chat-video-upload-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.BOT_DATA_DIR=dir;process.env.BOT_BASE_DIR=dir;
const express=createRequire(import.meta.url)('express');const {createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');const CL=await import('../../dist/lib/chat-log.mjs');
const uid='101',phone='249100000001',group='123456789@g.us',direct='249999999999@s.whatsapp.net',sent=[];
let pause=null,started=0;const sock={user:{id:phone+'@s.whatsapp.net'},ws:{isOpen:true},groupFetchAllParticipating:async()=>({[group]:{id:group,subject:'test'}}),sendMessage:async(jid,payload)=>{started++;let length=(payload.video||payload.image)?.length;if(payload.video?.stream){length=0;for await(const chunk of payload.video.stream)length+=chunk.length}sent.push({jid,kind:payload.video?'video':payload.image?'image':'other',length,mime:payload.mimetype});if(pause)await pause;return {key:{id:'v'+sent.length,remoteJid:jid,fromMe:true}}}};
const numbers=[{id:'num_A',userId:uid,number:'+'+phone}],sessions=new Map([[uid,sock],[uid+'_+'+phone,sock]]),resolver=createWhatsAppNumberResolver({getUserNumbers:()=>numbers,sessions});
const app=express();registerWebApp(app,{chatNumberResolver:resolver});globalThis.__CHATLOG__=CL;const server=await new Promise(done=>{const s=app.listen(0,'127.0.0.1',()=>done(s))});const base='http://127.0.0.1:'+server.address().port;
const token=tokenForUser(uid),headers={'x-webapp-token':token,'content-type':'application/octet-stream','x-mime':'video/mp4'};
const path=(jid,kind='video')=>'/api/wa/chat/send-media?singleAccount=1&jid='+encodeURIComponent(jid)+'&sourceNumberId=num_A&kind='+kind;
async function send(jid,bytes,kind='video'){const response=await fetch(base+path(jid,kind),{method:'POST',headers,body:bytes});return {status:response.status,body:await response.json()}}
test.after(async()=>{delete globalThis.__CHATLOG__;server.closeAllConnections?.();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})});
test('video larger than old 16 MiB limit works for direct and group',async()=>{const data=Buffer.alloc(17*1024*1024,7);let out=await send(group,data);assert.equal(out.status,200,JSON.stringify(out.body));assert.equal(out.body.sent,true);assert.equal(sent.at(-1).length,data.length);assert.equal(sent.at(-1).kind,'video');out=await send(direct,data);assert.equal(out.status,200,JSON.stringify(out.body));assert.equal(sent.at(-1).mime,'video/mp4');});
test('non-video over 16 MiB is rejected with 413 and no send',async()=>{const count=sent.length,out=await send(group,Buffer.alloc(16*1024*1024+1),'image');assert.equal(out.status,413);assert.equal(sent.length,count);});
test('video over the old 64 MiB cap is streamed, not buffered as a single payload',async()=>{const data=Buffer.alloc(65*1024*1024+1,7),out=await send(group,data);assert.equal(out.status,200,JSON.stringify(out.body));assert.equal(sent.at(-1).length,data.length);});
test('only one upload is processed until its WhatsApp send finishes',async()=>{let release;pause=new Promise(r=>release=r);const n=sent.length;const first=send(group,Buffer.from('small video'));while(sent.length===n)await new Promise(r=>setTimeout(r,5));const second=await send(group,Buffer.from('another video'));assert.equal(second.status,429);release();assert.equal((await first).status,200);pause=null;assert.equal(sent.length,n+1)});
test('unknown number is rejected before raw body and no send',async()=>{const count=sent.length;const r=await fetch(base+path(group).replace('num_A','foreign'),{method:'POST',headers,body:Buffer.from('video')});assert.notEqual(r.status,200);assert.equal(sent.length,count)});

test('a second connected number during upload stops the send',async()=>{
 const B='249100000002',b={user:{id:B+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{throw Error('must not send')}};
 const dm=await import('../../dist/lib/dm-send.mjs');dm._resetDmSendForTest();
 for(const jid of [direct,group]){const count=sent.length,prior=started;let request;
  const response=new Promise((resolve,reject)=>{request=http.request(base+path(jid),{method:'POST',headers},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body}))});request.on('error',reject);request.write('first bytes')});
  const deadline=Date.now()+3000;while(started===prior&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));assert.ok(started>prior,'the streaming send must have started before account change');
  numbers.push({id:'num_B',userId:uid,number:'+'+B});sessions.set(uid+'_+'+B,b);request.end('last bytes');
  try{const result=await response;assert.notEqual(result.status,200);assert.equal(sent.length,count)}finally{numbers.pop();sessions.delete(uid+'_+'+B)}
 }
});
test('disconnect after upload does not release send lock prematurely',async()=>{
 let release;pause=new Promise(r=>release=r);const n=sent.length,controller=new AbortController();
 let early=null;const first=fetch(base+path(group),{method:'POST',headers,body:Buffer.from('video'),signal:controller.signal}).then(r=>{early=r;return r}).catch(e=>e);
 const deadline=Date.now()+3000;while(sent.length===n&&!early&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));if(sent.length===n){release();pause=null;throw Error('send did not start: '+(early?early.status:'timeout'))}controller.abort();await first;
 const second=await Promise.race([send(group,Buffer.from('other')),new Promise((_,reject)=>setTimeout(()=>reject(Error('concurrent request did not reject')),3000))]);assert.equal(second.status,429);assert.equal(sent.length,n+1);release();pause=null;await new Promise(r=>setTimeout(r,60));
 const third=await send(group,Buffer.from('later'));assert.equal(third.status,200);
});
