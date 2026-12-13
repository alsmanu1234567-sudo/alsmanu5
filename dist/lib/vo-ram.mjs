// dist/lib/vo-ram.mjs — [NO-DISK v8.41.0]
// كاش وسائط في **الرام فقط** — لا ملفات على السيرفر إطلاقاً.
// الاستخدام: عرض «عرض مرة واحدة» و«نسخ بالتفاعل» في الويب آب بلا حفظ دائم،
// والبايتات تُحذف تلقائياً بعد انتهاء المدة أو عند تجاوز الحد (LRU).

// [v8.48.9] تقليل بصمة الرام — الحاوية 200MB فقط
export const VO_RAM_LIMITS = {
  items: 40,
  bytes: 24 * 1024 * 1024,   // [v8.48.9] 64MB ⇒ 24MB (الحاوية 200MB)
  ttlMs: 30 * 60 * 1000,
};

const _media = new Map(); // key -> { buffer, ts, mimetype, kind, jid, id }
const _messages = new Map(); // key -> { message, key, ts }

const k = (jid, id) => `${jid}|${id}`;

function prune() {
  const now = Date.now();
  let total = 0;
  for (const [key, v] of [..._media.entries()]) {
    if (now - v.ts > VO_RAM_LIMITS.ttlMs) { _media.delete(key); continue; }
    total += v.buffer?.length || 0;
  }
  while (_media.size > VO_RAM_LIMITS.items || total > VO_RAM_LIMITS.bytes) {
    const oldest = [..._media.entries()].sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0))[0];
    if (!oldest) break;
    total -= oldest[1].buffer?.length || 0;
    _media.delete(oldest[0]);
  }
  for (const [key, v] of [..._messages.entries()]) {
    if (now - v.ts > VO_RAM_LIMITS.ttlMs) _messages.delete(key);
  }
  while (_messages.size > VO_RAM_LIMITS.items * 2) {
    const oldest = [..._messages.entries()].sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0))[0];
    if (!oldest) break;
    _messages.delete(oldest[0]);
  }
}

export function setMedia(jid, id, buffer, meta = {}) {
  try {
    if (!jid || !id || !buffer?.length) return false;
    _media.set(k(jid, id), { buffer, ts: Date.now(), ...meta });
    prune();
    return true;
  } catch { return false; }
}

export function getMedia(jid, id) {
  try {
    const hit = _media.get(k(jid, id));
    if (!hit) return null;
    if (Date.now() - hit.ts > VO_RAM_LIMITS.ttlMs) { _media.delete(k(jid, id)); return null; }
    hit.ts = Date.now(); // LRU
    return hit;
  } catch { return null; }
}

export function setMessage(jid, id, message, key = null) {
  try {
    if (!jid || !id || !message) return false;
    _messages.set(k(jid, id), { message, key, ts: Date.now() });
    prune();
    return true;
  } catch { return false; }
}

export function getMessage(jid, id) {
  try {
    const hit = _messages.get(k(jid, id));
    if (!hit) return null;
    if (Date.now() - hit.ts > VO_RAM_LIMITS.ttlMs) { _messages.delete(k(jid, id)); return null; }
    return hit;
  } catch { return null; }
}

export function drop(jid, id) {
  try { _media.delete(k(jid, id)); return true; } catch { return false; }
}

/**
 * [v8.79.2] ⛔ محو كل ما حُفظ في الرام (رسائل ووسائط عرض-المرة).
 * يُستدعى عند الإقلاع بطلب المستخدم: لا يبقى أي محتوى محفوظ.
 */
export function purge() {
  const n = _media.size + _messages.size;
  try { _media.clear(); } catch { }
  try { _messages.clear(); } catch { }
  return n;
}

// ═══════════════════════════════════════════════════════════════════
// [COPY-VIEWONCE v8.82.0] 🎯 ذاكرة عرض-المرة المخصصة — مصدر /copy
//
// لماذا قسم منفصل؟ لأن المستخدم طلب صراحة: لا حفظ على القرص، لا إرسال
// تلقائي. لكن /copy يحتاج بايتات الرسالة عند أمر صريح منه.
// الحل: قسم معزول تماماً — سقف أصغر، عمر أقصر، ولا يلمس أي مسار دائم.
//
// القاعدة الحاكمة: يُقرأ بأمر صريح فقط. لا شيء يُرسَل تلقائياً.
// ═══════════════════════════════════════════════════════════════════
export const VO_COPY_LIMITS = {
  items: 8,                      // فيديو واحد كبير + احتياط كافٍ
  bytes: 12 * 1024 * 1024,       // 12MB إجمالاً (حاوية 512MB)
  ttlMs: 15 * 60 * 1000,         // 15 دقيقة — بعدها يلزم إعادة الإرسال
};

