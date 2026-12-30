import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,timeout=9000){const end=Date.now()+timeout;while(Date.now()<end){if(fn())return;await sleep(30)}throw Error('timed out waiting for simulated tunnel')}

test('simulated cloudflared exit is cleared, regenerated and verified automatically',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR;
 mkdirSync(join(tmp,'bin'));const starts=join(tmp,'starts');process.env.BOT_EXTERNAL_DEPS_DIR=tmp;process.env.FAKE_TUNNEL_STARTS=starts;
 const script=`#!/usr/bin/env node\nconst fs=require('fs');const f=process.env.FAKE_TUNNEL_STARTS;let n=0;try{n=+fs.readFileSync(f)}catch{};fs.writeFileSync(f,String(++n));fs.writeFileSync(f+'.args',JSON.stringify(process.argv.slice(2)));process.stderr.write('token=secretpart');process.stderr.write('tail\\n');process.stderr.write('https://fa');setTimeout(()=>process.stderr.write('ke'+n+'.trycloudflare.com\\n'),20);if(n===1)setTimeout(()=>process.exit(0),250);else setInterval(()=>{},1000);\n//`;
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});
 let manager;const events=[],probes=[];
 try{
  globalThis.fetch=async(url,opts)=>{probes.push({url:String(url),redirect:opts.redirect,headers:opts.headers});return {ok:true,json:async()=>({ok:true})}};
  manager=await import('../../dist/tunnel.mjs?recovery-test');manager.setTunnelUrlHook(url=>events.push(['ready',url]));manager.setTunnelClearHook(()=>events.push(['clear']));
  assert.equal(await manager.startTunnel(8011,()=>{}),'https://fake1.trycloudflare.com');
  const args=JSON.parse((await import('node:fs')).readFileSync(starts+'.args','utf8'));
  assert.deepEqual(args,['tunnel','--no-autoupdate','--url','http://127.0.0.1:8011']);
  await waitFor(()=>readFileSync(join(tmp,'tunnel.log'),'utf8').includes('secretpart')===false);
  const initialLog=readFileSync(join(tmp,'tunnel.log'),'utf8');assert.match(initialLog,/cloudflared-err/);assert.match(initialLog,/protocol=auto/);assert.doesNotMatch(initialLog,/secretparttail/);
  await waitFor(()=>events.some(e=>e[0]==='clear'));
  await waitFor(()=>manager.tunnelUrl()==='https://fake2.trycloudflare.com');
  await waitFor(()=>events.some(e=>e[1]==='https://fake2.trycloudflare.com'));
  assert.deepEqual(events.slice(0,3),[['ready','https://fake1.trycloudflare.com'],['clear'],['ready','https://fake2.trycloudflare.com']]);
  assert.ok(probes.every(p=>p.redirect==='error'&&!JSON.stringify(p).includes('token')));
  assert.deepEqual([1,2,3,4,5,6].map(manager._test.retryDelay),[5000,10000,20000,40000,60000,60000]);
  assert.equal(manager._test.tunnelProtocol(''),'auto');
  assert.equal(manager._test.tunnelProtocol('quic'),'quic');
  assert.equal(manager._test.tunnelProtocol('auto'),'auto');
  assert.equal(manager._test.tunnelProtocol('nonsense'),'auto');
  assert.deepEqual(manager._test.tunnelSpawnArgs(8011,'http2'),['tunnel','--no-autoupdate','--protocol','http2','--url','http://127.0.0.1:8011']);
  assert.deepEqual(manager._test.tunnelSpawnArgs(8011,'quic'),['tunnel','--no-autoupdate','--protocol','quic','--url','http://127.0.0.1:8011']);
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

test('five temporary probe failures keep the old tunnel; sixth triggers recovery',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-health-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR,oldInterval=globalThis.setInterval,oldClearInterval=globalThis.clearInterval;
 mkdirSync(join(tmp,'bin'));process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
 writeFileSync(join(tmp,'bin','cloudflared'),"#!/usr/bin/env node\nprocess.stderr.write('https://healthy.trycloudflare.com\\n');setInterval(()=>{},1000);\n//"+' '.repeat(10_000_001),{mode:0o755});
 let manager,callback,healthy=true,cleared=0;
 try{
  globalThis.fetch=async()=>({ok:healthy,json:async()=>({ok:true})});
  globalThis.setInterval=(fn,ms)=>{if(ms===15000){callback=fn;return {unref(){}}}return oldInterval(fn,ms)};
  globalThis.clearInterval=(timer)=>{if(timer&&typeof timer==='object'&&timer.unref&&timer.refresh===undefined)return;return oldClearInterval(timer)};
  manager=await import('../../dist/tunnel.mjs?health-test');manager.setTunnelClearHook(()=>cleared++);
  assert.equal(await manager.startTunnel(8011,()=>{}),'https://healthy.trycloudflare.com');assert.ok(callback);
  healthy=false;for(let i=0;i<5;i++){await callback();assert.equal(manager.tunnelUrl(),'https://healthy.trycloudflare.com');assert.equal(cleared,0)}
  await callback();assert.equal(manager.tunnelUrl(),null);assert.equal(cleared,1);
 }finally{manager?.stopTunnel();globalThis.setInterval=oldInterval;globalThis.clearInterval=oldClearInterval;globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('429 on split stderr is persisted and prevents launches even across restart',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-429-')),oldDir=process.env.BOT_EXTERNAL_DEPS_DIR,oldFetch=globalThis.fetch,oldStarts=process.env.FAKE_TUNNEL_STARTS;
 mkdirSync(join(tmp,'bin'));const starts=join(tmp,'starts');process.env.BOT_EXTERNAL_DEPS_DIR=tmp;process.env.FAKE_TUNNEL_STARTS=starts;
 const script="#!/usr/bin/env node\nconst fs=require('fs');const f=process.env.FAKE_TUNNEL_STARTS;let n=0;try{n=+fs.readFileSync(f)}catch{}fs.writeFileSync(f,String(n+1));process.stderr.write('quick tunnel provisioning failed with stat');setTimeout(()=>{process.stderr.write('us 429\\n');process.exit(1)},30);\n//";
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});
 let a,b;const failures=[];
 try{
  globalThis.fetch=()=>{throw Error('unexpected network')};
  a=await import('../../dist/tunnel.mjs?429-first');a.setTunnelFailHook(reason=>failures.push(reason));
  assert.equal(await a.startTunnel(8011,()=>{}),null);await waitFor(()=>failures.length>0,1000);
  assert.deepEqual(failures,['rate-limited']);assert.equal(readFileSync(starts,'utf8'),'1');
  const state=JSON.parse(readFileSync(join(tmp,'tunnel-retry.json'),'utf8'));assert.equal(state.failures,1);assert.ok(state.until-Date.now()>115000);
  assert.equal(await a.startTunnel(8011,()=>{}),null);assert.equal(readFileSync(starts,'utf8'),'1');
  a.stopTunnel();b=await import('../../dist/tunnel.mjs?429-restarted');
  assert.equal(await b.startTunnel(8011,()=>{}),null);assert.equal(readFileSync(starts,'utf8'),'1');
  assert.equal(b._test.isProvisionRateLimit('quick tunnel provisioning failed with status 429'),true);
  assert.equal(b._test.isProvisionRateLimit('HTTP 429 on an established request'),false);
  assert.equal(b._test.validProviderUrl('https://api.trycloudflare.com'),null);
 }finally{a?.stopTunnel();b?.stopTunnel();globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;if(oldStarts===undefined)delete process.env.FAKE_TUNNEL_STARTS;else process.env.FAKE_TUNNEL_STARTS=oldStarts;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('after cooldown, a successful simulated tunnel clears the 429 state',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-recover429-')),oldDir=process.env.BOT_EXTERNAL_DEPS_DIR,oldStarts=process.env.FAKE_TUNNEL_STARTS,oldFetch=globalThis.fetch,oldNow=Date.now;
 mkdirSync(join(tmp,'bin'));const starts=join(tmp,'starts');process.env.BOT_EXTERNAL_DEPS_DIR=tmp;process.env.FAKE_TUNNEL_STARTS=starts;
 const script="#!/usr/bin/env node\nconst fs=require('fs');const f=process.env.FAKE_TUNNEL_STARTS;let n=0;try{n=+fs.readFileSync(f)}catch{};fs.writeFileSync(f,String(++n));if(n===1){process.stderr.write('quick tunnel provisioning failed with status 429\\n');process.exit(1)}else{process.stderr.write('https://recovered.trycloudflare.com\\n');setInterval(()=>{},1000)}\n//";
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});
 let manager,offset=0;
 try{
  Date.now=()=>oldNow()+offset;globalThis.fetch=async()=>({ok:true,json:async()=>({ok:true})});
  manager=await import('../../dist/tunnel.mjs?429-recovery');assert.equal(await manager.startTunnel(8011,()=>{}),null);
  assert.equal(JSON.parse(readFileSync(join(tmp,'tunnel-retry.json'),'utf8')).failures,1);
  offset=140000;assert.equal(await manager.startTunnel(8011,()=>{}),'https://recovered.trycloudflare.com');
  assert.deepEqual(JSON.parse(readFileSync(join(tmp,'tunnel-retry.json'),'utf8')),{until:0,failures:0});
 }finally{manager?.stopTunnel();Date.now=oldNow;globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;if(oldStarts===undefined)delete process.env.FAKE_TUNNEL_STARTS;else process.env.FAKE_TUNNEL_STARTS=oldStarts;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('DNS failure keeps the same candidate until HTTPS becomes reachable',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-dns-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR;
 mkdirSync(join(tmp,'bin'));process.env.BOT_EXTERNAL_DEPS_DIR=tmp;const starts=join(tmp,'starts');process.env.FAKE_TUNNEL_STARTS=starts;
 const script="#!/usr/bin/env node\nrequire('fs').appendFileSync(process.env.FAKE_TUNNEL_STARTS,'1');process.stderr.write('https://dns-test.trycloudflare.com\\n');setInterval(()=>{},1000);\n//";
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});
 let manager,probes=0;
 try{
  globalThis.fetch=async(url)=>{
   if(String(url).startsWith('https://cloudflare-dns.com/'))return {ok:true,text:async()=>'{"Status":3}'};
   if(++probes===1){const e=new TypeError('fetch failed');e.cause={code:'ENOTFOUND'};throw e}
   return {ok:true,json:async()=>({ok:true})};
  };
  manager=await import('../../dist/tunnel.mjs?dns-delayed');
  assert.equal(await manager.startTunnel(8011,()=>{}),'https://dns-test.trycloudflare.com');
  assert.equal(readFileSync(starts,'utf8'),'1');assert.equal(probes,2);
  assert.match(readFileSync(join(tmp,'tunnel.log'),'utf8'),/نحتفظ به/);
 }finally{manager?.stopTunnel();globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;delete process.env.FAKE_TUNNEL_STARTS;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('DNS failure alone does not kill an already verified running tunnel',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-dns-health-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR,oldInterval=globalThis.setInterval,oldClearInterval=globalThis.clearInterval;
 mkdirSync(join(tmp,'bin'));process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
 writeFileSync(join(tmp,'bin','cloudflared'),"#!/usr/bin/env node\nprocess.stderr.write('https://dns-health.trycloudflare.com\\n');setInterval(()=>{},1000);\n//"+' '.repeat(10_000_001),{mode:0o755});
 let manager,callback,dnsFail=false,cleared=0;
 try{
  globalThis.fetch=async(url)=>{if(String(url).startsWith('https://cloudflare-dns.com/'))return {ok:true,text:async()=>'{"Status":3}'};if(dnsFail){const e=new TypeError('fetch failed');e.cause={code:'ENOTFOUND'};throw e}return {ok:true,json:async()=>({ok:true})}};
  globalThis.setInterval=(fn,ms)=>{if(ms===15000){callback=fn;return {unref(){}}}return oldInterval(fn,ms)};
  globalThis.clearInterval=(timer)=>{if(timer&&typeof timer==='object'&&timer.unref&&timer.refresh===undefined)return;return oldClearInterval(timer)};
  manager=await import('../../dist/tunnel.mjs?dns-health');manager.setTunnelClearHook(()=>cleared++);
  assert.equal(await manager.startTunnel(8011,()=>{}),'https://dns-health.trycloudflare.com');dnsFail=true;
  for(let i=0;i<8;i++)await callback();assert.equal(manager.tunnelUrl(),'https://dns-health.trycloudflare.com');assert.equal(cleared,0);
 }finally{manager?.stopTunnel();globalThis.setInterval=oldInterval;globalThis.clearInterval=oldClearInterval;globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('explicit transport overrides reach the simulated cloudflared command',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-protocol-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR,oldProtocol=process.env.BOT_TUNNEL_PROTOCOL,oldStarts=process.env.FAKE_TUNNEL_STARTS;
 mkdirSync(join(tmp,'bin'));process.env.BOT_EXTERNAL_DEPS_DIR=tmp;const argsFile=join(tmp,'args');process.env.FAKE_TUNNEL_STARTS=argsFile;
 const script="#!/usr/bin/env node\nrequire('fs').writeFileSync(process.env.FAKE_TUNNEL_STARTS,JSON.stringify(process.argv.slice(2)));process.stderr.write('https://protocol.trycloudflare.com\\n');setInterval(()=>{},1000);\n//";
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});let manager;
 try{
  process.env.BOT_TUNNEL_PROTOCOL='http2';globalThis.fetch=async()=>({ok:true,json:async()=>({ok:true})});
  manager=await import('../../dist/tunnel.mjs?explicit-protocol');assert.equal(await manager.startTunnel(8011,()=>{}),'https://protocol.trycloudflare.com');
  assert.deepEqual(JSON.parse(readFileSync(argsFile,'utf8')),['tunnel','--no-autoupdate','--protocol','http2','--url','http://127.0.0.1:8011']);
 }finally{manager?.stopTunnel();globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;if(oldProtocol===undefined)delete process.env.BOT_TUNNEL_PROTOCOL;else process.env.BOT_TUNNEL_PROTOCOL=oldProtocol;if(oldStarts===undefined)delete process.env.FAKE_TUNNEL_STARTS;else process.env.FAKE_TUNNEL_STARTS=oldStarts;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('a large buffered cloudflared output batch cannot hide the candidate URL',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-batched-')),oldFetch=globalThis.fetch,oldDir=process.env.BOT_EXTERNAL_DEPS_DIR;
 mkdirSync(join(tmp,'bin'));process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
 const script="#!/usr/bin/env node\nprocess.stderr.write('https://batched.trycloudflare.com\\n'+ 'x'.repeat(4096)+'\\n');setInterval(()=>{},1000);\n//";
 writeFileSync(join(tmp,'bin','cloudflared'),script+' '.repeat(10_000_001),{mode:0o755});let manager,timer;
 try{
  globalThis.fetch=async()=>({ok:true,json:async()=>({ok:true})});manager=await import('../../dist/tunnel.mjs?large-batch');
  const launch=manager.startTunnel(8011,()=>{});const result=await Promise.race([launch,new Promise(resolve=>{timer=setTimeout(()=>{manager.stopTunnel();resolve('timed out')},3000)})]);
  assert.equal(result,'https://batched.trycloudflare.com');
 }finally{clearTimeout(timer);manager?.stopTunnel();globalThis.fetch=oldFetch;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;await sleep(100);rmSync(tmp,{recursive:true,force:true})}
});

test('one timeout after DNS failures does not end the longer verification early',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fake-tunnel-mixed-')),oldDir=process.env.BOT_EXTERNAL_DEPS_DIR,oldFetch=globalThis.fetch,oldNow=Date.now,oldSetTimeout=globalThis.setTimeout;process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
 let time=oldNow(),attempts=0,manager;
 try{
  Date.now=()=>time;
  globalThis.setTimeout=(fn,ms,...args)=>oldSetTimeout(fn,0,...args);
  globalThis.fetch=async(url)=>{
   if(String(url).startsWith('https://cloudflare-dns.com/'))return {ok:true,text:async()=>'{"Status":3}'};
   attempts++;if(attempts===1){const e=Error('dns');e.cause={code:'ENOTFOUND'};throw e}
   if(attempts===2){time+=60000;throw Error('network timeout')}
   return {ok:true,json:async()=>({ok:true})};
  };
  manager=await import('../../dist/tunnel.mjs?mixed-dns-timeout');
  assert.equal(await manager._test.verifyUntilReady('https://mixed.trycloudflare.com',time+240000),true);assert.equal(attempts,3);
 }finally{manager?.stopTunnel();globalThis.fetch=oldFetch;Date.now=oldNow;globalThis.setTimeout=oldSetTimeout;if(oldDir===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldDir;rmSync(tmp,{recursive:true,force:true})}
});
