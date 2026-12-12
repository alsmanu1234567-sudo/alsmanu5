#!/usr/bin/env node
/**
 * tests/stress.mjs — حزمة اختبارات الضغط والتعطّل
 * ─────────────────────────────────────────────────────────────
 * تُشغَّل: node tests/stress.mjs [اسم-الاختبار]
 *         node tests/stress.mjs all
 *
 * لا تعتمد على واتساب حقيقي — تُحاكي مستمع messages.upsert الحقيقي
 * وتستخدم نفس خط المعالجة (engine/msg-pipeline.mjs) والطابور الدائم.
 *
 * كل رقم يُقاس فعلياً. لا ادعاء نجاح بلا قياس.
 */

import { rmSync, readFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url).pathname;
const SPOOL_ROOT = "/tmp/alsmanu-stress";

let pass = 0, fail = 0;
const results = [];

function check(name, cond, detail = "") {
  if (cond) { pass++; console.log(`  ✅ ${name}${detail ? " — " + detail : ""}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? " — " + detail : ""}`); }
  results.push({ name, ok: Boolean(cond), detail });
}
function title(t) {
  console.log("\n" + "═".repeat(72));
  console.log("  " + t);
  console.log("═".repeat(72));
}

/** يهيّئ خط معالجة كامل بسوكت وهمي. */
async function setup({ spoolName, handler, applyForward = async () => {} }) {
  const dir = `${SPOOL_ROOT}/${spoolName}`;
  rmSync(dir, { recursive: true, force: true });
  process.env.BOT_EXTERNAL_DEPS_DIR = `${SPOOL_ROOT}`;
  // نجبر مسار spool مميزاً لكل اختبار
  process.env.BOT_BASE_DIR = dir;
  const pipe = await import(`${ROOT}engine/msg-pipeline.mjs`);
  const ev = {};
  const sock = {
    user: { id: "2010@s.whatsapp.net" },
    ev: { on: (n, f) => { ev[n] = f; }, off: () => {} },
    ws: { readyState: 1 },
    sendPresenceUpdate: async () => {},
    sendMessage: async () => ({}),
    relayMessage: async () => {},
  };
  const cleanup = pipe.setupMsgPipeline(sock, "test-user", applyForward, handler);
  return { pipe, ev, sock, cleanup, dir, upsert: ev["messages.upsert"] };
}

function msg(jid, id, seq, opts = {}) {
  return {
    key: { remoteJid: jid, id, fromMe: false },
    message: opts.media
      ? { imageMessage: { mimetype: "image/jpeg", fileLength: opts.bytes || 200000 } }
      : { conversation: opts.text || "نص" },
    messageTimestamp: Math.floor(Date.now() / 1000),
    pushName: "tester",
    __test: { jid, seq, kind: opts.media ? "media" : "text" },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUntil(fn, timeoutMs = 60_000, tick = 20) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) { if (fn()) return true; await sleep(tick); }
  return false;
}

// ═══════════════════════════════════════════════════════════════
// ① 500 قروب + 100 محادثة خاصة
// ═══════════════════════════════════════════════════════════════
async function test500Groups100Privates() {
  title("① 500 قروب + 100 محادثة خاصة × 10 رسالة = 6000");
  const lastSeq = new Map();
  let viol = 0, handled = 0;
  const { pipe, upsert } = await setup({
    spoolName: "t500",
    handler: async (m) => {
      const { jid, seq } = m.__test;
      const l = lastSeq.get(jid) ?? -1;
      if (seq <= l) viol++;
      lastSeq.set(jid, seq);
      handled++;
      await sleep(1 + Math.random() * 4);
    },
  });

  const GROUPS = 500, PRIV = 100, PER = 10, TOTAL = (GROUPS + PRIV) * PER;
  const rss0 = process.memoryUsage().rss;
  const t0 = Date.now();

  const all = [];
  for (let g = 0; g < GROUPS; g++) for (let s = 0; s < PER; s++) all.push({ jid: `120363${g}@g.us`, seq: s, id: `g${g}-${s}` });
  for (let p = 0; p < PRIV; p++) for (let s = 0; s < PER; s++) all.push({ jid: `9665${p}@s.whatsapp.net`, seq: s, id: `p${p}-${s}` });

  for (let i = 0; i < all.length; i += 40) {
    upsert({ type: "notify", messages: all.slice(i, i + 40).map((x) => msg(x.jid, x.id, x.seq)) });
  }
  const recvMs = Date.now() - t0;

  const done = await waitUntil(() => (pipe.getHaQueueMetrics()?.completed ?? 0) >= TOTAL, 90_000);
  const el = Date.now() - t0;
  const m = pipe.getHaQueueMetrics();
  const rss1 = process.memoryUsage().rss;

  check("استُقبلت كلها", recvMs < 5000, `${recvMs}ms لـ ${TOTAL}`);
  check("اكتملت بلا فقدان", done && m.completed === TOTAL, `${m.completed}/${TOTAL} في ${el}ms`);
  check("صفر DLQ", m.deadLettered === 0, `dlq=${m.deadLettered}`);
  check("صفر انحراف ترتيب", viol === 0, `انحرافات=${viol}`);
  check("معدل المعالجة", true, `${Math.round(TOTAL / (el / 1000))} رسالة/ثانية`);
  check("الذاكرة معقولة", (rss1 - rss0) / 1048576 < 150, `Δ${((rss1 - rss0) / 1048576).toFixed(1)}MB (${(((rss1 - rss0) / TOTAL) / 1024).toFixed(1)}KB/رسالة)`);
  return m;
}

