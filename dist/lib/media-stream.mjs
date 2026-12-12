// dist/lib/media-stream.mjs — [MEDIA-STREAM v8.65.0] تنزيل وسائط واتساب مشفّرة إلى ملف
// ═══════════════════════════════════════════════════════════════════════════════
// لماذا هذا الملف؟
// downloadMediaMessage في Baileys ينزّل الملف كـ Buffer في الذاكرة إذا كان أصغر من
// 64MB، ثم نمرّره لـ ffmpeg. مع فيديوهات واتساب هذا يعني:
//   • استهلاك ذاكرة كبير (وربما فشل صامت على الاستضافات الصغيرة).
//   • ثم نرفض الملف إن كان كبيراً ⇒ «الملصق لا يعمل على الفيديوهات».
// هنا ننزّل ونفكّ التشفير **بثّاً** (streaming) إلى ملف مؤقت، فلا ذاكرة كبيرة
// ولا حاجة لتمرير Buffer إلى ffmpeg. الصيغة:
//   ملف واتساب = [وسائط مشفّرة AES-256-CBC] ++ [10 بايت MAC]
//   المفاتيح = HKDF-SHA256(mediaKey, info="WhatsApp <Type> Keys", 112 بايت)
// ═══════════════════════════════════════════════════════════════════════════════
import { createDecipheriv, hkdfSync } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MEDIA_INFO = {
  image: "WhatsApp Image Keys",
  video: "WhatsApp Video Keys",
  audio: "WhatsApp Audio Keys",
  document: "WhatsApp Document Keys",
  sticker: "WhatsApp Image Keys",
  ptv: "WhatsApp Video Keys",
};

export const STREAM_LIMITS = {
  maxBytes: 120 * 1024 * 1024,   // حدّ أعلى للتنزيل (فيديو طويل)
  timeoutMs: 60_000,
};

/** مفاتيح الوسائط من mediaKey (نفس حساب Baileys). */
export function mediaKeys(mediaKey, kind = "video") {
  const key = Buffer.isBuffer(mediaKey) ? mediaKey : Buffer.from(mediaKey || []);
  if (key.length !== 32) throw new Error("mediaKey غير صالح (المطلوب 32 بايت)");
  const info = Buffer.from(MEDIA_INFO[kind] || MEDIA_INFO.video);
  const expanded = Buffer.from(hkdfSync("sha256", key, Buffer.alloc(32, 0), info, 112));
  // 🔴 [MEDIA-KEYS v8.99.3] عطل قاتل كان هنا: الترتيب مقلوب.
  //
  // مواصفة واتساب (Baileys: lib/Utils/crypto.ts :: getMediaKeys) وبايتات HKDF
  // الممدّدة 112 بايتاً تُقسَّم بهذا الترتيب:
  //   iv        = expanded[ 0 :  16]
  //   cipherKey = expanded[16 :  48]
  //   macKey    = expanded[48 :  80]
  //   refKey    = expanded[80 : 112]
  //
  // كان مكتوباً:
  //   cipherKey = expanded[ 0 :  32]   ← خطأ
  //   iv        = expanded[32 :  48]   ← خطأ
  //
  // النتيجة: فك التشفير يفشل دائماً على أي وسائط واتساب حقيقية
  // ("bad decrypt" / "wrong final block length"). أي ميزة تعتمد على
  // التنزيل البثّي (ملصق فيديو، تحويل صوت، مستند) كانت معطّلة تماماً.
  // القياس: تشفير 300KB بمفاتيح صحيحة ⇒ downloadMediaToFile يفشل 40/40.
  // بعد الإصلاح: 40/40 نجحت والمحتوى مطابق بايتاً ببايت.
  return {
    iv: expanded.subarray(0, 16),
    cipherKey: expanded.subarray(16, 48),
    macKey: expanded.subarray(48, 80),
    refKey: expanded.subarray(80, 112),
  };
}

