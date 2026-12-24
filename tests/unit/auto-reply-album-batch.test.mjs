import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,symlink,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAutoReplyWebService,validateWebReply} from '../../dist/auto-reply-web.mjs';
import {validateAlbum,albumRootContent,albumItemContent} from '../../services/reply-rich-types2.mjs';
import {openVideoPreview,videoPreviewRange} from '../../services/reply-media.mjs';

test('batch media uses existing binary uploads and survives edit/save in order',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'album-batch-')),before=process.cwd();process.chdir(root);
 try{
  const service=createAutoReplyWebService({});const first=await service.upload('owner',{type:'image',mime:'image/jpeg',name:'a.jpg',buffer:Buffer.from('image')});
  const second=await service.upload('owner',{type:'video',mime:'video/mp4',name:'b.mp4',buffer:Buffer.from('video')});
  const input={trigger:'album',triggerType:'exact',replyType:'album',target:'all',scope:'both',isActive:true,replyContent:JSON.stringify({caption:'Album',footer:'end',items:[{type:'video',ref:second.replyContent,caption:'video'},{type:'image',ref:first.replyContent,caption:'image'},{type:'image',ref:'https://example.test/old.jpg',caption:'old'}]})};
  const saved=validateWebReply('owner',input,{}),editing=JSON.parse(saved.replyContent);
  assert.equal(editing.items.length,3);const reopened=validateWebReply('owner',{...saved,replyContent:JSON.stringify(editing)},saved);
  assert.deepEqual(JSON.parse(reopened.replyContent),editing);const album=validateAlbum(reopened.replyContent);
  assert.deepEqual(albumRootContent(album),{album:{expectedImageCount:2,expectedVideoCount:1}});
  assert.deepEqual(albumItemContent(album,album.items[0],Buffer.from('video')),{video:Buffer.from('video'),caption:'video'});
  assert.equal((await readFile(first.replyContent.slice(6))).toString(),'image');
  assert.throws(()=>validateWebReply('another',input,{}),/لا يخص/);
 }finally{process.chdir(before);await rm(root,{recursive:true,force:true})}
});

test('album bounds 2 to 30, aliases and explicit references are preserved',()=>{
 const item={type:'image',ref:'https://example.org/a.jpg',caption:'hello'};
 assert.throws(()=>validateAlbum({items:[item]}),/2/);
 assert.equal(validateAlbum({items:Array.from({length:30},()=>item)}).items.length,30);
 assert.throws(()=>validateAlbum({items:Array.from({length:31},()=>item)}),/30/);
 assert.equal(validateAlbum({media:[item,item]}).items[0].caption,'hello');
 assert.throws(()=>validateAlbum({items:[item,{ref:'file:///etc/passwd'}]}),/رابط/);
});

test('video preview restricts owner, type, symlinks and supports byte ranges',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'album-preview-')),before=process.cwd();process.chdir(root);
 try{
  const service=createAutoReplyWebService({});const saved=await service.upload('alice',{type:'video',mime:'video/mp4',name:'v.mp4',buffer:Buffer.from('0123456789')});
  const video=await openVideoPreview('alice',saved.replyContent);assert.equal(video.mimetype,'video/mp4');assert.equal(video.size,10);await video.fd.close();
  await assert.rejects(openVideoPreview('bob',saved.replyContent),/لا يخص/);
  const file=saved.replyContent.slice(6),linked=path.join(path.dirname(file),'link.mp4');await symlink(file,linked);
  await assert.rejects(openVideoPreview('alice','local:'+linked));
  const bad=path.join(path.dirname(file),'x.html');await writeFile(bad,'x');await assert.rejects(openVideoPreview('alice','local:'+bad),/غير مدعومة/);
  assert.deepEqual(videoPreviewRange(undefined,10),{start:0,end:9,partial:false});
  assert.deepEqual(videoPreviewRange('bytes=2-4',10),{start:2,end:4,partial:true});
  assert.deepEqual(videoPreviewRange('bytes=-3',10),{start:7,end:9,partial:true});
  assert.deepEqual(videoPreviewRange('bytes=8-',10),{start:8,end:9,partial:true});
  assert.equal(videoPreviewRange('bytes=10-20',10),null);assert.equal(videoPreviewRange('bytes=0-1,3-4',10),null);
 }finally{process.chdir(before);await rm(root,{recursive:true,force:true})}
});
