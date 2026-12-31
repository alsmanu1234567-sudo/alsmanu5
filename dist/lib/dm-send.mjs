// dist/lib/dm-send.mjs — [CHATS v8.58.0] إرسال مباشر إلى شخص (محادثة فردية)
// ═══════════════════════════════════════════════════════════════════════════════
// مسار الإرسال القديم (webSendGroupMessage) يرفض أي معرّف ليس @g.us، فلم يكن
// ممكناً الرد على شخص يراسلك. هنا مسار مستقل ومحدود: رسالة واحدة كل 700ms لكل
// محادثة، مع اختيار السوكت الحيّ (سجل المحادثة أولاً ثم سجل السوكتات)، وتسجيل
// الرسالة في السجل فوراً كي تظهر في القسم الجديد.
// ═══════════════════════════════════════════════════════════════════════════════
import { sockForUid as liveSockForUid } from "./live-socks.mjs";
import {socketConnected} from "../../services/whatsapp-number-context.mjs";
import { resolveChatSockSync, socketUsable } from "./chat-sockets.mjs";
import { outgoingLanguages } from "./chat-options.mjs";
import { translateText } from "./translate.mjs";

const COOLDOWN_MS = 700;
const lastSend = new Map(); // `${uid}|${jid}` → ts

const chatLog = () => {
  try { return globalThis.__CHATLOG__ || null; } catch { return null; }
};

async function chatLogModule() {
  const bundled = chatLog();
  if (bundled) return bundled;
  try { return await import("./chat-log.mjs"); } catch { return null; }
}

export function isDirectJid(jid) {
  // [CHATS v8.59.1] @lid معرّف فردي يُرسل له واتساب بنفس الطريقة
  return /@s\.whatsapp\.net$/i.test(String(jid || "")) || /@lid$/i.test(String(jid || ""));
}

/** يحلّ سوكت الإرسال لمحادثة فردية.
 *  [CHATS v8.59.0] صار يجرّب: سجل المحادثة ⇒ السوكت الحيّ ⇒ سجل أرقام forward
 *  (عبر chat-sockets) لأن الأول وحده يكون فارغاً بعد إعادة التشغيل فيرمي
 *  «واتساب غير متصل» رغم أن الرقم متصل فعلاً. */
export function resolveDirectSock(uid, jid) {
  try {
    const fromLog = chatLog()?.sockFor?.(uid, jid);
    if (socketUsable(fromLog)) return fromLog;
  } catch { }
  const live = liveSockForUid(uid);
  if (socketUsable(live)) return live;
  return resolveChatSockSync(uid, jid);
}

/** نسخة غير متزامنة تبحث أيضاً في سجل أرقام forward.mjs (أبطأ لكنها أوسع). */
export async function resolveDirectSockAsync(uid, jid, options = {}) {
  const quick = resolveDirectSock(uid, jid);
  if (quick) return quick;
  try {
    const { resolveChatSock } = await import("./chat-sockets.mjs");
    return await resolveChatSock(uid, jid, options);
  } catch { return null; }
}

/** [CHAT-OPTIONS v8.60.0] يحوّل نصاً واحداً إلى لغات مختارة: النص الأصلي +
 *  كل ترجمة على سطر منفصل. يُستخدم للرسائل الصادرة قبل الإرسال فعلياً. */
export async function localizeOutgoing(uid, jid, text, {sourceNumberId = null} = {}) {
  const body = String(text || "").trim();
  const langs = (() => { try { return outgoingLanguages(uid, jid, {sourceNumberId}); } catch { return []; } })();
  if (!body || !langs.length) return { text: body, translations: [], langs };
  const translations = [];
  for (const lang of langs) {
    try {
      const out = await translateText(body, lang);
      if (out.ok && out.text && out.text.trim() !== body) translations.push({ lang, text: out.text, detected: out.detected });
    } catch { }
  }
  // [TRANSLATE v8.63.0] طلب المستخدم: تخرج الرسالة **بالترجمة فقط**، لا بالأصل
  // فوقها. اللغات المختارة تُدمج سطراً سطراً (لغة واحدة ⇒ الترجمة وحدها).
  const _merged = translations.length
    ? (translations.length === 1
      ? translations[0].text
      : translations.map((row) => row.text).join("\n"))
    : body;
  // [FIX-EMPTY v8.88.0] 🐞 حارس ضد الفقاعة الفارغة:
  // كان أي مخرَج ترجمة فارغ/مسافات يُرسَل كما هو ⇒ المستلم يستقبل رسالة
  // فارغة بلا سبب ظاهر. الآن: مخرَج فارغ ⇒ نرجع نص المستخدم الأصلي.
  const merged = String(_merged || "").trim() ? _merged : body;
  return { text: merged, original: body, translated: merged !== body, translations, langs };
}

