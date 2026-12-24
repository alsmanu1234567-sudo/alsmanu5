import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {createIngressNumberSelector} from '../../services/whatsapp-number-context.mjs';import * as receipts from '../../dist/lib/receipts.mjs';
const uid='101',A='249100000001',B='249100000002',jid='249999999999@s.whatsapp.net';
const create=phone=>({user:{id:phone+'@s.whatsapp.net'},ws:{readyState:1},ev:new EventEmitter(),sendMessage:async()=>{}});
test('ingress selects only live registered owner PN, never a stale, unknown, foreign or LID socket',()=>{
 const a=create(A),b=create(B),stale=create(B);let numbers=[{id:'num_A',number:'+'+A},{id:'num_B',number:'+'+B}];
 const sessions=new Map([[uid,a],[uid+'_+'+A,a],[uid+'_+'+B,b]]),select=createIngressNumberSelector({getUserNumbers:id=>id===uid?numbers:[],sessions});
 assert.equal(select(uid,a),'num_A');assert.equal(select(uid,b),'num_B');assert.equal(select(uid,stale),null);assert.equal(select('202',a),null);
 b.ws.readyState=3;assert.equal(select(uid,b),null);b.ws.readyState=1;
 b.user={id:B+'@lid'};assert.equal(select(uid,b),null);b.user={id:B+'@s.whatsapp.net'};
 numbers=[...numbers,{id:'num_C',number:'+'+B}];assert.equal(select(uid,b),null);numbers.pop();
 sessions.set(uid+'_+'+B,stale);assert.equal(select(uid,b),null);assert.equal(select(uid,stale),'num_B');
});
test('production receipt listeners drop unresolved identity instead of writing a legacy receipt',()=>{
 receipts._resetReceiptsForTest();const a=create(A),b=create(B),sessions=new Map([[uid+'_+'+A,a],[uid+'_+'+B,b]]);
 const nums=[{id:'num_A',number:'+'+A},{id:'num_B',number:'+'+B}],select=createIngressNumberSelector({getUserNumbers:()=>nums,sessions});
 receipts.attachReceipts(a,uid,{getSourceNumberId:()=>select(uid,a)});receipts.attachReceipts(b,uid,{getSourceNumberId:()=>select(uid,b)});
 const update=status=>[{key:{id:'same',remoteJid:jid},update:{status}}];a.ev.emit('messages.update',update(3));b.ev.emit('messages.update',update(2));
 assert.equal(receipts.receiptFor(uid,jid,'same',{sourceNumberId:'num_A'}).ack,3);assert.equal(receipts.receiptFor(uid,jid,'same',{sourceNumberId:'num_B'}).ack,2);
 b.ws.readyState=3;b.ev.emit('messages.update',update(4));assert.equal(receipts.receiptFor(uid,jid,'same',{sourceNumberId:'num_B'}).ack,2);assert.equal(receipts.receiptFor(uid,jid,'same'),null);
});
