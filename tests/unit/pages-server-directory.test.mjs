import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPagesServerIdentity} from '../../services/pages-server-identity.mjs';
import {mergeServerDirectory} from '../../services/pages-server-directory.mjs';

test('each external directory gets a persistent distinct identity and editable public name',()=>{
 const a=mkdtempSync(join(tmpdir(),'pages-a-')),b=mkdtempSync(join(tmpdir(),'pages-b-'));
 try {const first=createPagesServerIdentity({dir:a}),again=createPagesServerIdentity({dir:a}),other=createPagesServerIdentity({dir:b});
 assert.equal(first.id,again.id);assert.notEqual(first.id,other.id);assert.match(first.name(),/^سيرفر /);
 writeFileSync(first.nameFile,'السيرفر الثاني\n');assert.equal(again.name(),'السيرفر الثاني');
 writeFileSync(first.nameFile,'bad\nname');assert.throws(()=>first.name());
 assert.equal(readFileSync(first.idFile,'utf8').trim(),first.id);
 } finally {rmSync(a,{recursive:true,force:true});rmSync(b,{recursive:true,force:true});}
});
test('merge replaces only the selected server and leaves legacy fields',()=>{
 const a='a'.repeat(32),b='b'.repeat(32),now=1700000000000;
 let d=mergeServerDirectory({origin:'https://old.trycloudflare.com'},{id:a,name:'الأول',origin:'https://one.trycloudflare.com',now});
 d=mergeServerDirectory(d,{id:b,name:'الثاني',origin:'https://two.trycloudflare.com',now});
 d=mergeServerDirectory(d,{id:a,name:'الأول',origin:null,now:now+1});
 assert.equal(d.origin,'https://old.trycloudflare.com');assert.equal(d.servers.length,2);
 assert.equal(d.servers.find(x=>x.id===b).origin,'https://two.trycloudflare.com');assert.equal(d.servers.find(x=>x.id===a).origin,null);
 assert.throws(()=>mergeServerDirectory(d,{id:a,name:'A',origin:'https://evil.example',now}));
 assert.throws(()=>mergeServerDirectory({servers:'invalid'},{id:a,name:'A',origin:null,now}));
});

test('publisher rereads and merges on concurrent update conflict, never publishing the credential',async()=>{
 const {createPagesDirectoryPublisher}=await import('../../services/pages-directory-publisher.mjs');
 const dir=mkdtempSync(join(tmpdir(),'pages-cas-'));const requests=[];
 try {
  writeFileSync(join(dir,'github-token.txt'),'private-test-secret');
  const other='b'.repeat(32);let reads=0;
  const fetcher=async(url,opts)=>{
   requests.push({url,opts});
   if(!opts.method){reads++;const prior=reads===1?{}:{servers:[{id:other,name:'second',origin:'https://second.trycloudflare.com',updatedAt:'x',expiresAt:'x'}]};return {ok:true,json:async()=>({sha:'sha'+reads,content:Buffer.from(JSON.stringify(prior)).toString('base64')})};}
   return reads===1?{ok:false,status:409}:{ok:true,status:200};
  };
  const p=createPagesDirectoryPublisher({externalDir:dir,fetcher,log:()=>{}});p.setOrigin('https://first.trycloudflare.com');await p.runNow();p.stop();
  assert.equal(reads,2);const body=JSON.parse(requests.at(-1).opts.body),data=JSON.parse(Buffer.from(body.content,'base64'));
  assert.equal(body.sha,'sha2');assert.equal(data.servers.length,2);assert.equal(data.servers.find(s=>s.id===other).name,'second');
  assert.doesNotMatch(JSON.stringify(body),/private-test-secret/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('password changes require current password and invalidate old device tokens',async()=>{
 const {createPagesPasswordAuth}=await import('../../services/pages-password-auth.mjs');
 const dir=mkdtempSync(join(tmpdir(),'pages-password-change-'));
 try{writeFileSync(join(dir,'باسوورد.txt'),'long-password-one\n');const auth=createPagesPasswordAuth({dir});const old=auth.login('long-password-one').token;
 assert.equal(auth.changePassword('wrong','long-password-two').ok,false);assert.equal(auth.verify(old),true);
 assert.equal(auth.changePassword('long-password-one','short').status,400);assert.equal(auth.verify(old),true);
 assert.equal(auth.changePassword('long-password-one','long-password-two').ok,true);assert.equal(auth.verify(old),false);
 assert.equal(auth.login('long-password-one').ok,false);assert.equal(auth.login('long-password-two').ok,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('renaming the external identity republishes that server without touching the others',async()=>{
 const {createPagesDirectoryPublisher}=await import('../../services/pages-directory-publisher.mjs');
 const dir=mkdtempSync(join(tmpdir(),'pages-name-publish-'));
 let publisher;
 try{
  writeFileSync(join(dir,'github-token.txt'),'fake-secret');
  const other='b'.repeat(32);let published={servers:[{id:other,name:'حساب آخر',origin:'https://other.trycloudflare.com',updatedAt:'x',expiresAt:'x'}]},sha=0;
  const waiters=[];const nextWrite=()=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('publisher timed out')),3000);waiters.push(value=>{clearTimeout(timer);resolve(value)})});
  const fetcher=async(_url,opts)=>{
   if(!opts.method)return {ok:true,status:200,json:async()=>({sha:'s'+sha,content:Buffer.from(JSON.stringify(published)).toString('base64')})};
   const body=JSON.parse(opts.body);published=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));sha++;waiters.shift()?.(published);return {ok:true,status:200};
  };
  publisher=createPagesDirectoryPublisher({externalDir:dir,fetcher,log:()=>{}});
  let wrote=nextWrite();publisher.setOrigin('https://first.trycloudflare.com');await wrote;
  wrote=nextWrite();publisher.identity.setName('الاسم بعد التغيير');const updated=await wrote;
  assert.equal(readFileSync(join(dir,'اسم-المستخدم.txt'),'utf8').trim(),'الاسم بعد التغيير');
  assert.equal(updated.servers.find(r=>r.id===publisher.identity.id).name,'الاسم بعد التغيير');
  assert.equal(updated.servers.find(r=>r.id===other).name,'حساب آخر');
 }finally{publisher?.stop();rmSync(dir,{recursive:true,force:true});}
});
