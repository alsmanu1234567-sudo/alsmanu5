import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createNumberReplyStore} from '../../services/number-reply-store.mjs';
import {createNumberReplyWebService} from '../../services/number-reply-web-service.mjs';

function setup() {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'number-replies-'));
 const owned=new Map([['101',new Set(['num_A','num_B'])],['202',new Set(['num_A'])]]);
 const resolver={resolve(uid,id,{requireConnected}={}){assert.equal(requireConnected,false);if(!owned.get(uid)?.has(id))throw Error('not owned');return {uid,numberId:id,phone:'+249100000001',socket:null};}};
 const store=createNumberReplyStore({root,numberResolver:resolver});
 const legacy=new Map([['101',[{id:'old',replyType:'text',replyContent:'unassigned'}]]]);
 const service=createNumberReplyWebService({store,numberResolver:resolver,inMemoryDB:{autoReplies:legacy},getUserNumbers:uid=>[...(owned.get(uid)||[])].map(id=>({id})),updateNumber:()=>true,getUser:()=>({}),saveUser:()=>{}});
 return {root,owned,resolver,store,legacy,service,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}
const text={trigger:'hello',triggerType:'exact',replyType:'text',replyContent:'world',target:'all',scope:'both'};
test('number scopes, authenticated users and unassigned old replies stay separate',()=>{
 const x=setup();try{
  const a=x.service.forNumber('101','num_A'),b=x.service.forNumber('101','num_B'),c=x.service.forNumber('202','num_A');
  const ra=a.save('101',{...text,replyContent:'A'}),rb=b.save('101',{...text,replyContent:'B'});c.save('202',{...text,replyContent:'C'});
  assert.deepEqual(a.list('101').map(r=>r.replyContent),['A']);assert.deepEqual(b.list('101').map(r=>r.replyContent),['B']);assert.deepEqual(c.list('202').map(r=>r.replyContent),['C']);
  assert.throws(()=>a.list('202'),/مالك/);assert.throws(()=>b.delete('101',ra.id),/غير موجود/);assert.throws(()=>x.service.forNumber('202','num_B'),/not owned/);
  const copy=a.duplicate('101',ra.id);a.toggle('101',copy.id,true);a.save('101',{...ra,replyContent:'edited'});assert.equal(a.list('101')[0].replyContent,'edited');
  a.setExclusions('101',ra.id,['12345@g.us']);a.addExclusion('101',ra.id,'123456789@s.whatsapp.net');a.removeExclusion('101',ra.id,'12345@g.us');assert.deepEqual(a.exclusions('101',ra.id).blockedChats,['123456789@s.whatsapp.net']);
  a.bulk('101',{ids:[copy.id],action:'delete'});a.delete('101',ra.id);assert.equal(a.list('101').length,0);assert.equal(b.list('101')[0].id,rb.id);
  assert.deepEqual(x.legacy.get('101'),[{id:'old',replyType:'text',replyContent:'unassigned'}]);
 }finally{x.cleanup()}
});
test('store roundtrips arbitrary nested reply types and survives a fresh process',()=>{
 const x=setup();try{
  const types=['text','image','video','audio','document','sticker','button_quick','button_list','button_url','carousel','album','poll','location','contact','xo','ai','rotating','morphing','html','view_once','poll_result'];
  const replies=types.map((type,i)=>({id:`id-${i}`,replyType:type,replyContent:JSON.stringify({cards:[{imageLocal:'local:example',entries:[{label:'one'}]}]}),advanced:{nested:[i,false,null]}}));
  x.store.replace('101','num_A',replies);replies[0].advanced.nested[0]=999;const first=x.store.read('101','num_A');assert.equal(first[0].advanced.nested[0],0);first[0].replyContent='mutated';assert.notEqual(x.store.read('101','num_A')[0].replyContent,'mutated');
  const url=new URL('../../services/number-reply-store.mjs',import.meta.url).href;
  const script=`import {createNumberReplyStore} from ${JSON.stringify(url)};const s=createNumberReplyStore({root:process.argv[1],numberResolver:{resolve:(uid,numberId)=>({uid,numberId})}});console.log(JSON.stringify(s.read('101','num_A')))`;
  const proc=spawnSync(process.execPath,['--input-type=module','-e',script,x.root],{encoding:'utf8'});assert.equal(proc.status,0,proc.stderr);assert.deepEqual(JSON.parse(proc.stdout).map(r=>r.replyType),types);
 }finally{x.cleanup()}
});
test('refuses corruption, foreign ownership, symlink target and revoked access without overwriting',()=>{
 const x=setup();try{
  x.store.replace('101','num_A',[{id:'saved'}]);const file=path.join(x.root,'101','num_A','replies.json');fs.writeFileSync(file,'{bad');
  assert.throws(()=>x.store.read('101','num_A'),/تالف/);assert.throws(()=>x.store.replace('101','num_A',[]),/تالف/);assert.equal(fs.readFileSync(file,'utf8'),'{bad');
  fs.writeFileSync(file,JSON.stringify({version:1,uid:'202',numberId:'num_A',replies:[]}));assert.throws(()=>x.store.read('101','num_A'),/نطاق/);
  fs.unlinkSync(file);const outside=path.join(x.root,'elsewhere');fs.writeFileSync(outside,'untouched');fs.symlinkSync(outside,file);assert.throws(()=>x.store.replace('101','num_A',[]));assert.equal(fs.readFileSync(outside,'utf8'),'untouched');
  assert.throws(()=>x.store.read('101','../num_B'),/غير صالحة/);x.owned.get('101').delete('num_B');assert.throws(()=>x.store.read('101','num_B'),/not owned/);
 }finally{x.cleanup()}
});
test('revoked ownership during commit does not publish the pending write',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'number-reply-revoke-'));let calls=0;
 try{const store=createNumberReplyStore({root,numberResolver:{resolve(uid,numberId){if(++calls>1)throw Error('revoked');return {uid,numberId};}}});
  assert.throws(()=>store.replace('101','num_A',[{id:'x'}]),/revoked/);assert.equal(fs.existsSync(path.join(root,'101','num_A','replies.json')),false);
  assert.deepEqual(fs.readdirSync(path.join(root,'101','num_A')),[]);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('uploaded images, video and button-step references stay inside the selected number',async()=>{
 const x=setup(),before=process.cwd();const work=fs.mkdtempSync(path.join(os.tmpdir(),'reply-media-number-'));
 try {
  process.chdir(work);const a=x.service.forNumber('101','num_A'),b=x.service.forNumber('101','num_B');
  const up=await a.upload('101',{name:'one.png',buffer:Buffer.from('fake-png-for-scope-test'),type:'image',mime:'image/png'});
  assert.match(up.replyContent,/numbers\/num_A\//);
  const r=a.save('101',{...text,replyType:'image',replyContent:up.replyContent});assert.equal(r.replyContent,up.replyContent);
  assert.throws(()=>b.save('101',{...text,replyType:'image',replyContent:up.replyContent}),/لا يخص/);
  assert.throws(()=>b.save('101',{...text,imageRef:up.replyContent}),/لا تخص/);
  const btn=JSON.stringify({text:'choose',entries:[{label:'go',value:'answer'}],steps:{next:{text:'next',imageRef:up.replyContent,entries:[{label:'ok',value:'fine'}]}}});
  assert.throws(()=>b.save('101',{...text,replyType:'button_quick',replyContent:btn}),/لا يخص/);
  assert.throws(()=>a.upload('202',{name:'x.png',buffer:Buffer.from('x'),type:'image',mime:'image/png'}),/مالك/);
  assert.throws(()=>a.delay('101','num_B',true),/خارج النطاق/);
  const {readImageRef,openVideoPreview}=await import('../../services/reply-media.mjs');
  assert.equal((await readImageRef('101',up.replyContent,'num_A')).buffer.toString(),'fake-png-for-scope-test');
  await assert.rejects(readImageRef('101',up.replyContent,'num_B'),/لا تخص/);
  const video=await a.upload('101',{name:'clip.mp4',buffer:Buffer.from('fake-video-for-scope-test'),type:'video',mime:'video/mp4'});
  const preview=await openVideoPreview('101',video.replyContent,'num_A');assert.equal(preview.size,25);await preview.fd.close();
  await assert.rejects(openVideoPreview('101',video.replyContent,'num_B'),/لا يخص/);
 }finally{process.chdir(before);x.cleanup();fs.rmSync(work,{recursive:true,force:true})}
});
test('typing settings are independent for each number and retain unrelated account settings',()=>{
 const x=setup();try {
  const nums=[{id:'num_A'},{id:'num_B'}],account={autoReplyTyping:{enabled:true,preDelaySeconds:9,typingSeconds:9}};
  const service=createNumberReplyWebService({store:x.store,numberResolver:x.resolver,inMemoryDB:{autoReplies:x.legacy},getUser:()=>account,saveUser:()=>{throw Error('unexpected account-wide write')},getUserNumbers:()=>nums,updateNumber:(_u,id,patch)=>{const n=nums.find(n=>n.id===id);if(!n)return false;Object.assign(n,patch);return true;}});
  const a=service.forNumber('101','num_A'),b=service.forNumber('101','num_B');
  assert.equal(a.typing('101').enabled,false);a.saveTyping('101',{enabled:true,preDelaySeconds:2,typingSeconds:3});
  assert.deepEqual(a.typing('101'),{enabled:true,preDelaySeconds:2,typingSeconds:3});assert.equal(b.typing('101').enabled,false);assert.equal(account.autoReplyTyping.preDelaySeconds,9);
 }finally{x.cleanup()}
});
test('scoped media refuses symbolic-link files and number directories',async()=>{
 const x=setup(),before=process.cwd(),work=fs.mkdtempSync(path.join(os.tmpdir(),'reply-media-links-'));
 try {
  process.chdir(work);const {readImageRef,userMediaDir}=await import('../../services/reply-media.mjs');
  const a=x.service.forNumber('101','num_A'),b=x.service.forNumber('101','num_B');
  const image=await b.upload('101',{name:'b.png',buffer:Buffer.from('private-B'),type:'image',mime:'image/png'});
  await a.upload('101',{name:'a.png',buffer:Buffer.from('A'),type:'image',mime:'image/png'});
  const rootA=userMediaDir('101','num_A'),symlink=path.join(rootA,'link.png');fs.symlinkSync(image.replyContent.slice(6),symlink);
  await assert.rejects(readImageRef('101','local:'+symlink,'num_A'));
  fs.rmSync(rootA,{recursive:true});fs.symlinkSync(userMediaDir('101','num_B'),rootA,'dir');
  await assert.rejects(readImageRef('101','local:'+path.join(rootA,'something.png'),'num_A'),/غير آمن/);
  await assert.rejects(a.upload('101',{name:'x.png',buffer:Buffer.from('x'),type:'image',mime:'image/png'}),/غير آمن/);
 }finally{process.chdir(before);x.cleanup();fs.rmSync(work,{recursive:true,force:true})}
});