function languageFlag(code) {
  const flags = { ar: "🇸🇦", en: "🇺🇸", fr: "🇫🇷", de: "🇩🇪", es: "🇪🇸", it: "🇮🇹", pt: "🇵🇹", tr: "🇹🇷", ru: "🇷🇺", zh: "🇨🇳", ja: "🇯🇵", ko: "🇰🇷", hi: "🇮🇳", ur: "🇵🇰", fa: "🇮🇷", id: "🇮🇩", sw: "🇰🇪", am: "🇪🇹", so: "🇸🇴", bn: "🇧🇩" };
  return flags[String(code || "").toLowerCase()] || "🌐";
}

/** [CHAT-OPTIONS v8.60.0] السبام: نفس الرسالة عدداً محدوداً بفاصل زمني.
 *  الحد الأعلى 50 رسالة والفاصل 250ms–5s — لا شيء أسرع من ذلك على واتساب. */
export async function sendSpam({ uid, jid, text, count = 3, delayMs = 800, sock = null, sourceNumberId = null, resolveSocket = null } = {}) {
  const chatJid = String(jid || "").trim();
  const body = String(text || "").trim();
  const total = Math.max(1, Math.min(50, Number(count) || 0));
  if (!chatJid) throw new Error("اختر محادثة أولاً");
  if (!body) throw new Error("اكتب الرسالة التي تريد تكرارها");
  const gap = Math.max(250, Math.min(5000, Number(delayMs) || 800));
  const socket = sourceNumberId == null ? (sock || resolveDirectSock(uid, chatJid)) : sock;
  if (!socket?.sendMessage) throw new Error("واتساب غير متصل — لا يوجد سوكت حيّ لهذا الحساب");
  const localized = await localizeOutgoing(uid, chatJid, body, {sourceNumberId});
  // [FIX-EMPTY v8.88.0] نفس الحارس للسبام
  if (!String(localized.text || "").trim()) localized.text = body;
  let sent = 0;
  const errors = [];
  for (let index = 0; index < total; index += 1) {
    try {
      if(sourceNumberId != null && (!socketConnected(socket) || typeof resolveSocket !== 'function' || await resolveSocket() !== socket || !socketConnected(socket))) throw new Error('اتصال الرقم المحدد تغيّر أو انقطع');
      await socket.sendMessage(chatJid, { text: localized.text });
      sent += 1;
    } catch (error) {
      errors.push(String(error?.message || error).slice(0, 120));
      if (sent === 0) throw new Error("واتساب رفض الإرسال: " + errors[0]);
      break;
    }
    if (index < total - 1) await new Promise((resolve) => setTimeout(resolve, gap));
  }
  return { ok: sent > 0, sent, requested: total, delayMs: gap, translations: localized.translations, errors };
}

/** [EDIT v8.59.1] تعديل رسالة أرسلتها أنت (فردي أو مجموعة).
 *  واتساب يقبل التعديل على رسائلنا خلال 15 دقيقة، والسجل يُحدَّث دائماً حتى
 *  لو رفض واتساب (المالك يريد رؤية النسختين في نفس الفقاعة). */
export async function editMessage({ uid, jid, messageId, text, fromMe = false, participant = null, sock = null, sourceNumberId = null, resolveSocket = null, validateScope = null } = {}) {
  const chatJid = String(jid || "").trim();
  const targetId = String(messageId || "").trim();
  const body = String(text || "").trim();
  if (!chatJid) throw new Error("معرّف المحادثة غير صالح");
  if (!targetId) throw new Error("لم تُحدَّد الرسالة");
  if (!body) throw new Error("اكتب النص الجديد أولاً");
  if (body.length > 3500) throw new Error("الرسالة أطول من 3500 حرف");
  const store = await chatLogModule();
  const applyLocal = () => {
    if(sourceNumberId != null && (typeof validateScope !== 'function' || !validateScope()))throw new Error('نطاق الرقم لم يعد متاحاً');
    try { store?.setEdited?.(uid, chatJid, targetId, body, Date.now(), {sourceNumberId}); } catch { }
  };
  if (!fromMe) { applyLocal(); return { ok: true, id: targetId, text: body, synced: false, message: "محفوظ محلياً (ليست رسالتك)" }; }
  const socket = sourceNumberId == null ? (sock || resolveDirectSock(uid, chatJid)) : sock;
  if (!socket?.sendMessage) { if(sourceNumberId != null)throw new Error('الرقم المحدد غير متصل');applyLocal(); return { ok: true, id: targetId, text: body, synced: false, message: "حُفظ التعديل محلياً — واتساب غير متصل" }; }
  const key = { remoteJid: chatJid, id: targetId, fromMe: true, ...(participant ? { participant: String(participant) } : {}) };
  try {
    if(sourceNumberId != null && (!socketConnected(socket) || typeof resolveSocket !== 'function' || resolveSocket() !== socket)) throw new Error('اتصال الرقم المحدد تغيّر أو انقطع');
    await socket.sendMessage(chatJid, { text: body, edit: key });
    applyLocal();
    return { ok: true, id: targetId, text: body, synced: true, message: "تم تعديل الرسالة على واتساب" };
  } catch (error) {
    if(sourceNumberId != null && (!socketConnected(socket) || typeof resolveSocket !== 'function' || resolveSocket() !== socket)) throw error;
    applyLocal();
    return { ok: true, id: targetId, text: body, synced: false, message: "حُفظ التعديل هنا لكن واتساب رفضه: " + String(error?.message || error).slice(0, 120) };
  }
}

