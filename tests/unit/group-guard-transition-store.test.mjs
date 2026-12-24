import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {createGuardTransitionStore} from '../../services/group-guard-transition-store.mjs';
const group='120363000000000111@g.us';
test('fresh transition requires explicit confirmation and stays isolated by owner, source and group after restart',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'guard-transition-'));
 try {
  const s=createGuardTransitionStore({root});assert.equal(s.read('101','num_A',group),null);
  assert.throws(()=>s.prepare({uid:'101',numberId:'num_A',groupJid:group}),/تأكيد/);
  assert.throws(()=>s.prepare({uid:'../101',numberId:'num_A',groupJid:group,confirmed:true}),/غير صالحة/);
  const p=s.prepare({uid:'101',numberId:'num_A',groupJid:group,confirmed:true});assert.equal(p.status,'prepared');assert.equal(p.strategy,'fresh');
  assert.deepEqual(s.prepare({uid:'101',numberId:'num_A',groupJid:group,confirmed:true}),p);
  assert.equal(s.read('101','num_B',group),null);assert.equal(s.read('202','num_A',group),null);assert.equal(s.read('101','num_A','120363000000000112@g.us'),null);
  const url=new URL('../../services/group-guard-transition-store.mjs',import.meta.url).href;
  const code=`import {createGuardTransitionStore} from ${JSON.stringify(url)};console.log(JSON.stringify(createGuardTransitionStore({root:${JSON.stringify(root)}}).read('101','num_A',${JSON.stringify(group)})));`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8'});assert.equal(child.status,0,child.stderr);assert.deepEqual(JSON.parse(child.stdout),p);
 } finally {fs.rmSync(root,{recursive:true,force:true})}
});
test('damaged or mismatched transition never silently falls back to legacy',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'guard-transition-corrupt-'));
 try {
  const s=createGuardTransitionStore({root}),p=s.prepare({uid:'101',numberId:'num_A',groupJid:group,confirmed:true});
  const file=path.join(root,'101','num_A',Buffer.from(group).toString('base64url')+'.json');
  fs.writeFileSync(file,'{broken');assert.throws(()=>s.read('101','num_A',group),/تالف/);
  fs.writeFileSync(file,JSON.stringify({...p,numberId:'num_B'}));assert.throws(()=>s.read('101','num_A',group),/غير متطابق/);
 } finally {fs.rmSync(root,{recursive:true,force:true})}
});


test('transition store refuses symlinked owner or record paths',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'guard-transition-symlink-'));
 try {
  const s=createGuardTransitionStore({root});fs.mkdirSync(path.join(root,'202'));fs.mkdirSync(path.join(root,'202','num_A'));
  fs.symlinkSync(path.join(root,'202'),path.join(root,'101'));
  assert.throws(()=>s.read('101','num_A',group),/غير آمن/);assert.throws(()=>s.prepare({uid:'101',numberId:'num_A',groupJid:group,confirmed:true}),/غير آمن/);
  fs.unlinkSync(path.join(root,'101'));fs.mkdirSync(path.join(root,'101'));fs.mkdirSync(path.join(root,'101','num_A'));
  const outside=path.join(root,'foreign');fs.writeFileSync(outside,'SECRET');
  const file=path.join(root,'101','num_A',Buffer.from(group).toString('base64url')+'.json');fs.symlinkSync(outside,file);
  assert.throws(()=>s.read('101','num_A',group));assert.equal(fs.readFileSync(outside,'utf8'),'SECRET');
 } finally {fs.rmSync(root,{recursive:true,force:true});}
});
