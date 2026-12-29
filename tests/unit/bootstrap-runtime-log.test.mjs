import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,statSync,symlinkSync,cpSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRuntimeLog,prepareRuntimeLog,terminalLogEnabled} from '../../bootstrap/runtime-log.mjs';
const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const temp=()=>mkdtempSync(join(tmpdir(),'runtime-log-'));

test('keeps the newest 2000 lines across runs in a private file',()=>{
 const dir=temp(),path=join(dir,'logs','bot.log');try{
  let log=createRuntimeLog({path,flushIntervalMs:0});for(let i=0;i<2500;i++)log.write('child',`line ${i}\n`);log.close();
  let lines=readFileSync(path,'utf8').trimEnd().split('\n');assert.equal(lines.length,2000);assert.equal(lines[0],'line 500');assert.equal(lines.at(-1),'line 2499');assert.equal(statSync(path).mode&0o777,0o600);
  log=createRuntimeLog({path,flushIntervalMs:0});log.write('child','last after restart\n');log.close();lines=readFileSync(path,'utf8').trimEnd().split('\n');assert.equal(lines.length,2000);assert.equal(lines[0],'line 501');assert.equal(lines.at(-1),'last after restart');
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('handles split UTF-8 and partial lines from multiple output streams',()=>{
 const dir=temp(),path=join(dir,'bot.log');try{const log=createRuntimeLog({path,flushIntervalMs:0});const arabic=Buffer.from('مرحبا بالعالم\n');log.write('out',arabic.subarray(0,3));log.write('out',arabic.subarray(3));log.write('err','خطأ جزئي');log.flush();assert.match(readFileSync(path,'utf8'),/مرحبا بالعالم\nخطأ جزئي/);log.write('err',' اكتمل\n');log.close();assert.match(readFileSync(path,'utf8'),/خطأ جزئي اكتمل/)}finally{rmSync(dir,{recursive:true,force:true})}
});

test('refuses an existing symlink without reading or replacing its target',()=>{
 const dir=temp(),target=join(dir,'private'),path=join(dir,'bot.log');try{writeFileSync(target,'untouched');symlinkSync(target,path);assert.throws(()=>createRuntimeLog({path,flushIntervalMs:0}),/ملفاً عادياً/);assert.equal(readFileSync(target,'utf8'),'untouched')}finally{rmSync(dir,{recursive:true,force:true})}
});

test('bootstrap and child output are privately captured while terminal receives only stages',async()=>{
 const dir=temp(),path=join(dir,'bot.log');try{
  mkdirSync(join(dir,'dist'));writeFileSync(join(dir,'dist','index.mjs'),"console.log('child private output');console.error('child private error');setInterval(()=>{},1000)\n");
  const script=`import {createRuntimeLog} from ${JSON.stringify(new URL('../../bootstrap/runtime-log.mjs',import.meta.url).href)};import {spawnBot} from ${JSON.stringify(new URL('../../infrastructure/process-manager.mjs',import.meta.url).href)};const raw=process.stdout.write.bind(process.stdout);const log=createRuntimeLog({path:${JSON.stringify(path)},flushIntervalMs:10});log.install();console.log('parent private output');console.error('parent private error');const runner=spawnBot(${JSON.stringify(dir)},{outputSink:(s,c)=>log.write(s,c)});raw('[GAME] starting\\n');setTimeout(()=>{runner.stop();setTimeout(()=>{log.close();process.exit(0)},120)},300);`;
  const result=await new Promise((res,rej)=>{const p=spawn(process.execPath,['--input-type=module','-e',script]);let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',rej);p.on('close',code=>res({code,out,err}))});
  assert.equal(result.code,0);assert.equal(result.out,'[GAME] starting\n');assert.equal(result.err,'');const text=readFileSync(path,'utf8');for(const expected of ['parent private output','parent private error','child private output','child private error'])assert.match(text,new RegExp(expected));
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('real bootstrap startup failure is generic in terminal and cannot delete another instance lock',()=>{
 const dir=temp(),project=join(dir,'project'),external=join(dir,'external');try{
  mkdirSync(project);for(const name of ['bootstrap','core','infrastructure','utils','services'])cpSync(join(root,name),join(project,name),{recursive:true});cpSync(join(root,'package.json'),join(project,'package.json'));
  mkdirSync(external,{recursive:true});writeFileSync(join(external,'log.txt'),'off');const opts={cwd:project,encoding:'utf8',env:{...process.env,BOT_EXTERNAL_DEPS_DIR:external},timeout:15000};
  const result=spawnSync(process.execPath,['bootstrap/index.mjs','--no-install','--check-only'],opts);assert.notEqual(result.status,0);assert.match(result.stdout,/سيرفر اللعبة/);assert.match(result.stdout,/تعذّر تشغيل السيرفر/);assert.doesNotMatch(result.stdout+result.stderr,/واتساب|WhatsApp|Baileys|البوت/i);assert.match(readFileSync(join(external,'bot.log'),'utf8'),/فشل التشغيل/);assert.match(readFileSync(join(external,'tunnel.log'),'utf8'),/بدء تشغيل البوت/);assert.equal(existsSync(join(project,'.runtime','bootstrap.pid')),false);
  mkdirSync(join(project,'.runtime'),{recursive:true});writeFileSync(join(project,'.runtime','bootstrap.pid'),String(process.pid));const again=spawnSync(process.execPath,['bootstrap/index.mjs','--no-install'],opts);assert.notEqual(again.status,0);assert.match(again.stdout,/يعمل مسبقاً/);assert.equal(readFileSync(join(project,'.runtime','bootstrap.pid'),'utf8'),String(process.pid));
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('oversized log lines and total file size remain bounded',()=>{
 const dir=temp(),path=join(dir,'bot.log');try{const log=createRuntimeLog({path,flushIntervalMs:0});log.write('one','X'.repeat(400000)+' END\n');for(let i=0;i<200;i++)log.write('other',`${i} `+'z'.repeat(100000)+'\n');log.close();const content=readFileSync(path,'utf8');assert.ok(Buffer.byteLength(content)<=16*1024*1024);assert.ok(content.trimEnd().split('\n').length<=2000);assert.match(content,/199 z/)}finally{rmSync(dir,{recursive:true,force:true})}
});

test('full bootstrap launches an isolated fake server, keeps terminal generic and logs child output', {timeout:20000}, async()=>{
 const dir=temp(),project=join(dir,'project'),external=join(dir,'external');let child;try{
  mkdirSync(project);for(const name of ['bootstrap','core','infrastructure','utils','services'])cpSync(join(root,name),join(project,name),{recursive:true});cpSync(join(root,'package.json'),join(project,'package.json'));
  const put=(path,text)=>{mkdirSync(join(project,path,'..'),{recursive:true});writeFileSync(join(project,path),text)};
  put('core/health.mjs','export function runAllChecks(){}');put('core/config.mjs','export function loadConfig(){};export function applyDefaults(){}');
  put('infrastructure/package-manager.mjs','export async function ensure(){};export function missingDeclaredPackages(){return []}');put('infrastructure/binary-manager.mjs','export async function ensureYtDlp(){};export async function ensureFfmpegStatic(){}');
  for(const [file,fn] of [['pairing-lifecycle','applyPairingLifecyclePatch'],['auto-join','applyAutoJoinPatch'],['receipts-wire','applyReceiptsWire'],['chats-wire','applyChatsWire'],['presence-wire','applyPresenceWire']])put(`bootstrap/${file}.mjs`,`export function ${fn}(){return {changed:false}}`);
  put('bootstrap/compat.mjs','export function ensureNodeCompatibility(){return {changed:false}}');put('bootstrap/ffmpeg.mjs','export async function ensureFfmpeg(){return {ok:false,error:"test"}};export function describeFfmpeg(){return "test"}');
  put('bootstrap/memory-guard.mjs','export function startMemoryGuard(){return {}};export function readMemoryLimitMb(){return 0};export function heapFlagsForLimit(){return []}');
  put('engine/index.mjs','export async function startEngine(){return {stop(){}}}');put('dist/index.mjs',"// RUNTIME_BAILEYS_EXTERNAL_PATCH_V3\nconsole.log('PRIVATE_CHILD_MARKER WhatsApp');console.error('PRIVATE_CHILD_ERROR');console.log('TOKEN_ENV_PRESENT='+Boolean(process.env.TELEGRAM_BOT_TOKEN));setInterval(()=>{},1000)\n");
  const manifest=JSON.parse(readFileSync(join(project,'package.json'),'utf8'));for(const pkg of ['@whiskeysockets/baileys','node-telegram-bot-api','libphonenumber-js','pino','express','qrcode','web-push']){const folder=join(external,'node_modules',pkg);mkdirSync(folder,{recursive:true});writeFileSync(join(folder,'package.json'),JSON.stringify({name:pkg,version:pkg==='@whiskeysockets/baileys'?manifest.dependencies[pkg]:'1.0.0'}))}
  writeFileSync(join(external,'log.txt'),'off');const out=[];child=spawn(process.execPath,['bootstrap/index.mjs','--no-install'],{cwd:project,env:{...process.env,BOT_EXTERNAL_DEPS_DIR:external,TELEGRAM_BOT_TOKEN:'123456789:'+ 'A'.repeat(40)},stdio:['ignore','pipe','pipe']});let output='',errors='';child.stdout.on('data',x=>{output+=x});child.stderr.on('data',x=>{errors+=x});
  await new Promise((res,rej)=>{const end=Date.now()+14000;const t=setInterval(()=>{if(output.includes('خدمة مراقبة السيرفر جاهزة')){clearInterval(t);res()}else if(child.exitCode!==null||Date.now()>end){clearInterval(t);rej(Error('bootstrap did not finish: '+output+' / '+errors))}},50)});
  child.kill('SIGTERM');await new Promise(res=>child.on('close',res));child=null;
  assert.match(output,/TG-BOOTSTRAP-V2/);assert.match(output,/بدأت عملية السيرفر/);assert.match(output,/إيقاف السيرفر/);assert.doesNotMatch(output+errors,/واتساب|WhatsApp|Baileys|البوت|PRIVATE_CHILD/i);
  const log=readFileSync(join(external,'bot.log'),'utf8');assert.match(log,/PRIVATE_CHILD_MARKER WhatsApp/);assert.match(log,/PRIVATE_CHILD_ERROR/);assert.match(log,/TOKEN_ENV_PRESENT=true/);assert.ok(log.trimEnd().split('\n').length<=2000);assert.equal(existsSync(join(project,'.runtime','bootstrap.pid')),false);
 }finally{if(child)child.kill('SIGKILL');rmSync(dir,{recursive:true,force:true})}
});

test('temporary file collision never deletes an unrelated existing file',()=>{
 const dir=temp(),path=join(dir,'bot.log'),collision=`${path}.${process.pid}.1.tmp`;try{writeFileSync(collision,'keep');let warnings=0;const log=createRuntimeLog({path,flushIntervalMs:0,onError:()=>warnings++});assert.equal(readFileSync(collision,'utf8'),'keep');assert.equal(warnings,1);log.write('test','recover\n');log.close();assert.equal(readFileSync(collision,'utf8'),'keep');assert.match(readFileSync(path,'utf8'),/recover/)}finally{rmSync(dir,{recursive:true,force:true})}
});

test('creates control file, copies legacy log only when destination absent, and preserves conflicts',()=>{
 const dir=temp(),path=join(dir,'bot.log'),old=join(dir,'server-control','bot.log'),control=join(dir,'log.txt');try{
  mkdirSync(join(dir,'server-control'));writeFileSync(old,'old entries\n');prepareRuntimeLog({path,legacyPath:old,controlPath:control});assert.equal(readFileSync(path,'utf8'),'old entries\n');assert.equal(readFileSync(old,'utf8'),'old entries\n');assert.equal(readFileSync(control,'utf8'),'on\n');
  writeFileSync(path,'new entries\n');writeFileSync(old,'conflicting old entries\n');writeFileSync(control,'off');prepareRuntimeLog({path,legacyPath:old,controlPath:control});assert.equal(readFileSync(path,'utf8'),'new entries\n');assert.equal(readFileSync(old,'utf8'),'conflicting old entries\n');assert.equal(readFileSync(control,'utf8'),'off');
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('control defaults to on when missing, accepts on and off, and rejects invalid or unsafe files',()=>{
 const dir=temp(),control=join(dir,'log.txt');try{assert.equal(terminalLogEnabled(control),true);writeFileSync(control,' ON \n');assert.equal(terminalLogEnabled(control),true);writeFileSync(control,'off');assert.equal(terminalLogEnabled(control),false);writeFileSync(control,'bad');assert.equal(terminalLogEnabled(control),false);writeFileSync(control,'on'.repeat(100));assert.equal(terminalLogEnabled(control),false);rmSync(control);symlinkSync(join(dir,'missing'),control);assert.equal(terminalLogEnabled(control),false)}finally{rmSync(dir,{recursive:true,force:true})}
});

test('on, off and missing control switch parent and real child terminal output without interrupting file logging', {timeout:10000}, async()=>{
 const dir=temp(),path=join(dir,'bot.log'),control=join(dir,'log.txt'),stage=join(dir,'stage');try{
  mkdirSync(join(dir,'dist'));writeFileSync(join(dir,'dist','index.mjs'),`import {readFileSync} from 'node:fs';setInterval(()=>{try{const v=readFileSync(${JSON.stringify(stage)},'utf8');console.log('CHILD-'+v);console.error('CHILDERR-'+v)}catch{}},35)`);
  const script=`import {writeFileSync,unlinkSync} from 'node:fs';import {createRuntimeLog} from ${JSON.stringify(new URL('../../bootstrap/runtime-log.mjs',import.meta.url).href)};import {spawnBot} from ${JSON.stringify(new URL('../../infrastructure/process-manager.mjs',import.meta.url).href)};const log=createRuntimeLog({path:${JSON.stringify(path)},controlPath:${JSON.stringify(control)},flushIntervalMs:10});log.install();const runner=spawnBot(${JSON.stringify(dir)},{outputSink:(s,c)=>log.write(s,c)});function set(mode){if(mode==='MISSING')unlinkSync(${JSON.stringify(control)});else writeFileSync(${JSON.stringify(control)},mode.toLowerCase());writeFileSync(${JSON.stringify(stage)},mode);console.log('PARENT-'+mode);console.error('PARENTERR-'+mode)}set('ON');setTimeout(()=>set('OFF'),450);setTimeout(()=>set('MISSING'),900);setTimeout(()=>{runner.stop();setTimeout(()=>{log.close();process.exit(0)},150)},1350);`;
  const result=await new Promise((res,rej)=>{const p=spawn(process.execPath,['--input-type=module','-e',script]);let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',rej);p.on('close',code=>res({code,out,err}))});
  assert.equal(result.code,0);for(const s of ['ON','MISSING']){assert.match(result.out,new RegExp('PARENT-'+s));assert.match(result.out,new RegExp('CHILD-'+s));assert.match(result.err,new RegExp('PARENTERR-'+s));assert.match(result.err,new RegExp('CHILDERR-'+s));}assert.doesNotMatch(result.out+result.err,/(?:PARENT|CHILD)(?:ERR)?-OFF/);const text=readFileSync(path,'utf8');for(const s of ['ON','OFF','MISSING'])for(const n of ['PARENT','PARENTERR','CHILD','CHILDERR'])assert.match(text,new RegExp(n+'-'+s));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
