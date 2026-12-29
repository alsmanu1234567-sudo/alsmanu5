import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createTunnelRetryState} from '../../services/tunnel-retry-state.mjs';

test('429 cooldown persists across restarts, increases, and clears on success',()=>{
 const dir=mkdtempSync(join(tmpdir(),'retry-state-'));let now=1000000;
 try{
  let state=createTunnelRetryState({dir,now:()=>now,random:()=>0});
  assert.equal(state.limited().delay,120000);assert.equal(state.remaining(),120000);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'tunnel-retry.json'),'utf8')),{until:1120000,failures:1});
  if(process.platform!=='win32')assert.equal(statSync(join(dir,'tunnel-retry.json')).mode&0o777,0o600);
  now+=10000;state=createTunnelRetryState({dir,now:()=>now,random:()=>0});assert.equal(state.remaining(),110000);
  now+=110000;assert.equal(state.limited().delay,240000);now+=240000;
  assert.equal(state.limited().delay,480000);now+=480000;
  assert.equal(state.limited().delay,900000);state.clear();
  assert.deepEqual(createTunnelRetryState({dir,now:()=>now}).snapshot(),{until:0,failures:0});
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('invalid or symlink state is not followed; disk failure retains in-process cooldown',()=>{
 const dir=mkdtempSync(join(tmpdir(),'retry-symlink-'));try{
  const target=join(dir,'target');writeFileSync(target,'keep');symlinkSync(target,join(dir,'tunnel-retry.json'));
  let warnings=0;const s=createTunnelRetryState({dir,now:()=>1000,random:()=>0,onError:()=>warnings++});
  assert.equal(s.remaining(),0);assert.ok(warnings>=1);assert.equal(readFileSync(target,'utf8'),'keep');
  // Atomic rename replaces the symlink itself, never writes its target.
  const out=s.limited();assert.equal(out.delay,120000);assert.equal(s.remaining(),120000);assert.equal(readFileSync(target,'utf8'),'keep');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
