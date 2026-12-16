import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, writeFile, mkdir, unlink, truncate } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createAutoReplyWebService } from '../../dist/auto-reply-web.mjs';
import { readImageRef } from '../../services/reply-media.mjs';

test('binary reply upload has exact 40 MiB limit and keeps legacy JSON', async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'reply-40-')); const old=process.cwd();process.chdir(root);
 try {
  const service=createAutoReplyWebService({});
  const n=40*1024*1024;
  const saved=await service.upload('user',{type:'video',mime:'video/mp4',name:'movie.mp4',buffer:Buffer.alloc(n)});
  assert.equal((await stat(saved.replyContent.slice(6))).size,n);await unlink(saved.replyContent.slice(6));
  await assert.rejects(service.upload('user',{type:'video',mime:'video/mp4',name:'movie.mp4',buffer:Buffer.alloc(n+1)}),/40/);
  await assert.rejects(service.upload('user',{type:'video',mime:'image/png',buffer:Buffer.alloc(1)}),/نوع الملف/);
  const legacy=await service.upload('user',{type:'document',mime:'application/octet-stream',name:'a.txt',data:Buffer.from('hello').toString('base64')});
  assert.equal((await stat(legacy.replyContent.slice(6))).size,5);
  const folder=path.resolve('data/auto-reply-media/user');await mkdir(folder,{recursive:true});
  const image=path.join(folder,'test.jpg');await writeFile(image,'');await truncate(image,n);
  assert.equal((await readImageRef('user','local:'+image)).size,n);
  await truncate(image,n+1);await assert.rejects(readImageRef('user','local:'+image),/40/);
 } finally {process.chdir(old);await rm(root,{recursive:true,force:true});}
});
