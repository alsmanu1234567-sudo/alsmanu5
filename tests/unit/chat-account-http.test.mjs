// Real HTTP through Express and the production registered WebApp routes.
// Transport sockets/WhatsApp itself are not involved in this account test.
import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'chat-account-http-'));
process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.BOT_DATA_DIR=dir;process.env.BOT_BASE_DIR=dir;
const express=createRequire(import.meta.url)('express');
const {createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs');const CL=await import('../../dist/lib/chat-log.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const uidA='10101',uidB='20202',jid='249900000009@s.whatsapp.net';
const numbers={10101:[{id:'num_A',number:'+249100000001'}],20202:[{id:'num_B',number:'+249100000002'}]};const resolver=createWhatsAppNumberResolver({getUserNumbers:uid=>numbers[uid]||[],sessions:new Map()});const app=express();registerWebApp(app,{chatNumberResolver:resolver});const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
const base='http://127.0.0.1:'+server.address().port,tokens={[uidA]:tokenForUser(uidA),[uidB]:tokenForUser(uidB)};
const get=async(uid,route)=>{const response=await fetch(base+route,{headers:{'x-webapp-token':tokens[uid]}});return {status:response.status,body:await response.json()}};
const msg=(id,text)=>({key:{id,remoteJid:jid,fromMe:false},message:{conversation:text},messageTimestamp:Math.floor(Date.now()/1000)});
test.after(async()=>{delete globalThis.__CHATLOG__;delete globalThis.__UID_CANON__;await new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.()});rmSync(dir,{recursive:true,force:true})});

test('real HTTP log, catch-up and live wait cannot cross Telegram account ids',async()=>{
 globalThis.__CHATLOG__=CL;globalThis.__UID_CANON__=()=>uidA;CL._resetChatLog();
 const qa='?jid='+encodeURIComponent(jid)+'&sourceNumberId=num_A',qb='?jid='+encodeURIComponent(jid)+'&sourceNumberId=num_B';await get(uidA,'/api/wa/chat/messages'+qa); // attaches production event listeners
 CL.recordMessage(uidA,jid,msg('A1','private A'),{sourceNumberId:'num_A'});CL.recordMessage(uidB,jid,msg('B1','private B'),{sourceNumberId:'num_B'});
 const a=await get(uidA,'/api/wa/chat/messages'+qa),b=await get(uidB,'/api/wa/chat/messages'+qb);
 assert.equal(a.status,200);assert.equal(b.status,200);assert.deepEqual(a.body.messages.map(x=>x.text),['private A']);assert.deepEqual(b.body.messages.map(x=>x.text),['private B']);
 const aEvents=await get(uidA,'/api/wa/chat/wait'+qa+'&since=0&timeout=2000');
 const bEvents=await get(uidB,'/api/wa/chat/wait'+qb+'&since=0&timeout=2000');
 assert.deepEqual(aEvents.body.events.map(x=>x.message?.text),['private A']);assert.deepEqual(bEvents.body.events.map(x=>x.message?.text),['private B']);
 const unauth=await fetch(base+'/api/wa/chat/messages'+qa);assert.equal(unauth.status,401);
});
