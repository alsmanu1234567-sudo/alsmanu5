import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'session-http-'));const sessions=path.join(root,'sessions');fs.mkdirSync(sessions);
process.env.WA_SESSIONS_ROOT=sessions;process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;
for(const [name,contents] of [['101_A','A'],['101_B','B'],['202_C','SECRET_C'],['unowned','SECRET_OLD']]){fs.mkdirSync(path.join(sessions,name));fs.writeFileSync(path.join(sessions,name,'creds.json'),contents);}
fs.symlinkSync(path.join(sessions,'202_C'),path.join(sessions,'101_forbidden'));
fs.symlinkSync(path.join(sessions,'202_C','creds.json'),path.join(sessions,'101_A','linked.json'));
const express=createRequire(import.meta.url)('express');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');const {readZip}=await import('../../services/zip-lite.mjs');
const app=express();registerWebApp(app,{});const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});const base='http://127.0.0.1:'+server.address().port;
const req=(uid,p)=>fetch(base+p,{headers:{'x-webapp-token':tokenForUser(uid)}});
test.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections?.()});fs.rmSync(root,{recursive:true,force:true})});
test('session HTTP list/export never returns another account or a symlink',async()=>{
 const list=await (await req('101','/api/session/list')).json();assert.deepEqual(list.sessions.map(x=>x.key),['101_A','101_B']);
 for(const p of ['/api/session/export','/api/session/export?key=202_C','/api/session/export?key=101_forbidden','/api/session/export?key=unowned'])assert.notEqual((await req('101',p)).status,200,p);
 const out=await req('101','/api/session/export?key=101_A');assert.equal(out.status,200);const files=readZip(Buffer.from(await out.arrayBuffer()));
 assert.deepEqual(files.map(x=>x.name),['creds.json']);assert.equal(Buffer.from(files[0].data).toString(),'A');
 const other=await req('202','/api/session/export?key=101_A');assert.notEqual(other.status,200);
});