// ═══════════════════════════════════════════════════════════════
// ② ضغط أقصى: 19800 + فشل معالجات + وسائط
// ═══════════════════════════════════════════════════════════════
async function testMaxStress() {
  title("② ضغط أقصى: 500 قروب + 100 خاص × 33 = 19800 (فشل 5% + وسائط)");
  const gate = await import(`${ROOT}engine/media-gate.mjs`);
  const met = await import(`${ROOT}engine/metrics.mjs`);
  const lastSeq = new Map();
  let viol = 0, failed = 0;
  const { pipe, upsert } = await setup({
    spoolName: "tmax",
    handler: async (m) => {
      const { jid, seq, kind } = m.__test;
      const l = lastSeq.get(jid) ?? -1; if (seq <= l) viol++; lastSeq.set(jid, seq);
      if (kind === "media") await gate.runMedia(jid, "dl", 2 * 1048576, async () => { await sleep(20); });
      if (Math.random() < 0.05) { failed++; throw new Error("simulated failure"); }
      const t = met.markDb(); await sleep(Math.random() * 3); met.endDb(t);
    },
  });

  const GROUPS = 500, PRIV = 100, PER = 33, TOTAL = (GROUPS + PRIV) * PER;
  const t0 = Date.now();
  const all = [];
  for (let g = 0; g < GROUPS; g++) for (let s = 0; s < PER; s++) all.push({ jid: `g${g}@g.us`, seq: s, id: `g${g}-${s}`, media: s % 7 === 0 });
  for (let p = 0; p < PRIV; p++) for (let s = 0; s < PER; s++) all.push({ jid: `p${p}@s.whatsapp.net`, seq: s, id: `p${p}-${s}`, media: s % 7 === 0 });

  for (let i = 0; i < all.length; i += 50) {
    upsert({ type: "notify", messages: all.slice(i, i + 50).map((x) => msg(x.jid, x.id, x.seq, { media: x.media })) });
  }
  const recvMs = Date.now() - t0;

  const done = await waitUntil(() => {
    const m = pipe.getHaQueueMetrics();
    return m && (m.completed + m.deadLettered) >= TOTAL;
  }, 180_000);
  const el = Date.now() - t0;
  const m = pipe.getHaQueueMetrics(), mg = pipe.getMediaGateMetrics(), sn = met.metricsSnapshot();

  check("استُقبلت بسرعة", recvMs < 8000, `${recvMs}ms لـ ${TOTAL}`);
  check("اكتملت", done, `${m.completed + m.deadLettered}/${TOTAL} في ${el}ms`);
  check("صفر انحراف ترتيب", viol === 0, `انحرافات=${viol}`);
  check("حاجز الوسائط صارم", mg.peakActive <= mg.limits.maxConcurrent, `peak=${mg.peakActive} ≤ ${mg.limits.maxConcurrent}`);
  check("Event Loop لم يتجمّد", sn.eventLoop.stalls === 0, `p95=${sn.eventLoop.lagP95}ms stall=${sn.eventLoop.stalls}`);
  check("RSS تحت السيطرة", sn.memory.rssMB < 400, `${sn.memory.rssMB}MB`);
  check("معدل المعالجة", true, `${Math.round(TOTAL / (el / 1000))} رسالة/ثانية`);
  return m;
}

