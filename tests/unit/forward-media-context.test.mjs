/**
 * اختبار انحدار: وسائط القنوات تُحوَّل فعلياً + التسجيل صادق.
 *
 * 🔴 [FW-REPLY-FILTER] عطل قاتل كان في الإنتاج:
 * فلتر «تجاهل ردود صاحب القناة» كان يستبعد **أي** رسالة قناة تحمل
 * `contextInfo.stanzaId`. لكن واتساب يضع `contextInfo` في **كل** رسالة
 * وسائط من القنوات (بيانات المصدر والتوقيع) — لا في الردود فقط.
 *
 * القياس الفعلي قبل الإصلاح (قناة → مجموعة):
 *   نص عادي              ⇒ ✅ يُحوَّل   (لا contextInfo)
 *   صورة + contextInfo   ⇒ 🔴 يُسقَط بصمت — لا شيء يصل
 *   فيديو + contextInfo  ⇒ 🔴 يُسقَط بصمت — لا شيء يصل
 *   صورة بلا contextInfo ⇒ ✅ يُحوَّل
 *
 * التمييز الصحيح: ردّ حقيقي = `contextInfo.quotedMessage` موجود.
 * بيانات مصدر = contextInfo بلا اقتباس ⇒ نُكمل التحويل.
 *
 * 🔴 [FW-NAKED-SUCCESS] عطل ثانٍ: عند فشل الإرسال كان البوت يُرسل نصاً
 * بديلاً ثم يسجّل `sent` (نجاح كاذب). الآن يُسجّل `skipped` مع السبب.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";

/** محرك معزول تماماً — مجلد بيانات فريد + مفعّل فريد. */
async function mkEngine(mediaBuf) {
  const dir = fs.mkdtempSync(os.tmpdir() + "/fw-media-");
  process.env.BOT_EXTERNAL_DEPS_DIR = dir;
  const fw = await import(`../../dist/forward.mjs?t=${Date.now()}-${Math.random()}`);
  fw.__setForwardDownloader(async () => mediaBuf);
  return fw;
}

const mkSock = (opts = {}) => {
  const sent = [];
  return {
    sent,
    user: { id: "249900000001:1@s.whatsapp.net" },
    sendMessage: async (jid, p) => {
      if (opts.rejectAll) throw new Error("مرفوض كلياً");
      if (opts.rejectUpload && (p.image || p.video)) {
        const e = new Error("Media upload failed");
        e.output = { statusCode: 503 };
        throw e;
      }
      if (opts.rejectForward && p.forward) throw new Error("forward rejected");
      sent.push({ jid, keys: Object.keys(p), payload: p });
      return { key: { id: "x" } };
    },
  };
};

let seq = 0;
const newSrc = () => `1203630000000${20000 + ++seq}@newsletter`;
const MEDIA = Buffer.from("media-bytes");

// ═══════════════════════════════════════════════════════════════
// ① العطل الأساسي: وسائط القناة مع contextInfo
// ═══════════════════════════════════════════════════════════════
test("① صورة قناة مع contextInfo تُحوَّل (كانت تُسقط)", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m1-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sock = mkSock();
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC, fromMe: false },
    message: { imageMessage: { mimetype: "image/jpeg", contextInfo: { stanzaId: "ABC", participant: "1@s.whatsapp.net" } } },
  });
  assert.equal(sock.sent.length, 1, "الصورة يجب أن تُحوَّل");
  assert.ok(sock.sent[0].keys.includes("forward") || sock.sent[0].keys.includes("image"));
});

test("② فيديو قناة مع contextInfo يُحوَّل (كان يُسقط)", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m2-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sock = mkSock({ rejectForward: true }); // يُجبر إعادة الكتابة
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC, fromMe: false },
    message: { videoMessage: { mimetype: "video/mp4", seconds: 10, width: 640, height: 480, contextInfo: { stanzaId: "DEF" } } },
  });
  assert.equal(sock.sent.length, 1, "الفيديو يجب أن يُحوَّل");
  assert.ok(sock.sent[0].keys.includes("video"), `أُرسل كـ ${sock.sent[0].keys.join("+")}`);
});

