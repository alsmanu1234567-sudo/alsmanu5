import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {richOf} from '../../dist/lib/chat-rich.mjs';import * as log from '../../dist/lib/chat-log.mjs';import {attachChatIngress} from '../../dist/lib/chat-ingress.mjs';
import {quickReply,listButton,urlButton,sendInteractive,setInteractiveBaileysForTests} from '../../services/interactive.js';import {buildTemplateMessage} from '../../services/button-template.mjs';
const id=x=>x;
setInteractiveBaileysForTests({proto:{Message:{InteractiveMessage:{create:id,Header:{create:id},Body:{create:id},Footer:{create:id},NativeFlowMessage:{create:id,NativeFlowButton:{create:id}}}}},generateWAMessageFromContent:(jid,message)=>({key:{id:'sent1',remoteJid:jid,fromMe:true},message})});
test('real native relay builder is logged only after submission, scoped, and excludes raw button parameters',async()=>{
 log._resetChatLog();const ev=new EventEmitter(),sock={relayMessage:async()=>{}};let events=[];const listen=e=>events.push(e);log.chatEvents.on('entry',listen);
 attachChatIngress({on:ev.on.bind(ev),uid:'111',sock,getSourceNumberId:()=> 'num_A',log,interact:{applyIncomingMessage:()=>false,translateIncoming:async()=>{}},isExcluded:()=>false});
 await sendInteractive(sock,'123@g.us',{text:'اختر',buttons:[quickReply('رد','secret-id'),listButton('قائمة',[{title:'x',rows:[{title:'خيار',id:'private-id'}]}]),urlButton('موقع','https://example.com/private')]});
 const rows=log.listMessages('111','123@g.us',50,{sourceNumberId:'num_A'});assert.equal(rows.length,1);assert.equal(rows[0].viewOnce,false);assert.equal(rows[0].text,'اختر');assert.equal(rows[0].rich.buttons[1].options[0],'خيار');assert.equal(events.length,1);assert.equal(log.listMessages('111','123@g.us',50,{sourceNumberId:'num_B'}).length,0);assert.doesNotMatch(JSON.stringify(rows),/secret-id|private-id|example.com/);
 sock.relayMessage=async()=>{throw Error('failed')};await assert.rejects(sendInteractive(sock,'123@g.us',{buttons:[quickReply('a','b')]}));assert.equal(log.listMessages('111','123@g.us',50,{sourceNumberId:'num_A'}).length,1);log.chatEvents.off('entry',listen);
});
test('template, carousel, lists, responses and rich formats project bounded display data',()=>{
 const tpl=buildTemplateMessage({text:'نص',title:'العنوان',buttons:[{label:'زر',type:'url',value:'https://example.com'}]});assert.equal(richOf(tpl).buttons[0].label,'زر');
 const card={header:{title:'بطاقة',imageMessage:{mediaKey:'secret'}},body:{text:'تفاصيل'},nativeFlowMessage:{buttons:[quickReply('نعم','hidden')]}};const c=richOf({viewOnceMessageV2:{message:{interactiveMessage:{body:{text:'أهلا'},carouselMessage:{cards:[card]}}}}});assert.equal(c.cards[0].hasImage,true);assert.equal(c.cards[0].buttons[0].label,'نعم');assert.doesNotMatch(JSON.stringify(c),/secret|hidden/);
 assert.equal(richOf({buttonsResponseMessage:{selectedDisplayText:'نعم',selectedButtonId:'secret'}}).text,'نعم');assert.equal(richOf({listResponseMessage:{title:'الخيار'}}).text,'الخيار');
 assert.deepEqual(richOf({pollCreationMessageV3:{name:'سؤال',options:[{optionName:'أ'}, {optionName:'ب'}]}}).items,['أ','ب']);
 assert.equal(richOf({contactMessage:{vcard:'BEGIN:VCARD\nFN:اسم\nTEL;type=CELL:+249123456789\nEND:VCARD'}}).items[0],'اسم · +249123456789');
 assert.equal(richOf({locationMessage:{name:'مكان',degreesLatitude:15.5,degreesLongitude:32.5}}).items[0],'15.5, 32.5');
 assert.equal(richOf({eventMessage:{name:'حدث',startTime:1700000000}}).items[0],'2023-11-14 22:13 UTC');
 assert.equal(richOf({productMessage:{product:{title:'منتج',priceAmount1000:12500,currencyCode:'SDG'}}}).items[0],'12.5 SDG');
 assert.equal(richOf({albumMessage:{expectedImageCount:2}}).kind,'album');assert.equal(richOf({groupInviteMessage:{groupName:'مجموعة',inviteCode:'secret'}}).title,'مجموعة');assert.equal(richOf({protocolMessage:{type:11}}).kind,'phone');
 assert.doesNotThrow(()=>richOf({interactiveMessage:{nativeFlowMessage:{buttons:[{buttonParamsJson:'{bad'}]}}}));
});
test('real view-once media is still classified view-once; a response is not silently hidden',()=>{
 assert.equal(log.classifyMessage({viewOnceMessage:{message:{imageMessage:{mediaKey:Buffer.alloc(32)}}}}).viewOnce,true);
 log._resetChatLog();const jid='123@s.whatsapp.net';log.recordMessage('222',jid,{key:{id:'r',remoteJid:jid},message:{buttonsResponseMessage:{selectedDisplayText:'اختيار'}}},{sourceNumberId:'num_A'});const m=log.listMessages('222',jid,10,{sourceNumberId:'num_A'})[0];assert.equal(m.text,'اختيار');assert.equal(m.silent,false);
});