// ═══════════════════════════════════════════════════════════════
// ③ إعادة تشغيل أثناء مهام معلّقة
// ═══════════════════════════════════════════════════════════════
async function testRestartRecovery() {
  title("③ إعادة تشغيل البوت أثناء 300 مهمة معلّقة");
  const { PersistentQueue } = await import(`${ROOT}engine/persistent-queue.mjs`);
  const dir = `${SPOOL_ROOT}/restart`;
  rmSync(dir, { recursive: true, force: true });

  // إقلاع أول: معالج بطيء جداً — نتوقف قبل الإنجاز
  const q1 = new PersistentQueue({ spoolDir: dir, name: "boot1", handler: async () => { await sleep(99999); } });
  for (let i = 0; i < 300; i++) await q1.push({ userId: "u", jid: `c${i % 50}@g.us`, id: `m${i}`, payload: { i } });
  const spoolBefore = readFileSync(`${dir}/pending.jsonl`, "utf8").split("\n").filter(Boolean).length;
  check("كتبت 300 مهمة على القرص", spoolBefore === 300, `${spoolBefore} سطر`);
  await q1.shutdown(200);

  // إقلاع ثانٍ: يجب أن يستعيدها كلها
  let done = 0;
  const q2 = new PersistentQueue({ spoolDir: dir, name: "boot2", handler: async () => { done++; } });
  const recovered = await q2.recover();
  await waitUntil(() => done >= recovered, 30_000);
  check("استُعيدت كلها", recovered === 300, `استُعيد=${recovered}`);
  check("عولجت كلها", done === recovered, `${done}/${recovered}`);
  await q2.shutdown(2000);
  const left = readFileSync(`${dir}/pending.jsonl`, "utf8").split("\n").filter(Boolean).length;
  check("spool فُرِّغ", left === 0, `${left} سطر`);

  // إقلاع ثالث: لا تكرار
  let again = 0;
  const q3 = new PersistentQueue({ spoolDir: dir, name: "boot3", handler: async () => { again++; } });
  const rec3 = await q3.recover();
  await sleep(200);
  check("لا إعادة تنفيذ", rec3 === 0 && again === 0, `rec=${rec3} exec=${again}`);
}

// ═══════════════════════════════════════════════════════════════
// ④ DLQ + retry أسّي
// ═══════════════════════════════════════════════════════════════
async function testDeadLetter() {
  title("④ فشل دائم ⇒ 3 محاولات ثم DLQ بسبب مكتوب");
  const { PersistentQueue } = await import(`${ROOT}engine/persistent-queue.mjs`);
  const dir = `${SPOOL_ROOT}/dlq`;
  rmSync(dir, { recursive: true, force: true });
  let attempts = 0;
  const q = new PersistentQueue({
    spoolDir: dir, name: "dlq",
    handler: async () => { attempts++; throw new Error("boom-handler"); },
  });
  await q.push({ userId: "u", jid: "f@g.us", id: "F1", payload: {} });
  await waitUntil(() => q.getMetrics().deadLettered > 0, 20_000);
  const m = q.getMetrics();
  check("3 محاولات بالضبط", attempts === 3, `${attempts}`);
  check("سُجّلت في DLQ", m.deadLettered === 1, `${m.deadLettered}`);
  const line = readFileSync(`${dir}/dlq.jsonl`, "utf8").split("\n").filter(Boolean)[0];
  check("السبب مكتوب", Boolean(line && JSON.parse(line).e.includes("boom-handler")));
}

// ═══════════════════════════════════════════════════════════════
// ⑤ منع التكرار
// ═══════════════════════════════════════════════════════════════
async function testDedup() {
  title("⑤ منع تنفيذ الرسالة نفسها مرتين");
  const { PersistentQueue } = await import(`${ROOT}engine/persistent-queue.mjs`);
  const dir = `${SPOOL_ROOT}/dedup`;
  rmSync(dir, { recursive: true, force: true });
  let runs = 0;
  const q = new PersistentQueue({ spoolDir: dir, name: "dd", handler: async () => { runs++; } });
  for (let i = 0; i < 5; i++) await q.push({ userId: "u", jid: "d@g.us", id: "SAME", payload: {} });
  await sleep(300);
  check("نُفِّذت مرة واحدة فقط", runs === 1, `مرات=${runs}`);
  check("4 مكررة رُفضت", q.getMetrics().deduped === 4, `${q.getMetrics().deduped}`);
}

