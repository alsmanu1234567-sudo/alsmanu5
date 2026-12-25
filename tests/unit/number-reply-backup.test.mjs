import test from 'node:test';import assert from 'node:assert/strict';
import {createNumberReplyBackup} from '../../services/developer/number-reply-backup.mjs';
import {buildSnapshot,restoreSnapshot,validateSnapshot} from '../../services/developer/settings-backup.mjs';
test('number reply snapshots keep isolated phone identities and restore by number, not id or list order',()=>{
 const rows={'111':[{id:'oldA',number:'+249900000001'},{id:'oldB',number:'+249900000002'}]};const data={oldA:[{id:'a',type:'image',trigger:'hi',image:'x'}],oldB:[{id:'b',type:'button',trigger:'bye',buttons:[{text:'ok'}]}]};const settings={oldA:{x:true},oldB:{}};
 const store={read:(_u,id)=>structuredClone(data[id]||[]),readSettings:(_u,id)=>structuredClone(settings[id]||{}),replace:(_u,id,v)=>{data[id]=structuredClone(v)},replaceSettings:(_u,id,v)=>{settings[id]=structuredClone(v)}};
 const x=createNumberReplyBackup({getUserNumbers:u=>rows[u]||[],store});
 const snap=buildSnapshot({userIds:['111'],getUser:()=>({}),getReplies:()=>[],getNumberReplyProfiles:x.collect,areas:['replies'],complete:true});
 assert.ok(validateSnapshot(snap).ok);assert.equal(snap.counts.replies,2);assert.equal(snap.users['111'].numberReplyProfiles.length,2);
 rows['111']=[{id:'newB',number:'+249900000002'},{id:'newA',number:'+249900000001'}];data.newA=[{id:'keep',trigger:'keep'}];data.newB=[];settings.newA={x:false};settings.newB={};
 const report=restoreSnapshot(snap,{getUser:()=>({}),getReplies:()=>[],setReplies:()=>{},restoreNumberReplyProfiles:x.restore,areas:['replies'],mode:'merge'});
 assert.equal(report.numberReplies,2);assert.deepEqual(data.newA.map(x=>x.id),['keep','a']);assert.deepEqual(data.newB.map(x=>x.id),['b']);assert.equal(settings.newA.x,false);
});
test('missing and duplicate target numbers cannot be rebound to another number',()=>{
 const rows={'1':[{id:'x',number:'+249900000001'}]};let writes=0;
 const store={read:()=>[],readSettings:()=>({}),replace:()=>writes++,replaceSettings:()=>writes++};const x=createNumberReplyBackup({getUserNumbers:u=>rows[u],store});
 assert.deepEqual(x.restore('1',[{phone:'249900000002',replies:[{id:'q'}]}]).skipped,['249900000002']);assert.equal(writes,0);
 assert.throws(()=>x.restore('1',[{phone:'249900000001',replies:[]},{phone:'249900000001',replies:[]} ]));assert.equal(writes,0);
});

test('per-number media is packed and restored to the matching new number directory',async()=>{
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const {packBackupMedia,hydrateBackupMedia}=await import('../../services/developer/backup-media.mjs');
 const old=process.cwd(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'number-media-'));process.chdir(tmp);
 try {
  const original=path.resolve('data/auto-reply-media/111/numbers/oldA');fs.mkdirSync(original,{recursive:true});fs.writeFileSync(path.join(original,'photo.png'),'photo-content');
  const snap=buildSnapshot({userIds:['111'],getUser:()=>({}),getReplies:()=>[],areas:['replies'],complete:true,getNumberReplyProfiles:()=>[{phone:'249900000001',numberId:'oldA',replies:[{id:'pic',image:'local:'+path.join(original,'photo.png')}],settings:{}}]});
  const packed=packBackupMedia(snap);assert.equal(packed.mediaSummary.files,1);fs.rmSync(original,{recursive:true});
  const restored=hydrateBackupMedia(packed,{resolveNumberId:()=> 'newA'});const ref=restored.users['111'].numberReplyProfiles[0].replies[0].image;
  assert.match(ref,/\/numbers\/newA\//);assert.equal(fs.readFileSync(ref.slice(6),'utf8'),'photo-content');
  assert.throws(()=>packBackupMedia(buildSnapshot({userIds:['111'],getUser:()=>({}),getReplies:()=>[],areas:['replies'],complete:true,getNumberReplyProfiles:()=>[{phone:'249900000001',numberId:'newA',replies:[{image:'local:'+path.resolve('elsewhere.png')}]}]})),/خارج|مفقود/);
 }finally{process.chdir(old);fs.rmSync(tmp,{recursive:true,force:true})}
});
