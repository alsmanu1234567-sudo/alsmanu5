// tests/unit/autojoin-pending-watch.test.mjs — [v8.100.0]
// يثبت طلب المستخدم: «البوت أول ما يعمل طلب انضمام يحط مراقبة على القروب، أول
// ما يكون الشات فاتح يبعت الترحيب ويرسل رسالة تأكيد، وإذا القروب مقفول يبعت
// رسالة في تلجرام توضح المهم» + القائمة الجانبية بالرمز.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'alsmanu-pending-watch-'));
process.env.BOT_DATA_DIR = dataDir;
const rt = await import('../../services/wa-auto-join-runtime.mjs?pending-watch-test=1');
const engine = rt.engine;

test.after(() => {
  try { rt.stopWatchLoop('u-watch'); rt.stopWatchLoop('u-watch2'); } catch { }
  rmSync(dataDir, { recursive: true, force: true });
});

const LINK = 'https://chat.whatsapp.com/AB123456789012345678';
const GID = '120345678901234567@g.us';

function approvalSock({ approved = false, announce = false, admin = false } = {}) {
  const sent = [];
  const state = { approved, announce };
  const sock = {
    user: { id: '999:12@s.whatsapp.net' },
    sent,
    state,
    async groupGetInviteInfo() {
      return { id: GID, subject: 'قروب تجريبي', size: 50, joinApproval: true, announce: state.announce };
    },
    async groupRequestJoin() { return undefined; },
    async groupAcceptInvite() { return GID; },
    async groupMetadata() {
      const participants = [{ id: '1@s.whatsapp.net', admin: 'superadmin' }];
      if (state.approved) participants.push({ id: admin ? '999@s.whatsapp.net' : '999@s.whatsapp.net', admin: admin ? 'admin' : null });
      return { id: GID, subject: 'قروب تجريبي', size: 50, announce: state.announce, participants };
    },
    async sendMessage(jid, payload) { sent.push({ jid, text: payload?.text }); return {}; },
  };
  return sock;
}

test('① normalize يحفظ pendingWatch و leftGroups بالرمز', () => {
  const uid = 'u-norm-' + Math.random();
  engine.saveAutoJoinSettings(uid, {
    pendingWatch: [{ jid: GID, name: 'قروبي', code: 'AB123456789012345678', at: Date.now() }],
    leftGroups: [{ jid: '555@g.us', name: 'مقفلة', code: 'CD123456789012345678', reason: 'x', at: 1 }],
  });
  const s = engine.getAutoJoinSettings(uid);
  assert.equal(s.pendingWatch.length, 1);
  assert.equal(s.pendingWatch[0].jid, GID);
  assert.equal(s.leftGroups[0].code, 'CD123456789012345678');
});

test('② add/removePendingWatch: تثبيت وإزالة', () => {
  const uid = 'u-watch-add-' + Math.random();
  engine.addPendingWatch(uid, { jid: GID, name: 'أ', code: 'AB123456789012345678' });
  engine.addPendingWatch(uid, { jid: GID, name: 'أ-محدث' }); // idempotent
  assert.equal(engine.getPendingWatch(uid).length, 1);
  assert.equal(engine.getPendingWatch(uid)[0].name, 'أ-محدث');
  engine.removePendingWatch(uid, GID);
  assert.equal(engine.getPendingWatch(uid).length, 0);
  // معرّف غير صالح لا يُقبل
  assert.equal(engine.addPendingWatch(uid, { jid: 'not-a-group' }), false);
});

test('③ طلب انضمام بموافقة ⇒ مراقبة تبدأ فوراً', async () => {
  const uid = 'u-watch';
  engine.saveAutoJoinSettings(uid, { enabled: true, dailyLimit: 10, notifyTelegram: false, welcomeEnabled: true, welcomeText: 'أهلاً بالجميع', welcomeCount: 1 });
  const sock = approvalSock();
  const out = await rt.handleText({ uid, sock, text: 'انضموا: ' + LINK });
  assert.equal(out.ok, true);
  const pending = (out.accepted || []).find((x) => x.status === 'pending');
  assert.ok(pending, 'النتيجة يجب أن تكون pending: ' + JSON.stringify(out));
  const watch = engine.getPendingWatch(uid);
  assert.equal(watch.length, 1, 'لم تبدأ المراقبة');
  assert.equal(watch[0].jid, GID);
  assert.equal(watch[0].name, 'قروب تجريبي');
  rt.stopWatchLoop(uid);
});

test('④ ما زال مقفولاً ⇒ tick لا يُرسل شيئاً ويبقي المراقبة', async () => {
  const uid = 'u-watch2';
  engine.saveAutoJoinSettings(uid, { enabled: true, dailyLimit: 10, welcomeEnabled: true, welcomeText: 'أهلاً', welcomeCount: 1 });
  engine.addPendingWatch(uid, { jid: GID, name: 'قروبي' });
  rt.rememberSock(uid, approvalSock({ approved: false }));
  const tick = await rt.tickPendingWatch(uid);
  assert.equal(tick.approved, 0);
  assert.equal(engine.getPendingWatch(uid).length, 1, 'لا تزال تحت المراقبة');
  assert.equal(rt.sockForUid(uid).sent.length, 0, 'لا إرسال قبل القبول');
  rt.stopWatchLoop(uid);
});