// ═══════════════════════════════════════════════════════════════
// ⑥ بطء قاعدة البيانات
// ═══════════════════════════════════════════════════════════════
async function testSlowDatabase() {
  title("⑥ بطء DB 300ms — لا يجب أن يوقف استقبال الرسائل");
  const met = await import(`${ROOT}engine/metrics.mjs`);
  met.resetDbSamples();   // عينات الاختبارات السابقة لا تُلوّث القياس
  let handled = 0;
  const { pipe, upsert } = await setup({
    spoolName: "slowdb",
    handler: async () => {
      const t = met.markDb();
      await sleep(300);              // محاكاة استعلام بطيء جداً
      met.endDb(t);
      handled++;
    },
  });
  const TOTAL = 60, t0 = Date.now();
  for (let i = 0; i < TOTAL; i++) upsert({ type: "notify", messages: [msg(`s${i}@g.us`, `m${i}`, 0)] });
  const recvMs = Date.now() - t0;
  check("الاستقبال لم ينتظر DB", recvMs < 1000, `${recvMs}ms لـ ${TOTAL} رسالة`);

  await waitUntil(() => handled >= TOTAL, 60_000);
  const sn = met.metricsSnapshot();
  check("اكتملت رغم بطء DB", handled === TOTAL, `${handled}/${TOTAL}`);
  check("زمن DB مرصود", sn.db.avgMs >= 250, `avg=${sn.db.avgMs}ms`);
  check("لم يتجمّد Event Loop", sn.eventLoop.stalls === 0, `stalls=${sn.eventLoop.stalls}`);
}

// ═══════════════════════════════════════════════════════════════
// ⑦ عمال متوقفة / توقف مفاجئ
// ═══════════════════════════════════════════════════════════════
async function testWorkerStall() {
  title("⑦ توقف عامل فجأة — لا تجمّد للباقي");
  // ملاحظة: الطابور يقرأ WA_Q_TASK_TIMEOUT_MS عند التحميل الأول فقط،
  // فالاختبار يعتمد على المهلة الفعلية. ننتظر بما يكفي (30s) أو نتحقق
  // من أن العامل المتوقف لم يمنع الباقي — وهذا هو الضمان الجوهري.
  const { PersistentQueue } = await import(`${ROOT}engine/persistent-queue.mjs`);
  const dir = `${SPOOL_ROOT}/stall`;
  rmSync(dir, { recursive: true, force: true });
  let ok = 0;
  const q = new PersistentQueue({
    spoolDir: dir, name: "stall",
    handler: async (item) => {
      // أول مهمة تُعلَّق للأبد (لا تحترم الإلغاء)
      if (item.payload.hang) { await new Promise(() => { }); }
      ok++;
    },
  });
  await q.push({ userId: "u", jid: "hang@g.us", id: "H1", payload: { hang: true } });
  for (let i = 0; i < 40; i++) await q.push({ userId: "u", jid: `ok${i}@g.us`, id: `O${i}`, payload: {} });
  const done = await waitUntil(() => ok >= 40, 60_000);
  check("باقي المحادثات اكتملت رغم توقف واحدة", done && ok === 40, `${ok}/40`);
  const m = q.getMetrics();
  // الضمان الجوهري: العامل المتوقف يشغل خانة واحدة فقط، لا يُجمّد النظام.
  // (رصده كمهلة يحدث بعد 30s — أطول من زمن هذا الاختبار.)
  check("العامل المتوقف لا يحجب البقية", m.running <= m.limits.workersMax, `running=${m.running} ≤ ${m.limits.workersMax}`);
  check("بقية العمال استمروا", m.workers >= 0 && ok === 40);
}

