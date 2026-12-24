import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const tmp=await mkdtemp(path.join(os.tmpdir(),'reply-telegram-'));
process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
const {registerWebApp}=await import('../../dist/webapp.mjs');
const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
test.after(async()=>rm(tmp,{recursive:true,force:true}));

test('Telegram export uses authenticated identity, never client recipient',async()=>{
 const routes=new Map(),sent=[],exported=[];
 const app={get(){},post(route,...handlers){routes.set(route,handlers)},use(){}};
 registerWebApp(app,{replyService:{exportJSON(uid){exported.push(uid);return {replies:[{id:'r-'+uid}],settings:{}}}},replyBackupSend:async(uid,data)=>sent.push({uid,json:JSON.parse(data)})});
 const handler=routes.get('/api/replies/export-telegram')[0],alice=tokenForUser('101'),bob=tokenForUser('202');
 const run=async(token,body={})=>{let result;const req={query:{},headers:token?{'x-webapp-token':token}:{},body};const res={statusCode:200,status(n){this.statusCode=n;return this},json(data){result={status:this.statusCode,data};return this}};await handler(req,res);return result};
 assert.equal((await run('bad',{chatId:'202'})).status,401);assert.equal(sent.length,0);
 assert.equal((await run(alice,{chatId:'202',uid:'202'})).status,200);assert.equal(sent[0].uid,'101');assert.equal(sent[0].json.replies[0].id,'r-101');
 assert.equal((await run(bob,{chatId:'101'})).status,200);assert.equal(sent[1].uid,'202');assert.deepEqual(exported,['101','202']);
 const prev=process.env.WEBAPP_ALLOW_ANON_OWNER;process.env.WEBAPP_ALLOW_ANON_OWNER='true';
 try{assert.equal((await run('')).status,401);assert.equal(sent.length,2)}finally{if(prev===undefined)delete process.env.WEBAPP_ALLOW_ANON_OWNER;else process.env.WEBAPP_ALLOW_ANON_OWNER=prev}
});

test('JSON service exports only the authenticated account reply list and its settings',async()=>{
 const {createAutoReplyWebService}=await import('../../dist/auto-reply-web.mjs');
 const records=new Map([['101',[{id:'r1',trigger:'hello',replyType:'text',replyContent:'yes'}]],['202',[{id:'r2',trigger:'private',replyContent:'no'}]]]);
 const service=createAutoReplyWebService({getUserReplies:uid=>records.get(uid)||[],getUser:()=>({}),inMemoryDB:{},getReplyStat:()=>0});
 const data=service.exportJSON('101');assert.equal(data.format,'alsmanu-replies-json');assert.equal(data.replies.length,1);assert.equal(data.replies[0].id,'r1');assert.ok(data.settings.general);assert.ok(data.settings.typing);assert.ok(!JSON.stringify(data).includes('r2'));data.replies[0].trigger='changed';assert.equal(records.get('101')[0].trigger,'hello');
});