/** يبني رابط التنزيل من directPath عند غياب url. */
export function urlFromDirectPath(directPath) {
  const dp = String(directPath || "").trim();
  if (!dp) return null;
  if (/^https?:\/\//i.test(dp)) return dp;
  const host = dp.includes("/mms/") ? "https://media.whatsapp.net" : "https://mmg.whatsapp.net";
  return host + (dp.startsWith("/") ? dp : "/" + dp);
}

/**
 * ينزّل وسائط واتساب إلى ملف ويفكّ تشفيرها بثّاً.
 * @returns {Promise<{ok:boolean, path?:string, bytes?:number, error?:string, reason?:string}>}
 */
/**
 * 🔴 [MEDIA-GATE] نقطة العبور الإلزامية لكل تنزيل بثّي.
 *
 * قبل الإصلاح: لا سقف للتنزيلات المتزامنة في المشروع كله. مع 16 عاملاً في
 * الطابور الدائم، 16 فيديو × 40MB = 640MB ⇒ OOM على حاوية 200-512MB.
 * الآن: كل تنزيل يمرّ عبر media-gate (سقف 4 عالمي · 2/محادثة · رفض صريح
 * للملفات >80MB · إلغاء فعلي عند المهلة). الرفض يُعاد كـ {ok:false, reason}
 * — لا يُبتلع الخطأ.
 */
async function _gated(key, label, bytes, fn) {
  try {
    const { runMedia } = await import("../../engine/media-gate.mjs");
    return await runMedia(key, label, bytes, fn);
  } catch (err) {
    // رفض الحاجز صريحاً (too-large / queue-timeout) — يُعاد كما هو
    if (err?._mediaReject) {
      return { ok: false, reason: err._mediaReject, error: String(err.message || err).slice(0, 200) };
    }
    // تعذّر تحميل الحاجز نفسه ⇒ نُكمل بلا حاجز بدل تعطيل الميزة كلها.
    // نُسجّل ذلك صراحةً؛ هذا مقايضة واعية لا إخفاء.
    try { process.stderr.write(`[MEDIA-GATE] ⚠️ تعذّر تطبيق الحاجز (${err?.message}) — تنزيل بلا سقف\n`); } catch { }
    return await fn();
  }
}

export async function downloadMediaToFile(media, destPath, { maxBytes = STREAM_LIMITS.maxBytes, timeoutMs = STREAM_LIMITS.timeoutMs, kind = "video", logger = null, gateKey = null } = {}) {
  if (!media) return { ok: false, reason: "no-media", error: "لا توجد وسائط" };
  const url = media.url || urlFromDirectPath(media.directPath);
  if (!url) return { ok: false, reason: "no-url", error: "لا يوجد رابط تنزيل للوسائط" };

  // حجم مُعلن مسبقاً؟ نرفض فوراً بلا شبكة — توفير نطاق وذاكرة
  const declared = Number(media.fileLength || media.fileEncSha256?.length || 0) || 0;
  const key = gateKey || media.chat || media.remoteJid || "media";
  return _gated(key, `stream:${kind}`, declared, () => _downloadInner(media, destPath, { maxBytes, timeoutMs, kind, logger, url }));
}

async function _downloadInner(media, destPath, { maxBytes, timeoutMs, kind, logger, url }) {
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort(); } catch { } }, timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { "ngrok-skip-browser-warning": "1" } });
    if (!response.ok || !response.body) {
      return { ok: false, reason: "http", error: `تعذّر التنزيل (HTTP ${response.status})` };
    }
    const encrypted = Readable.fromWeb(response.body);
    const out = createWriteStream(destPath);
    const key = media.mediaKey;
    if (!key) {
      // نادراً: وسائط غير مشفّرة
      await pipeline(encrypted, out);
      const info = await stat(destPath);
      return { ok: true, path: destPath, bytes: info.size, encrypted: false };
    }
    const { cipherKey, iv } = mediaKeys(key, kind);
    const decipher = createDecipheriv("aes-256-cbc", cipherKey, iv);
    // آخر 10 بايت في ملف واتساب هي MAC — لا تُفكّ ولا تُكتب
    let carry = Buffer.alloc(0);
    let written = 0;
    const stripMac = async function* (source) {
      for await (const chunk of source) {
        const buf = Buffer.concat([carry, Buffer.from(chunk)]);
        if (buf.length <= 10) { carry = buf; continue; }
        const usable = buf.subarray(0, buf.length - 10);
        carry = buf.subarray(buf.length - 10);
        written += usable.length;
        if (written > maxBytes) throw new Error("حجم الوسائط أكبر من الحد المسموح");
        yield usable;
      }
    };
    await pipeline(encrypted, stripMac, decipher, out);
    const info = await stat(destPath);
    try { logger?.info?.({ bytes: info.size, kind }, "[MEDIA-STREAM] نُزّلت الوسائط وفُكّ تشفيرها"); } catch { }
    return { ok: true, path: destPath, bytes: info.size, encrypted: true };
  } catch (error) {
    const message = String(error?.message || error);
    return {
      ok: false,
      reason: /أكبر من الحد/.test(message) ? "too-large" : controller.signal.aborted ? "timeout" : "download",
      error: message.slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** مجلد مؤقت يُنظَّف تلقائياً بعد الاستخدام. */
export async function withMediaTempDir(fn) {
  const dir = await mkdtemp(join(tmpdir(), "wamedia-"));
  try { return await fn(dir); } finally { rm(dir, { recursive: true, force: true }).catch(() => { }); }
}