test('⑤ فُتح الشات ⇒ يُزيل المراقبة ويرسل الترحيب (تأكيد الانضمام)', async () => {
  const uid = 'u-watch2';
  const sock = approvalSock({ approved: true });
  rt.rememberSock(uid, sock);
  const tick = await rt.tickPendingWatch(uid);
  assert.equal(tick.approved, 1);
  assert.equal(engine.getPendingWatch(uid).length, 0, 'لم تُزَل من المراقبة');
  const welcomes = sock.sent.filter((m) => m.text === 'أهلاً');
  assert.ok(welcomes.length >= 1, 'لم يُرسل الترحيب: ' + JSON.stringify(sock.sent));
  assert.equal(welcomes[0].jid, GID);
  // رسالة التأكيد سُجلت في welcomeLog (أو إشعار تيليجرام — notifyTelegram مطفأ هنا)
  const log = engine.getAutoJoinSettings(uid).welcomeLog;
  assert.ok(Array.isArray(log) && log.some((e) => e.groupId === GID), 'لا سجل ترحيب');
  rt.stopWatchLoop(uid);
});

test('⑥ شات مقفل للمشرفين عند القبول ⇒ لا ترحيب + سجل يوضح السبب', async () => {
  const uid = 'u-watch3';
  engine.saveAutoJoinSettings(uid, { enabled: true, dailyLimit: 10, notifyTelegram: false, welcomeEnabled: true, welcomeText: 'أهلاً', welcomeCount: 1 });
  engine.addPendingWatch(uid, { jid: GID, name: 'مقفلة' });
  const sock = approvalSock({ approved: true, announce: true, admin: false });
  rt.rememberSock(uid, sock);
  const tick = await rt.tickPendingWatch(uid);
  assert.equal(tick.approved, 1, 'اعتُبر قبول رغم القفل — يجب أن يُعالَج');
  assert.equal(engine.getPendingWatch(uid).length, 0, 'تُزال المراقبة في كل الأحوال');
  assert.equal(sock.sent.length, 0, 'لا إرسال لشات مقفل');
  const log = engine.getAutoJoinSettings(uid).welcomeLog || [];
  const last = log[log.length - 1];
  assert.ok(last && /مقفل/.test(last.error || ''), 'السجل لا يوضح القفل: ' + JSON.stringify(last));
  rt.stopWatchLoop(uid);
});

test('⑦ مهلة 48 ساعة ⇒ إزالة تلقائية', async () => {
  const uid = 'u-watch4';
  engine.saveAutoJoinSettings(uid, { enabled: true, dailyLimit: 10, pendingWatch: [{ jid: GID, name: 'قديمة', at: Date.now() - 49 * 3600 * 1000 }] });
  rt.rememberSock(uid, approvalSock({ approved: false }));
  const tick = await rt.tickPendingWatch(uid);
  assert.equal(engine.getPendingWatch(uid).length, 0, 'لم تُزَل بعد المهلة');
  assert.ok(tick.checked === 0 || tick.approved === 0);
  rt.stopWatchLoop(uid);
});

test('⑧ القائمة الجانبية بالرمز: رابط لمجموعة خرجنا منها يُتخطى قبل أي استعلام', async () => {
  const uid = 'u-left-code-' + Math.random();
  engine.saveAutoJoinSettings(uid, { enabled: true, dailyLimit: 10, leaveLockedEnabled: true });
  engine.recordLeftGroup(uid, { jid: '555@g.us', name: 'مقفلة', code: 'AB123456789012345678', reason: 'شات مقفل' });
  let inspectCalled = false;
  const sock = {
    async groupGetInviteInfo() { inspectCalled = true; return { id: '555@g.us', subject: 'x', size: 50 }; },
    async groupAcceptInvite() { throw new Error('لا يجب الانضمام'); },
  };
  const out = await engine.autoJoinFromMessage({
    uid, sock, text: LINK,
    settings: engine.getAutoJoinSettings(uid),
    save: (n) => engine.saveAutoJoinSettings(uid, n),
    inspect: async () => { inspectCalled = true; return { ok: true, metadata: { jid: '555@g.us', name: 'x', members: 50 } }; },
  });
  assert.ok(out.skipped.some((s) => s.reasonCode === 'leftLockedGroup'), JSON.stringify(out.skipped));
  assert.equal(inspectCalled, false, 'لا استعلام شبكة — اعتبار نفسه أصلاً ما دخله');
});

test('⑨ الربط الكامل: واجهة الويب + مسارات الويب + محرّك !sp', () => {
  const webapp = readFileSync(new URL('../../dist/webapp.mjs', import.meta.url), 'utf8');
  // مسارات إعدادات الخروج + القائمة الجانبية
  assert.match(webapp, /body\.leaveLockedEnabled !== undefined/);
  assert.match(webapp, /body\.leaveLockedMode !== undefined/);
  assert.match(webapp, /\/api\/wa\/auto-join\/left-groups\/remove/);
  // واجهة القسم: البطاقة + الزر + الإزالة
  const ui = readFileSync(new URL('../../public/auto-join-web.js', import.meta.url), 'utf8');
  assert.match(ui, /leaveLockedCard/);
  assert.match(ui, /aj-leave-enabled/);
  assert.match(ui, /data-leave-remove/);
  assert.match(ui, /left-groups\/remove/);
  assert.match(ui, /قيد المراقبة الآن/);
  // واجهة الردود: حقل الاسم + الحفظ + العرض في البطاقة
  const replies = readFileSync(new URL('../../public/auto-replies.js', import.meta.url), 'utf8');
  assert.match(replies, /input\('arName'/);
  assert.match(replies, /name:\(\$\('arName'\)\?\.value\|\|''\)\.trim\(\)/);
  assert.match(replies, /\$\{e\(r\.name\|\|r\.trigger\)\}/);
  // الجسر يستدعي المراقبة من مسار الرسائل
  const rtSrc = readFileSync(new URL('../../services/wa-auto-join-runtime.mjs', import.meta.url), 'utf8');
  assert.match(rtSrc, /engine\.addPendingWatch\(/);
  assert.match(rtSrc, /ensureWatchLoop\(/);
  assert.match(rtSrc, /welcomeAfterJoin\(/);
});
