import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { sendTemplateAutoReply, formatInteractiveFallback, makeInteractiveMessage } from '../../services/auto-reply-interactive.mjs';
const rule={replyType:'button_quick',replyContent:JSON.stringify({text:'اختر',buttonStyle:'template',entries:[{label:'نعم',value:'y'},{label:'لا',value:'n'}]})};
function setup(status){
 const ev=new EventEmitter(),sent=[];let id=0;
 const sock={ev,user:{id:'249000@s.whatsapp.net'},async relayMessage(j,m,o){sent.push({j,m,o});if(status!==undefined)ev.emit('messages.update',[{key:{id:o.messageId},update:{status}}]);}};
 const baileys={generateWAMessageFromContent:(_j,c)=>({key:{id:`msg${++id}`},message:c})};
 return {sock,sent,baileys};
}
test('server acknowledgement confirms a template',async()=>{
 const h=setup(2);let captured;h.sock[Symbol.for('alsmanu.chat.richSent')]=(jid,msg)=>captured={jid,msg};const r=await sendTemplateAutoReply(h.sock,'249111@s.whatsapp.net',rule,{baileys:h.baileys,ackTimeout:10});
 assert.equal(r.acked,true);assert.equal(h.sent.length,1);assert.equal(r.buttons,2);assert.equal(captured.msg.key.id,'msg1');
});
test('explicit server errors do not count as acknowledgements',async()=>{
 const h=setup(0);let captured=0;h.sock[Symbol.for('alsmanu.chat.richSent')]=()=>captured++;await assert.rejects(sendTemplateAutoReply(h.sock,'249111@s.whatsapp.net',rule,{baileys:h.baileys,ackTimeout:10}),/رفض/);assert.equal(h.sent.length,3);assert.equal(captured,0);
});
test('missing acknowledgement stays unknown without resending',async()=>{
 const h=setup(),r=await sendTemplateAutoReply(h.sock,'249111@s.whatsapp.net',rule,{baileys:h.baileys,ackTimeout:5});
 assert.equal(r.acked,false);assert.equal(r.serverStatus,'unknown');assert.equal(h.sent.length,1);
});
test('text fallback and modern layout remain available',()=>{
 assert.match(formatInteractiveFallback(rule),/اختر/);
 const r={replyType:'button_quick',replyContent:JSON.stringify({text:'x',buttonStyle:'compact',entries:[{label:'أ',id:'1'}]})};
 const built=makeInteractiveMessage(r);assert.equal(built.useTemplate,false);assert.match(built.messageParams,/in_thread_buttons_limit/);
});
