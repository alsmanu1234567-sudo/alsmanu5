// Real HTTP routes with isolated storage and fake WhatsApp sockets.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'chat-live-group-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.BOT_DATA_DIR=join(dir,'bot-data');process.env.BOT_BASE_DIR=dir;mkdirSync(join(dir,'bot-data'));
const uid='101',A='249100000001',B='249100000002',group='120363000000000001@g.us',other='120363000000000002@g.us';
const chatsFile=join(dir,'bot-data','forward-chats.json');writeFileSync(chatsFile,JSON.stringify({groups:[],channels:[]}));writeFileSync(join(dir,'bot-data','forward-rules.json'),'[]');
const express=createRequire(import.meta.url)('express'),fw=await import('../../dist/forward.mjs'),CL=await import('../../dist/lib/chat-log.mjs'),events=await import('../../services/group-membership-events.mjs');
const {createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs'),{registerWebApp}=await import('../../dist/webapp.mjs'),{tokenForUser}=await import('../../dist/webapp-auth.mjs');
const sent=[];const make=phone=>({user:{id:phone+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(jid,payload)=>{if(payload.video?.stream)for await(const _chunk of payload.video.stream){}sent.push({phone,jid,payload});return {key:{id:'out'+sent.length,remoteJid:jid,fromMe:true}}}});
const a=make(A),b=make(B);b.ws={readyState:3};a.groupFetchAllParticipating=async()=>({[group]:{id:group,subject:'مجموعة حقيقية'}});fw.registerForwardSock('+'+A,a,uid);fw.registerForwardSock('+'+B,b,uid);
const sessions=new Map([[uid,a],[uid+'_+'+A,a],[uid+'_+'+B,b]]),resolver=createWhatsAppNumberResolver({getUserNumbers:()=>[{id:'num_A',number:'+'+A},{id:'num_B',number:'+'+B}],sessions});
const app=express();registerWebApp(app,{chatNumberResolver:resolver});globalThis.__CHATLOG__=CL;const server=await new Promise(done=>{const s=app.listen(0,'127.0.0.1',()=>done(s))});const base='http://127.0.0.1:'+server.address().port;
const headers={'x-webapp-token':tokenForUser(uid)};
async function post(jid=group){const r=await fetch(base+'/api/wa/chat/send?singleAccount=1',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({jid,text:'مرحبا',sourceNumberId:'num_A'})});return {status:r.status,body:await r.json()}}
async function media(jid=group,kind="image"){const r=await fetch(base+'/api/wa/chat/send-media?singleAccount=1&jid='+encodeURIComponent(jid)+'&sourceNumberId=num_A&kind='+kind,{method:'POST',headers:{...headers,'content-type':'application/octet-stream','x-mime':({image:'image/jpeg',video:'video/mp4',voice:'audio/ogg',ptt:'audio/ogg',document:'application/pdf'})[kind]},body:Buffer.from('image')});return {status:r.status,body:await r.json()}}
test.after(async()=>{delete globalThis.__CHATLOG__;events.resetGroupMembershipForTest();await new Promise(done=>{server.close(done);server.closeAllConnections?.()});fw.unregisterForwardSock('+'+A,uid);fw.unregisterForwardSock('+'+B,uid);rmSync(dir,{recursive:true,force:true})});
test('send text and media to live group absent from forwarding storage without modifying saved groups',async()=>{
 const before=readFileSync(chatsFile,'utf8');let r=await post();assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.sent,true);assert.equal(sent.length,1);assert.equal(sent[0].jid,group);assert.equal(sent[0].phone,A);
 r=await media();assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(sent.length,2);assert.equal(sent[1].phone,A);for(const kind of ['video','voice','ptt','document']){r=await media(group,kind);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(sent.at(-1).phone,A)}assert.equal(readFileSync(chatsFile,'utf8'),before);
});
test('unknown group, multiple connected accounts and explicit membership removal fail closed without sending',async()=>{
 let n=sent.length;assert.notEqual((await post(other)).status,200);assert.notEqual((await media(other)).status,200);assert.equal(sent.length,n);
 b.ws={isOpen:true};assert.equal((await post()).status,409);assert.equal((await media()).status,409);assert.equal(sent.length,n);b.ws={readyState:3};
 assert.equal(events.noteGroupMembership({uid,sourceNumberId:'num_A',socket:a,event:{id:group,action:'remove',participants:[a.user.id]}}),true);
 assert.notEqual((await post()).status,200);assert.notEqual((await media()).status,200);assert.equal(sent.length,n);
});
test('membership changes or a second socket during lookup cannot result in a send',async()=>{
 events.noteGroupMembership({uid,sourceNumberId:'num_A',socket:a,event:{id:group,action:'add',participants:[a.user.id]}});
 a.groupFetchAllParticipating=async()=>{b.ws={isOpen:true};return {[group]:{id:group,subject:'مجموعة'}}};const n=sent.length;
 try{assert.notEqual((await post()).status,200);assert.equal(sent.length,n)}finally{b.ws={readyState:3}}
});

test('network error during fresh membership lookup fails without sending',async()=>{
 events.noteGroupMembership({uid,sourceNumberId:'num_A',socket:a,event:{id:group,action:'add',participants:[a.user.id]}});
 a.groupFetchAllParticipating=async()=>{throw Error('connection failed')};const n=sent.length;
 assert.notEqual((await post()).status,200);assert.notEqual((await media()).status,200);assert.equal(sent.length,n);
});

test('ambiguous send failure is not retried automatically',async()=>{
 events.noteGroupMembership({uid,sourceNumberId:'num_A',socket:a,event:{id:group,action:'add',participants:[a.user.id]}});
 events.noteGroupMembership({uid,sourceNumberId:'num_A',socket:a,event:{id:other,action:'add',participants:[a.user.id]}});
 a.groupFetchAllParticipating=async()=>({[other]:{id:other,subject:'test'}});let attempts=0;const old=a.sendMessage;
 a.sendMessage=async()=>{attempts++;throw Error('connection lost after send')};
 try{const r=await post(other);assert.notEqual(r.status,200,JSON.stringify(r.body));assert.equal(attempts,1,JSON.stringify(r.body))}finally{a.sendMessage=old}
});
