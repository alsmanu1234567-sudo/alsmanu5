import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'reply-route-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;
const {registerWebApp}=await import('../../dist/webapp.mjs');
const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
test.after(async()=>rm(dir,{recursive:true,force:true}));
test('binary upload route authenticates, parses media metadata and rejects oversized body',async()=>{
 const routes=new Map(),app={get(){},post(route,...handlers){routes.set(route,handlers)},use(){}};
 let captured;
 registerWebApp(app,{replyService:{upload:async(uid,data)=>{captured={uid,...data};return {replyContent:'local:saved'}}}});
 const middleware=routes.get('/api/replies/upload'),token=tokenForUser('test-user');
 async function run(chunks,auth=token){
  const req=Readable.from(chunks);req.headers={'content-type':'application/octet-stream','x-webapp-token':auth,'x-reply-media-type':'video','x-reply-media-mime':'video/mp4','x-reply-media-name':encodeURIComponent('فيديو.mp4')};req.query={};
  return await new Promise((resolve,reject)=>{const res={code:200,status(n){this.code=n;return this},json(data){resolve({status:this.code,data})}};let i=0;const next=(err)=>{if(err)return reject(err);const fn=middleware[i++];if(fn)Promise.resolve(fn(req,res,next)).catch(reject)};next()});
 }
 let result=await run([Buffer.alloc(1024)]);assert.equal(result.status,200);assert.equal(captured.uid,'test-user');assert.equal(captured.name,'فيديو.mp4');assert.equal(captured.buffer.length,1024);
 result=await run([Buffer.alloc(1024)],'wrong');assert.equal(result.status,401);
 result=await run([Buffer.alloc(40*1024*1024),Buffer.alloc(1)]);assert.equal(result.status,413);
});
