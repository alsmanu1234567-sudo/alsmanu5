import test from 'node:test';import assert from 'node:assert/strict';
import * as C from '../../dist/lib/chat-log.mjs';
const uid='101',jid='249900000009@s.whatsapp.net',a={sourceNumberId:'num_A'},b={sourceNumberId:'num_B'};
const msg=(id,text)=>({key:{id,remoteJid:jid,fromMe:false},message:{conversation:text},messageTimestamp:Math.floor(Date.now()/1000)});

test('number-scoped chat buckets isolate duplicates, raw quotes, interactions, names and events',()=>{
 C._resetChatLog();const events=[];const listener=e=>events.push(e);C.chatEvents.on('entry',listener);
 try{
  C.recordMessage(uid,jid,msg('same','legacy'));C.recordMessage(uid,jid,msg('same','A'),{...a,groupName:'name A'});C.recordMessage(uid,jid,msg('same','B'),{...b,groupName:'name B'});
  assert.equal(C.getMessage(uid,jid,'same',a).raw.message.conversation,'A');assert.equal(C.getMessage(uid,jid,'same',b).raw.message.conversation,'B');
  assert.equal(C.getMessage(uid,jid,'same').text,'legacy');assert.equal(C.getMessage('202',jid,'same',a),null);
  assert.equal(C.groupInfo(uid,jid,a).name,'name A');assert.equal(C.groupInfo(uid,jid,b).name,'name B');
  assert.equal(C.setEdited(uid,jid,'same','edit A',Date.now(),a),true);assert.equal(C.getMessage(uid,jid,'same',b).text,'B');
  assert.equal(C.setReaction(uid,jid,'same',{...b,emoji:'👍',sender:'person'}),true);assert.equal(C.getMessage(uid,jid,'same',a).reactions.length,0);
  assert.equal(C.noteRevoked(uid,jid,'same',Date.now(),b),true);assert.equal(C.getMessage(uid,jid,'same',a).revoked,false);
  assert.equal(C.setAck(uid,jid,'same',3,a),true);assert.equal(C.getMessage(uid,jid,'same',b).ack,0);
  assert.deepEqual(events.slice(0,3).map(x=>x.sourceNumberId),[null,'num_A','num_B']);assert.ok(events.filter(x=>x.entry.updated).every(x=>['num_A','num_B'].includes(x.sourceNumberId)));
  assert.equal(C.listMessages(uid,jid,80,{sourceNumberId:'invalid!'}).length,0);assert.equal(C.recordMessage(uid,jid,msg('bad','bad'),{sourceNumberId:'invalid!'}),false);
 }finally{C.chatEvents.off('entry',listener);C._resetChatLog()}
});

test('disconnect removes all socket references only from that socket, across scopes',()=>{
 C._resetChatLog();const sa={user:{id:'249100000001@s.whatsapp.net'}},sb={user:{id:'249100000002@s.whatsapp.net'}};
 C.recordMessage(uid,jid,msg('A','a'),{...a,sock:sa});C.recordMessage(uid,jid,msg('B','b'),{...b,sock:sb});
 assert.equal(C.detachSocket(sa),1);assert.equal(C.sockFor(uid,jid,null,a),null);assert.equal(C.sockFor(uid,jid,null,b),sb);assert.equal(C.listMessages(uid,jid,80,a)[0].text,'a');C._resetChatLog();
});
