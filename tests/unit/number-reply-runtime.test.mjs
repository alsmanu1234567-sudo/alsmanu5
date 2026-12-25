import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {createNumberReplyRuntime} from '../../services/number-reply-runtime.mjs';
import {createWhatsAppNumberResolver,createIngressNumberSelector} from '../../services/whatsapp-number-context.mjs';

test('events from two live sockets obtain only their number reply rules',async()=>{
 const records={'101':[{id:'num_A',number:'+249100000001'},{id:'num_B',number:'+249100000002'}],'202':[{id:'num_C',number:'+249100000003'}]};
 const sessions=new Map(), sent=[];
 function sock(phone){return {ev:new EventEmitter(),ws:{readyState:1},user:{id:phone+'@s.whatsapp.net'},async sendMessage(jid,payload){sent.push({phone,jid,payload})}};}
 const a=sock('249100000001'),b=sock('249100000002'),c=sock('249100000003');
 sessions.set('101_+249100000001',a);sessions.set('101_+249100000002',b);sessions.set('202_+249100000003',c);
 const getUserNumbers=uid=>records[uid]||[],numberResolver=createWhatsAppNumberResolver({getUserNumbers,sessions}),selectIngressNumber=createIngressNumberSelector({getUserNumbers,sessions});
 const rules=new Map([['101:num_A',[{id:'same',replyType:'text',replyContent:'A'}]],['101:num_B',[{id:'same',replyType:'text',replyContent:'B'}]],['202:num_C',[{id:'same',replyType:'text',replyContent:'C'}]]]);
 const store={read:(uid,id)=>structuredClone(rules.get(uid+':'+id)||[])};
 const runtime=createNumberReplyRuntime({numberResolver,selectIngressNumber,store});
 const run=async(uid,socket)=>{const scope=runtime.forSocket(uid,socket);await scope.socket.sendMessage('customer@s.whatsapp.net',{text:scope.find('same').replyContent});};
 await Promise.all([run('101',a),run('101',b),run('202',c)]);
 assert.deepEqual(sent.map(x=>x.payload.text).sort(),['A','B','C']);
 assert.equal(sent.find(x=>x.phone==='249100000001').payload.text,'A');assert.equal(sent.find(x=>x.phone==='249100000002').payload.text,'B');
 assert.throws(()=>runtime.forSocket('202',a),/إثبات/);
 const old=runtime.forSocket('101',a);a.ws.readyState=3;
 assert.throws(()=>old.list(),/تغيّر|انقطع/);assert.throws(()=>old.socket.sendMessage('customer@s.whatsapp.net',{text:'late'}),/تغيّر|انقطع/);
 const replacement=sock('249100000001');sessions.set('101_+249100000001',replacement);
 assert.throws(()=>old.list(),/تغيّر|انقطع/);assert.equal(runtime.forSocket('101',replacement).find('same').replyContent,'A');
});
test('in-flight work cannot send after the selected socket is replaced',async()=>{
 let current=true,release;const sent=[];
 const socket={sendMessage:async(...args)=>{sent.push(args)}};
 const rt=createNumberReplyRuntime({selectIngressNumber:()=>current?'num_A':null,numberResolver:{resolve:(uid,id)=>({uid,numberId:id,socket})},store:{read:()=>[{id:'x'}]}});
 const scope=rt.forSocket('101',socket),gate=new Promise(r=>{release=r});
 const pending=(async()=>{const rule=scope.find('x');await gate;await scope.socket.sendMessage('x',{text:rule.id});})();
 current=false;release();await assert.rejects(pending,/تغيّر|انقطع/);assert.deepEqual(sent,[]);
});
