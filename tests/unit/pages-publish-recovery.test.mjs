import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {publishRetryMs} from '../../services/pages-publish-retry.mjs';
import {createPagesDirectoryPublisher} from '../../services/pages-directory-publisher.mjs';
import {createPagesAddressPublisher} from '../../services/pages-address-publisher.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await sleep(20)}throw Error('publisher did not recover')}

test('transient retries are quick, bounded and respect HTTP rate limits',()=>{
 assert.deepEqual([1,2,3,4,5,6].map(n=>publishRetryMs(n)),[5000,10000,20000,40000,60000,60000]);
 assert.equal(publishRetryMs(1,5000,429),60000);assert.equal(publishRetryMs(1,5000,401),60000);
 assert.equal(publishRetryMs(1,5000,429,'120'),120000);
});
for(const [label,factory] of [['directory',createPagesDirectoryPublisher],['address',createPagesAddressPublisher]]){
 test(label+' publishes again after a transient GitHub failure',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'fake-publisher-'));writeFileSync(join(dir,'github-token.txt'),'fake-test-key');let gets=0;const writes=[];let pub;
  try{
   const fetcher=async(_url,opts)=>{
    if(!opts.method){gets++;if(gets===1)return {ok:false,status:503};return {ok:true,status:200,json:async()=>({sha:'valid',content:Buffer.from('{"servers":[]}').toString('base64')})}}
    writes.push(JSON.parse(Buffer.from(JSON.parse(opts.body).content,'base64').toString()));return {ok:true,status:200};
   };
   pub=factory({externalDir:dir,fetcher,log:()=>{},retryMs:30});pub.setOrigin('https://example.trycloudflare.com');await until(()=>writes.length===1);assert.equal(gets,2);
   assert.ok(JSON.stringify(writes[0]).includes('example.trycloudflare.com'));assert.ok(!JSON.stringify(writes).includes('fake-test-key'));
  }finally{pub?.stop();rmSync(dir,{recursive:true,force:true})}
 });
 test(label+' suppresses an obsolete origin before PUT when the desired origin changes',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'fake-publisher-race-'));writeFileSync(join(dir,'github-token.txt'),'fake-test-key');const writes=[];let pub,resolveFirst,called=0;
  try{
   const fetcher=async(_url,opts)=>{
    if(!opts.method){called++;if(called===1)await new Promise(r=>{resolveFirst=r});return {ok:true,status:200,json:async()=>({sha:'valid',content:Buffer.from('{"servers":[]}').toString('base64')})}}
    writes.push(JSON.parse(Buffer.from(JSON.parse(opts.body).content,'base64').toString()));return {ok:true,status:200};
   };
   pub=factory({externalDir:dir,fetcher,log:()=>{},retryMs:30});pub.setOrigin('https://old.trycloudflare.com');await until(()=>resolveFirst);pub.setOrigin('https://new.trycloudflare.com');resolveFirst();await until(()=>writes.length===1);
   assert.ok(JSON.stringify(writes[0]).includes('new.trycloudflare.com'));assert.ok(!JSON.stringify(writes).includes('old.trycloudflare.com'));
  }finally{pub?.stop();rmSync(dir,{recursive:true,force:true})}
 });
}
