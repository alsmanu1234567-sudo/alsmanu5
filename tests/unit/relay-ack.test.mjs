import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {observeRelayAck} from '../../services/relay-ack.mjs';
import {sendInteractive,quickReply,setInteractiveBaileysForTests} from '../../services/interactive.js';
function baileys(){const mk=()=>({create:x=>x}),I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();let id=0;return {proto:{Message:{InteractiveMessage:I}},generateWAMessageFromContent:(_j,c)=>({key:{id:`id${++id}`},message:c})};}
test('server error and acceptance are distinguished; pending is not an ack',async()=>{
 const ev=new EventEmitter(),w=observeRelayAck({ev},'a',100);
 ev.emit('messages.update',[{key:{id:'a'},update:{status:1}},{key:{id:'other'},update:{status:0}}]);
 ev.emit('messages.update',[{key:{id:'a'},update:{status:0,messageStubParameters:['479']}}]);
 assert.deepEqual(await w.result,{status:'rejected',code:'479'});assert.equal(ev.listenerCount('messages.update'),0);
 const a=observeRelayAck({ev},'b',100);ev.emit('messages.update',[{key:{id:'b'},update:{status:2}}]);assert.equal((await a.result).status,'accepted');
 const t=observeRelayAck({ev},'c',5);assert.equal((await t.result).status,'unknown');assert.equal(ev.listenerCount('messages.update'),0);
});
test('private explicit rejection retries once without bot node using new id',async()=>{
 setInteractiveBaileysForTests(baileys());const ev=new EventEmitter(),calls=[];
 const sock={ev,user:{id:'sender'},async relayMessage(j,m,o){calls.push(o);ev.emit('messages.update',[{key:{id:o.messageId},update:{status:calls.length===1?0:2}}]);}};
 try{const r=await sendInteractive(sock,'123@s.whatsapp.net',{buttons:[quickReply('go','x')]});assert.equal(r.serverStatus,'accepted');assert.equal(r.retried,true);assert.equal(calls.length,2);assert.notEqual(calls[0].messageId,calls[1].messageId);assert.equal(calls[0].additionalNodes[0].tag,'bot');assert.equal(calls[1].additionalNodes[0].tag,'biz');}finally{setInteractiveBaileysForTests(null)}
});
test('unknown status does not cause a retry and rejection twice is reported',async()=>{
 setInteractiveBaileysForTests(baileys());let calls=0;
 try{const noEvents={user:{id:'sender'},async relayMessage(){calls++}};let r=await sendInteractive(noEvents,'123@lid',{buttons:[quickReply('go','x')]});assert.equal(r.serverStatus,'unknown');assert.equal(calls,1);
 const ev=new EventEmitter(),bad={ev,user:{id:'sender'},async relayMessage(j,m,o){calls++;ev.emit('messages.update',[{key:{id:o.messageId},update:{status:0}}])}};calls=0;await assert.rejects(sendInteractive(bad,'123@lid',{buttons:[quickReply('go','x')]}),/rejected/);assert.equal(calls,2);
 }finally{setInteractiveBaileysForTests(null)}
});
test('classic buttons and HTML detect an asynchronous private rejection',async()=>{
 const {sendClassicButtonsExperiment}=await import('../../services/classic-buttons-experiment.mjs');
 const {sendRichXoHtml}=await import('../../services/xo-ultra.mjs');
 const ev=new EventEmitter(),sock={ev,user:{id:'sender'},async relayMessage(j,m,o){ev.emit('messages.update',[{key:{id:o.messageId},update:{status:0,messageStubParameters:['479']}}])}};
 const baileys={generateWAMessageFromContent:(_j,c)=>({key:{id:'classic'},message:c})};
 const rule={id:'r',replyType:'button_quick',replyContent:JSON.stringify({text:'hello',entries:[{label:'go',value:'answer'}]})};
 await assert.rejects(sendClassicButtonsExperiment(sock,'123@lid',rule,{baileys}),/rejected.*479/);
 await assert.rejects(sendRichXoHtml(sock,'123@lid','<p>hi</p>'),/rejected.*479/);
});
test('classic template does not count error or pending as acceptance and does not retry timeout',async()=>{
 const {sendTemplateAutoReply}=await import('../../services/auto-reply-interactive.mjs');
 let n=0;const lib={generateWAMessageFromContent:(_j,c)=>({key:{id:`t${++n}`},message:c})};
 const rule={replyType:'button_quick',replyContent:JSON.stringify({text:'x',entries:[{label:'a',value:'a'}]})};
 const ev=new EventEmitter();let calls=0;
 const unknown={ev,user:{id:'me'},async relayMessage(j,m,o){calls++;ev.emit('messages.update',[{key:{id:o.messageId},update:{status:1}}])}};
 const r=await sendTemplateAutoReply(unknown,'123@lid',rule,{baileys:lib,ackTimeout:5});assert.equal(r.acked,false);assert.equal(r.serverStatus,'unknown');assert.equal(calls,1);
 calls=0;const bad={ev,user:{id:'me'},async relayMessage(j,m,o){calls++;ev.emit('messages.update',[{key:{id:o.messageId},update:{status:0}}])}};
 await assert.rejects(sendTemplateAutoReply(bad,'123@lid',rule,{baileys:lib,ackTimeout:5}),/رفض/);assert.equal(calls,3);
});
test('carousel retries a different strategy after an explicit rejection, not after accepted',async()=>{
 const {sendCarouselAutoReply}=await import('../../services/auto-reply-carousel.mjs');
 const mk=()=>({create:x=>x}),I=mk();I.Header=mk();I.Body=mk();I.Footer=mk();I.CarouselMessage=mk();I.NativeFlowMessage=mk();I.NativeFlowMessage.NativeFlowButton=mk();let id=0;
 const lib={proto:{Message:{InteractiveMessage:I}},prepareWAMessageMedia:async()=>({imageMessage:{url:'u'}}),generateWAMessageFromContent:(_j,c)=>({key:{id:`c${++id}`},message:c})};
 const cfg={cards:[{title:'one',buttons:[{label:'a',value:'a'}]},{title:'two',buttons:[{label:'b',value:'b'}]}]};
 const ev=new EventEmitter();let calls=0;const sock={ev,user:{id:'me'},waUploadToServer:async()=>{},async relayMessage(j,m,o){calls++;ev.emit('messages.update',[{key:{id:o.messageId},update:{status:calls===1?0:2}}])}};
 const result=await sendCarouselAutoReply(sock,'123@lid',{id:'r',replyContent:JSON.stringify(cfg)},{baileys:lib});
 assert.equal(calls,2);assert.equal(result.strategy,'carousel:viewOnceMessageV2');assert.equal(result.cards,2);
});
test('many simultaneous receipts share listeners and clean up after cancellation',async()=>{
 const ev=new EventEmitter();const watchers=Array.from({length:30},(_,i)=>observeRelayAck({ev},`many-${i}`,100));
 assert.equal(ev.listenerCount('messages.update'),1);assert.equal(ev.listenerCount('message-receipt.update'),1);
 ev.emit('message-receipt.update',[{key:{id:'many-0'},receipt:{receiptTimestamp:1}}]);
 watchers.slice(1).forEach(w=>w.cancel());
 const results=await Promise.all(watchers.map(w=>w.result));assert.equal(results[0].status,'accepted');assert.equal(results[1].status,'cancelled');assert.equal(ev.listenerCount('messages.update'),0);
});
test('plain source becomes a rich code block and rejection uses the configured fallback',async()=>{
 const {buildCodeReplyResponse,sendRichCode}=await import('../../services/rich-code.mjs');
 assert.equal(buildCodeReplyResponse('print(1)').submessages[0].codeMetadata.codeBlocks[0].codeContent,'print(1)');
 const ev=new EventEmitter();let fallback='';
 const sock={ev,user:{id:'me'},async relayMessage(j,m,o){ev.emit('messages.update',[{key:{id:o.messageId},update:{status:0}}])}};
 const baileys={proto:{Message:{create:x=>x}},generateWAMessageFromContent:(_j,c)=>({key:{id:'code'},message:c})};
 const r=await sendRichCode(sock,'123@lid','print(1)',{baileys,fallbackFn:async text=>{fallback=text}});
 assert.equal(r.strategy,'fallback');assert.equal(fallback,'print(1)');
});