let _lastExpiredAt = 0;
const _copyMedia = new Map();   // key -> { buffer, ts, mimetype, kind, jid, id }
const _copyMeta = new Map();    // key -> { message, key, ts, reason }

/** فحص العمر عند القراءة — لا setTimeout (يُلغى عند إعادة التشغيل ولا يعمل في حلقة مشغولة). */
function _copyPrune(now = Date.now()) {
  for (const [key, v] of [..._copyMedia.entries()]) {
    if (!v?.ts || now - v.ts > VO_COPY_LIMITS.ttlMs) _copyMedia.delete(key);
  }
  let total = 0;
  for (const v of _copyMedia.values()) total += v.buffer?.length || 0;
  while (_copyMedia.size > VO_COPY_LIMITS.items || total > VO_COPY_LIMITS.bytes) {
    const oldest = [..._copyMedia.entries()].sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0))[0];
    if (!oldest) break;
    total -= oldest[1].buffer?.length || 0;
    _copyMedia.delete(oldest[0]);
  }
  for (const [key, v] of [..._copyMeta.entries()]) {
    if (!v?.ts || now - v.ts > VO_COPY_LIMITS.ttlMs) _copyMeta.delete(key);
  }
  while (_copyMeta.size > VO_COPY_LIMITS.items * 2) {
    const oldest = [..._copyMeta.entries()].sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0))[0];
    if (!oldest) break;
    _copyMeta.delete(oldest[0]);
  }
}

/** يحفظ ظرف رسالة عرض-المرة (mediaKey/ميتاداتا) — بلا بايتات. */
export function setCopyEnvelope(jid, id, message, key = null) {
  try {
    if (!jid || !id || !message) return false;
    _copyMeta.set(k(jid, id), { message, key, ts: Date.now() });
    _copyPrune();
    return true;
  } catch { return false; }
}

/** يحفظ بايتات وسائط عرض-المرة — الرام فقط، سقف 8 عناصر / 12MB. */
export function setCopyMedia(jid, id, buffer, meta = {}) {
  try {
    if (!jid || !id || !buffer?.length) return false;
    if (buffer.length > VO_COPY_LIMITS.bytes) return false; // أكبر من السقف كله
    _copyMedia.set(k(jid, id), { buffer, ts: Date.now(), ...meta });
    _copyPrune();
    return true;
  } catch { return false; }
}

/**
 * يُرجع البايتات إن كانت موجودة وصالحة.
 * يُرجعسبب الفشل صراحةً ليخبر البوت المستخدم بالحقيقة لا «تعذّر».
 */
// ═══ [COPY-UNWRAP v8.98.25] 🔴 السبب الجذري لعطل /copy على «عرض مرة واحدة» ═══
// كان getCopyMedia يقرأ env.message?.imageMessage **بمستوى واحد فقط**.
// لكن واتساب يُرسل عرض-المرة **مغلّفاً**:
//   { viewOnceMessageV2: { message: { imageMessage: { mediaKey, url, ... } } } }
// ⇒ env.message.imageMessage === undefined ⇒ node = null ⇒ الحكم "unsupported"
// ⇒ المستخدم يرى «نوع الرسالة غير مدعوم» بينما المفاتيح والرابط **موجودان فعلاً**
//   داخل التغليف. هذا هو سبب «ما فيها مديا/كيو آر إل» الذي يشتكي منه المستخدم.
const _COPY_WRAPPERS = [
  "viewOnceMessageV2", "viewOnceMessageV2Extension", "viewOnceMessage",
  "ephemeralMessage", "documentWithCaptionMessage", "editedMessage",
  "deviceSentMessage", "ptvMessage", "statusMentionsMessage",
];

/** [v8.98.25] يفكّ كل الأغلفة ويُعيد المحتوى الداخلي + علم viewOnce. */
export function unwrapCopyContent(message) {
  let cur = message;
  let viewOnce = false;
  let depth = 0;
  while (cur && depth < 8) {
    let stepped = false;
    for (const w of _COPY_WRAPPERS) {
      if (cur[w]?.message) {
        if (w.startsWith("viewOnce")) viewOnce = true;
        cur = cur[w].message;
        stepped = true;
        break;
      }
    }
    if (!stepped) break;
    depth++;
  }
  const content = cur || {};
  return { content, viewOnce };
}

