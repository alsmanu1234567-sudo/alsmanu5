// End-to-end HTTP route through the installed Baileys media preparer.
// The WhatsApp upload and socket delivery are stubbed; no real message is sent.
import http from 'node:http';import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtempSync,rmSync,readdirSync,mkdirSync,statSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {prepareWAMessageMedia} from '../../node_modules/@whiskeysockets/baileys/lib/Utils/messages.js';
const root=mkdtempSync(join(tmpdir(),'chat-video-baileys-')),temp=join(root,'temp');mkdirSync(temp);const previous=process.env.TMPDIR;process.env.TMPDIR=temp;process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;process.env.BOT_BASE_DIR=root;
const express=createRequire(import.meta.url)('express'),{createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs'),{registerWebApp}=await import('../../dist/webapp.mjs'),{tokenForUser}=await import('../../dist/webapp-auth.mjs'),CL=await import('../../dist/lib/chat-log.mjs'),cache=await import('../../dist/lib/chat-media-scope.mjs');
const uid='101',phone='249100000001',group='123456789@g.us',direct='249999999999@s.whatsapp.net',logger={debug(){},warn(){},info(){},error(){},trace(){},child(){return this}};let fail=false,uploads=0,seq=0;
const socket={user:{id:phone+'@s.whatsapp.net'},ws:{isOpen:true},groupFetchAllParticipating:async()=>({[group]:{id:group,subject:'test'}}),sendMessage:async(jid,payload)=>{
 const message=await prepareWAMessageMedia(payload,{logger,upload:async path=>{uploads++;assert.ok(path.startsWith(temp+'/'));assert.ok(statSync(path).size>0);if(fail)throw Error('mock upload failed');return {mediaUrl:'https://example.test/media',directPath:'/test'}}});
 return {key:{id:'video-'+(++seq),remoteJid:jid,fromMe:true},message};
}};
const sessions=new Map([[uid,socket],[uid+'_+'+phone,socket]]),resolver=createWhatsAppNumberResolver({getUserNumbers:()=>[{id:'num_A',userId:uid,number:'+'+phone}],sessions});
const app=express();registerWebApp(app,{chatNumberResolver:resolver});globalThis.__CHATLOG__=CL;const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});const base='http://127.0.0.1:'+server.address().port;
const send=async jid=>{const r=await fetch(base+'/api/wa/chat/send-media?singleAccount=1&jid='+encodeURIComponent(jid)+'&sourceNumberId=num_A&kind=video',{method:'POST',headers:{'x-webapp-token':tokenForUser(uid),'content-type':'application/octet-stream','x-mime':'video/mp4'},body:Buffer.alloc(1024,1)});return {status:r.status,body:await r.json()}};
test.after(async()=>{delete globalThis.__CHATLOG__;server.closeAllConnections?.();await new Promise(r=>server.close(r));if(previous===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=previous;rmSync(root,{recursive:true,force:true})});
test('direct and group video stream through Baileys and leave no file or video byte cache after completion',async()=>{for(const jid of [direct,group]){const r=await send(jid);assert.equal(r.status,200,JSON.stringify(r.body));assert.ok(r.body.id);assert.deepEqual(readdirSync(temp),[]);assert.equal(cache.getChatMedia(uid,'num_A',jid,r.body.id),null);assert.ok(CL.getMessage(uid,jid,r.body.id,{sourceNumberId:'num_A'})?.raw?.message?.videoMessage)}assert.equal(uploads,2)});
test('failed WhatsApp upload removes temporary files and reports failure',async()=>{fail=true;const r=await send(group);assert.notEqual(r.status,200);assert.match(r.body.error,/mock upload failed/);assert.deepEqual(readdirSync(temp),[]);assert.equal(uploads,3)});

test('aborted video upload cleans temporary files and does not reach the upload stub',async()=>{
 fail=false;const count=uploads,path='/api/wa/chat/send-media?singleAccount=1&jid='+encodeURIComponent(group)+'&sourceNumberId=num_A&kind=video';
 const req=http.request(base+path,{method:'POST',headers:{'x-webapp-token':tokenForUser(uid),'content-type':'application/octet-stream','x-mime':'video/mp4'}});req.on('error',()=>{});req.write(Buffer.alloc(32768,2));
 let until=Date.now()+3000;while(readdirSync(temp).length===0&&Date.now()<until)await new Promise(r=>setTimeout(r,10));assert.ok(readdirSync(temp).length>0,'library must be processing the stream');req.destroy();
 until=Date.now()+3000;while(readdirSync(temp).length>0&&Date.now()<until)await new Promise(r=>setTimeout(r,10));assert.deepEqual(readdirSync(temp),[]);assert.equal(uploads,count);
});
