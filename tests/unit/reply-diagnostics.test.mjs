import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {recordReplyTrace,listReplyTrace,testSavedReply} from '../../services/developer/reply-diagnostics.mjs';

const rule={id:'r1',replyType:'button_quick'};
const socket=()=>{const ev=new EventEmitter();return {ev,user:{id:'bot'},sendMessage:async(j,c,o)=>{ev.emit('messages.update',[{key:{id:o.messageId},update:{status:3}}]);return {key:{id:o.messageId}};},relayMessage:async(j,c,o)=>{ev.emit('messages.update',[{key:{id:o.messageId},update:{status:0}}]);}};};
test('trace is bounded, isolated, filtered and contains no message body',()=>{
 for(let i=0;i<250;i++)recordReplyTrace('owner',{phase:'test',jid:'abc@lid',messageId:String(i),text:'private message'});
 recordReplyTrace('other',{phase:'different',jid:'else@lid'});
 const rows=listReplyTrace('owner',{jid:'abc@lid',limit:240});
 assert.equal(rows.length,240);assert.equal(rows[0].messageId,'249');assert.equal(rows[239].messageId,'10');
 assert.ok(!JSON.stringify(rows).includes('private message'));assert.equal(listReplyTrace('owner',{jid:'else@lid'}).length,0);
});
test('requires explicit confirmation and validates the destination',async()=>{
 let count=0;const invoke=()=>count++;
 await assert.rejects(testSavedReply({sock:socket(),to:'123456789',reply:rule,invoke}),/تأكيد/);
 await assert.rejects(testSavedReply({sock:socket(),to:'123456789@g.us',reply:rule,invoke,confirm:true}),/رقماً/);
 await assert.rejects(testSavedReply({sock:socket(),to:'123456789',reply:{...rule,replyType:'reaction'},invoke,confirm:true}),/غير مدعوم/);
 assert.equal(count,0);
});
test('single text test tracks actual id and acknowledgement without a fake quote',async()=>{
 const s=socket();let quote;
 const original=s.sendMessage;s.sendMessage=async(j,c,o)=>{quote=o.quoted;return original(j,c,o)};
 const result=await testSavedReply({sock:s,to:'+249114375739',reply:rule,confirm:true,timeoutMs:20,invoke:async(t,j)=>t.sendMessage(j,{text:'x'},{quoted:{key:{id:'fake'}}})});
 assert.equal(result.ok,true);assert.equal(result.attempts.length,1);assert.equal(result.attempts[0].status,'accepted');assert.equal(quote,undefined);assert.equal(s.ev.listenerCount('messages.update'),0);
});
test('explicit rejection is failure; timeout is unknown not rejection',async()=>{
 const s=socket();const rejected=await testSavedReply({sock:s,to:'249114375739',reply:rule,confirm:true,timeoutMs:10,invoke:(t,j)=>t.relayMessage(j,{}, {messageId:'abc'})});
 assert.equal(rejected.ok,false);assert.equal(rejected.attempts[0].status,'rejected');
 s.relayMessage=async()=>{};const unknown=await testSavedReply({sock:s,to:'249114375739',reply:rule,confirm:true,timeoutMs:10,invoke:(t,j)=>t.relayMessage(j,{}, {messageId:'def'})});
 assert.equal(unknown.attempts[0].status,'unknown');assert.equal(s.ev.listenerCount('messages.update'),0);
});
test('cannot send outside selected target or silently retry an error',async()=>{
 const s=socket();let calls=0;s.sendMessage=async()=>{calls++;throw Error('network')};
 let result=await testSavedReply({sock:s,to:'249114375739',reply:rule,confirm:true,timeoutMs:10,invoke:(t)=>t.sendMessage('other@s.whatsapp.net',{text:'x'})});
 assert.equal(result.ok,false);assert.equal(calls,0);
 result=await testSavedReply({sock:s,to:'249114375739',reply:rule,confirm:true,timeoutMs:10,invoke:(t,j)=>t.sendMessage(j,{text:'x'})});
 assert.equal(calls,1);assert.match(result.error,/network/);assert.equal(s.ev.listenerCount('messages.update'),0);
});
