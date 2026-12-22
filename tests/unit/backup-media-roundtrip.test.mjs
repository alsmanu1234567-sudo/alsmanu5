import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createBackupService} from '../../services/developer/backup-service.mjs';
import {validateSnapshot,checksum} from '../../services/developer/settings-backup.mjs';
import {readImageRef} from '../../services/reply-media.mjs';
import {readChannelImage} from '../../services/channel-search.mjs';

const old=process.cwd(), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'backup-media-test-'));
process.chdir(tmp);
test.after(()=>{process.chdir(old);fs.rmSync(tmp,{recursive:true,force:true})});
const uid='111';
const sha=b=>createHash('sha1').update(b).digest('hex');
function mockGithub(){
 const blobs=new Map(),files=new Map();let tree=[],commit='a'.repeat(40),serial=0,advances=0;
 return {hasToken:()=>true,get advances(){return advances},blobs,files,async fetch(url,opts={}){
  const method=opts.method||'GET',arg=opts.body?JSON.parse(opts.body):{};
  if(url==='/repos/owner/private' && method==='GET')return {private:true,default_branch:'main'};
  if(url==='/repos/owner/public' && method==='GET')return {private:false,default_branch:'main'};
  const p=url.replace('/repos/owner/private','');
  if(p.startsWith('/contents/') && method==='GET'){
   const k=decodeURIComponent(p.slice(10).split('?')[0]),b=files.get(k);
   if(!b)throw Error('404 Not Found');return {type:'file',encoding:'base64',content:b.toString('base64'),size:b.length,sha:sha(b)};
  }
  if(p.startsWith('/contents/') && method==='PUT'){
   const k=decodeURIComponent(p.slice(10)),b=Buffer.from(arg.content,'base64');files.set(k,b);return {content:{sha:sha(b)},commit:{branch:'main'}};
  }
  if(p==='/git/ref/heads/main')return {object:{sha:commit}};
  if(p.startsWith('/git/commits/') && method==='GET')return {tree:{sha:'b'.repeat(40)}};
  if(p==='/git/blobs' && method==='POST'){const b=Buffer.from(arg.content,'base64'),id=sha(b);blobs.set(id,b);return {sha:id};}
  if(p.startsWith('/git/blobs/') && method==='GET'){const b=blobs.get(p.slice(11));if(!b)throw Error('missing blob');return {encoding:'base64',content:b.toString('base64')};}
  if(p==='/git/trees' && method==='POST'){tree=arg.tree;return {sha:'c'.repeat(40)}}
  if(p==='/git/commits' && method==='POST')return {sha: (++serial).toString(16).padStart(40,'0')};
  if(p==='/git/refs/heads/main' && method==='PATCH'){commit=arg.sha;advances++;for(const x of tree)files.set(x.path,blobs.get(x.sha));return {object:{sha:commit}};}
  throw Error('Unexpected mock API: '+method+' '+url);
 }};
}
function harness(github) {
 const users={[uid]:{telegramId:uid,msgTemplates:[{text:'x'.repeat(9001)}]}};
 const replies={[uid]:[]}, guard={[uid]:{}},forward={[uid]:null};
 const svc=createBackupService({getAllUsers:()=>Object.values(users),getUser:id=>users[id],saveUser:(id,p)=>{users[id]={...(users[id]||{}),...p}},getReplies:id=>replies[id]||[],setReplies:(id,r)=>{replies[id]=r},guardExport:id=>guard[id],guardImport:(id,g)=>{guard[id]=g;return {applied:Object.keys(g).length}},getForwarding:id=>forward[id],importForwarding:(id,f)=>{forward[id]=f;return {rules:f.rules?.length||0}},github});
 return {svc,users,replies,guard,forward};
}

