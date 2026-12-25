import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'web-only-pair-'));
process.env.BOT_EXTERNAL_DEPS_DIR=root;
const express=createRequire(import.meta.url)('express');
const {registerWebApp}=await import('../../dist/webapp.mjs');
const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const calls=[];
const app=express();registerWebApp(app,{sessionBridge:{
 pairAndroid:async(uid,phone)=>{calls.push(['start',uid,phone]);return {ok:true,sessKey:uid+'_249912345678',state:'starting'}},
 pairAndroidStatus:async(uid,key)=>{calls.push(['status',uid,key]);return {ok:true,state:'code',code:'12345678'}},
 cancelPairAndroid:async(uid,key)=>{calls.push(['cancel',uid,key]);return {ok:true,state:'cancelled'}}
}});
const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});
const base='http://127.0.0.1:'+server.address().port;
const request=(p,token,body)=>fetch(base+p,{method:body?'POST':'GET',headers:{...(token?{'x-webapp-token':token}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
test.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections?.()});fs.rmSync(root,{recursive:true,force:true})});
test('phone pairing starts, reports code and cancels through authenticated web without Telegram',async()=>{
 const token=tokenForUser('101');
 assert.equal((await request('/api/session/pair-android','',{phone:'249912345678'})).status,401);
 assert.equal((await request('/api/session/pair-android','bad',{phone:'249912345678'})).status,401);
 let r=await request('/api/session/pair-android',token,{phone:'249912345678'});assert.equal(r.status,200);let data=await r.json();assert.equal(data.sessKey,'101_249912345678');
 r=await request('/api/session/pair-android/status?key='+data.sessKey,token);data=await r.json();assert.equal(data.code,'12345678');
 r=await request('/api/session/pair-android/cancel',token,{sessKey:'101_249912345678'});assert.equal((await r.json()).state,'cancelled');
 assert.deepEqual(calls,[['start','101','249912345678'],['status','101','101_249912345678'],['cancel','101','101_249912345678']]);
});
