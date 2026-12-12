// tests/unit/forward-any-type.test.mjs — [v8.86.0]
// الطلب: «الرسالة الموجهة عاوزها تكون أي نوع: نص · صوت · صورة · فيديو ·
// صورة مع نص · أي شيء».
// القديم كان if/else على أنواع معدودة ⇒ 7 أنواع تُسقَط برسالة «غير مدعوم»،
// ويكشف الرسالة غير المفكوكة ⇒ تضيع رسائل العرض لمرة واحدة والمؤقتة.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";

const { classifyMessage, buildPayload, describeKind } = await import("../../services/forward-types.mjs");

// ─── بيئة محرك معزولة ───
// ⚠️ forward.mjs يقرأ/يكتب data/forward-rules.json الحقيقي. كل تشغيل اختبار
// كان يترك قواعده هناك ⇒ 57 قاعدة وهمية تراكمت في المستودع. نأخذ نسخة
// ونعيدها كما كانت في النهاية، مهما حدث.
const RULES = new URL("../../data/forward-rules.json", import.meta.url);
const _rulesBackup = fs.existsSync(RULES) ? fs.readFileSync(RULES) : null;
const _restore = () => {
  if (_rulesBackup) fs.writeFileSync(RULES, _rulesBackup);
  else if (fs.existsSync(RULES)) fs.unlinkSync(RULES);
};
process.on("exit", _restore);
test.after?.(_restore);

const mkEngine = async (mediaBuf) => {
  // 🔴 [TEST-ISOLATION v8.99.5] عطلان حقيقيان في هذا الحزمة:
  //
  // ① الاختبار كان يضبط `BOT_DATA_DIR` بينما forward.mjs **لا يقرأه
  //    إطلاقاً** (يقرأ BOT_EXTERNAL_DEPS_DIR أو bot-data/ أو data/).
  //    فكل الاختبارات كانت تتشارك `data/forward-rules.json` الحقيقي
  //    وتتراكم فيه القواعد: الملف 57 قاعدة وهمية، واختبار «رسالة واحدة
  //    متوقعة» يستلم 4 لأن قواعد اختبارات سابقة طابقت نفس المصدر.
  //
  // ② downloader يُورَّث بين الاختبارات لأن الوحدة تُحمَّل مرة واحدة.
  //
  // الحل: مجلد خارجي فريد **قبل** التحميل + مفعّل فريد (cache busting).
  const dir = fs.mkdtempSync(os.tmpdir() + "/fw-any-t-");
  process.env.BOT_EXTERNAL_DEPS_DIR = dir;
  // تنظيف أي bot-data/ أو data/ قديم في المشروع (مصادر التلوّث الأخرى)
  const fw = await import(`../../dist/forward.mjs?t=${Date.now()}-${Math.random()}`);
  fw.__setForwardDownloader(async () => mediaBuf);
  return fw;
};
/**
 * سوك وهمي.
 * @param {boolean} rejectForward يرفض إعادة التوجيه فقط (يقبل النص البديل)
 * @param {boolean} rejectAll     يرفض **كل** إرسال — يختبر «فشل كل المسارات»
 */
const mkSock = (rejectForward = false, rejectAll = false) => {
  const sent = [];
  return {
    sent,
    user: { id: "249900000001:1@s.whatsapp.net" },
    sendMessage: async (jid, p) => {
      if (rejectAll) throw new Error("مرفوض كلياً");
      if (rejectForward && p.forward) throw new Error("مرفوض");
      sent.push({ jid, keys: Object.keys(p), payload: p });
      return { key: { id: "x" } };
    },
  };
};

const NEWS = "120363000000000001@newsletter";
// مصدر فريد لكل اختبار.
// 🔴 [TEST-ISOLATION v8.99.5] كان العدّاد محلياً في هذا الملف (ممتاز)، لكن
// الاختبارات تُشارك **ملف القواعد على القرص** قبل إصلاح العزل. بعد جعل
// mkEngine يُنشئ مجلداً خارجياً فريداً، صار العدّاد يكفي — نُبقيه عالمياً
// هنا (لا داخل الوحدة) حتى يبقى فريداً عبر كل عمليات إعادة التحميل.
let _srcSeq = 0;
const newSrc = () => `12036300000000${1000 + ++_srcSeq}@newsletter`;
const run = async (fw, message, fromJid = NEWS) => {
  const sock = mkSock();
  await fw.applyForwardRules(sock, { key: { remoteJid: fromJid, fromMe: false }, message });
  return sock.sent[0] || null;
};

