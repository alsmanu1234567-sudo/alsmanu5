/**
 * اختبار مفاتيح وسائط واتساب + ربط حاجز الوسائط بالتنزيل البثّي.
 *
 * 🔴 [MEDIA-KEYS] يعمي عطلاً قاتلاً كان في الإنتاج:
 * `mediaKeys()` في dist/lib/media-stream.mjs كانت تُقطّع بايتات HKDF الممدّدة
 * بترتيب مقلوب:
 *     cipherKey = expanded[0:32]   ❌    الصحيح: expanded[16:48]
 *     iv        = expanded[32:48]  ❌    الصحيح: expanded[0:16]
 * النتيجة: فك التشفير يفشل دائماً على أي وسائط واتساب حقيقية
 * ("bad decrypt" / "wrong final block length") ⇒ كل ميزة تعتمد على التنزيل
 * البثّي (ملصق فيديو · تحويل صوت · مستند) معطّلة تماماً.
 * القياس قبل: 40/40 فشل. بعد: 40/40 نجاح والمحتوى مطابق بايتاً ببايت.
 *
 * 🔴 [MEDIA-GATE] يعمي عطلاً ثانياً: لا سقف للتنزيلات المتزامنة.
 * 16 عاملاً × فيديو 40MB = 640MB ⇒ OOM على حاوية 512MB.
 */
import { test } from "node:test";
import assert from "node:assert";
import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import { readFileSync, unlinkSync, existsSync } from "node:fs";

const { mediaKeys, downloadMediaToFile } = await import("../../dist/lib/media-stream.mjs");
const waMedia = await import("../../dist/lib/wa-media.mjs");

/** يُشفّر بيانات بنفس مخطط واتساب: HKDF → AES-256-CBC → +10 بايت MAC. */
function encryptWaMedia(plain, mediaKey, kind = "video") {
  const info = Buffer.from(`WhatsApp ${kind[0].toUpperCase()}${kind.slice(1)} Keys`);
  const expanded = Buffer.from(hkdfSync("sha256", mediaKey, Buffer.alloc(32, 0), info, 112));
  // الترتيب الصحيح: iv أولاً ثم cipherKey
  const iv = expanded.subarray(0, 16);
  const cipherKey = expanded.subarray(16, 48);
  const cipher = createCipheriv("aes-256-cbc", cipherKey, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([enc, randomBytes(10)]);
}

/** يزرع fetch وهمياً يُرجع الملف المُشفّر جاهزاً. */
function stubFetch(payload, delayMs = 0) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return {
      ok: true, status: 200,
      body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(payload)); c.close(); } }),
      arrayBuffer: async () => payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength),
      headers: new Map(),
    };
  };
  return () => { globalThis.fetch = real; };
}

test("mediaKeys: ترتيب iv/cipherKey مطابق لمواصفة واتساب", () => {
  const mediaKey = randomBytes(32);
  const k = mediaKeys(mediaKey, "video");
  const expanded = Buffer.from(hkdfSync("sha256", mediaKey, Buffer.alloc(32, 0), Buffer.from("WhatsApp Video Keys"), 112));

  assert.ok(k.iv.equals(expanded.subarray(0, 16)), "iv يجب أن يكون أول 16 بايتاً");
  assert.ok(k.cipherKey.equals(expanded.subarray(16, 48)), "cipherKey يجب أن يكون 16..48");
  assert.ok(k.macKey.equals(expanded.subarray(48, 80)), "macKey يجب أن يكون 48..80");
  assert.strictEqual(k.iv.length, 16);
  assert.strictEqual(k.cipherKey.length, 32);
});

test("mediaKeys: يتوافق تماماً مع wa-media.deriveMediaKeys", () => {
  const mediaKey = randomBytes(32);
  for (const kind of ["image", "video", "audio", "document"]) {
    const a = mediaKeys(mediaKey, kind);
    const b = waMedia.deriveMediaKeys(mediaKey, kind);
    assert.ok(a.iv.equals(b.iv), `${kind}: iv يجب أن يتطابق`);
    assert.ok(a.cipherKey.equals(b.cipherKey), `${kind}: cipherKey يجب أن يتطابق`);
  }
});

