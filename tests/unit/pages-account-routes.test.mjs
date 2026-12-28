import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';

test('account endpoints require owner credentials and revoke password device sessions',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pages-account-'));const previous=process.env.BOT_EXTERNAL_DEPS_DIR;process.env.BOT_EXTERNAL_DEPS_DIR=dir;
 let server;
 try{
  writeFileSync(join(dir,'باسوورد.txt'),'old-password-123\n');
  const {registerWebApp}=await import('../../dist/webapp.mjs');const app=express();registerWebApp(app,{});
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
  const request=(path,body,token)=>fetch(base+path,{method:body?'POST':'GET',headers:{...(body?{'content-type':'application/json'}:{}),...(token?{'x-webapp-token':token}:{})},body:body?JSON.stringify(body):undefined});
  let r=await request('/api/webapp/account');assert.equal(r.status,401);
  r=await request('/api/webapp/password-login',{password:'old-password-123'});const login=await r.json();assert.equal(login.ok,true);const token=login.token;
  process.env.BOT_EXTERNAL_DEPS_DIR=join(dir,'other-directory');
  r=await request('/api/webapp/account',null,token);const first=await r.json();assert.equal(r.status,200);assert.match(first.id,/^[a-f0-9]{32}$/);assert.equal(first.nameFile,join(dir,'اسم-المستخدم.txt'));assert.equal(first.passwordFile,join(dir,'باسوورد.txt'));
  process.env.BOT_EXTERNAL_DEPS_DIR=dir;
  r=await request('/api/webapp/account/name',{name:'حسابي الأول'},token);assert.equal(r.status,200);assert.equal((await r.json()).name,'حسابي الأول');
  assert.equal(readFileSync(join(dir,'اسم-المستخدم.txt'),'utf8').trim(),'حسابي الأول');assert.equal(statSync(join(dir,'اسم-المستخدم.txt')).mode&0o777,0o600);
  r=await request('/api/webapp/account',null,token);assert.equal((await r.json()).name,'حسابي الأول');
  r=await request('/api/webapp/account/password',{currentPassword:'incorrect',newPassword:'new-password-456'},token);assert.equal(r.status,401);
  r=await request('/api/webapp/account',null,token);assert.equal(r.status,200);
  r=await request('/api/webapp/account/password',{currentPassword:'old-password-123',newPassword:'new-password-456'},token);assert.equal(r.status,200);
  assert.equal(readFileSync(join(dir,'باسوورد.txt'),'utf8').trim(),'new-password-456');assert.equal(statSync(join(dir,'باسوورد.txt')).mode&0o777,0o600);
  r=await request('/api/webapp/account',null,token);assert.equal(r.status,401);
  r=await request('/api/webapp/password-login',{password:'old-password-123'});assert.equal(r.status,401);
  r=await request('/api/webapp/password-login',{password:'new-password-456'});assert.equal((await r.json()).ok,true);
 }finally{if(server){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve))}if(previous===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=previous;rmSync(dir,{recursive:true,force:true})}
});