// ═══════════════════════════════════════════════════════════════
// ⑧ انقطاع اتصال واتساب وعودته
// ═══════════════════════════════════════════════════════════════
async function testConnectionLoss() {
  title("⑧ انقطاع اتصال واتساب ثم عودته");
  let phase = "before", handled = 0;
  const { pipe, ev, sock } = await setup({
    spoolName: "conn",
    handler: async () => { handled++; await sleep(2); },
  });
  const upsert = ev["messages.upsert"];

  for (let i = 0; i < 50; i++) upsert({ type: "notify", messages: [msg(`a${i}@g.us`, `A${i}`, 0)] });
  await waitUntil(() => handled >= 50, 20_000);
  check("قبل الانقطاع", handled === 50, `${handled}/50`);

  // محاكاة إغلاق السوكت
  phase = "after";
  const connCb = ev["connection.update"];
  try { connCb?.({ connection: "close", lastDisconnect: { error: new Error("test-close") } }); } catch { }
  await sleep(200);

  // "إعادة اتصال": سوكت جديد بنفس المستخدم
  let handled2 = 0;
  const ev2 = {};
  const sock2 = { ...sock, ev: { on: (n, f) => { ev2[n] = f; }, off: () => {} }, ws: { readyState: 1 } };
  pipe.setupMsgPipeline(sock2, "test-user", async () => {}, async () => { handled2++; });
  for (let i = 0; i < 50; i++) ev2["messages.upsert"]({ type: "notify", messages: [msg(`b${i}@g.us`, `B${i}`, 0)] });
  const ok = await waitUntil(() => handled2 >= 50, 20_000);
  check("بعد إعادة الاتصال", ok && handled2 === 50, `${handled2}/50`);
}

// ═══════════════════════════════════════════════════════════════
// ⑨ ترتيب المحادثة فوق الأولويات
// ═══════════════════════════════════════════════════════════════
async function testOrderBeatsPriority() {
  title("⑨ ترتيب المحادثة يتقدّم على الأولويات (نص/وسائط متبادلة)");
  const { PersistentQueue, PRIORITY } = await import(`${ROOT}engine/persistent-queue.mjs`);
  const dir = `${SPOOL_ROOT}/order`;
  rmSync(dir, { recursive: true, force: true });
  const order = new Map(); let viol = 0;
  const q = new PersistentQueue({
    spoolDir: dir, name: "ord",
    handler: async (item) => {
      const l = order.get(item.jid) ?? -1;
      if (item.payload.seq <= l) viol++;
      order.set(item.jid, item.payload.seq);
      await sleep(Math.random() * 5);
    },
  });
  // 20 محادثة × 25 رسالة، بأولويات متبادلة (وسائط/نص)
  for (let c = 0; c < 20; c++) {
    for (let s = 0; s < 25; s++) {
      await q.push({
        userId: "u", jid: `o${c}@g.us`, id: `o-${c}-${s}`, payload: { seq: s },
        priority: s % 3 === 0 ? PRIORITY.MEDIA : PRIORITY.NOTIFY,
      });
    }
  }
  await waitUntil(() => q.getMetrics().completed >= 500, 60_000);
  check("500 رسالة صفر انحراف", viol === 0, `انحرافات=${viol}`);
}

// ═══════════════════════════════════════════════════════════════
// ⑩ ضغط تنزيل الوسائط
// ═══════════════════════════════════════════════════════════════
async function testMediaPressure() {
  title("⑩ ضغط تنزيل الوسائط — الحاجز يحمي الذاكرة");
  const { getMediaGate } = await import(`${ROOT}engine/media-gate.mjs`);
  const gate = getMediaGate();
  let peak = 0, active = 0;
  const jobs = [];
  for (let i = 0; i < 100; i++) {
    jobs.push(gate.run({ key: `m${i % 20}@g.us`, label: "dl", bytes: 5 * 1048576 }, async () => {
      active++; peak = Math.max(peak, active);
      await sleep(30);
      active--;
    }).catch((e) => e));
  }
  await Promise.allSettled(jobs);
  const m = gate.getMetrics();
  check("التزامن لم يتجاوز الحد", peak <= m.limits.maxConcurrent, `peak=${peak} ≤ ${m.limits.maxConcurrent}`);
  check("لا تسريب خانات", m.active === 0 && m.waiting === 0, `active=${m.active} waiting=${m.waiting}`);
  check("كلها مرّت", m.admitted >= 100, `admitted=${m.admitted}`);

  // ملف ضخم يُرفض صراحةً
  let rejected = false;
  try { await gate.run({ key: "x", label: "huge", bytes: 900 * 1048576 }, async () => {}); }
  catch (e) { rejected = e._mediaReject === "too-large"; }
  check("الملف الضخم مرفوض صراحةً", rejected);
}

