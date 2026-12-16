import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClassicButtons, sendClassicButtonsExperiment, sendClassicLocationAutoReply } from '../../services/classic-buttons-experiment.mjs';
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

test('production location mode uses chosen image, biz node, and actual rule IDs',async()=>{
 let input,opts; const chain={rotate(){return this},resize(){return this},jpeg(){return this},async toBuffer(){return Buffer.from('jpeg')}};
 const sharpFactory=(src)=>{input=src;return chain};
 const image=Buffer.from('chosen'); const sock={user:{id:'bot'},async relayMessage(j,m,o){opts={j,m,o}}};
 const baileys={generateWAMessageFromContent(jid,content){return {key:{id:'x'},message:content}}};
 await sendClassicLocationAutoReply(sock,'group@g.us',rule,{image,footer:'foot',sharpFactory,baileys});
 assert.equal(input,image); assert.equal(opts.m.buttonsMessage.headerType,6);
 assert.equal(opts.m.buttonsMessage.buttons[0].buttonId,'arbtn:abc:0');
 assert.equal(opts.o.additionalNodes[0].tag,'biz');
});
test('production dispatcher chooses location mode and forwards user image',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const section=source.slice(source.indexOf("if (['button_quick', 'button_url', 'button_list'].includes(reply.replyType))"));
 assert.match(section.slice(0,4500),/sendClassicLocationAutoReply\(sock, jid, reply, \{ image: _btnImage/);
});
