// services/reply-rich-types3.mjs — [RICH-TYPES-3 v8.99.15]
// ═══════════════════════════════════════════════════════════════════════════════
// خمسة أنواع جديدة — لكن بمنهج مختلف عن الدفعتين السابقتين.
//
// ⚠️ مبرّر الاختيار (مُقاس، لا مُقدَّر):
// grep كشف أن generateWAMessageContent يدعم 16 مفتاحاً فقط:
//   text · poll · contacts · location · event · product · album · groupInvite
//   ptv · sharePhoneNumber · requestPhoneNumber · buttonReply · delete
//   disappearingMessagesInChat · forward · limitSharing
//
// استُخدم منها في v8.99.13/v8.99.14: 11 نوعاً.
// والباقي ليس للردود (delete/edit/forward/limitSharing).
//
// كذلك تحقّقنا: order · invoice · requestPaymentMessage · pollResult ·
// stickerPack · groupStatus · aiRich — صفر مطابقة في مسار الإرسال.
// هذه سقوف Baileys 7.2.1، لا سقوف تصميمنا.
//
// ⇒ لذلك تُبنى هذه الدفعة على MEDIA_KEYS + viewOnce + gifPlayback + ptt:
//   • gif          → video + gifPlayback:true (يُشغَّل تلقائياً بلا صوت)
//   • voice_note   → audio + ptt:true (waveform و seconds تُحسَب تلقائياً)
//   • view_once    → أي وسيط + viewOnce:true (247376)
//   • audio_once   → audio + ptt + viewOnce (رسالة صوتية تُحذف بعد السماع)
//   • video_msg    → video + caption + duration (رسالة فيديو عادية بتحكم كامل)
//
// كلها تعمل عبر نفس prepareWAMessageMedia — لا بناء بروتوكول مخصص.
// ═══════════════════════════════════════════════════════════════════════════════

const MAX_BYTES = 16 * 1024 * 1024;

function str(value, max, label, { required = false } = {}) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  if (required && !text) throw new Error(label + ' مطلوب');
  if (text.length > max) throw new Error(`${label} أطول من ${max} حرفاً`);
  return text;
}

function parseJson(raw, label) {
  if (typeof raw === 'object' && raw !== null) return raw;
  try { return JSON.parse(String(raw || '{}')); }
  catch { throw new Error(label + ' غير صالح (JSON)'); }
}

