import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const root=await mkdtemp(path.join(os.tmpdir(),'reply-video-route-'));
process.env.BOT_EXTERNAL_DEPS_DIR=root;
const {registerWebApp}=await import('../../dist/webapp.mjs');
const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const {createAutoReplyWebService}=await import('../../dist/auto-reply-web.mjs');
test('video preview streams ranges and rejects other users',async()=>{
 const before=process.cwd();process.chdir(root);let server;
 try{
  const service=createAutoReplyWebService({});const saved=await service.upload('alice',{type:'video',mime:'video/mp4',name:'v.mp4',buffer:Buffer.from('0123456789')});
  const routes=new Map(),app={get(route,...handlers){routes.set(route,handlers)},post(){},use(){}};
  registerWebApp(app,{replyService:service});let handlerRef=routes.get('/api/replies/video-preview')[0];
  server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');req.query=Object.fromEntries(u.searchParams);res.status=function(c){this.statusCode=c;return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x))};handlerRef(req,res)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
  const uri=`${base}/?ref=${encodeURIComponent(saved.replyContent)}&token=${encodeURIComponent(tokenForUser('alice'))}`;
  let r=await fetch(uri,{headers:{range:'bytes=2-4'}});assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 2-4/10');assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(await r.text(),'234');
  r=await fetch(uri,{headers:{range:'bytes=20-21'}});assert.equal(r.status,416);assert.equal(r.headers.get('content-range'),'bytes */10');
  r=await fetch(`${base}/?ref=${encodeURIComponent(saved.replyContent)}&token=${encodeURIComponent(tokenForUser('bob'))}`);assert.equal(r.status,400);
  r=await fetch(`${base}/?ref=${encodeURIComponent(saved.replyContent)}`);assert.equal(r.status,401);
  const audio=await service.upload('alice',{type:'audio',mime:'audio/mpeg',name:'a.mp3',buffer:Buffer.from('abcdefghij')});
  const audioHandler=routes.get('/api/replies/audio-preview')[0];handlerRef=audioHandler;
  r=await fetch(`${base}/?ref=${encodeURIComponent(audio.replyContent)}&token=${encodeURIComponent(tokenForUser('alice'))}`,{headers:{range:'bytes=1-3'}});assert.equal(r.status,206);assert.equal(r.headers.get('content-type'),'audio/mpeg');assert.equal(await r.text(),'bcd');
  r=await fetch(`${base}/?ref=${encodeURIComponent(audio.replyContent)}&token=${encodeURIComponent(tokenForUser('bob'))}`);assert.equal(r.status,400);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));process.chdir(before);await rm(root,{recursive:true,force:true})}
});
