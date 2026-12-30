// Real Baileys media preparation with a stub upload; no WhatsApp connection.
import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';import {mkdtemp,readdir,rm,stat} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {prepareWAMessageMedia} from '../../node_modules/@whiskeysockets/baileys/lib/Utils/messages.js';
test('the installed WhatsApp library removes temporary video files on completion and upload error',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'baileys-video-cleanup-')),old=process.env.TMPDIR;process.env.TMPDIR=dir;
 const logger={debug(){},warn(){},info(){},error(){},trace(){},child(){return this}};
 try{
  for(const fail of [false,true]){
   let called=0;const upload=async path=>{called++;assert.ok((await stat(path)).size>0);if(fail)throw Error('mock network error');return {mediaUrl:'https://example.test/media',directPath:'/test'}};
   const send=prepareWAMessageMedia({video:{stream:Readable.from([Buffer.from('test video bytes')])},mimetype:'video/mp4'}, {upload,logger});
   if(fail)await assert.rejects(send,/mock network error/);else assert.ok((await send).videoMessage);
   assert.equal(called,1);assert.deepEqual(await readdir(dir),[]);
  }
 }finally{if(old===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=old;await rm(dir,{recursive:true,force:true})}
});
