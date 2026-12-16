import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guard-delete-'));fs.mkdirSync(path.join(dir,'bot-data'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;
const g=await import('../../services/group-guard.mjs');
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
let counter=0;
function mock(){
 const calls=[], attempt=new Map();
 const sock={ev:new EventEmitter(),user:{id:'249111111111:1@s.whatsapp.net',lid:'123456789101112@lid'},
  groupMetadata:async()=>({participants:[{id:'111222333444555@lid',phoneNumber:'249222222222@s.whatsapp.net'}]}),
  groupParticipantsUpdate:async()=>[],
  async sendMessage(jid,payload){
   if(payload.delete){const id=payload.delete.id;const n=(attempt.get(id)||0)+1;attempt.set(id,n);if(id==='link-3'&&n===1)throw Error('temporary network');calls.push({jid,payload});return {key:{id:'revoke-'+id}}}
   calls.push({jid,payload});return {key:{remoteJid:jid,id:'own-'+(++counter),fromMe:true},message:{conversation:payload.text||'media'}};
  }
 };return {sock,calls,attempt};
}
const incoming=(group,id,participant,extra={})=>({key:{remoteJid:group,id,fromMe:false,participant,...extra},message:{conversation:'hello'}});
test('دفعة روابط تشمل مغلّفاً: كل رسالة لها طلب حذف مع إعادة فشل مؤقت',async()=>{
 const {sock,calls,attempt}=mock(), group='120363000000000011@g.us',uid='u-link';
 const cfg={...g.getGroupConfig(uid,group),enabled:true,linkGuard:true,kickOnLimit:false,maxWarnings:100,cardImages:false};
 const msgs=Array.from({length:6},(_,i)=>({key:{remoteJid:group,id:`link-${i}`,participant:'111222333444555@lid'},message:i===5?{ephemeralMessage:{message:{imageMessage:{caption:'https://example.com'}}}}:{conversation:'visit https://example.com'}}));
 const results=await Promise.all(msgs.map(message=>g.handleModeration({userId:uid,sock,message,cfg})));
 assert.equal(results.filter(r=>r.deleteRequested).length,6);assert.equal(calls.filter(c=>c.payload.delete).length,6);assert.equal(attempt.get('link-3'),2);
});
test('حذف العدد يشمل رسالة البوت المسجلة دون انتظار upsert ولا يتقيد بالحد القديم',async()=>{
 const {sock,calls}=mock(),group='120363000000000012@g.us',uid='u-delete';g.attachGroupGuard({userId:uid,sock});
 g.updateGroupConfig(uid,group,{deleteMax:1});
 await g.handleModeration({userId:uid,sock,message:incoming(group,'a','111222333444555@lid'),cfg:{enabled:false}});
 await sock.sendMessage(group,{text:'رسالة البوت'});
 const command={key:{remoteJid:group,id:'cmd',fromMe:true},message:{conversation:'.حزف 2'}};
 const result=await g.handleCommand({userId:uid,sock,message:command,text:'.حزف 2'});
 const deleted=calls.filter(c=>c.payload.delete).map(c=>c.payload.delete);
 assert.equal(result.deleted,2);assert.equal(deleted[0].fromMe,true);assert.equal(deleted[1].id,'a');g.detachGroupGuard({userId:uid,sock});
});
test('الرد بالعدد يحذف الرسالة المقتبسة والسابقة للمستخدم ولو اختلف LID ورقم الهاتف',async()=>{
 const {sock,calls}=mock(),group='120363000000000013@g.us',uid='u-quoted';
 const messages=[incoming(group,'older','249222222222@s.whatsapp.net'),incoming(group,'other','249333333333@s.whatsapp.net'),incoming(group,'quoted','111222333444555@lid')];
 for(const message of messages)await g.handleModeration({userId:uid,sock,message,cfg:{enabled:false}});
 const msg={key:{remoteJid:group,id:'cmd',fromMe:true},message:{extendedTextMessage:{text:'.حزف 2',contextInfo:{stanzaId:'quoted',participant:'111222333444555@lid',quotedMessage:{conversation:'hello'}}}}};
 const result=await g.handleCommand({userId:uid,sock,message:msg,text:'.حزف 2'});
 assert.equal(result.deleted,2);assert.deepEqual(calls.filter(c=>c.payload.delete).map(c=>c.payload.delete.id),['quoted','older']);
});
test('append حديث للرابط يُعالج ولا تُعاد معالجة الحدث المكرر ولا التاريخ القديم',async()=>{
 const {sock,calls}=mock(),group='120363000000000014@g.us',uid='u-append';
 g.updateGroupConfig(uid,group,{enabled:true,linkGuard:true,kickOnLimit:false,cardImages:false});
 let resolveDelete;const gotDelete=new Promise(r=>resolveDelete=r);const original=sock.sendMessage;
 sock.sendMessage=async function(jid,payload,...options){const out=await original.call(this,jid,payload,...options);if(payload.delete?.id==='live')resolveDelete();return out};
 g.attachGroupGuard({userId:uid,sock});
 const old={...incoming(group,'old','111222333444555@lid'),messageTimestamp:Math.floor(Date.now()/1000)-1000,message:{conversation:'https://example.com'}};
 const live={...incoming(group,'live','111222333444555@lid'),messageTimestamp:Math.floor(Date.now()/1000),message:{conversation:'https://example.com'}};
 sock.ev.emit('messages.upsert',{type:'append',messages:[old,live]});
 await Promise.race([gotDelete,new Promise((_,reject)=>setTimeout(()=>reject(Error('no delete')),2000))]);
 sock.ev.emit('messages.upsert',{type:'notify',messages:[live]});await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls.filter(c=>c.payload.delete).map(c=>c.payload.delete.id),['live']);g.detachGroupGuard({userId:uid,sock});
});
test('تستمر طلبات حذف الروابط بعد تنفيذ الطرد',async()=>{
 const {sock,calls}=mock(),group='120363000000000015@g.us',uid='u-kicked';let kicks=0;
 sock.groupParticipantsUpdate=async()=>{kicks++;return [{status:'200'}]};
 const cfg={...g.getGroupConfig(uid,group),enabled:true,linkGuard:true,kickOnLimit:true,kickDelaySec:0,maxWarnings:1,cardImages:false};
 const make=id=>({...incoming(group,id,'111222333444555@lid'),message:{conversation:'https://example.com'}});
 const first=await g.handleModeration({userId:uid,sock,message:make('before-kick'),cfg});
 assert.equal(first.kicked,true);assert.equal(kicks,1);
 const after=await g.handleModeration({userId:uid,sock,message:make('after-kick'),cfg});
 assert.equal(after.deleteRequested,true);assert.deepEqual(calls.filter(c=>c.payload.delete).map(c=>c.payload.delete.id),['before-kick','before-kick','after-kick','after-kick']);
});

