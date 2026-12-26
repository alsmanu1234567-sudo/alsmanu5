import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createPrivateChatArchive,safeArchiveMedia} from '../../services/private-chat-archive.mjs';
import * as log from '../../dist/lib/chat-log.mjs';
const root=mkdtempSync(join(tmpdir(),'private-chat-test-'));const docs=new Map();let privateFlag=true,offline=false,commit=0;
const github={async fetch(path,opts={}){if(offline)throw Error('network');if(path==='/user')return {login:'test-owner'};if(path==='/repos/test-owner/shat')return {private:privateFlag,full_name:'test-owner/shat',default_branch:'main'};if(path==='/repos/test-owner/shat/git/trees/main?recursive=1')return {tree:[...docs].map(([path,x])=>({type:'blob',path,sha:x.sha}))};const m=path.match(/^\/repos\/test-owner\/shat\/contents\/(.+)$/);if(!m)throw Error('bad path '+path);const name=m[1],old=docs.get(name);if(opts.method==='PUT'){const x=JSON.parse(opts.body);if((old?.sha||'')!==(x.sha||''))throw Error('conflict');const val={content:x.content,sha:'v'+ ++commit};docs.set(name,val);return {content:{sha:val.sha}}}if(opts.method==='DELETE'){const x=JSON.parse(opts.body);assert.equal(x.sha,old.sha);docs.delete(name);return null}if(!old)throw Error('Not Found');return {type:'file',encoding:'base64',content:old.content,sha:old.sha,size:Buffer.from(old.content,'base64').length}}};
const resolver={list(uid){assert.equal(uid,'111');return [{id:'a'},{id:'b'}]}};
const mk=()=>createPrivateChatArchive({root,owner:'111',log,numberResolver:resolver,github,intervalMs:999999});
const msg=(jid,id,text)=>({key:{remoteJid:jid,id},message:{conversation:text},messageTimestamp:Math.floor(Date.now()/1000)});
try{
 const base={key:{fromMe:false},message:{imageMessage:{url:'https://mmg.whatsapp.net/file',directPath:'/file',mediaKey:Buffer.alloc(32)}}};
 assert.ok(safeArchiveMedia(base,'123@s.whatsapp.net','id'));assert.equal(safeArchiveMedia({...base,message:{imageMessage:{...base.message.imageMessage,url:'http://169.254.169.254/latest'}}},'123@s.whatsapp.net','id'),null);
 assert.equal(safeArchiveMedia({...base,message:{imageMessage:{...base.message.imageMessage,url:'https://attacker.invalid/file'}}},'123@s.whatsapp.net','id'),null);
 assert.equal(safeArchiveMedia({...base,message:{imageMessage:{...base.message.imageMessage,directPath:'//127.0.0.1/a'}}},'123@s.whatsapp.net','id'),null);
 log._resetChatLog();log.recordMessage('111','123@s.whatsapp.net',msg('123@s.whatsapp.net','pre','old'),{sourceNumberId:'a'});
 let a=mk();assert.equal(a.status().enabled,false);assert.equal((await a.setEnabled(true)).restored,1);assert.equal(a.status().pending,1);
 log.recordMessage('111','123@g.us',msg('123@g.us','group','never'),{sourceNumberId:'a'});
 log.recordMessage('222','123@s.whatsapp.net',msg('123@s.whatsapp.net','foreign','never'),{sourceNumberId:'a'});
 log.recordMessage('111','123@s.whatsapp.net',msg('123@s.whatsapp.net','other','scoped'),{sourceNumberId:'b'});
 const media={key:{remoteJid:'123@s.whatsapp.net',id:'image'},message:{imageMessage:{url:'https://mmg.whatsapp.net/a',directPath:'/x',mediaKey:Buffer.alloc(32,1),jpegThumbnail:Buffer.from('NO MEDIA BYTES'),mimetype:'image/jpeg'}},messageTimestamp:Math.floor(Date.now()/1000)};
 log.recordMessage('111','123@s.whatsapp.net',media,{sourceNumberId:'a'});
 assert.equal(a.status().pending,2);await a.runSync();assert.equal(docs.size,2);const cloud=[...docs.values()].map(x=>Buffer.from(x.content,'base64').toString()).join('\n');assert(!cloud.includes('NO MEDIA BYTES'));assert(!cloud.includes('foreign'));assert(!cloud.includes('group'));
 let fromA=(await a.read('a','123@s.whatsapp.net')).records;assert.deepEqual(fromA.map(x=>x.message.id).sort(),['image','pre']);assert.equal(fromA.find(x=>x.media)?.media.message.imageMessage.mediaKey.length,32);
 assert.deepEqual((await a.read('b','123@s.whatsapp.net')).records.map(x=>x.message.id),['other']);assert.equal((await a.read('a','123@g.us')).records.length,0);
 await a.setEnabled(false);log.recordMessage('111','123@s.whatsapp.net',msg('123@s.whatsapp.net','paused','pause'),{sourceNumberId:'a'});assert.equal((await a.read('a','123@s.whatsapp.net')).records.length,2);
 await a.setEnabled(true);assert.equal((await a.read('a','123@s.whatsapp.net')).records.length,3);offline=true;await assert.rejects(a.runSync());assert.ok(a.status().pending);a.close();offline=false;
 a=mk();assert.equal(a.status().enabled,true);await a.runSync();assert.equal(a.status().pending,0);privateFlag=false;log.recordMessage('111','123@s.whatsapp.net',msg('123@s.whatsapp.net','notpublic','safe'),{sourceNumberId:'a'});await assert.rejects(a.runSync(),/خاص/);assert.equal(docs.size,2);privateFlag=true;
 log.recordMessage('111','123@s.whatsapp.net',{key:{remoteJid:'123@s.whatsapp.net',id:'rich'},message:{interactiveMessage:{body:{text:'اختر'},nativeFlowMessage:{buttons:[{name:'quick_reply',buttonParamsJson:JSON.stringify({display_text:'نعم',id:'HIDDEN_ID'})}]}}}},{sourceNumberId:'a'});
 const storedRich=(await a.read('a','123@s.whatsapp.net')).records.find(x=>x.message.id==='rich');assert.equal(storedRich.message.rich.buttons[0].label,'نعم');await a.runSync();const richCloud=[...docs.values()].map(x=>Buffer.from(x.content,'base64').toString()).join('\n');assert.ok(richCloud.includes('نعم'));assert.ok(!richCloud.includes('HIDDEN_ID'));
 await a.clearLocal();assert.equal(a.status().pending,0);assert.equal((await a.read('a','123@s.whatsapp.net')).records.some(x=>x.message.id==='pre'),true);
 let cleared=await a.clearRemote();assert.equal(cleared.removed,2);assert.equal(docs.size,0);assert.equal(a.status().enabled,false);a.close();
 const memory=log.clearDirectMessages('111');assert.ok(memory.messages>=1);assert.ok(log.chatsOf('111',{sourceNumberId:'a'}).includes('123@g.us'));assert.ok(log.chatsOf('222',{sourceNumberId:'a'}).includes('123@s.whatsapp.net'));
 // One oversized conversation must not starve other conversations.
 log._resetChatLog();docs.clear();const next=createPrivateChatArchive({root:join(root,'second'),owner:'111',log,numberResolver:resolver,github,intervalMs:999999});
 await next.setEnabled(true);log.recordMessage('111','11@s.whatsapp.net',msg('11@s.whatsapp.net','large','x'.repeat(910000)),{sourceNumberId:'a'});log.recordMessage('111','22@s.whatsapp.net',msg('22@s.whatsapp.net','small','ok'),{sourceNumberId:'a'});
 await assert.rejects(next.runSync(),/أكبر من حد GitHub/);assert.equal(docs.size,1);assert.equal(next.status().pending,1);assert.ok(Buffer.from([...docs.values()][0].content,'base64').toString().includes('small'));next.close();
 console.log('PASS opt-in, backfill, private-only, number/owner isolation, metadata-only, offline retry, restart, privacy guard and independent cleanup');
}finally{rmSync(root,{recursive:true,force:true});log._resetChatLog()}
