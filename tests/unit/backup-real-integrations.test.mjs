import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const base=fs.mkdtempSync(path.join(os.tmpdir(),'backup-real-'));process.env.BOT_EXTERNAL_DEPS_DIR=base;
const data=path.join(base,'bot-data');fs.mkdirSync(data,{recursive:true});
fs.writeFileSync(path.join(data,'forward-rules.json'),'[]');fs.writeFileSync(path.join(data,'forward-chats.json'),'{"groups":[],"channels":[]}');
const forward=await import('../../dist/forward.mjs');
const guard=await import('../../services/group-guard.mjs');
test.after(()=>fs.rmSync(base,{recursive:true,force:true}));
test('actual forwarding import/export preserves channel fields and replace removes old rules',()=>{
 const uid='555';
 forward.importForwarding(uid,{rules:[{id:'old',sources:['c@newsletter'],destinations:['g@g.us']}],channels:[{id:'c@newsletter',name:'Channel',pictureFile:'cache.img',picture:'/api/fw/channel/image/cache.img',description:'desc'}]},{replace:true});
 let out=forward.exportForwarding(uid);assert.equal(out.channels[0].pictureFile,'cache.img');assert.equal(out.channels[0].name,'Channel');assert.equal(out.rules.length,1);
 forward.importForwarding(uid,{rules:[{id:'new',sources:['c@newsletter'],destinations:['g@g.us'],enabled:false,needsNumberBinding:true}],channels:[{id:'c@newsletter',name:'Updated',pictureFile:'updated.img',picture:'/api/fw/channel/image/updated.img'}]},{replace:true});
 out=forward.exportForwarding(uid);assert.deepEqual(out.rules.map(r=>r.id),['new']);assert.equal(out.rules[0].enabled,false);assert.equal(out.channels[0].pictureFile,'updated.img');assert.equal(out.channels[0].picture,'/api/fw/channel/image/updated.img');
});
test('actual guard export/import retains settings and excludes whitelist and warnings',()=>{
 const id='777',gid='120363123@g.us';
 guard.updateGroupConfig(id,gid,{enabled:true,wordGuard:true,words:['blocked'],wordPresets:[],maxWarnings:3,whitelist:['123@s.whatsapp.net']});
 const exported=guard.exportGuardSettings(id);assert.equal(exported[gid].enabled,true);assert.deepEqual(exported[gid].words,['blocked']);assert.equal(exported[gid].whitelist,undefined);
 guard.updateGroupConfig(id,gid,{enabled:false,words:[]});const result=guard.importGuardSettings(id,exported,{replace:true});assert.equal(result.applied,1);assert.equal(guard.getGroupConfig(id,gid).enabled,true);assert.deepEqual(guard.getGroupConfig(id,gid).words,['blocked']);
});
