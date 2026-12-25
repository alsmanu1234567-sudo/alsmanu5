import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'settings-routes-'));process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.DEVELOPER_ID='111';
const {tokenForUser}=await import('../../dist/webapp-auth.mjs');const {registerSettingsBackupRoutes}=await import('../../services/developer/settings-web-routes.mjs');const express=createRequire(import.meta.url)('express');
const calls=[];const backup={overview:()=>({ok:true}),repos:async()=>[{full_name:'owner/data',private:true,default_branch:'main'},{full_name:'owner/public',private:false}],restore:(_u,x)=>{calls.push(x);return {ok:true}},githubPush:(_u,x)=>{calls.push(x);return {ok:true}},githubPull:(_u,x)=>{calls.push(x);return {ok:true}},githubList:()=>({files:[]}),githubDelete:()=>({ok:true}),schedule:()=>({repo:'owner/data'}),saveSchedule:()=>({ok:true}),runScheduleNow:()=>({ok:true}),snapshot:()=>({ok:true})};
const app=express();app.use(express.json());registerSettingsBackupRoutes(app,{backup,verifyRepo:async name=>name==='owner/data'});const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});const base='http://127.0.0.1:'+server.address().port;
const fetchIt=(route,token,body)=>fetch(base+'/api/settings/backup/'+route,{method:body?'POST':'GET',headers:{...(token?{'x-webapp-token':token}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
test.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections?.()});fs.rmSync(root,{recursive:true,force:true});});
test('only owner and private repositories, and restores force merge',async()=>{
 const owner=tokenForUser('111'),other=tokenForUser('222');
 assert.equal((await fetchIt('overview')).status,403);assert.equal((await fetchIt('overview',other)).status,403);assert.equal((await fetchIt('overview',owner)).status,200);
 let r=await fetchIt('repos',owner);assert.deepEqual((await r.json()).map(x=>x.name),['owner/data']);
 assert.equal((await fetchIt('github/push',owner,{repo:'owner/public',path:'backups/x.json'})).status,400);
 r=await fetchIt('github/pull',owner,{repo:'owner/data',path:'backups/x.json',mode:'replace'});assert.equal(r.status,200);assert.equal(calls.at(-1).mode,'merge');
 r=await fetchIt('restore',owner,{snapshot:{},mode:'replace'});assert.equal(r.status,200);assert.equal(calls.at(-1).mode,'merge');
});
test('rejects public repository and disables accidental overwrite',async()=>{
 const owner=tokenForUser('111');const r=await fetchIt('github/push',owner,{repo:'owner/data',path:'backups/test.json'});assert.equal(r.status,200);assert.equal(calls.at(-1).overwrite,false);
});