function resolveRef(value, label, { required = true } = {}) {
  const ref = str(value, 2000, label, { required });
  if (!ref) return '';
  if (ref.startsWith('local:')) return ref;
  if (/^https?:\/\//iu.test(ref)) return ref;
  throw new Error(`${label} يجب أن يكون رابطاً https:// أو ملفاً من المعرض`);
}

// ═════════════════════════════════ ① GIF ═════════════════════════════════
export function validateGif(raw) {
  const cfg = parseJson(raw, 'بيانات GIF');
  const ref = resolveRef(cfg.ref ?? cfg.videoLocal ?? cfg.videoUrl ?? cfg.gif, 'ملف GIF/فيديو');
  const caption = str(cfg.caption, 1000, 'التعليق');
  return { ref, caption };
}

/** video + gifPlayback ⇒ يتحرك تلقائياً بصمت ويتكرر (سلوك GIF في واتساب) */
export function gifContent(cfg, buffer) {
  return {
    video: buffer,
    gifPlayback: true,
    ...(cfg.caption ? { caption: cfg.caption } : {}),
  };
}

export function gifFallback(cfg) {
  return (cfg.caption || '🎞️ صورة متحركة') + '\n(تعذّر إرسالها كـ GIF)';
}

// ═══════════════════════════ ② رسالة صوتية ═══════════════════════════
export function validateVoiceNote(raw) {
  const cfg = parseJson(raw, 'بيانات الرسالة الصوتية');
  const ref = resolveRef(cfg.ref ?? cfg.audioLocal ?? cfg.audioUrl ?? cfg.audio, 'ملف الصوت');
  const seconds = Math.max(0, Math.min(3600, Number(cfg.seconds) || 0));
  return { ref, seconds, ptt: true };
}

/**
 * audio + ptt ⇒ رسالة صوتية بتصميم الموجة (Voice Note).
 * waveform و seconds تُحسَب تلقائياً في prepareWAMessageMedia عندما تكون
 * undefined (سطر 247072: requiresWaveformProcessing). لا نحسبها يدوياً.
 */
export function voiceNoteContent(cfg, buffer) {
  return {
    audio: buffer,
    ptt: true,
    mimetype: 'audio/ogg; codecs=opus',
    ...(cfg.seconds > 0 ? { seconds: cfg.seconds } : {}),
  };
}

export function voiceNoteFallback(cfg) {
  return '🎤 تعذّر إرسال الرسالة الصوتية — جرّب رفع ملف OGG/Opus.';
}

// ═══════════════════════════ ③ رسالة تُعرض مرة واحدة ═══════════════════════════
const VIEWABLE = ['image', 'video'];

export function validateViewOnce(raw) {
  const cfg = parseJson(raw, 'بيانات العرض مرة واحدة');
  const kind = cfg.kind === 'video' ? 'video' : 'image';
  if (!VIEWABLE.includes(kind)) throw new Error('النوع يجب أن يكون image أو video');
  const ref = resolveRef(cfg.ref ?? cfg.imageLocal ?? cfg.imageUrl ?? cfg.videoLocal ?? cfg.videoUrl, 'الوسيط');
  const caption = str(cfg.caption, 1000, 'التعليق');
  return { kind, ref, caption };
}

/** viewOnce:true (سطر 247376) ⇒ يُغلَّف تلقائياً في viewOnceMessage */
export function viewOnceContent(cfg, buffer) {
  return {
    [cfg.kind]: buffer,
    viewOnce: true,
    ...(cfg.caption ? { caption: cfg.caption } : {}),
  };
}

export function viewOnceFallback(cfg) {
  return (cfg.caption || '👁️ رسالة تُعرض مرة واحدة') + '\n(تعذّر إرسالها — عُرضت كوسيط عادي)';
}

// ═══════════════════════════ ④ رسالة صوتية مرة واحدة ═══════════════════════════
export function validateAudioOnce(raw) {
  const cfg = parseJson(raw, 'بيانات الصوت مرة واحدة');
  const ref = resolveRef(cfg.ref ?? cfg.audioLocal ?? cfg.audioUrl ?? cfg.audio, 'ملف الصوت');
  const seconds = Math.max(0, Math.min(3600, Number(cfg.seconds) || 0));
  return { ref, seconds };
}

/** audio + ptt + viewOnce ⇒ صوتية تُسمع مرة واحدة وتُمحى */
export function audioOnceContent(cfg, buffer) {
  return {
    audio: buffer,
    ptt: true,
    viewOnce: true,
    mimetype: 'audio/ogg; codecs=opus',
    ...(cfg.seconds > 0 ? { seconds: cfg.seconds } : {}),
  };
}

export function audioOnceFallback() {
  return '🎤 تعذّر إرسال الرسالة الصوتية المؤقتة.';
}

// ═══════════════════════════ ⑤ رسالة فيديو ═══════════════════════════
export function validateVideoMsg(raw) {
  const cfg = parseJson(raw, 'بيانات الفيديو');
  const ref = resolveRef(cfg.ref ?? cfg.videoLocal ?? cfg.videoUrl ?? cfg.video, 'ملف الفيديو');
  const caption = str(cfg.caption, 1024, 'التعليق');
  const seconds = Math.max(0, Math.min(3600, Number(cfg.seconds) || 0));
  return { ref, caption, seconds };
}

export function videoMsgContent(cfg, buffer) {
  return {
    video: buffer,
    mimetype: 'video/mp4',
    ...(cfg.caption ? { caption: cfg.caption } : {}),
    ...(cfg.seconds > 0 ? { seconds: cfg.seconds } : {}),
  };
}

export function videoMsgFallback(cfg) {
  return (cfg.caption || '🎬 فيديو') + '\n(تعذّر إرسال الفيديو)';
}

// ═════════════════════════════ واجهة موحّدة ═════════════════════════════
export const RICH_TYPES_3 = ['gif', 'voice_note', 'view_once', 'audio_once', 'video_msg'];

const BUILDERS = {
  gif: { validate: validateGif, content: gifContent, fallback: gifFallback, needsMedia: true },
  voice_note: { validate: validateVoiceNote, content: voiceNoteContent, fallback: voiceNoteFallback, needsMedia: true },
  view_once: { validate: validateViewOnce, content: viewOnceContent, fallback: viewOnceFallback, needsMedia: true },
  audio_once: { validate: validateAudioOnce, content: audioOnceContent, fallback: audioOnceFallback, needsMedia: true },
  video_msg: { validate: validateVideoMsg, content: videoMsgContent, fallback: videoMsgFallback, needsMedia: true },
};

export function richType3Builder(type) {
  return BUILDERS[type] || null;
}

export function describeRich3(type, raw) {
  const b = BUILDERS[type];
  if (!b) throw new Error('نوع غير معروف: ' + type);
  const cfg = b.validate(raw);
  const summary = (() => {
    if (type === 'gif') return 'GIF متحرك';
    if (type === 'voice_note') return 'رسالة صوتية';
    if (type === 'view_once') return `عرض مرة واحدة (${cfg.kind})`;
    if (type === 'audio_once') return 'صوتية مؤقتة';
    return 'رسالة فيديو';
  })();
  return { type, ok: true, summary };
}
