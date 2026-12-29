import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync,symlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createTunnelDiagnostics,redactTunnelLog} from '../../services/tunnel-diagnostics.mjs';

const temp=()=>mkdtempSync(join(tmpdir(),'tunnel-logging-'));

test('creates a private log, retains previous runs, and redacts common credentials',()=>{
 const dir=temp();try{
  const log=createTunnelDiagnostics({dir});
  assert.equal(log.write('bootstrap','بدء التشغيل'),true);
  assert.equal(log.write('manager','authorization=Bearer ABCSECRETVALUE password="my secret phrase" token=secret123 https://abc.example/test?token=bad'),true);
  const second=createTunnelDiagnostics({dir});second.write('health','HTTP 503');
  const text=readFileSync(join(dir,'tunnel.log'),'utf8');
  assert.match(text,/بدء التشغيل/);assert.match(text,/HTTP 503/);assert.match(text,/\[محجوب\]/);
  for(const secret of ['ABCSECRETVALUE','my secret phrase','secret123','abc.example','token=bad'])assert.ok(!text.includes(secret),secret);
  if(process.platform!=='win32')assert.equal(statSync(join(dir,'tunnel.log')).mode&0o777,0o600);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('stream capture assembles chunks before redacting and never writes partial secrets',()=>{
 const dir=temp();try{
  const log=createTunnelDiagnostics({dir}),stream=log.capture('cloudflared-err');
  stream.write(Buffer.from('ERR token=se'));assert.equal(existsSync(log.path),false);
  stream.write(Buffer.from('cret-very-private protocol=http2\nWRN Bearer MORE'));stream.write(Buffer.from('PRIVATE\n'));
  stream.write(Buffer.from('pending password=THIR'));stream.write(Buffer.from('DSECRET'));stream.end();
  const text=readFileSync(log.path,'utf8');assert.match(text,/protocol=http2/);
  for(const secret of ['secret-very-private','MOREPRIVATE','THIRDSECRET'])assert.ok(!text.includes(secret),secret);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('rotates logs with bounded size, and handles oversize lines without leaking fragments',()=>{
 const dir=temp();try{
  const log=createTunnelDiagnostics({dir,maxBytes:1024,backups:2});
  for(let i=0;i<200;i++)assert.equal(log.write('health',`entry-${i} `+'x'.repeat(100)),true);
  for(const name of ['tunnel.log','tunnel.log.1','tunnel.log.2'])assert.ok(statSync(join(dir,name)).size<=1024,name);
  assert.ok(!existsSync(join(dir,'tunnel.log.3')));
  const stream=log.capture('cloudflared');stream.write('password=prefix'+'a'.repeat(20000));stream.write('SECRET\n');stream.end();
  const contents=['tunnel.log','tunnel.log.1','tunnel.log.2'].map(f=>readFileSync(join(dir,f),'utf8')).join('');
  assert.match(contents,/سطر طويل حُذف/);assert.doesNotMatch(contents,/prefix|SECRET/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('refuses symlink log targets without affecting the target',()=>{
 const dir=temp();try{
  const target=join(dir,'target'),path=join(dir,'tunnel.log');writeFileSync(target,'leave untouched');symlinkSync(target,path);
  let warnings=0;const log=createTunnelDiagnostics({dir,onError:()=>warnings++});
  assert.equal(log.write('health','hello'),false);assert.equal(warnings,1);assert.equal(readFileSync(target,'utf8'),'leave untouched');
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('redacts common JSON, Basic auth, JWT and long hex forms',()=>{
 const source='{"token":"SOME-TOKEN-SECRET"} Authorization: Basic bXktcGFzc3dvcmQ= cookie=session-99 '+ 'b'.repeat(64)+' eyJhbGciOi123456.abcdefghijk.abcdefghijk';
 const text=redactTunnelLog(source);
 for(const secret of ['SOME-TOKEN-SECRET','bXktcGFzc3dvcmQ=','session-99','b'.repeat(64),'eyJhbGciOi123456.abcdefghijk.abcdefghijk'])assert.ok(!text.includes(secret),secret);
});
