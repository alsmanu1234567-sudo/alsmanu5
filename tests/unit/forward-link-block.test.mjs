import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasForwardLink } from '../../services/forward-link-filter.mjs';

const dir = mkdtempSync(join(tmpdir(), 'forward-link-test-'));
process.env.BOT_EXTERNAL_DEPS_DIR = dir;
const fw = await import('../../dist/forward.mjs');
test.after(() => rmSync(dir, { recursive: true, force: true }));

const src='120363000123456789@g.us', uid='111';
const rule=fw.webCreateRule(uid, {sources:[src], destinations:['120363000999999999@g.us'], blockLinks:true});
const sock={user:{id:'249900000001@s.whatsapp.net'}, sent:[], async sendMessage(jid,payload){this.sent.push({jid,payload});return {key:{id:'test'}}}};
async function send(message) { sock.sent.length=0; await fw.applyForwardRules(sock,{key:{remoteJid:src,id:Math.random().toString()},message}); return sock.sent; }

test('تخطي الرسالة بالنص أو بتعليق وسائط أو بغلاف', async () => {
 for (const message of [
  {conversation:'تفضل https://example.com/a'},
  {extendedTextMessage:{text:'شوف example.com'}},
  {imageMessage:{caption:'رابط chat.whatsapp.com/abc',url:'https://media.example/file'}},
  {ephemeralMessage:{message:{videoMessage:{caption:'telegram.me/group'}}}},
  {deviceSentMessage:{message:{conversation:'www.example.org'}}},
  {interactiveMessage:{nativeFlowMessage:{buttons:[{buttonParamsJson: JSON.stringify({url:'https://example.com'})}]}}},
 ]) assert.equal((await send(message)).length,0);
});
test('السماح برسالة بلا رابط وعدم اعتبار رابط تنزيل الوسائط رابطاً منشوراً', async () => {
 assert.equal(hasForwardLink({imageMessage:{caption:'صورة',url:'https://mmg.whatsapp.net/file'}}),false);
 assert.equal((await send({conversation:'رسالة عادية'})).length,1);
});
test('عند تعطيل المنع تواصل الرسائل التي تحتوي روابط التحويل', async () => {
 fw.webUpdateRule(uid,rule.id,{blockLinks:false});
 assert.equal((await send({conversation:'https://example.com'})).length,1);
});
