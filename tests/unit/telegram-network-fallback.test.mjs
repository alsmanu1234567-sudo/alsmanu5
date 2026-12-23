import test from 'node:test';
import assert from 'node:assert/strict';
import {isPublicIPv4,resolveAlternateIPv4,probeTelegramIPv4,createTelegramNetworkFallback} from '../../services/telegram-network-fallback.mjs';
const tick=()=>new Promise(r=>setImmediate(r));

test('alternate records reject private, local, documentation and malformed addresses',()=>{
 for(const ip of ['127.0.0.1','10.1.2.3','192.168.0.1','172.16.0.1','169.254.3.2','0.1.2.3','224.1.1.1','100.64.0.1','198.51.100.1','203.0.113.2','::1','bogus'])assert.equal(isPublicIPv4(ip),false,ip);
 assert.equal(isPublicIPv4('8.8.8.8'),true);
});

test('DoH asks trusted hosts only, deduplicates records, and excludes unsafe addresses',async()=>{
 const calls=[];const get=async o=>{calls.push(o);return {status:200,body:JSON.stringify({Status:0,Answer:[{type:1,data:'8.8.8.8'},{type:1,data:'127.0.0.1'},{type:28,data:'::1'}]})}};
 const ips=await resolveAlternateIPv4({get});assert.deepEqual(ips,['8.8.8.8']);assert.deepEqual(calls.map(c=>c.hostname),['cloudflare-dns.com','dns.google']);assert.ok(calls.every(c=>c.path.includes('api.telegram.org')));
});

test('probe connects to official hostname with SNI and default certificate validation',async()=>{
 let options;assert.equal(await probeTelegramIPv4('8.8.8.8',{get:async o=>{options=o;return {status:302}}}),true);
 assert.equal(options.hostname,'api.telegram.org');assert.equal(options.servername,'api.telegram.org');assert.equal(options.rejectUnauthorized,undefined);assert.equal(options.family,4);
 const address=await new Promise((resolve,reject)=>options.lookup('api.telegram.org',{all:true},(e,a)=>e?reject(e):resolve(a)));assert.deepEqual(address,[{address:'8.8.8.8',family:4}]);
 assert.equal(await probeTelegramIPv4('127.0.0.1',{get:()=>{throw Error('must not connect')}}),false);
});

test('network errors activate verified IPv4 once and never abort/replay requests; 401 and 409 do not trigger',async()=>{
 let resolved=0,probes=0,time=1,systemCalls=0;const lines=[];
 const f=createTelegramNetworkFallback({env:{},clock:()=>time,resolve:async()=>{resolved++;return ['127.0.0.1','8.8.8.8','9.9.9.9']},probe:async ip=>{probes++;return ip==='9.9.9.9'},systemLookup:(_h,_o,cb)=>{systemCalls++;cb(null,'4.4.4.4',4)},log:l=>lines.push(l)});
 let destroyed=0;const originalDestroy=f.agent.destroy.bind(f.agent);f.agent.destroy=()=>{destroyed++;originalDestroy()};
 f.onPollingError({code:'ETELEGRAM',response:{statusCode:401}});f.onPollingError({code:'ETELEGRAM',response:{statusCode:409}});await tick();assert.equal(resolved,0);
 for(let i=0;i<20;i++)f.onPollingError({code:'EFATAL',cause:{code:'ECONNREFUSED'}});await tick();await tick();assert.equal(resolved,1);assert.equal(probes,2);assert.equal(f.state().active,true);assert.equal(destroyed,0);
 const a=await new Promise((resolve,reject)=>f.lookup('api.telegram.org',{all:true},(e,x)=>e?reject(e):resolve(x)));assert.deepEqual(a,[{address:'9.9.9.9',family:4}]);
 const other=await new Promise((resolve,reject)=>f.lookup('example.com',{},(e,x)=>e?reject(e):resolve(x)));assert.equal(other,'4.4.4.4');assert.equal(systemCalls,1);
 assert.equal(f.agent.options.rejectUnauthorized,undefined);assert.equal(f.agent.options.keepAlive,false);assert.ok(lines.some(l=>l.includes('تفعيل مسار IPv4')));assert.ok(lines.every(l=>!l.includes('9.9.9.9')));
 f.stop();assert.equal(destroyed,1);
});

