// tests/unit/sp-fast-burst.test.mjs — [SP-FAST-BURST v8.100.0]
// يثبت طلب المستخدم: «!sp بيبعت بعض الرسايل — عاوز قوة اكتر، وإذا صار أي
// خلل بيبعت اسرع محاولة»:
//   ① fastBurst ترسل كل الرسائل وتحصي النجاح/Failure
//   ② رسالة تفشل مؤقتاً تُعاد تلقائياً وتُحسب ناجحة (المحاولة السريعة)
//   ③ رسالة تفشل دائماً تُحصى فاشلة بعد الحد الأقصى ولا تُعطّل البقية
//   ④ الحزمة مستوردة فعلاً وتُستدعى في مساري !sp القديم والجديد
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { fastBurst } = await import('../../services/fast-burst.mjs');

test('① ترسل كل الرسائل وتحصي النتيجة', async () => {
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => { sent.push([jid, payload.text]); } };
  const r = await fastBurst({ sock, jid: '1@g.us', text: 'مرحبا', count: 40, concurrency: 10 });
  assert.equal(r.sent, 40);
  assert.equal(r.failed, 0);
  assert.ok(r.ok);
  assert.equal(sent.length, 40);
  assert.ok(r.ms >= 0);
});

test('② فشل مؤقت ⇒ إعادة محاولة سريعة ثم نجاح', async () => {
  let calls = 0;
  const sock = {
    sendMessage: async () => {
      calls += 1;
      if (calls <= 2) throw new Error('Connection Failure: socket not open');
      return {};
    },
  };
  const r = await fastBurst({ sock, jid: '1@g.us', text: 'x', count: 1, maxAttempts: 3 });
  assert.equal(r.sent, 1);
  assert.equal(r.failed, 0);
  assert.equal(calls, 3, 'لم تُعاد المحاولة كما هو مطلوب');
});

test('③ فشل دائم ⇒ تُحصى فاشلة بعد 3 محاولات ولا تُعطّل البقية', async () => {
  let good = 0;
  const sock = {
    sendMessage: async (_jid, payload) => {
      if (payload.text === 'BAD') throw new Error('always down');
      good += 1;
      return {};
    },
  };
  const r = await fastBurst({ sock, jid: '1@g.us', text: 'BAD', count: 3, maxAttempts: 3 });
  assert.equal(r.failed, 3);
  assert.equal(r.sent, 0);
  const r2 = await fastBurst({ sock, jid: '1@g.us', text: 'OK', count: 5 });
  assert.equal(r2.sent, 5);
  assert.equal(good, 5);
});

test('④ حدود: بلا سوكت/بلا نص ⇒ لا يرمي ويحصّل', async () => {
  const r1 = await fastBurst({ sock: null, jid: '1@g.us', text: 'x', count: 5 });
  assert.equal(r1.ok, false);
  const r2 = await fastBurst({ sock: { sendMessage: async () => ({}) }, jid: '', text: 'x' });
  assert.equal(r2.ok, false);
  const r3 = await fastBurst({ sock: { sendMessage: async () => ({}) }, jid: '1@g.us', text: '' });
  assert.equal(r3.ok, false);
});

test('⑤ حدود العدد: 0 ⇒ 1 · 999 ⇒ 200 (لا انفجار)', async () => {
  let n = 0;
  const sock = { sendMessage: async () => { n += 1; } };
  await fastBurst({ sock, jid: '1@g.us', text: 'a', count: 0 });
  assert.equal(n, 1);
  n = 0;
  await fastBurst({ sock, jid: '1@g.us', text: 'a', count: 999 });
  assert.equal(n, 200);
});

test('⑥ الحزمة موصولة فعلاً: الاستيراد + الاستدعاء في مساري !sp', () => {
  const index = readFileSync(new URL('../../dist/index.mjs', import.meta.url), 'utf8');
  assert.match(index, /import \{ fastBurst as _fastBurst \} from "\.\.\/services\/fast-burst\.mjs";/);
  // المساران معاً: !sp اسم_الرد [العدد] و !sp [العدد] نص
  const uses = index.match(/await _fastBurst\(/g) || [];
  assert.ok(uses.length >= 2, `عدد الاستدعاءات=${uses.length} — يجب أن يُستدعى في المسارين`);
  // لم يبقَ من الحل القديم حلقات موجات ثابتة بلا إعادة محاولة في !sp
  assert.doesNotMatch(index, /const CONCURRENCY = 25; \/\/ حجم الدفعة/);
});
