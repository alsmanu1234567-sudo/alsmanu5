import test from 'node:test';
import assert from 'node:assert/strict';
import {createReplyUploadCache} from '../../services/reply-upload-cache.mjs';
const id='01234567-89ab-4cde-8fab-0123456789ab';
const data=(s='one')=>({name:'a.jpg',type:'image',mime:'image/jpeg',buffer:Buffer.from(s)});
test('simultaneous and later retries reuse one owner-scoped upload result',async()=>{
 let count=0,release;const cache=createReplyUploadCache();
 const first=cache.run('owner',id,data(),async()=>{count++;await new Promise(r=>release=r);return {replyContent:'local:/one'}});
 const second=cache.run('owner',id,data(),async()=>{count++;return {replyContent:'local:/other'}});
 await new Promise(r=>setImmediate(r));assert.equal(count,1);release();
 assert.deepEqual(await first,{replyContent:'local:/one'});assert.deepEqual(await second,{replyContent:'local:/one'});
 assert.deepEqual(await cache.run('owner',id,data(),async()=>{count++;}),{replyContent:'local:/one'});assert.equal(count,1);
 const another=await cache.run('another',id,data(),async()=>{count++;return {replyContent:'local:/two'}});assert.equal(another.replyContent,'local:/two');assert.equal(count,2);
 await assert.rejects(()=>cache.run('owner',id,data('different'),async()=>{}),e=>e.status===409);
});
test('errors are not cached; old clients work and completed entries expire',async()=>{
 let now=1,count=0;const cache=createReplyUploadCache({now:()=>now,ttl:10,maxEntries:2});
 await assert.rejects(()=>cache.run('u',id,data(),async()=>{count++;throw Error('disk')}),/disk/);
 await cache.run('u',id,data(),async()=>{count++;return {ok:true}});assert.equal(count,2);
 now=12;await cache.run('u',id,data(),async()=>{count++;return {ok:true}});assert.equal(count,3);
 await cache.run('u','',data(),async()=>{count++;});assert.equal(count,4);
 await assert.rejects(()=>cache.run('u','bad/path',data(),async()=>{}),e=>e.status===400);
});
