import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createBackupService} from '../../services/developer/backup-service.mjs';
import {readChannelImage} from '../../services/channel-search.mjs';

const prior=process.cwd(), originalExternal=process.env.BOT_EXTERNAL_DEPS_DIR;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'channel-backup-paths-'));
process.chdir(tmp);
test.after(()=>{process.chdir(prior);if(originalExternal===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=originalExternal;fs.rmSync(tmp,{recursive:true,force:true})});
const dir=path.join(tmp,'data','channel-images'),legacy=path.join(tmp,'channel-images'),ext=path.join(tmp,'external'),filename='120363403737284249.img';
const png=Buffer.from([137,80,78,71,13,10,26,10,0,1,2,3]);
function reset(){fs.rmSync(path.join(tmp,'data'),{recursive:true,force:true});fs.rmSync(legacy,{recursive:true,force:true});fs.rmSync(ext,{recursive:true,force:true});delete process.env.BOT_EXTERNAL_DEPS_DIR;fs.mkdirSync(path.dirname(dir),{recursive:true});}
function harness(){
 let forward={channels:[{id:'120363403737284249@newsletter',name:'Channel',pictureFile:filename,picture:'/api/fw/channel/image/'+filename}],rules:[],groups:[]};
 const backup=createBackupService({getAllUsers:()=>[{telegramId:'111'}],getUser:()=>({}),getForwarding:()=>forward,importForwarding:(id,v)=>{forward=v;return {rules:0}}});
 return {backup,get forward(){return forward}};
}
test('channel images in a symlinked storage directory can be backed up and restored',async()=>{
 reset();const external=path.join(ext,'channel-images');fs.mkdirSync(external,{recursive:true});fs.symlinkSync(external,dir,'dir');fs.writeFileSync(path.join(external,filename),png);
 const h=harness(),snap=h.backup.snapshot('dev',{areas:['forwarding']}).snapshot;
 assert.equal(snap.mediaSummary.files,1);fs.unlinkSync(path.join(external,filename));
 const report=h.backup.restore('dev',{snapshot:snap,mode:'replace'});assert.deepEqual(report.errors,[]);
 const saved=h.forward.channels[0].pictureFile;assert.deepEqual((await readChannelImage(saved)).buffer,png);assert.ok(fs.existsSync(path.join(external,saved)));
});
test('find exact referenced image in older project and external storage roots',()=>{
 reset();fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(legacy,{recursive:true});fs.writeFileSync(path.join(legacy,filename),png);
 let snap=harness().backup.snapshot('dev',{areas:['forwarding']}).snapshot;assert.equal(snap.mediaSummary.files,1);
 fs.unlinkSync(path.join(legacy,filename));process.env.BOT_EXTERNAL_DEPS_DIR=ext;fs.mkdirSync(path.join(ext,'channel-images'),{recursive:true});fs.writeFileSync(path.join(ext,'channel-images',filename),png);
 snap=harness().backup.snapshot('dev',{areas:['forwarding']}).snapshot;assert.equal(snap.mediaSummary.files,1);
});
test('missing images are not silently omitted and linked files cannot escape trusted roots',()=>{
 reset();fs.mkdirSync(dir,{recursive:true});const h=harness();assert.throws(()=>h.backup.snapshot('dev',{areas:['forwarding']}),/تعذر العثور على صورة القناة/);
 const outside=path.join(tmp,'secret');fs.writeFileSync(outside,'secret');fs.symlinkSync(outside,path.join(dir,filename));
 assert.throws(()=>h.backup.snapshot('dev',{areas:['forwarding']}),/غير آمن/);
});
