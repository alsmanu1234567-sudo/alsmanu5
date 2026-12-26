import {test} from 'node:test';import assert from 'node:assert/strict';
import {chatTimestamp,compareChatMessages} from '../../services/chat-message-order.mjs';
import * as log from '../../dist/lib/chat-log.mjs';
test('normalizes seconds and milliseconds and preserves stable legacy order at equal timestamps',()=>{
 assert.equal(chatTimestamp(1700000000),1700000000000);assert.equal(chatTimestamp(1700000000000),1700000000000);assert.equal(chatTimestamp('invalid'),0);
 const rows=[{id:'z',ts:1700000000},{id:'a',ts:1700000000000},{id:'q',ts:1700000000,messageOrder:100},{id:'n',ts:1700000000001}];rows.sort(compareChatMessages);assert.deepEqual(rows.map(x=>x.id),['z','a','q','n']);
});
test('live record sorting, same-second arrival order and timestamp correction never mix sources',()=>{
 log._resetChatLog();const jid='123@s.whatsapp.net',scope={sourceNumberId:'a'},now=Math.floor(Date.now()/1000),msg=(id,text,t)=>({key:{remoteJid:jid,id},message:{conversation:text},...(t?{messageTimestamp:t}:{})});
 try{
  log.recordMessage('111',jid,msg('new','new',now),scope);log.recordMessage('111',jid,msg('old','old',now-20),scope);
  log.recordMessage('111',jid,msg('z','first',now+1),scope);log.recordMessage('111',jid,msg('a','second',now+1),scope);
  assert.deepEqual(log.listMessages('111',jid,20,scope).map(x=>x.id),['old','new','z','a']);
  log.recordMessage('111',jid,msg('stub','provisional'),scope);assert.equal(log.getMessage('111',jid,'stub',scope).timestampSource,'arrival');
  log.recordMessage('111',jid,msg('stub','provisional',now-30),scope);assert.equal(log.getMessage('111',jid,'stub',scope).timestampSource,'wa');assert.equal(log.listMessages('111',jid,20,scope)[0].id,'stub');
  log.recordMessage('111',jid,msg('old','B',now+5),{sourceNumberId:'b'});assert.equal(log.listMessages('111',jid,20,{sourceNumberId:'b'}).length,1);assert.equal(log.getMessage('111',jid,'old',scope).text,'old');
 }finally{log._resetChatLog()}
});