test('complete GitHub chunked round trip retains multiple types, large text, routes, pictures and group settings',async()=>{
 const root=path.resolve('data/auto-reply-media',uid),channels=path.resolve('data/channel-images');fs.mkdirSync(root,{recursive:true});fs.mkdirSync(channels,{recursive:true});
 const media={image:randomBytes(710000),video:randomBytes(640000),audio:randomBytes(3000)};
 for(const [kind,bytes] of Object.entries(media))fs.writeFileSync(path.join(root,kind+'.'+({image:'png',video:'mp4',audio:'ogg'}[kind])),bytes);
 const channel=Buffer.from([0x89,0x50,0x4e,0x47,1,2,3]);fs.writeFileSync(path.join(channels,'my-channel.img'),channel);
 const gh=mockGithub(),h=harness(gh);
 h.replies[uid]=[{id:'image',image:'local:'+path.join(root,'image.png')},{id:'video',video:'local:'+path.join(root,'video.mp4')},{id:'audio',audio:'local:'+path.join(root,'audio.ogg')},{id:'carousel',data:JSON.stringify({cards:[{imageLocal:'local:'+path.join(root,'image.png')}]})},...Array.from({length:510},(_,i)=>({id:'r'+i,text:'hello'}))];
 h.guard[uid]={'123@g.us':{enabled:true,words:['one'],wordPresets:['a']}};
 h.forward[uid]={rules:[{id:'rule',name:'route',sources:['123@newsletter'],destinations:['123@g.us'],sourceNumber:'12345',enabled:true}],groups:[],channels:[{id:'123@newsletter',name:'My channel',picture:'/api/fw/channel/image/my-channel.img',pictureFile:'my-channel.img'}]};
 const result=await h.svc.githubPush('dev',{repo:'owner/private',path:'backups/a.json',areas:['replies','messages','groupGuard','forwarding']});
 assert.equal(result.media.files,4);assert.ok(result.chunks>1);assert.equal(gh.advances,1);
 const manifest=JSON.parse(gh.files.get('backups/a.json'));assert.equal(manifest.format,'fw-settings-chunked');
 fs.rmSync(root,{recursive:true});fs.rmSync(channels,{recursive:true});h.replies[uid]=[];h.guard[uid]={};h.forward[uid]=null;
 const report=await h.svc.githubPull('dev',{repo:'owner/private',path:'backups/a.json',mode:'replace'});
 assert.deepEqual(report.restored.errors,[]);assert.equal(h.replies[uid].length,514);assert.equal(h.users[uid].msgTemplates[0].text.length,9001);
 for(const [i,kind] of ['image','video','audio'].entries()){const ref=h.replies[uid][i][kind];assert.deepEqual(fs.readFileSync(ref.slice(6)),media[kind]);}
 assert.deepEqual((await readImageRef(uid,h.replies[uid][0].image)).buffer,media.image);
 const nested=JSON.parse(h.replies[uid][3].data).cards[0].imageLocal;assert.deepEqual((await readImageRef(uid,nested)).buffer,media.image);
 assert.equal(h.guard[uid]['123@g.us'].enabled,true);assert.equal(h.forward[uid].rules[0].enabled,false);assert.equal(h.forward[uid].rules[0].needsNumberBinding,true);assert.equal(h.forward[uid].rules[0].sourceNumber,undefined);
 const c=h.forward[uid].channels[0];assert.equal(c.name,'My channel');assert.equal(c.picture,'/api/fw/channel/image/'+c.pictureFile);assert.deepEqual((await readChannelImage(c.pictureFile)).buffer,channel);
});

test('reject public repos, missing media, path escape, corruption and symlinks',async()=>{
 const gh=mockGithub(),h=harness(gh),root=path.resolve('data/auto-reply-media',uid);fs.mkdirSync(root,{recursive:true});
 h.replies[uid]=[{image:'local:'+path.join(root,'missing.png')}];assert.throws(()=>h.svc.snapshot('dev',{areas:['replies']}),/مفقود/);
 h.replies[uid]=[{image:'local:'+path.resolve('other.png')}];assert.throws(()=>h.svc.snapshot('dev',{areas:['replies']}),/خارج/);
 fs.writeFileSync(path.resolve('outside.png'),'secret');fs.symlinkSync(path.resolve('outside.png'),path.join(root,'link.png'));
 h.replies[uid]=[{image:'local:'+path.join(root,'link.png')}];assert.throws(()=>h.svc.snapshot('dev',{areas:['replies']}),/غير آمن/);
 h.replies[uid]=[{id:'r',text:'hi'}];const snap=h.svc.snapshot('dev',{areas:['replies']}).snapshot;
 await assert.rejects(h.svc.githubPush('dev',{repo:'owner/public',path:'a.json',areas:['replies']}),/خاص/);
 snap.users[uid].replies[0].text='tampered';assert.equal(validateSnapshot(snap).ok,false);assert.throws(()=>h.svc.restore('dev',{snapshot:snap}),/بصمة/);
});


test('invalid assets and failed chunk publication cannot silently restore or publish',async()=>{
 const gh=mockGithub(),h=harness(gh),root=path.resolve('data/auto-reply-media',uid);fs.mkdirSync(root,{recursive:true});
 fs.writeFileSync(path.join(root,'safe.png'),randomBytes(710000));
 h.replies[uid]=[{id:'one',image:'local:'+path.join(root,'safe.png'),pinned:true,createdAt:new Date('2024-01-01T00:00:00Z')}];
 const snap=h.svc.snapshot('dev',{areas:['replies']}).snapshot;
 assert.equal(snap.users[uid].replies[0].pinned,true);assert.equal(snap.users[uid].replies[0].createdAt,'2024-01-01T00:00:00.000Z');
 const key=Object.keys(snap.assets)[0];snap.assets[key].data=Buffer.alloc(snap.assets[key].size).toString('base64');snap.checksum=checksum(snap);
 assert.throws(()=>h.svc.restore('dev',{snapshot:snap}),/بصمة مرفق/);
 const delegate=gh.fetch;gh.fetch=async(url,opts)=>{if(url.endsWith('/git/refs/heads/main') && opts?.method==='PATCH')throw Error('simulated branch conflict');return delegate.call(gh,url,opts)};
 await assert.rejects(h.svc.githubPush('dev',{repo:'owner/private',path:'backups/fail.json',areas:['replies']}),/branch conflict/);
 assert.equal(gh.advances,0);assert.equal(gh.files.has('backups/fail.json'),false);
});