/** [v8.98.25] يستخرج عقدة الوسائط من الرسالة بأي تغليف. */
export function copyMediaNode(message) {
  const { content, viewOnce } = unwrapCopyContent(message);
  const node = content.imageMessage || content.videoMessage || content.ptvMessage
    || content.audioMessage || content.documentMessage || content.stickerMessage
    || null;
  return { node, viewOnce, content };
}

export function getCopyMedia(jid, id) {
  try {
    // ⚠️ لا نستدعي _copyPrune هنا قبل فحص العمر — كانت تُعيد ts إلى «الآن»
    // فتجعل كل عنصر يبدو حديثاً ⇒ «expired» لا يحدث أبداً. (عطل حقيقي أُصلح)
    const key = k(jid, id);
    const hit = _copyMedia.get(key);
    if (hit) {
      // فحص العمر عند القراءة — لا setTimeout (يُلغى عند إعادة التشغيل)
      const _age = Date.now() - hit.ts;
      if (_age > VO_COPY_LIMITS.ttlMs) {
        _copyMedia.delete(key);
        _lastExpiredAt = Date.now();
        return { ok: false, reason: "expired", ageMs: _age };
      }
      hit.ts = Date.now();
      return { ok: true, buffer: hit.buffer, kind: hit.kind || null, mimetype: hit.mimetype || null };
    }
    const env = _copyMeta.get(key);
    if (env) {
      // [v8.98.25] فكّ التغليف أولاً — هذا الإصلاح الجذري
      const { node, viewOnce } = copyMediaNode(env.message);
      if (!node) {
        // لا وسائط في الرسالة أصلاً (نص/تفاعل) — هنا فقط يكون unsupported صادقاً
        return { ok: false, reason: "unsupported", viewOnce };
      }
      if (!node.mediaKey) {
        // الوسائط موجودة لكن المفتاح ناقص — سبب صادق ومختلف تماماً
        return {
          ok: false, reason: "no-media-key", viewOnce,
          hint: node.jpegThumbnail ? "thumbnail-only" : "no-thumbnail",
          envelope: env,
        };
      }
      return { ok: false, reason: "download-failed", viewOnce, envelope: env };
    }
    return { ok: false, reason: "not-found" };
  } catch { return { ok: false, reason: "error" }; }
}

/** يُرجع ظرف الرسالة (لإعادة الطلب من واتساب). */
export function getCopyEnvelope(jid, id) {
  try {
    const hit = _copyMeta.get(k(jid, id));
    if (!hit?.ts || Date.now() - hit.ts > VO_COPY_LIMITS.ttlMs) { _copyMeta.delete(k(jid, id)); return null; }
    return hit?.message ? hit : null;
  } catch { return null; }
}

/** إحصاءات القسم المخصص. */
export function copyStats() {
  try {
    let bytes = 0;
    for (const v of _copyMedia.values()) bytes += v.buffer?.length || 0;
    return { mediaItems: _copyMedia.size, mediaBytes: bytes, envelopes: _copyMeta.size };
  } catch { return { mediaItems: 0, mediaBytes: 0, envelopes: 0 }; }
}

/**
 * [v8.99.7] 🧹 يحذف وسائط رسالة واحدة من قسم النسخ (بعد نجاح التحويل).
 * نظير `drop` للقسم العام. لا يرمي أبداً.
 */
export function dropCopy(jid, id) {
  try {
    const key = k(jid, id);
    const hadMedia = _copyMedia.delete(key);
    const hadMeta = _copyMeta.delete(key);
    return Boolean(hadMedia || hadMeta);
  } catch { return false; }
}

/** يمحو قسم النسخ (عند الإقلاع أو بطلب). */
export function purgeCopy() {
  const n = _copyMedia.size + _copyMeta.size;
  try { _copyMedia.clear(); } catch { }
  try { _copyMeta.clear(); } catch { }
  return n;
}

export function stats() {
  try {
    let bytes = 0;
    for (const v of _media.values()) bytes += v.buffer?.length || 0;
    return { mediaItems: _media.size, mediaBytes: bytes, messages: _messages.size };
  } catch { return { mediaItems: 0, mediaBytes: 0, messages: 0 }; }
}

export function _reset() { _media.clear(); _messages.clear(); }