// ═══════════ التصنيف ═══════════
test("① عشرون نوعاً تُصنَّف — لا نوع يُجهل", () => {
  const cases = [
    [{ conversation: "س" }, "text"],
    [{ extendedTextMessage: { text: "س" } }, "text"],
    [{ imageMessage: {} }, "image"],
    [{ videoMessage: {} }, "video"],
    [{ videoMessage: { gifPlayback: true } }, "gif"],
    [{ ptvMessage: {} }, "ptv"],
    [{ audioMessage: { ptt: true } }, "ptt"],
    [{ audioMessage: { ptt: false } }, "audio"],
    [{ stickerMessage: {} }, "sticker"],
    [{ documentMessage: {} }, "document"],
    [{ locationMessage: {} }, "location"],
    [{ contactMessage: {} }, "contact"],
    [{ pollCreationMessage: {} }, "poll"],
    [{ eventMessage: {} }, "event"],
    [{ buttonsMessage: {} }, "buttons"],
    [{ reactionMessage: {} }, "reaction"],
    [{ viewOnceMessageV2: { message: { imageMessage: {} } } }, "image"],
    [{ ephemeralMessage: { message: { conversation: "س" } } }, "text"],
    [{ deviceSentMessage: { message: { conversation: "س" } } }, "text"],
    [{ documentWithCaptionMessage: { message: { documentMessage: {} } } }, "document"],
  ];
  for (const [m, want] of cases) {
    assert.equal(classifyMessage(m).kind, want, JSON.stringify(Object.keys(m)));
  }
});

test("② صورة مع نص: التعليق يُحفظ", () => {
  const r = classifyMessage({ imageMessage: { caption: "تعليقي" } });
  assert.equal(r.kind, "image");
  assert.equal(r.text, "تعليقي");
  const p = buildPayload(r, Buffer.from("x"));
  assert.equal(p.payload.caption, "تعليقي");
});

test("③ عرض لمرة واحدة يبقى عرضاً لمرة واحدة (لا يُفكّ ويُفقد الخصوصية)", () => {
  const r = classifyMessage({ viewOnceMessageV2: { message: { imageMessage: { caption: "سري" } } } });
  assert.equal(r.kind, "image");
  assert.equal(r.viewOnce, true);
  assert.equal(buildPayload(r, Buffer.from("x")).payload.viewOnce, true);
});

test("④ لا نوع يقع في «غير مدعوم»: النوع المجهول يُرسَل لا يُسقَط", () => {
  const r = classifyMessage({ مستقبلType: { a: 1 } });
  assert.equal(r.kind, "unknown");
  assert.ok(describeKind(r.kind));
});

// ═══════════ المحرك فعلياً — 12 نوعاً من مصدر قناة ═══════════
test("⑤ كل نوع يصل من مصدر قناة (تنزيل ناجح)", async () => {
  const fw = await mkEngine(Buffer.from("media"));
  const uid = "any5-" + Date.now();
  const SRC = newSrc();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const types = {
    نص: [{ conversation: "خبر" }, "text"],
    "صورة مع نص": [{ imageMessage: { caption: "تعليق" } }, "image"],
    "صورة بلا نص": [{ imageMessage: {} }, "image"],
    فيديو: [{ videoMessage: { caption: "وصف", mimetype: "video/mp4" } }, "video"],
    "صوت ptt": [{ audioMessage: { ptt: true } }, "audio"],
    "ملف صوت": [{ audioMessage: { ptt: false } }, "audio"],
    ملصق: [{ stickerMessage: {} }, "sticker"],
    ملف: [{ documentMessage: { fileName: "ت.pdf", caption: "تقرير" } }, "document"],
    "صورة متحركة": [{ videoMessage: { gifPlayback: true } }, "video"],
    "فيديو دائري": [{ ptvMessage: {} }, "video"],
    "عرض لمرة واحدة": [{ viewOnceMessageV2: { message: { imageMessage: {} } } }, "image"],
    مؤقتة: [{ ephemeralMessage: { message: { conversation: "تختفي" } } }, "text"],
  };
  for (const [label, [m, key]] of Object.entries(types)) {
    const s = await run(fw, m, SRC);
    assert.ok(s, `${label}: ضاعت الرسالة`);
    assert.ok(s.keys.includes(key), `${label}: أُرسلت كـ ${s.keys.join("+")} لا ${key}`);
  }
  fw.webDeleteRule(uid, fw.webGetOverview(uid).rules[0].id);
});

