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
function harness(github){
 let forward={channels:[{id:'120363403737284249@newsletter',name:'Channel',pictureFile:filename,picture:'/api/fw/channel/image/'+filename}],rules:[],groups:[]};
 const backup=createBackupService({getAllUsers:()=>[{telegramId:'111'}],getUser:()=>({}),getForwarding:()=>forward,importForwarding:(id,v)=>{forward=v;return {rules:0}},github});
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
test('missing channel image alone is skipped with warning; other pictures and data survive push and restore',async()=>{
 reset();fs.mkdirSync(dir,{recursive:true});const good='present.img';fs.writeFileSync(path.join(dir,good),png);
 let uploaded;
 const github={fetch:async(url,opts={})=>{
   if(url==='/repos/o/private')return {private:true,default_branch:'main'};
   if(!opts.method) throw Error('404 Not Found');
   if(opts.method==='PUT'){uploaded=JSON.parse(Buffer.from(JSON.parse(opts.body).content,'base64').toString());return {content:{sha:'a'.repeat(40)},commit:{branch:'main'}};}
   throw Error('unexpected');
 }};
 const h=harness(github);h.forward.channels.push({id:'present@newsletter',name:'Present',pictureFile:good,picture:'/api/fw/channel/image/'+good});
 h.forward.rules.push({id:'rule',sources:['present@newsletter'],destinations:['x@g.us']});
 const res=await h.backup.githubPush('dev',{repo:'o/private',path:'backups/test.json',areas:['forwarding']});
 assert.equal(res.media.files,1);assert.match(res.media.warnings.join(' '),/صورة قناة مفقودة/);assert.match(res.media.warnings.join(' '),new RegExp(filename.replace('.','\\.')));
 const [missing,existing]=uploaded.users['111'].forwarding.channels;
 assert.equal(missing.name,'Channel');assert.equal(missing.pictureFile,undefined);assert.equal(missing.picture,undefined);
 assert.match(existing.pictureFile,/^backup-asset:/);assert.equal(uploaded.users['111'].forwarding.rules.length,1);
 assert.equal(h.forward.channels[0].pictureFile,filename,'do not modify current live configuration');
 const report=h.backup.restore('dev',{snapshot:uploaded,mode:'replace'});assert.deepEqual(report.errors,[]);
 assert.equal(h.forward.channels[0].name,'Channel');assert.equal(h.forward.channels[0].pictureFile,undefined);
 assert.deepEqual((await readChannelImage(h.forward.channels[1].pictureFile)).buffer,png);
});
test('unsafe paths and linked files are never treated as missing images',()=>{
 reset();fs.mkdirSync(dir,{recursive:true});const h=harness();
 const outside=path.join(tmp,'secret');fs.writeFileSync(outside,'secret');fs.symlinkSync(outside,path.join(dir,filename));
 assert.throws(()=>h.backup.snapshot('dev',{areas:['forwarding']}),/غير آمن/);
 h.forward.channels[0].pictureFile='../secret.img';assert.throws(()=>h.backup.snapshot('dev',{areas:['forwarding']}),/غير صالح/);
 reset();fs.writeFileSync(dir,'not a directory');const h2=harness();assert.throws(()=>h2.backup.snapshot('dev',{areas:['forwarding']}),/ENOTDIR/);
});