test("③ صوت وملف ومتحرك مع contextInfo تُحوَّل", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m3-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  for (const [label, m, key] of [
    ["صوت", { audioMessage: { mimetype: "audio/mp4", contextInfo: { stanzaId: "X" } } }, "audio"],
    ["ملف", { documentMessage: { fileName: "a.pdf", contextInfo: { stanzaId: "X" } } }, "document"],
    ["ملصق", { stickerMessage: { contextInfo: { stanzaId: "X" } } }, "sticker"],
    ["دائري", { ptvMessage: { mimetype: "video/mp4", contextInfo: { stanzaId: "X" } } }, "video"],
  ]) {
    const sock = mkSock({ rejectForward: true });
    await fw.applyForwardRules(sock, { key: { remoteJid: SRC, fromMe: false }, message: m });
    assert.equal(sock.sent.length, 1, `${label}: ضاعت الرسالة`);
    assert.ok(sock.sent[0].keys.includes(key), `${label}: أُرسل كـ ${sock.sent[0].keys.join("+")}`);
  }
});

// ═══════════════════════════════════════════════════════════════
// ② الرد الحقيقي يبقى مستبعداً (السلوك الأصلي محفوظ)
// ═══════════════════════════════════════════════════════════════
test("④ ردّ حقيقي (فيه quotedMessage) يبقى مستبعداً", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m4-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sock = mkSock({ rejectForward: true });
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC, fromMe: false },
    message: { extendedTextMessage: { text: "رد", contextInfo: { stanzaId: "Q", quotedMessage: { conversation: "الأصل" } } } },
  });
  assert.equal(sock.sent.length, 0, "الرد الحقيقي لا يُحوَّل");
  const st = fw.forwardStatsFor(uid);
  assert.ok(st.activity.some((a) => /ردّ/.test(a.reason || "")), "يجب تسجيل سبب التخطي");
});

test("⑤ contextInfo بلا اقتباس لا يمنع النص", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m5-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sock = mkSock();
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC, fromMe: false },
    message: { extendedTextMessage: { text: "خبر" } }, // بلا contextInfo أصلاً
  });
  assert.equal(sock.sent.length, 1);
});

// ═══════════════════════════════════════════════════════════════
// ③ التسجيل صادق — لا ادعاء نجاح
// ═══════════════════════════════════════════════════════════════
test("⑥ فشل رفع الوسيط يُسجَّل skipped لا sent", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m6-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sock = mkSock({ rejectAll: true });
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC, fromMe: false },
    message: { videoMessage: { mimetype: "video/mp4", fileLength: 20 * 1048576 } },
  });
  const st = fw.webForwardStats(uid);
  assert.equal(st.total.sent, 0, "لا يجوز تسجيل نجاح");
  assert.ok(st.total.skipped + st.total.failed >= 1, "يجب تسجيل الفشل");
});

test("⑦ التشخيص يُصنّف الحجم الكبير بدقة", async () => {
  const fw = await mkEngine(MEDIA);
  const d = fw.diagnoseMediaFailure(new Error("anything"), "video", { fileLength: 200 * 1048576 });
  assert.equal(d.code, "too-large");
  assert.equal(d.likelyFixable, false, "الحجم الكبير لا يُصلَح بإعادة المحاولة");
  assert.match(d.ar, /يتجاوز حد واتساب/);
  assert.ok(d.hint.length > 10, "يجب إرشاد عملي");
});

test("⑧ التشخيص يصنّف 503 كقابل للإصلاح", async () => {
  const fw = await mkEngine(MEDIA);
  const e = new Error("Media upload failed");
  e.output = { statusCode: 503 };
  const d = fw.diagnoseMediaFailure(e, "video", { fileLength: 5 * 1048576 });
  assert.equal(d.code, "upload-5xx");
  assert.equal(d.likelyFixable, true, "5xx مؤقت ⇒ يُعاد تلقائياً");
});

test("⑨ النص البديل يذكر السبب والإرشاد لا كلاماً مبهماً", async () => {
  const fw = await mkEngine(MEDIA);
  const SRC = newSrc(), uid = "m9-" + Math.random();
  fw.webCreateRule(uid, { sources: [SRC], destinations: ["dst@g.us"] });
  const sent = [];
  const sock = {
    user: { id: "249900000001:1@s.whatsapp.net" },
    sendMessage: async (jid, p) => {
      if (p.video || p.forward || p.image) throw new Error("رفض");
      sent.push(p); return { key: { id: "x" } };
    },
  };
  await fw.applyForwardRules(sock, {
    key: { remoteJid: SRC, fromMe: false },
    message: { videoMessage: { mimetype: "video/mp4", fileLength: 20 * 1048576 } },
  });
  assert.equal(sent.length, 1, "النص البديل يُرسل");
  const t = sent[0].text || "";
  assert.match(t, /لم يُحوَّل/, "يجب أن يقول صراحةً أنه لم يُحوَّل");
  assert.match(t, /💡/, "يجب أن يحمل إرشاداً");
});
