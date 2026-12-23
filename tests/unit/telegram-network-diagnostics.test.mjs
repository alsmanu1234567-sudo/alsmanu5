import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {getErrorCodes,proxyState,directTelegramProbe,setupTelegramDiagnostics} from '../../services/telegram-network-diagnostics.mjs';
import {createRuntimeLog} from '../../bootstrap/runtime-log.mjs';
const fakeToken='123456789:'+'A'.repeat(35), wait=()=>new Promise(r=>setImmediate(r));

test('proxy state mirrors configured proxy and no-proxy rules without returning its address',()=>{
 assert.deepEqual(proxyState({HTTPS_PROXY:'http://username:password@proxy.local:8123'}),{configured:true,excluded:false,used:true});
 assert.deepEqual(proxyState({HTTPS_PROXY:'x',NO_PROXY:'.telegram.org:443'}),{configured:true,excluded:true,used:false});
 assert.equal(proxyState({HTTP_PROXY:'x',NO_PROXY:'api.telegram.org:80'}).used,true);
 assert.equal(proxyState({https_proxy:'x',no_proxy:'*'}).used,false);
});

test('extracts safe codes from nested AggregateError without messages or URLs',()=>{
 const e={code:'EFATAL',message:'private '+fakeToken,cause:{errors:[{code:'ECONNREFUSED',message:'proxy-secret'},{code:'ENETUNREACH'}]}};e.cause.cause=e;
 assert.deepEqual(getErrorCodes(e),['EFATAL','ECONNREFUSED','ENETUNREACH']);assert.deepEqual(getErrorCodes({message:'ETELEGRAM: 401 Unauthorized'}),['HTTP_401']);assert.deepEqual(getErrorCodes({response:{statusCode:409}}),['HTTP_409']);
});

test('direct getMe probe reads only status and ok, never returns token or response body',async()=>{
 let options;function request(opts,cb){options=opts;const req=new EventEmitter();req.end=()=>setImmediate(()=>{const res=new EventEmitter();res.statusCode=200;cb(res);res.emit('data',Buffer.from('{"ok":true,"result":{"secret":"private"}}'));res.emit('end')});req.destroy=()=>{};return req}
 const result=await directTelegramProbe({kind:'getMe',family:4,token:fakeToken,request});assert.equal(result.http,200);assert.equal(result.authenticated,true);assert.equal(result.family,4);assert.equal(JSON.stringify(result).includes(fakeToken),false);assert.equal(JSON.stringify(result).includes('private'),false);assert.equal(options.hostname,'api.telegram.org');
});

test('network polling failure writes bounded redacted diagnostics to bot.log and retries later',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tg-diag-')),path=join(dir,'bot.log');try{
  const runtime=createRuntimeLog({path,flushIntervalMs:0}),bot=new EventEmitter();let now=1, calls=0;
  const diag=setupTelegramDiagnostics({bot,token:fakeToken,env:{HTTPS_PROXY:'http://user:password@secret-proxy'},clock:()=>now,intervalMs:300000,log:line=>runtime.write('child-stderr',line+'\n'),probe:async({kind,family})=>{calls++;return kind==='getMe'?{http:200,authenticated:true}:{http:family===4?302:undefined,code:family===6?'ENETUNREACH':undefined}}});
  const err={code:'EFATAL',cause:{errors:[{code:'ECONNREFUSED',message:fakeToken}]}};bot.emit('polling_error',err);await wait();await wait();for(let i=0;i<100;i++)bot.emit('polling_error',err);await wait();assert.equal(calls,3);runtime.flush();let text=readFileSync(path,'utf8');assert.match(text,/TG-DIAG/);assert.match(text,/ECONNREFUSED/);assert.match(text,/proxyUsed":true/);assert.match(text,/authenticated":true/);assert.match(text,/احتمال مشكلة البروكسي/);for(const secret of [fakeToken,'password','secret-proxy'])assert.equal(text.includes(secret),false);
  now+=300001;bot.emit('polling_error',err);await wait();await wait();assert.equal(calls,6);diag.stop();bot.emit('polling_error',err);await wait();assert.equal(calls,6);runtime.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('probe exceptions stay contained and polling continues',async()=>{const bot=new EventEmitter(),lines=[];setupTelegramDiagnostics({bot,token:fakeToken,log:s=>lines.push(s),probe:()=>{throw Error('private '+fakeToken)}});assert.doesNotThrow(()=>bot.emit('polling_error',{code:'EFATAL'}));await wait();await wait();assert.ok(lines.some(s=>s.includes('تعذر إكمال')));assert.ok(lines.every(s=>!s.includes(fakeToken)))});
