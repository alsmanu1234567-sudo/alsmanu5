import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClassicButtons, sendClassicButtonsExperiment } from '../../services/classic-buttons-experiment.mjs';
import { extractInteractiveResponseId } from '../../services/interactive.js';
import { resolveInteractiveAction } from '../../services/auto-reply-interactive.mjs';

const rule = { id:'abc', replyType:'button_quick', replyContent: JSON.stringify({ text:'اختر', entries:[{label:'القائمة',value:'تفاصيل القائمة'},{label:'المطور',value:'تفاصيل المطور'}] }) };

test('builds classic image message with matching action IDs', () => {
  const imageMessage = { url:'encrypted-image' };
  const {buttonsMessage:m} = buildClassicButtons(rule, {imageMessage,footer:'بوت'});
  assert.equal(m.headerType,4); assert.equal(m.imageMessage,imageMessage);
  assert.deepEqual(m.buttons.map(b=>b.buttonId), ['arbtn:abc:0','arbtn:abc:1']);
  const id=extractInteractiveResponseId({message:{buttonsResponseMessage:{selectedButtonId:m.buttons[1].buttonId}}});
  const match=id.match(/^arbtn:([^:]+):(\d+)$/);
  assert.equal(resolveInteractiveAction(rule,Number(match[2])).answer,'تفاصيل المطور');
});
test('rejects other button kinds without degrading them',()=>{
  const r={...rule,replyContent:JSON.stringify({text:'اختر',entries:[{label:'رابط',type:'url',value:'https://example.com'}]})};
  assert.throws(()=>buildClassicButtons(r),/أزرار الرد فقط/);
});
test('mock relay sends one image message and makes no visibility claim',async()=>{
  let prepared, generated, relayed;
  const sock={user:{id:'bot'},waUploadToServer(){},async relayMessage(...args){relayed=args}};
  const baileys={async prepareWAMessageMedia(content){prepared=content;return {imageMessage:{url:'image'}}}, generateWAMessageFromContent(jid,content,options){generated={jid,content,options};return {key:{id:'test-id'},message:content}}};
  const image=Buffer.from('image');
  const result=await sendClassicButtonsExperiment(sock,'group@g.us',rule,{image,baileys});
  assert.equal(prepared.image,image); assert.equal(generated.content.buttonsMessage.headerType,4);
  assert.equal(relayed[2].messageId,'test-id'); assert.equal(result.visible,'unknown');
});

test('location variant embeds the thumbnail and preserves the reply IDs',()=>{
  const thumb=Buffer.from('jpeg');
  const m=buildClassicButtons(rule,{locationThumbnail:thumb}).buttonsMessage;
  assert.equal(m.headerType,6); assert.equal(m.locationMessage.jpegThumbnail,thumb);
  assert.deepEqual(m.buttons.map(b=>b.buttonId),['arbtn:abc:0','arbtn:abc:1']);
});
