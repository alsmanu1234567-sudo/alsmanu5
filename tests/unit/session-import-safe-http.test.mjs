import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'session-import-http-')),sessions=path.join(root,'sessions');fs.mkdirSync(sessions);
process.env.WA_SESSIONS_ROOT=sessions;process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;
const old=path.join(sessions,'101_249100000001');fs.mkdirSync(old);fs.writeFileSync(path.join(old,'creds.json'),'KEEP');
const express=createRequire(import.meta.url)('express');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');const {createZip}=await import('../../services/zip-lite.mjs');
let reconnects=0;const app=express();registerWebApp(app,{sessionBridge:{reconnect:async()=>{reconnects++;}}});const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});const base='http://127.0.0.1:'+server.address().port;
const post=(id,phone='')=>fetch(base+'/api/session/import',{method:'POST',headers:{'x-webapp-token':tokenForUser('101'),'content-type':'application/json'},body:JSON.stringify({phone,zipBase64:createZip([{name:'creds.json',data:Buffer.from(JSON.stringify({me:{id}}))}]).toString('base64')})});
test.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections?.()});fs.rmSync(root,{recursive:true,force:true})});
test('HTTP import rejects old target and mismatched identity; valid new session installs once',async()=>{
 assert.notEqual((await post('249100000001@s.whatsapp.net')).status,200);
 assert.notEqual((await post('249100000002@s.whatsapp.net','249100000001')).status,200);
 assert.notEqual((await post('249100000002@lid')).status,200);assert.equal(fs.readFileSync(path.join(old,'creds.json'),'utf8'),'KEEP');
 const replies=await Promise.all([post('249100000002@s.whatsapp.net'),post('249100000002@s.whatsapp.net')]);
 assert.equal(replies.filter(r=>r.status===200).length,1);assert.equal(replies.filter(r=>r.status!==200).length,1);assert.equal(reconnects,0);
 assert.equal(JSON.parse(fs.readFileSync(path.join(sessions,'101_249100000002','creds.json'))).me.id,'249100000002@s.whatsapp.net');
 assert.equal(fs.readFileSync(path.join(old,'creds.json'),'utf8'),'KEEP');
});
