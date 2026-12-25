import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import path from 'node:path';import os from 'node:os';
import {channelViewerStatus,checkChannelMembership,followSavedChannel} from '../../services/channel-membership.mjs';
const dir=mkdtempSync(path.join(os.tmpdir(),'channel-check-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;
const data=path.join(dir,'bot-data');mkdirSync(data,{recursive:true});
const file=path.join(data,'forward-chats.json');
const initial={groups:[],channels:[{id:'111@newsletter',ownerUid:'u1',phoneNumber:'111',name:'one'},{id:'222@newsletter',ownerUid:'u1',phoneNumber:'222',name:'two'},{id:'333@newsletter',ownerUid:'u2',phoneNumber:'333',name:'private'},{id:'444@newsletter',ownerUid:'u1',name:'unassigned'}]};
writeFileSync(file,JSON.stringify(initial));writeFileSync(path.join(data,'forward-rules.json'),'[]');
const f=await import('../../dist/forward.mjs');test.after(()=>rmSync(dir,{recursive:true,force:true}));
test('only explicit viewer roles classify membership',()=>{
 for(const role of ['OWNER','ADMIN','SUBSCRIBER'])assert.equal(channelViewerStatus({viewer_metadata:{role}}),'following');
 assert.equal(channelViewerStatus({result:{viewer_metadata:{role:'GUEST'}}}),'not_following');
 for(const input of [null,{}, {viewer_metadata:{}},{viewer_metadata:{role:'unknown'}},{subscribers:42}])assert.equal(channelViewerStatus(input),'unknown');
});
test('network failure and missing viewer role remain unknown; follow does not assume success',async()=>{
 assert.equal((await checkChannelMembership({newsletterMetadata:async()=>{throw Error('network')}},'a')).status,'unknown');
 let calls=0;const sock={newsletterFollow:async()=>{calls++},newsletterMetadata:async()=>({})};
 assert.equal((await followSavedChannel(sock,'a')).status,'unknown');assert.equal(calls,1);
 await assert.rejects(()=>followSavedChannel({newsletterFollow:async()=>{throw Error('fail')}},'a'));
});
test('scan and follow use the saved channel owner and its own connected number, never delete data',async()=>{
 let role='GUEST',follow=0;
 const sock={sendMessage:async()=>{},ws:{readyState:1},newsletterMetadata:async()=>({viewer_metadata:{role}}),newsletterFollow:async()=>{follow++;role='SUBSCRIBER'}};
 f.registerForwardSock('111',sock,'u1');f.registerForwardSock('333',sock,'u2');
 try{
  const r=await f.webCheckChannelMembership('u1',['111@newsletter','222@newsletter']);
  assert.deepEqual(r.results.map(x=>x.status),['not_following','unknown']);
  assert.equal(r.results[0].phone,'111');
  await assert.rejects(()=>f.webCheckChannelMembership('u1',['333@newsletter']));
  await assert.rejects(()=>f.webFollowSavedChannel('u1','333@newsletter'));
  const joined=await f.webFollowSavedChannel('u1','111@newsletter');assert.equal(joined.status,'following');assert.equal(follow,1);
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),initial);
 }finally{f.unregisterForwardSock('111','u1');f.unregisterForwardSock('333','u2')}
});

test('unassigned channels require a choice when there are multiple owned accounts',async()=>{
 const sock={sendMessage:async()=>{},ws:{readyState:1},newsletterMetadata:async()=>({viewer_metadata:{role:'SUBSCRIBER'}}),newsletterFollow:async()=>{},subscribeNewsletterUpdates:async()=>{}};
 f.registerForwardSock('111',sock,'u1');f.registerForwardSock('222',sock,'u1');f.registerForwardSock('333',sock,'u2');
 try{
  assert.equal((await f.webCheckChannelMembership('u1',['444@newsletter'])).results[0].status,'unknown');
  assert.equal((await f.webCheckChannelMembership('u1',['444@newsletter'],'333')).results[0].status,'unknown');
  await assert.rejects(()=>f.webFollowSavedChannel('u1','444@newsletter','333'));
  assert.equal((await f.webCheckChannelMembership('u1',['444@newsletter'],'222')).results[0].status,'following');
  const result=await f.webFollowSavedChannel('u1','444@newsletter','222');assert.equal(result.updatesSubscribed,true);
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),initial);
 }finally{f.unregisterForwardSock('111','u1');f.unregisterForwardSock('222','u1');f.unregisterForwardSock('333','u2')}
});
