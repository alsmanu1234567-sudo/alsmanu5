import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {ownedSessionDirectories,selectOwnedSessionDirectory} from '../../services/owned-session-directories.mjs';
test('session export enumerates only explicit owner directories and excludes symlinks and unassigned data',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'owned-sessions-'));
 try {
  for(const name of ['101','101_249111111111','101_cod_249222222222','202_249333333333','1012_249444444444','249111111111']) {
   fs.mkdirSync(path.join(root,name));fs.writeFileSync(path.join(root,name,'creds.json'),'{}');
  }
  fs.mkdirSync(path.join(root,'101_empty'));
  fs.symlinkSync(path.join(root,'202_249333333333'),path.join(root,'101_alias'));
  fs.mkdirSync(path.join(root,'101_credential_link'));fs.symlinkSync(path.join(root,'202_249333333333','creds.json'),path.join(root,'101_credential_link','creds.json'));
  assert.deepEqual(ownedSessionDirectories(root,'101'),['101','101_249111111111','101_cod_249222222222']);
  assert.deepEqual(ownedSessionDirectories(root,'202'),['202_249333333333']);
  assert.deepEqual(ownedSessionDirectories(root,'999'),[]);assert.deepEqual(ownedSessionDirectories(root,'../101'),[]);
 } finally {fs.rmSync(root,{recursive:true,force:true});}
});

test('explicit session export never falls back to a different number',()=>{
 const dirs=['101_A','101_B'];assert.equal(selectOwnedSessionDirectory(dirs,'101_B'),'101_B');
 assert.throws(()=>selectOwnedSessionDirectory(dirs,'202_C'),/لا تخص/);assert.throws(()=>selectOwnedSessionDirectory(dirs,''),/صراحة/);
 assert.equal(selectOwnedSessionDirectory(['101_A'],''),'101_A');
});

test('production Telegram export uses only the owned-session enumerator',()=>{
 const index=fs.readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const start=index.indexOf('async function exportSessionFile('),end=index.indexOf('async function importSessionFile(',start);
 assert.ok(start>0 && end>start);const body=index.slice(start,end);
 assert.match(body,/const keys = _sessionKeysFor\(userId\)/);
 assert.doesNotMatch(body,/readdirSync\(WA_SESSIONS_ROOT\)/);
 const bridge=index.slice(index.indexOf('sendExport: async (uid, key) =>'),index.indexOf('}, devDiag:',index.indexOf('sendExport: async (uid, key) =>')));
 assert.match(bridge,/selectOwnedSessionDirectory\(dirs,key\)/);assert.match(bridge,/if \(!entry\.isFile\(\)\) continue/);
});
