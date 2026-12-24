import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createZip,readZip} from '../../services/zip-lite.mjs';import {importNewOwnedSession} from '../../services/safe-session-import.mjs';
const archive=(id,extra=[])=>createZip([{name:'creds.json',data:Buffer.from(JSON.stringify({me:{id}}))},...extra]);
test('existing sessions, symlinks, invalid identities and corrupt archives never overwrite existing data',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'session-import-safe-'));
 try {
  const old=path.join(root,'101_249100000001');fs.mkdirSync(old);fs.writeFileSync(path.join(old,'creds.json'),'KEEP');
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:archive('249100000001:2@s.whatsapp.net')}),/توجد جلسة/);
  assert.equal(fs.readFileSync(path.join(old,'creds.json'),'utf8'),'KEEP');
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:archive('249100000002@s.whatsapp.net'),requestedPhone:'249100000001'}),/لا يطابق/);
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:archive('249100000002@lid')}),/إثبات/);
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:Buffer.from('broken')}));
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:archive('249100000002@s.whatsapp.net',[{name:'creds.json',data:Buffer.from('{}')}])}),/مكررة/);
  const badManifest=archive('249100000002@s.whatsapp.net',[{name:'_vault-manifest.json',data:Buffer.from(JSON.stringify({phone:'249100000002',files:[{name:'creds.json',size:0,sha256:'wrong'}]}))}]);
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:badManifest}),/فشل التحقق/);
  fs.symlinkSync(path.join(root,'missing'),path.join(root,'101_249100000003'));
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:archive('249100000003@s.whatsapp.net')}),/توجد جلسة/);
  assert.equal(fs.readFileSync(path.join(old,'creds.json'),'utf8'),'KEEP');
 } finally {fs.rmSync(root,{recursive:true,force:true})}
});
test('new verified PN session is staged and installed without touching old directories',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'session-import-new-'));
 try {
  const other=path.join(root,'202_249100000002');fs.mkdirSync(other);fs.writeFileSync(path.join(other,'creds.json'),'FOREIGN');
  const zip=archive('249100000002:4@s.whatsapp.net',[{name:'pre-key-1.json',data:Buffer.from('{}')}]);
  assert.deepEqual(importNewOwnedSession({root,uid:'101',zip,requestedPhone:'+249100000002'}),{key:'101_249100000002',written:2});
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'101_249100000002','creds.json'))).me.id,'249100000002:4@s.whatsapp.net');
  assert.equal(fs.readFileSync(path.join(other,'creds.json'),'utf8'),'FOREIGN');
  assert.equal(fs.readdirSync(root).some(x=>x.startsWith('.import-staging-')),false);
 } finally {fs.rmSync(root,{recursive:true,force:true})}
});
test('ZIP output limits reject oversized declared and inflated data',()=>{
 const zip=createZip([{name:'big',data:Buffer.alloc(2*1024*1024)}]);
 assert.throws(()=>readZip(zip,{maxEntryBytes:1024,maxTotalBytes:2048,maxEntries:10}),/حجم ZIP/);
 assert.throws(()=>readZip(zip,{maxEntries:0}),/عدد ملفات/);
 const tampered=Buffer.from(zip),central=tampered.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
 tampered.writeUInt32LE(1,22);tampered.writeUInt32LE(1,central+24);
 assert.throws(()=>readZip(tampered,{maxEntryBytes:1024,maxTotalBytes:2048,maxEntries:10}));
});


test('failed installation cleans its own empty reservation without touching existing data',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'session-import-fail-')),original=fs.renameSync;
 try {
  fs.mkdirSync(path.join(root,'202_old'));fs.writeFileSync(path.join(root,'202_old','creds.json'),'KEEP');
  fs.renameSync=()=>{throw Error('simulated rename failure');};
  assert.throws(()=>importNewOwnedSession({root,uid:'101',zip:archive('249100000005@s.whatsapp.net')}),/rename failure/);
  assert.equal(fs.existsSync(path.join(root,'101_249100000005')),false);
  assert.equal(fs.readdirSync(root).some(x=>x.startsWith('.import-staging-')),false);
  assert.equal(fs.readFileSync(path.join(root,'202_old','creds.json'),'utf8'),'KEEP');
 } finally {fs.renameSync=original;fs.rmSync(root,{recursive:true,force:true});}
});
