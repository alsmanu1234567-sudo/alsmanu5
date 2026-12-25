import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {quarantineOwnedSession} from '../../services/session-quarantine.mjs';
test('only selected owned session is stopped and quarantined',async()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'sessions-del-'));const root=path.join(parent,'wa-sessions');fs.mkdirSync(root);try{
  for(const k of ['111_123456789','111_987654321','222_123456789']){fs.mkdirSync(path.join(root,k));fs.writeFileSync(path.join(root,k,'creds.json'),'{}');}
  const calls=[];const r=await quarantineOwnedSession({root,uid:'111',key:'111_123456789',stop:async(u,k)=>calls.push([u,k])});
  assert.equal(r.quarantined,true);assert.deepEqual(calls,[['111','111_123456789']]);assert.equal(fs.existsSync(path.join(root,'111_123456789')),false);
  assert.ok(fs.existsSync(path.join(root,'111_987654321','creds.json')));assert.ok(fs.existsSync(path.join(root,'222_123456789','creds.json')));
  assert.equal(fs.readdirSync(path.join(parent,'_deleted_sessions')).length,1);
  await assert.rejects(()=>quarantineOwnedSession({root,uid:'111',key:'222_123456789',stop:async()=>{throw Error('must not run')}}));
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
});
test('failed stop keeps original session and unsafe quarantine is rejected',async()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'sessions-del-'));const root=path.join(parent,'wa-sessions');fs.mkdirSync(root);try{
  fs.mkdirSync(path.join(root,'111_123456789'));fs.writeFileSync(path.join(root,'111_123456789','creds.json'),'{}');
  await assert.rejects(()=>quarantineOwnedSession({root,uid:'111',key:'111_123456789',stop:async()=>{throw Error('stop failed')}}));
  assert.ok(fs.existsSync(path.join(root,'111_123456789','creds.json')));
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
});
