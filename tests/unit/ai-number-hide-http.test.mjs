import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'ai-hide-http-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.BOT_DATA_DIR=dir;process.env.BOT_BASE_DIR=dir;
const {createAiWebService}=await import('../../dist/ai-web.mjs');const {createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const uid='101',a='249100000001',b='249100000002', users={[uid]:{whatsappNumbers:[{number:'+'+a},{number:'+'+b}]},'202':{whatsappNumbers:[]}},records={[uid]:[{id:'a',number:'+'+a},{id:'b',number:'+'+b,aiPrompt:'kept'}]};const getNumbers=id=>records[id]||[];const sock={user:{id:a+'@s.whatsapp.net'},ws:{readyState:1},sendMessage:async()=>{}};const sessions=new Map([[uid,sock]]);
const svc=createAiWebService({getUser:id=>users[id]||{},saveUser:(id,p)=>Object.assign(users[id],p),getUserNumbers:getNumbers,updateNumber:(id,key,p)=>{const n=getNumbers(id).find(n=>n.id===key);if(!n)return false;Object.assign(n,p);return true},ai:{getNvidiaKey:()=>'',getUserSelectedModel:()=>''},clearMemory:()=>0,inMemoryDB:{sessions}});
const app=createRequire(import.meta.url)('express')();registerWebApp(app,{aiService:svc,chatNumberResolver:createWhatsAppNumberResolver({getUserNumbers:getNumbers,sessions})});
const server=await new Promise(done=>{const s=app.listen(0,'127.0.0.1',()=>done(s))}),base='http://127.0.0.1:'+server.address().port;
const post=(user,id)=>fetch(base+'/api/ai/number/hide',{method:'POST',headers:{'content-type':'application/json',...(user?{'x-webapp-token':tokenForUser(user)}:{})},body:JSON.stringify({id})});
test.after(async()=>{await new Promise(done=>{server.close(done);server.closeAllConnections?.()});rmSync(dir,{recursive:true,force:true})});
test('authenticated explicit hide affects only one offline record and preserves its settings',async()=>{
 assert.equal((await post(null,'b')).status,401);assert.notEqual((await post('202','b')).status,200);assert.notEqual((await post(uid,'a')).status,200);
 const res=await post(uid,'b');assert.equal(res.status,200);assert.equal(records[uid][1].aiPrompt,'kept');assert.equal(records[uid][1].hiddenFromNumberUi,true);assert.deepEqual(users[uid].whatsappNumbers.map(n=>n.number),['+'+a]);
 const r=await fetch(base+'/api/wa/chat/numbers',{headers:{'x-webapp-token':tokenForUser(uid)}});assert.deepEqual((await r.json()).numbers.map(n=>n.id),['a']);assert.equal(sessions.get(uid),sock);
});
