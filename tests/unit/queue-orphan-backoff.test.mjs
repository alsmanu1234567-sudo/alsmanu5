import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
process.env.WA_Q_ORPHAN_RETRY_MS='1000';
const {PersistentQueue}=await import('../../engine/persistent-queue.mjs');

test('missing socket retry slows down and preserves pending work without DLQ',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'orphan-q-'));let calls=0;
 const q=new PersistentQueue({spoolDir:dir,handler:async()=>{calls++;if(calls===1){const e=Error('socket-gone');e._retryLater=true;throw e}},onBeforeRetry:(item,e)=>{if(e._retryLater)item.attempts=0;return true}});
 try {
  await q.push({userId:'u',jid:'j',id:'m',payload:{}});
  await new Promise(r=>setTimeout(r,200));
  assert.equal(calls,1);assert.equal(q.getMetrics().deadLettered,0);assert.equal(q.getMetrics().totalBackoffMs,1000);
  assert.match(await readFile(join(dir,'pending.jsonl'),'utf8'),/"u":"u"/);
  await new Promise(r=>setTimeout(r,1000));
  assert.equal(calls,2);assert.equal(q.getMetrics().completed,1);assert.equal(q.getMetrics().deadLettered,0);
 }finally{await q.shutdown(2000);await rm(dir,{recursive:true,force:true})}
});