test("mediaKeys: يرفض mediaKey بطول خاطئ", () => {
  assert.throws(() => mediaKeys(Buffer.alloc(16), "video"), /mediaKey غير صالح/);
});

test("downloadMediaToFile: يفكّ تشفير وسائط حقيقية ويعيد المحتوى مطابقاً", async () => {
  const mediaKey = randomBytes(32);
  const plain = randomBytes(300 * 1024);
  const waFile = encryptWaMedia(plain, mediaKey, "video");
  const restore = stubFetch(waFile);
  const dest = "/tmp/alsmanu-keys-1.bin";
  try {
    const r = await downloadMediaToFile({ url: "https://x.test/m", mediaKey, fileLength: waFile.length }, dest, { kind: "video" });
    assert.strictEqual(r.ok, true, `التنزيل فشل: ${r.reason} ${r.error ?? ""}`);
    assert.strictEqual(r.encrypted, true);
    assert.ok(readFileSync(dest).equals(plain), "المحتوى المفكوك يجب أن يطابق الأصل بايتاً ببايت");
  } finally {
    restore();
    if (existsSync(dest)) unlinkSync(dest);
  }
});

test("downloadMediaToFile: كل الأنواع تفكّ التشفير", async () => {
  const mediaKey = randomBytes(32);
  for (const kind of ["image", "video", "audio", "document"]) {
    const plain = randomBytes(1024);
    const waFile = encryptWaMedia(plain, mediaKey, kind);
    const restore = stubFetch(waFile);
    const dest = `/tmp/alsmanu-keys-${kind}.bin`;
    try {
      const r = await downloadMediaToFile({ url: "https://x.test/m", mediaKey, fileLength: waFile.length }, dest, { kind });
      assert.strictEqual(r.ok, true, `${kind} فشل: ${r.reason}`);
      assert.ok(readFileSync(dest).equals(plain), `${kind}: محتوى خاطئ`);
    } finally {
      restore();
      if (existsSync(dest)) unlinkSync(dest);
    }
  }
});

test("MEDIA-GATE: 40 تنزيلاً متزامناً لا يتجاوز السقف", async () => {
  const gate = (await import("../../engine/media-gate.mjs")).getMediaGate();
  const before = gate.getMetrics();
  const mediaKey = randomBytes(32);
  const waFile = encryptWaMedia(randomBytes(64 * 1024), mediaKey, "video");
  const restore = stubFetch(waFile, 10);
  let ok = 0, fail = 0;
  try {
    await Promise.allSettled(Array.from({ length: 40 }, (_, i) =>
      downloadMediaToFile({ url: "https://x.test/m", mediaKey, fileLength: waFile.length }, `/tmp/alsmanu-gate-${i}.bin`, { kind: "video", gateKey: `c${i % 10}@g.us` })
        .then((r) => { if (r.ok) { ok++; try { unlinkSync(`/tmp/alsmanu-gate-${i}.bin`); } catch { } } else fail++; })
    ));
  } finally { restore(); }
  const after = gate.getMetrics();
  assert.strictEqual(ok, 40, `نجح ${ok}/40 · فشل ${fail}`);
  assert.ok(after.peakActive <= after.limits.maxConcurrent, `peak=${after.peakActive} > ${after.limits.maxConcurrent}`);
  assert.ok(after.admitted - before.admitted >= 40, "كل التنزيلات يجب أن تمرّ بالحاجز");
});

test("MEDIA-GATE: ملف ضخم يُرفض قبل أي محاولة شبكة", async () => {
  let fetchCalled = false;
  const real = globalThis.fetch;
  globalThis.fetch = async () => { fetchCalled = true; return { ok: false, status: 400 }; };
  try {
    const t0 = Date.now();
    const r = await downloadMediaToFile({ url: "https://x", mediaKey: randomBytes(32), fileLength: 200 * 1048576 }, "/tmp/alsmanu-big.bin", { kind: "video" });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.reason, "too-large");
    assert.strictEqual(fetchCalled, false, "يجب ألا تُجرَّ محاولة شبكة");
    assert.ok(Date.now() - t0 < 100, "الرفض يجب أن يكون فورياً");
  } finally { globalThis.fetch = real; }
});
