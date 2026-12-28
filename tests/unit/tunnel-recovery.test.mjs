import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,timeout=9000){const end=Date.now()+timeout;while(Date.now()<end){if(fn())return;await sleep(30)}throw Error('timed out waiting for simulated tunnel')}

test('simulated cloudflared exit is cleared, regenerated and verified automatically',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR;
 mkdirSync(join(tmp,'bin'));const starts=join(tmp,'starts');process.env.BOT_EXTERNAL_DEPS_DIR=tmp;process.env.FAKE_TUNNEL_STARTS=starts;
 const script=`#!/usr/bin/env node\nconst fs=require('fs');const f=process.env.FAKE_TUNNEL_STARTS;let n=0;try{n=+fs.readFileSync(f)}catch{};fs.writeFileSync(f,String(++n));process.stderr.write('https://fa');setTimeout(()=>process.stderr.write('ke'+n+'.trycloudflare.com\\n'),20);if(n===1)setTimeout(()=>process.exit(0),250);else setInterval(()=>{},1000);\n//`;
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});
 let manager;const events=[],probes=[];
 try{
  globalThis.fetch=async(url,opts)=>{probes.push({url:String(url),redirect:opts.redirect,headers:opts.headers});return {ok:true,json:async()=>({ok:true})}};
  manager=await import('../../dist/tunnel.mjs?recovery-test');manager.setTunnelUrlHook(url=>events.push(['ready',url]));manager.setTunnelClearHook(()=>events.push(['clear']));
  assert.equal(await manager.startTunnel(8011,()=>{}),'https://fake1.trycloudflare.com');
  await waitFor(()=>events.some(e=>e[0]==='clear'));
  await waitFor(()=>manager.tunnelUrl()==='https://fake2.trycloudflare.com');
  await waitFor(()=>events.some(e=>e[1]==='https://fake2.trycloudflare.com'));
  assert.deepEqual(events.slice(0,3),[['ready','https://fake1.trycloudflare.com'],['clear'],['ready','https://fake2.trycloudflare.com']]);
  assert.ok(probes.every(p=>p.redirect==='error'&&!JSON.stringify(p).includes('token')));
  assert.deepEqual([1,2,3,4,5,6].map(manager._test.retryDelay),[5000,10000,20000,40000,60000,60000]);
 }finally{manager?.stopTunnel();await sleep(100);globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;delete process.env.FAKE_TUNNEL_STARTS;rmSync(tmp,{recursive:true,force:true})}
});

test('stopping during an in-flight verification never publishes its candidate',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-stop-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR;
 mkdirSync(join(tmp,'bin'));process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
 const script="#!/usr/bin/env node\nprocess.stderr.write('https://pending.trycloudflare.com\\n');setInterval(()=>{},1000);\n//";
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});
 let manager,finishProbe,publications=0;
 try{
  globalThis.fetch=()=>new Promise(resolve=>{finishProbe=()=>resolve({ok:true,json:async()=>({ok:true})})});
  manager=await import('../../dist/tunnel.mjs?stop-test');manager.setTunnelUrlHook(()=>publications++);
  const launch=manager.startTunnel(8011,()=>{});await waitFor(()=>finishProbe);manager.stopTunnel();finishProbe();
  assert.equal(await launch,null);await sleep(30);assert.equal(manager.tunnelUrl(),null);assert.equal(publications,0);
 }finally{manager?.stopTunnel();await sleep(100);globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;rmSync(tmp,{recursive:true,force:true})}
});