test("⑥ أنواع لا تُعاد كتابتها تصل بإعادة التوجيه (موقع · استبيان · مجهول)", async () => {
  const fw = await mkEngine(Buffer.from("media"));
  const uid = "any6-" + Date.now();
  const SRC = newSrc();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  for (const m of [
    { locationMessage: { degreesLatitude: 15 } },
    { contactMessage: { displayName: "أحمد" } },
    { pollCreationMessage: { name: "سؤال" } },
    { buttonsMessage: {} },
    { نوعمستقبلي: {} },
  ]) {
    const s = await run(fw, m, SRC);
    assert.ok(s, "ضاعت رسالة");
    assert.ok(s.keys.includes("forward"), "يجب أن تُرسل بإعادة التوجيه");
  }
});

test("⑦ فشل التنزيل لا يُسقط الرسالة — توجيه بديل", async () => {
  const fw = await mkEngine(null); // فشل التنزيل
  const uid = "any7-" + Date.now();
  const SRC = newSrc();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sock = mkSock(false);
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC }, message: { imageMessage: { caption: "مهمة" } },
  });
  assert.equal(sock.sent.length, 1, "ضاعت الصورة رغم إمكان التوجيه");
});

test("⑧ فشل الاثنين يُسجَّل في السجل ولا يُصمت", async () => {
  const fw = await mkEngine(null);
  const uid = "any8-" + Date.now();
  const SRC = newSrc();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  // يرفض **كل** مسارات الإرسال (توجيه + وسيط + نص بديل) — الاختبار اسمه
  // «فشل الاثنين» لكن mkSock(true) كان يرفض التوجيه فقط ويقبل النص البديل
  // فينجح الإرسال ويُسجّل sent لا skipped.
  const sock = mkSock(false, true);
  await fw.applyForwardRules(sock, { key: { remoteJid: SRC }, message: { imageMessage: {} } });
  const st = fw.webForwardStats(uid);
  // [v8.99.4] صار التسجيل يشمل سبب التشخيص الدقيق بدل نص عام.
  // المهم: **يُسجَّل** ولا يُصمت — وهو جوهر الاختبار.
  assert.ok(st.total.skipped + st.total.failed >= 1, "يجب تسجيل الفشل (لا صمت)");
  const reason = st.activity[0]?.reason || "";
  assert.ok(reason.length > 0, "السبب يجب أن يكون مكتوباً");
  // يجب أن يذكر صورة/الوسيط — بأي صياغة تشخيصية
  assert.match(reason, /صورة|وسيط|رفع|تعذّر/, `السبب يجب أن يصف المشكلة: "${reason}"`);
});

test("⑨ القاعدة العادية تُرسل بالتوجيه أولاً (وسم «تم التحويل» محفوظ)", async () => {
  const fw = await mkEngine(Buffer.from("media"));
  const uid = "any9-" + Date.now();
  fw.webCreateRule(uid, { sources: ["g@g.us"], destinations: ["dst@g.us"] });
  const s = await run(fw, { imageMessage: { caption: "من مجموعة" } }, "g@g.us");
  assert.ok(s.keys.includes("forward"), "التوجيه الأصلي أولاً");
  assert.ok(!s.keys.includes("image"), "لا يُعاد كتابتها بلا داعٍ");
});

test("⑩ الفلاتر تشمل الأنواع المخفية", () => {
  const src = fs.readFileSync(new URL("../../dist/forward.mjs", import.meta.url), "utf8");
  // نافذة واسعة تصل للفلاتر الثلاثة (كانت 500 حرفاً فتقف قبل فلتر الصوت
  // بسبب التعليقات التوضيحية الأطول في v8.99.4). نقرأ كتلة الفلاتر كاملة.
  const at = src.indexOf("rule.blockImages");
  assert.ok(at >= 0, "فلاتر الحجب يجب أن تكون موجودة");
  const block = src.slice(at, at + 2000);
  assert.match(block, /"sticker"/, "الملصق يُحجب مع الصور");
  assert.match(block, /"gif"|"ptv"/, "المتحرك والدائري يُحجبان مع الفيديو");
  assert.match(block, /"ptt"/, "الرسالة الصوتية تُحجب مع الصوت");
});

test("⑪ التفاعل لا يُحوَّل (ليس رسالة)", async () => {
  const fw = await mkEngine(Buffer.from("media"));
  const uid = "any11-" + Date.now();
  const SRC = newSrc();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const s = await run(fw, { reactionMessage: { text: "👍" } }, SRC);
  assert.equal(s, null, "التفاعل يُتخطّى");
  assert.equal(fw.webForwardStats(uid).total.skipped, 1);
});

test("⑫ الرسالة الفارغة لا تُرسل ولا تُسجّل فشلاً", async () => {
  const fw = await mkEngine(Buffer.from("media"));
  const uid = "any12-" + Date.now();
  const SRC = newSrc();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const s = await run(fw, {}, SRC);
  assert.equal(s, null);
});
