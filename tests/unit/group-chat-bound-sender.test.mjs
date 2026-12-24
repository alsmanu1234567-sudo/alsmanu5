import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=mkdtempSync(path.join(os.tmpdir(),'group-bound-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;mkdirSync(path.join(dir,'bot-data'));
const A='249100000001',B='249100000002',C='249100000003',uid='101',group='120363000000000001@g.us';
writeFileSync(path.join(dir,'bot-data','forward-chats.json'),JSON.stringify({groups:[{id:group,name:'A group',ownerUid:uid,phoneNumber:A},{id:group,name:'B group',ownerUid:uid,phoneNumber:B}],channels:[]}));
writeFileSync(path.join(dir,'bot-data','forward-rules.json'),'[]');
const fw=await import('../../dist/forward.mjs');
const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const sent=[];const sock=(phone)=>({user:{id:phone+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(jid,msg)=>{sent.push({phone,jid,msg});return {key:{id:'test',remoteJid:jid,fromMe:true}}}});
const a=sock(A),b=sock(B),c=sock(C);fw.registerForwardSock('+'+A,a,uid);fw.registerForwardSock('+'+B,b,uid);fw.registerForwardSock('+'+C,c,'202');
test.after(()=>{fw.unregisterForwardSock('+'+A,uid);fw.unregisterForwardSock('+'+B,uid);fw.unregisterForwardSock('+'+C,'202');rmSync(dir,{recursive:true,force:true})});

test('group send uses the requested owner-verified PN even when log prefers A',async()=>{
 const picked=await fw.webResolveGroupSocket(uid,group,B,{preferredSock:a});assert.equal(picked.sock,b);assert.equal(picked.group.name,'B group');
 await fw.webSendGroupMessage(uid,group,'hello',B,{preferredSock:a,chat:true});assert.deepEqual(sent.map(x=>x.phone),[B]);
});
test('offline, foreign, LID-only, conflicting and unregistered sockets never fall back',async()=>{
 b.ws.isOpen=false;await assert.rejects(fw.webResolveGroupSocket(uid,group,B,{preferredSock:a}),/غير متصل/);b.ws.isOpen=true;
 b.user={id:B+'@lid'};await assert.rejects(fw.webResolveGroupSocket(uid,group,B,{preferredSock:a}),/غير متصل/);
 b.user={id:B+'@s.whatsapp.net',pn:A+'@s.whatsapp.net'};await assert.rejects(fw.webResolveGroupSocket(uid,group,B,{preferredSock:a}),/غير متصل/);b.user={id:B+'@s.whatsapp.net'};
 await assert.rejects(fw.webResolveGroupSocket(uid,group,C,{preferredSock:c}),/غير محفوظة/);
 await assert.rejects(fw.webResolveGroupSocket('202',group,B,{preferredSock:b}),/غير موجودة/);
 await assert.rejects(fw.webResolveGroupSocket(uid,group,B+'@lid',{preferredSock:a}),/غير صالح/);
});
test('actual authenticated group send API cannot choose another user or fallback from B to A',async()=>{
 const routes={get:new Map(),post:new Map()};registerWebApp({get:(p,...h)=>routes.get.set(p,h),post:(p,...h)=>routes.post.set(p,h)});
 const handler=routes.post.get('/api/fw/groups/send').at(-1);const call=async(who,phone)=>{const res={statusCode:200,status(n){this.statusCode=n;return this},json(x){this.body=x;return this}};await handler({headers:{'x-webapp-token':tokenForUser(who)},query:{},body:{id:group,text:'route test',phoneNumber:phone,uid:'101'}},res);return res};
 const initial=sent.length;b.ws.isOpen=false;let res=await call(uid,B);assert.notEqual(res.statusCode,200);assert.equal(sent.length,initial);
 res=await call('202',A);assert.notEqual(res.statusCode,200);assert.equal(sent.length,initial);b.ws.isOpen=true;res=await call(uid,A);assert.equal(res.statusCode,200);assert.equal(sent.at(-1).phone,A);
});