/** [CHAT-INTERACT v8.59.0] تفاعل على رسالة موجودة (فردي أو مجموعة). */
export async function sendReaction({ uid, jid, messageId, emoji, fromMe = false, participant = null, sock = null, sourceNumberId = null, resolveSocket = null } = {}) {
  const chatJid = String(jid || "").trim();
  const targetId = String(messageId || "").trim();
  const text = String(emoji ?? "").trim();
  if (!chatJid) throw new Error("معرّف المحادثة غير صالح");
  if (!targetId) throw new Error("لم تُحدَّد الرسالة");
  if (emoji == null) throw new Error("اختر تفاعلاً أولاً");
  const socket = sourceNumberId == null ? (sock || resolveDirectSock(uid, chatJid)) : sock;
  if (!socket?.sendMessage) throw new Error("واتساب غير متصل — لا يوجد سوكت حيّ لهذا الحساب");
  const key = {
    remoteJid: chatJid,
    id: targetId,
    fromMe: Boolean(fromMe),
    ...(participant ? { participant: String(participant) } : {}),
  };
  // نفس التفاعل مرتين = إزالة (سلوك واتساب)
  if(sourceNumberId != null && (!socketConnected(socket) || typeof resolveSocket !== 'function' || resolveSocket() !== socket)) throw new Error('اتصال الرقم المحدد تغيّر أو انقطع');
  const sent = await socket.sendMessage(chatJid, { react: { text, key } });
  try {
    const store = await chatLogModule();
    store?.setReaction?.(uid, chatJid, targetId, { emoji: text, sender: "me", fromMe: true, sourceNumberId });
  } catch { }
  return { ok: true, id: targetId, emoji: text, key: sent?.key || null };
}

function guardCooldown(uid, jid, sourceNumberId = null) {
  const key = JSON.stringify([String(uid),sourceNumberId,String(jid)]);
  const now = Date.now();
  const last = lastSend.get(key) || 0;
  if (now - last < COOLDOWN_MS) throw new Error("تمهّل لحظة قبل الرسالة التالية");
  lastSend.set(key, now);
  if (lastSend.size > 2000) {
    for (const [k, at] of lastSend) if (now - at > 60_000) lastSend.delete(k);
  }
  return key;
}

async function record(uid, jid, sent, payload, sock, sourceNumberId = null) {
  try {
    const store = await chatLogModule();
    store?.recordMessage?.(uid, jid, {
      key: sent?.key || { id: `local-${Date.now()}`, remoteJid: jid, fromMe: true },
      message: payload,
      messageTimestamp: Math.floor(Date.now() / 1000),
      pushName: "أنت",
    }, { sock, groupName: null, sourceNumberId });
  } catch { }
}

export async function sendDirectText({ uid, jid, text, quoted = null, sock = null, sourceNumberId = null, resolveSocket = null } = {}) {
  const chatJid = String(jid || "").trim();
  const body = String(text || "").trim();
  if (!isDirectJid(chatJid)) throw new Error("المحادثة ليست فردية — استخدم دردشة المجموعة");
  if (!body) throw new Error("اكتب رسالة أولاً");
  if (body.length > 3500) throw new Error("الرسالة أطول من 3500 حرف");
  const socket = sourceNumberId == null ? (sock || resolveDirectSock(uid, chatJid)) : sock;
  if (!socket?.sendMessage) throw new Error("واتساب غير متصل — لا يوجد سوكت حيّ لهذا الحساب");
  const key = guardCooldown(uid, chatJid, sourceNumberId);
  // [CHAT-OPTIONS v8.60.0] «رسائلي تُترجم تلقائياً قبل أن تصل» — النص الأصلي
  // يبقى أولاً ثم الترجمة تحته، فالطرف الآخر يقرأ ما يفهم.
  const localized = await localizeOutgoing(uid, chatJid, body, {sourceNumberId});
  // [FIX-EMPTY v8.88.0] لا نُرسل فقاعة فارغة تحت أي ظرف
  const _finalText = String(localized.text || "").trim() ? localized.text : body;
  if (!String(_finalText || "").trim()) throw new Error("النص فارغ — اكتب رسالة غير فارغة");
  const payload = { text: _finalText };
  try {
    if (sourceNumberId != null && (!socketConnected(socket) || typeof resolveSocket !== 'function' || resolveSocket() !== socket)) throw new Error('اتصال الرقم المحدد تغيّر أو انقطع؛ لم يُستخدم رقم آخر');
    const sent = await socket.sendMessage(chatJid, payload, quoted ? { quoted } : undefined);
    await record(uid, chatJid, sent, sent?.message || { conversation: _finalText }, socket, sourceNumberId);
    return { ok: true, jid: chatJid, key: sent?.key || null, id: sent?.key?.id || null, translations: localized.translations };
  } catch (error) {
    lastSend.delete(key);
    const message = String(error?.message || error || "فشل الإرسال").slice(0, 200);
    throw new Error(/not connected|closed|logged out|connection|socket/i.test(message)
      ? "انقطع اتصال واتساب أثناء الإرسال — أعد الربط ثم حاول"
      : "واتساب رفض الإرسال: " + message);
  }
}

