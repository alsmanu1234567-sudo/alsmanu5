import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPagesPasswordAuth} from '../../services/pages-password-auth.mjs';
import {createPagesAddressPublisher,validPublishedOrigin} from '../../services/pages-address-publisher.mjs';

test('password login persists device, rejects wrong password and revokes on change',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pages-auth-'));
 try {
  const auth=createPagesPasswordAuth({dir});
  assert.equal(auth.login('foo').status,503);
  writeFileSync(join(dir,'باسوورد.txt'),'long-password-one');
  assert.equal(auth.login('wrong').status,401);
  const {token,ok}=auth.login('long-password-one'); assert.equal(ok,true);
  assert.equal(auth.verify(token),true); assert.equal(createPagesPasswordAuth({dir}).verify(token),true);
  const file=readFileSync(join(dir,'web-device-sessions.json'),'utf8');
  assert.equal(file.includes(token),false);assert.equal(file.includes('long-password-one'),false);
  writeFileSync(join(dir,'باسوورد.txt'),'long-password-two');
  assert.equal(auth.verify(token),false);assert.equal(auth.login('long-password-two').ok,true);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
test('login throttles and expires attempts',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pages-limit-'));let now=1;
 try {writeFileSync(join(dir,'باسوورد.txt'),'long-password-one');const auth=createPagesPasswordAuth({dir,now:()=>now});
  for(let i=0;i<10;i++) assert.equal(auth.login('bad').status,401);
  assert.equal(auth.login('long-password-one').status,429);now+=301000;assert.equal(auth.login('long-password-one').ok,true);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
test('publishes only validated origin, never credentials, and clears',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pages-pub-'));const requests=[];
 try {
  writeFileSync(join(dir,'github-token.txt'),'fake-github-secret');
  const fetcher=async(url,opts)=>{requests.push({url,opts}); return opts.method==='PUT'?{ok:true,status:200}:{ok:true,status:200,json:async()=>({sha:'existing'})};};
  const p=createPagesAddressPublisher({externalDir:dir,fetcher,log:()=>{}});
  assert.equal(validPublishedOrigin('https://valid.trycloudflare.com'),'https://valid.trycloudflare.com');
  assert.equal(validPublishedOrigin('https://evil.example/'),null);
  assert.throws(()=>p.setOrigin('https://valid.trycloudflare.com/?token=secret'));
  p.setOrigin('https://valid.trycloudflare.com');await p.runNow();
  let body=JSON.parse(requests.at(-1).opts.body);let data=Buffer.from(body.content,'base64').toString();
  assert.match(data,/valid\.trycloudflare\.com/);assert.doesNotMatch(data,/fake-github-secret|token/);
  p.setOrigin(null);await p.runNow(); body=JSON.parse(requests.at(-1).opts.body);data=JSON.parse(Buffer.from(body.content,'base64').toString());assert.equal(data.origin,null);
  p.stop();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

test('unattended startup never waits for Telegram input',async()=>{
 const {promptMissingTelegramToken}=await import('../../bootstrap/telegram-token.mjs');
 let text='';const input={isTTY:false};const output={isTTY:false,write:s=>{text+=s;}};
 assert.equal(await promptMissingTelegramToken({externalDir:'/not-used',input,output}),false);
 assert.match(text,/يستمر الويب/);
});
