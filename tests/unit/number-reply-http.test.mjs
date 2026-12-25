import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'number-reply-http-')),before=process.cwd();process.chdir(root);process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;
const express=createRequire(import.meta.url)('express');
const {createWhatsAppNumberResolver}=await import('../../services/whatsapp-number-context.mjs');
const {createNumberReplyStore}=await import('../../services/number-reply-store.mjs');
const {createNumberReplyWebService}=await import('../../services/number-reply-web-service.mjs');
const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const numbers={'101':[{id:'num_A',number:'+249100000001'},{id:'num_B',number:'+249100000002'}],'202':[{id:'num_C',number:'+249100000003'}]},getUserNumbers=uid=>numbers[uid]||[],sessions=new Map();
const resolver=createWhatsAppNumberResolver({getUserNumbers,sessions}),store=createNumberReplyStore({root:path.join(root,'scoped'),numberResolver:resolver});
const legacy=new Map([['101',[{id:'legacy',replyContent:'untouched'}]]]);
const service=createNumberReplyWebService({store,numberResolver:resolver,inMemoryDB:{autoReplies:legacy},getUserNumbers,updateNumber:(uid,id,patch)=>{const n=getUserNumbers(uid).find(x=>x.id===id);if(!n)return false;Object.assign(n,patch);return true},getUser:()=>({}),saveUser:()=>{}});
const app=express();registerWebApp(app,{chatNumberResolver:resolver,numberReplyService:service});
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))}),url='http://127.0.0.1:'+server.address().port,tokens={101:tokenForUser('101'),202:tokenForUser('202')};
async function request(uid,route,{method='GET',body,headers={}}={}) {const r=await fetch(url+route,{method,headers:{'x-webapp-token':tokens[uid]||'bad',...(body!==undefined?{'content-type':'application/json'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json()};}
const base='/api/replies/scoped/',rule=(id,content)=>({sourceNumberId:id,trigger:'hello',triggerType:'exact',replyType:'text',replyContent:content,target:'all',scope:'both'});
test.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections?.()});process.chdir(before);fs.rmSync(root,{recursive:true,force:true})});
test('staged HTTP CRUD is isolated by authenticated user and number, never assigns legacy replies',async()=>{
 const list=await request('101',base+'numbers');assert.equal(list.status,200);assert.equal(list.body.dispatchActive,false);assert.deepEqual(list.body.numbers.map(n=>n.id),['num_A','num_B']);
 const a=await request('101',base+'save',{method:'POST',body:rule('num_A','A')}),b=await request('101',base+'save',{method:'POST',body:rule('num_B','B')});
 assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(a.body.dispatchActive,false);
 const ra=await request('101',base+'list?sourceNumberId=num_A'),rb=await request('101',base+'list?sourceNumberId=num_B');assert.deepEqual(ra.body.replies.map(r=>r.replyContent),['A']);assert.deepEqual(rb.body.replies.map(r=>r.replyContent),['B']);
 assert.notEqual((await request('101',base+'delete',{method:'POST',body:{sourceNumberId:'num_B',id:a.body.reply.id}})).status,200);
 assert.notEqual((await request('202',base+'list?sourceNumberId=num_A')).status,200);assert.notEqual((await request('101',base+'list')).status,200);
 assert.notEqual((await request('101',base+'save?sourceNumberId=num_B',{method:'POST',body:rule('num_A','wrong')})).status,200);
 assert.notEqual((await request('bad',base+'list?sourceNumberId=num_A')).status,200);assert.equal(legacy.get('101')[0].replyContent,'untouched');
 const restarted=createNumberReplyStore({root:path.join(root,'scoped'),numberResolver:resolver});assert.equal(restarted.read('101','num_A')[0].replyContent,'A');assert.equal(restarted.read('101','num_B')[0].replyContent,'B');
});
test('typing options and scoped media do not cross number boundaries',async()=>{
 const save=await request('101',base+'typing',{method:'POST',body:{sourceNumberId:'num_A',enabled:true,preDelaySeconds:2,typingSeconds:1}});assert.equal(save.status,200);
 assert.equal((await request('101',base+'typing?sourceNumberId=num_A')).body.enabled,true);assert.equal((await request('101',base+'typing?sourceNumberId=num_B')).body.enabled,false);
 const up=await fetch(url+base+'upload?sourceNumberId=num_A',{method:'POST',headers:{'x-webapp-token':tokens[101],'content-type':'application/octet-stream','x-reply-media-name':'x.png','x-reply-media-type':'image','x-reply-media-mime':'image/png'},body:Buffer.from('fake-image')});const uploaded=await up.json();assert.equal(up.status,200);
 const get=(uid,id)=>fetch(url+base+'image?sourceNumberId='+id+'&ref='+encodeURIComponent(uploaded.replyContent),{headers:{'x-webapp-token':tokens[uid]}});
 const ok=await get('101','num_A');assert.equal(ok.status,200);assert.equal(await ok.text(),'fake-image');assert.notEqual((await get('101','num_B')).status,200);assert.notEqual((await get('202','num_A')).status,200);
});
test('number settings, pause, matching and exports are scoped and stay staged',async()=>{
 const set=await request('101',base+'settings',{method:'POST',body:{sourceNumberId:'num_A',defaultFooter:'only A',dailyGlobalLimit:3}});assert.equal(set.status,200);
 const a=await request('101',base+'settings?sourceNumberId=num_A'),b=await request('101',base+'settings?sourceNumberId=num_B');assert.equal(a.body.settings.defaultFooter,'only A');assert.equal(b.body.settings.defaultFooter,'');
 const pause=await request('101',base+'pause',{method:'POST',body:{sourceNumberId:'num_A',minutes:30}});assert.equal(pause.body.pause.paused,true);
 const preview=await request('101',base+'match-preview',{method:'POST',body:{sourceNumberId:'num_A',text:'hello',kind:'private'}});assert.equal(preview.status,200);assert.equal(preview.body.rows[0].reason,'الإرسال التلقائي موقوف مؤقتاً');
 const expA=await request('101',base+'export?sourceNumberId=num_A'),expB=await request('101',base+'export?sourceNumberId=num_B');assert.equal(expA.body.sourceNumberId,'num_A');assert.equal(expA.body.settings.general.defaultFooter,'only A');assert.deepEqual(expA.body.replies.map(x=>x.replyContent),['A']);assert.deepEqual(expB.body.replies.map(x=>x.replyContent),['B']);
 const again=await request('101',base+'pause',{method:'POST',body:{sourceNumberId:'num_A',minutes:0}});assert.equal(again.body.pause.paused,false);
});