function mediaPayload({ buffer, kind = "image", caption = "", fileName = "", mime = "", voiceDisplaySeconds = null }) {
  const isVoice = kind !== "document" && (kind === "ptt" || kind === "voice" || String(mime).startsWith("audio/"));
  const isVideo = kind !== "document" && (kind === "video" || String(mime).startsWith("video/"));
  const isImage = kind !== "document" && (kind === "image" || String(mime).startsWith("image/"));
  if (isVoice) return { audio: buffer, mimetype: mime || "audio/ogg; codecs=opus", ptt: true, caption: caption || undefined, ...(voiceDisplaySeconds!==null?{seconds:voiceDisplaySeconds}:{}) };
  if (isVideo) return { video: buffer, mimetype: mime || "video/mp4", caption: caption || undefined };
  if (isImage) return { image: buffer, mimetype: mime || "image/jpeg", caption: caption || undefined };
  return { document: buffer, mimetype: mime || "application/octet-stream", fileName: fileName || "ملف", caption: caption || undefined };
}

export async function sendDirectMedia({ uid, jid, buffer, stream = null, streamBytes = null, streamVerified = null, kind, caption, fileName, mime, voiceDisplaySeconds = null, sock = null, quoted = null, sourceNumberId = null, resolveSocket = null } = {}) {
  const chatJid = String(jid || "").trim();
  if (!isDirectJid(chatJid)) throw new Error("المحادثة ليست فردية");
  if(voiceDisplaySeconds!==null && (kind!=='ptt'||!Number.isSafeInteger(voiceDisplaySeconds)||voiceDisplaySeconds<1||voiceDisplaySeconds>4294967295))throw Error('مدة عرض الصوت غير صالحة');
  const streamingVideo=kind === "video" && stream;
  if (!streamingVideo && !buffer?.length) throw new Error("لم يُرسل أي ملف");
  if (!streamingVideo && buffer.length > 16*1024*1024) throw new Error("الحجم أكبر من 16 ميجابايت");
  const socket = sourceNumberId == null ? (sock || resolveDirectSock(uid, chatJid)) : sock;
  if (!socket?.sendMessage) throw new Error("واتساب غير متصل — لا يوجد سوكت حيّ لهذا الحساب");
  const payload = mediaPayload({ buffer:streamingVideo?{stream}:buffer, kind, caption, fileName, mime, voiceDisplaySeconds });
  const key = guardCooldown(uid, chatJid, sourceNumberId);
  try {
    if (sourceNumberId != null && (!socketConnected(socket) || typeof resolveSocket !== 'function' || resolveSocket() !== socket)) throw new Error('اتصال الرقم المحدد تغيّر أو انقطع؛ لم يُستخدم رقم آخر');
    const sent = await socket.sendMessage(chatJid, payload, quoted ? {quoted} : undefined);
    if(streamingVideo&&typeof streamVerified==='function'&&!streamVerified())throw Error('تعذّر تأكيد رفع الفيديو كاملاً؛ راجع المحادثة');
    const field=payload.audio ? 'audioMessage' : payload.video ? 'videoMessage' : payload.image ? 'imageMessage' : 'documentMessage';
    const fallback={ [field]: {mimetype:payload.mimetype,caption:payload.caption,fileName:payload.fileName,ptt:payload.ptt,seconds:payload.seconds,fileLength:streamingVideo?Number(streamBytes?.())||0:buffer.length} };
    await record(uid, chatJid, sent, sent?.message || fallback, socket, sourceNumberId);
    return { ok: true, jid: chatJid, id: sent?.key?.id || null };
  } catch (error) {
    lastSend.delete(key);
    throw new Error("واتساب رفض إرسال الوسيط: " + String(error?.message || error).slice(0, 180));
  }
}

export function _resetDmSendForTest() { lastSend.clear(); }