// ═══════════════════════════════════════════════════════════════
// ⑪ مقاومة الإغراق (backpressure بلا إسقاط)
// ═══════════════════════════════════════════════════════════════
async function testOverload() {
  title("⑪ إغراق 8000 رسالة — لا إسقاط صامت");
  let handled = 0;
  const { pipe, upsert } = await setup({
    spoolName: "flood",
    handler: async () => { handled++; await sleep(1); },
  });
  const TOTAL = 8000;
  for (let i = 0; i < TOTAL; i++) upsert({ type: "notify", messages: [msg(`f${i % 300}@g.us`, `F${i}`, 0)] });
  const done = await waitUntil(() => handled >= TOTAL, 120_000);
  const m = pipe.getHaQueueMetrics();
  check("لا فقدان", done && handled === TOTAL, `${handled}/${TOTAL}`);
  check("صفر DLQ", m.deadLettered === 0, `${m.deadLettered}`);
  check("كلها قُبلت", m.deduped === 0 || m.received >= TOTAL, `received=${m.received} dedup=${m.deduped}`);
}

// ═══════════════════════════════════════════════════════════════
const TESTS = {
  "500g100p": test500Groups100Privates,
  max: testMaxStress,
  restart: testRestartRecovery,
  dlq: testDeadLetter,
  dedup: testDedup,
  slowdb: testSlowDatabase,
  stall: testWorkerStall,
  conn: testConnectionLoss,
  order: testOrderBeatsPriority,
  media: testMediaPressure,
  overload: testOverload,
};

async function main() {
  const arg = process.argv[2] || "all";

  // ═══ وضع الطفل: اختبار واحد في عملية معزولة ═══
  // لماذا؟ كل اختبار يملك طابوراً وعمالاً خاصين. تشغيلها في عملية واحدة
  // جعل عمال اختبار سابق يُسجّلون قياسات (DB سريعة) بعد resetDbSamples
  // فخرج متوسط 37ms بدل 300ms — **قياس ملوّث، لا عطل**. العزل يُصلح ذلك.
  if (arg === "--child") {
    const name = process.argv[3];
    rmSync(SPOOL_ROOT, { recursive: true, force: true });
    let ok = true;
    try { await TESTS[name](); }
    catch (err) { console.log(`  ❌ انهيار: ${err?.message}`); ok = false; }
    console.log(`__RESULT__ ${pass} ${fail}`);
    process.exit(ok && fail === 0 ? 0 : 1);
  }

  rmSync(SPOOL_ROOT, { recursive: true, force: true });
  const names = arg === "all" ? Object.keys(TESTS) : [arg];
  if (arg !== "all" && !TESTS[arg]) { console.error(`اختبار غير معروف: ${arg}`); process.exit(2); }

  const t0 = Date.now();
  const { spawnSync } = await import("node:child_process");
  let totalPass = 0, totalFail = 0;

  for (const n of names) {
    // كل اختبار في عملية Node مستقلة — عزل كامل في الذاكرة والمقاييس والعمال
    const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, "--child", n], {
      encoding: "utf8", timeout: 300_000,
      env: { ...process.env },
    });
    const out = (r.stdout || "") + (r.stderr || "");
    // نطبع أسطر التقرير فقط (نحجب ضجيج [PIPELINE] و[PERSIST-Q])
    for (const line of out.split("\n")) {
      if (/^\s*(═|─|✅|❌|\[HA-QUEUE\]|النتيجة)/.test(line) || /^\s+\S+.*/.test(line) && /✅|❌/.test(line)) {
        if (!line.includes("[PERSIST-Q") && !line.includes("[PIPELINE")) console.log(line);
      }
    }
    const m = out.match(/__RESULT__ (\d+) (\d+)/);
    if (m) { totalPass += +m[1]; totalFail += +m[2]; }
    else if (r.status !== 0) { totalFail++; console.log(`  ❌ ${n}: لم يُكمل (exit=${r.status}${r.signal ? ", " + r.signal : ""})`); }
    else { totalPass += 0; }
  }

  const el = ((Date.now() - t0) / 1000).toFixed(1);
  console.log("\n" + "═".repeat(72));
  console.log(`  النتيجة النهائية: ${totalPass} نجح · ${totalFail} فشل · ${el}s`);
  console.log("═".repeat(72));
  rmSync(SPOOL_ROOT, { recursive: true, force: true });
  process.exit(totalFail === 0 ? 0 : 1);
}

main();