test('failures do not activate unsafe route, are rate limited and recover after cooldown',async()=>{
 let now=1,tries=0,ok=false;const f=createTelegramNetworkFallback({env:{},clock:()=>now,cooldownMs:30000,resolve:async()=>{tries++;return ['8.8.8.8']},probe:async()=>ok,log:()=>{}});
 f.onPollingError({code:'ECONNREFUSED'});await tick();await tick();assert.equal(f.state().active,false);assert.equal(tries,1);
 f.onPollingError({code:'ECONNREFUSED'});await tick();assert.equal(tries,1);now+=30001;ok=true;f.onPollingError({code:'ETIMEDOUT'});await tick();await tick();assert.equal(f.state().active,true);assert.equal(tries,2);f.stop();
});

test('no direct fallback overrides a configured proxy',async()=>{
 let tries=0;const f=createTelegramNetworkFallback({env:{HTTPS_PROXY:'http://secret'},resolve:async()=>{tries++;return ['8.8.8.8']},probe:async()=>true,log:()=>{}});
 assert.equal(f.agent,null);assert.equal(f.state().enabled,false);f.onPollingError({code:'ECONNREFUSED'});await tick();assert.equal(tries,0);assert.equal(await f.attempt(),false);f.stop();
});

test('system DNS is restored after safe successful recheck',async()=>{
 let rechecks=0;const f=createTelegramNetworkFallback({env:{},recheckMs:15,resolve:async()=>['8.8.8.8'],probe:async ip=>{if(!ip)rechecks++;return true},log:()=>{}});
 assert.equal(await f.attempt(),true);assert.equal(f.state().active,true);await new Promise(r=>setTimeout(r,50));assert.equal(rechecks,1);assert.equal(f.state().active,false);f.stop();
});

test('stop prevents a pending discovery from activating later',async()=>{
 let done;const f=createTelegramNetworkFallback({env:{},resolve:()=>new Promise(r=>{done=r}),probe:async()=>true,log:()=>{}});const promise=f.attempt();f.stop();done(['8.8.8.8']);assert.equal(await promise,false);assert.equal(f.state().active,false);
});

test('actual TLS rejects an untrusted certificate and accepts only a trusted correct hostname',async(t)=>{
 const {spawnSync}=await import('node:child_process');if(spawnSync('openssl',['version'],{stdio:'ignore'}).status!==0)return t.skip('openssl unavailable');
 const {mkdtempSync,readFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {createServer}=await import('node:https');const {boundedGet}=await import('../../services/telegram-network-fallback.mjs');
 const dir=mkdtempSync(join(tmpdir(),'tg-tls-test-'));let server;try{
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');const gen=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-subj','/CN=api.telegram.org','-addext','subjectAltName=DNS:api.telegram.org','-days','1'],{stdio:'ignore'});if(gen.status!==0)return t.skip('could not create test certificate');
  const ca=readFileSync(cert);server=createServer({key:readFileSync(key),cert:ca},(_req,res)=>{res.writeHead(302);res.end()});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const port=server.address().port;
  const redirect=(opts,extra={})=>boundedGet({...opts,port,...extra,lookup:(_h,_o,cb)=>cb(null,'127.0.0.1',4)},{timeoutMs:3000});
  assert.equal(await probeTelegramIPv4('8.8.8.8',{get:o=>redirect(o)}),false,'self-signed certificate must be rejected');
  assert.equal(await probeTelegramIPv4('8.8.8.8',{get:o=>redirect(o,{ca})}),true,'certificate trusted specifically for the test');
  assert.equal(await probeTelegramIPv4('8.8.8.8',{get:o=>redirect(o,{ca,servername:'wrong.example'})}),false,'hostname mismatch must be rejected');
 }finally{if(server)await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}
});

test('bundled bot installs fallback agent before starting polling',async()=>{
 const {readFileSync}=await import('node:fs');const src=readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');const start=src.indexOf('  const tgFallback = createTelegramNetworkFallback();');const part=src.slice(start,start+500);assert.ok(start>0);assert.match(part,/request:\{agent:tgFallback\.agent\}/);assert.match(part,/bot\.on\("polling_error", tgFallback\.onPollingError\)/);
});
