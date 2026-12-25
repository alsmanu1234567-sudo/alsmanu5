import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const root=mkdtempSync(path.join(os.tmpdir(),'webapp-theme-'));
process.env.BOT_EXTERNAL_DEPS_DIR=root;
const {registerWebApp}=await import('../../dist/webapp.mjs');
const express=createRequire(import.meta.url)('express');
const app=express();registerWebApp(app,{});
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
const base='http://127.0.0.1:'+server.address().port;
test.after(async()=>{await new Promise(r=>{server.close(r);server.closeAllConnections?.()});rmSync(root,{recursive:true,force:true})});
test('bot-hosted webapp serves theme assets with correct content types',async()=>{
 const html=await (await fetch(base+'/webapp')).text();assert.match(html,/src="\/theme\.js"/);assert.match(html,/href="\/theme\.css"/);
 const js=await fetch(base+'/theme.js');assert.equal(js.status,200);assert.match(js.headers.get('content-type'),/javascript/);assert.match(await js.text(),/bot_ui_theme_v1/);
 const css=await fetch(base+'/theme.css');assert.equal(css.status,200);assert.match(css.headers.get('content-type'),/text\/css/);assert.match(await css.text(),/data-theme="light"/);
});
test('channel membership operations require authentication',async()=>{
 for(const [route,body] of [['/api/fw/channels/check-membership',{ids:[]}],['/api/fw/channel/follow-saved',{id:'111@newsletter'}]]){
  const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  assert.ok([401,403].includes(r.status),`${route} returned ${r.status}`);
 }
});