test('فحص ما بعد الطرد يعيد طلب حذف آخر رسالة للعضو فقط رغم اختلاف معرفه',async()=>{
 const {sock,calls}=mock(),group='120363000000000016@g.us',uid='u-last-link';
 const mk=(id,participant,text,alt='')=>({key:{remoteJid:group,id,participant,participantAlt:alt},message:{conversation:text}});
 for(const message of [mk('old-link','111222333444555@lid','https://old.example.com'),mk('last-link','249222222222@s.whatsapp.net','https://example.com','111222333444555@lid'),mk('other','249333333333@s.whatsapp.net','https://other.example.com')])
   await g.handleModeration({userId:uid,sock,message,cfg:{enabled:false}});
 const result=await g.checkLastLinkAfterKick({userId:uid,sock,groupJid:group,memberJids:['111222333444555@lid']});
 assert.equal(result.messageId,'last-link');assert.equal(result.deleteRequested,true);
 assert.deepEqual(calls.filter(c=>c.payload.delete).map(c=>c.payload.delete.id),['last-link']);
});
test('لا يحذف رابطاً أقدم إذا كانت آخر رسالة للشخص بلا رابط',async()=>{
 const {sock,calls}=mock(),group='120363000000000017@g.us',uid='u-last-text';
 for(const [id,text] of [['old','https://example.com'],['new','hello']])
   await g.handleModeration({userId:uid,sock,message:{...incoming(group,id,'111222333444555@lid'),message:{conversation:text}},cfg:{enabled:false}});
 const result=await g.checkLastLinkAfterKick({userId:uid,sock,groupJid:group,memberJids:['111222333444555@lid']});
 assert.equal(result.link,false);assert.equal(calls.filter(c=>c.payload.delete).length,0);
});
test('فحص بعد طرد فاشل لا يعمل',async()=>{
 const {sock,calls}=mock(),group='120363000000000018@g.us',uid='u-kick-failed';
 sock.groupParticipantsUpdate=async()=>[{status:'403'}];
 const cfg={...g.getGroupConfig(uid,group),enabled:true,linkGuard:true,kickOnLimit:true,kickDelaySec:0,maxWarnings:1,cardImages:false};
 const result=await g.handleModeration({userId:uid,sock,message:{...incoming(group,'failed-kick','111222333444555@lid'),message:{conversation:'https://example.com'}},cfg});
 assert.equal(result.kicked,false);assert.deepEqual(calls.filter(c=>c.payload.delete).map(c=>c.payload.delete.id),['failed-kick']);
});
test('يفحص آخر رسالة وصلت أثناء تنفيذ الطرد لا رسالة المخالفة الأقدم',async()=>{
 const {sock,calls}=mock(),group='120363000000000019@g.us',uid='u-during-kick';
 sock.groupParticipantsUpdate=async()=>{
   await g.handleModeration({userId:uid,sock,message:{...incoming(group,'last-during-kick','111222333444555@lid'),message:{conversation:'https://example.com/new'}},cfg:{enabled:false}});
   return [{status:'200'}];
 };
 const cfg={...g.getGroupConfig(uid,group),enabled:true,linkGuard:true,kickOnLimit:true,kickDelaySec:0,maxWarnings:1,cardImages:false};
 const result=await g.handleModeration({userId:uid,sock,message:{...incoming(group,'first','111222333444555@lid'),message:{conversation:'https://example.com/old'}},cfg});
 assert.equal(result.kicked,true);
 assert.deepEqual(calls.filter(c=>c.payload.delete).map(c=>c.payload.delete.id),['first','last-during-kick']);
});
