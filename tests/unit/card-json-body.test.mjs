import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {registerCardJsonParsers} from '../../services/card-json-body.mjs';

const root=mkdtempSync(path.join(os.tmpdir(),'card-body-'));
const original=process.cwd();
mkdirSync(path.join(root,'bot-data'));
process.chdir(root);
process.env.BOT_EXTERNAL_DEPS_DIR=root;
const express=createRequire(import.meta.url)('express');
const {registerWebApp}=await import('../../dist/webapp.mjs');
const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const app=express();
registerCardJsonParsers(app,express);
app.use(express.json());
app.post('/regular-json',(req,res)=>res.json({ok:true}));
registerWebApp(app,{});
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
const base='http://127.0.0.1:'+server.address().port;
const token=tokenForUser('111');
// 6 MiB is the maximum accepted by the card picker; base64 exceeds 8 MiB.
const image=Buffer.alloc(6*1024*1024,1);
const json=JSON.stringify({dataUrl:'data:image/png;base64,'+image.toString('base64')});
const post=(route,body,auth=true)=>fetch(base+route,{method:'POST',headers:{'content-type':'application/json',...(auth?{'x-webapp-token':token}:{})},body});
test.after(async()=>{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.()});process.chdir(original);rmSync(root,{recursive:true,force:true})});
test('card upload accepts a body above the general 100 KiB limit and retains authentication',async()=>{
  assert.equal((await post('/api/ai/card',json,false)).status,401);
  const res=await post('/api/ai/card',json);assert.equal(res.status,200);
  assert.deepEqual(readFileSync(path.join(root,'bot-data','cards','ai-custom.png')),image);
  const guard=await post('/api/fw/groups/guard/card',JSON.stringify({groupId:'bad',kind:'not-valid',dataUrl:'data:image/png;base64,'+image.toString('base64')}));
  assert.equal(guard.status,400); // Parsed and reached route validation, not 413.
  assert.equal((await post('/regular-json',JSON.stringify({data:'x'.repeat(150*1024)}))).status,413);
  assert.equal((await post('/api/ai/card',JSON.stringify({data:'x'.repeat(10*1024*1024)}))).status,413);
});
