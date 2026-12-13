// services/reply-rich-types2.mjs — [RICH-TYPES-2 v8.99.14]
// ═══════════════════════════════════════════════════════════════════════════════
// خمسة أنواع ردود جديدة أخرى — بعد أن طلب المستخدم «أضف 5 تاني»:
//   • album        → 2..30 صورة/فيديو في رسالة واحدة (MEDIA_ALBUM association)
//   • group_invite → دعوة انضمام لمجموعة برابط + زر مباشر
//   • ptv          → رسالة فيديو دائرية (Video Note)
//   • share_phone  → مشاركة رقم البوت بزر
//   • request_phone→ طلب رقم المتحدث بزر
//
// مساراتها في Baileys 7.2.1 (مُتحقَّقة بـ grep):
//   album        → 247416 (albumParentKey ⇒ MEDIA_ALBUM) + 247354 (albumMessage counters)
//   groupInvite  → 247249 (groupInviteMessage)
//   ptv          → 247290 (ptv:true + video ⇒ ptvMessage)
//   sharePhone   → 247357 (protocolMessage SHARE_PHONE_NUMBER)
//   requestPhone → 247361 (requestPhoneNumberMessage)
// ═══════════════════════════════════════════════════════════════════════════════

const MAX_ALBUM = 30;
const MIN_ALBUM = 2;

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

function resolveRef(value, label) {
  const ref = str(value, 2000, label);
  if (!ref) return '';
  if (ref.startsWith('local:')) return ref;
  if (/^https?:\/\//iu.test(ref)) return ref;
  throw new Error(`${label} يجب أن يكون رابطاً https:// أو صورة من المعرض`);
}

// ══════════════════════════════════ ① ألبوم ══════════════════════════════════
export function validateAlbum(raw) {
  const cfg = parseJson(raw, 'بيانات الألبوم');
  const rawItems = Array.isArray(cfg.items) ? cfg.items : Array.isArray(cfg.media) ? cfg.media : [];
  if (rawItems.length < MIN_ALBUM) throw new Error(`أضف ${MIN_ALBUM} وسائط على الأقل`);
  if (rawItems.length > MAX_ALBUM) throw new Error(`الحد ${MAX_ALBUM} وسيطاً`);
  const items = rawItems.map((entry, i) => {
    const label = `الوسيط ${i + 1}`;
    const type = entry.type === 'video' ? 'video' : 'image';
    const ref = resolveRef(entry.ref ?? entry.imageLocal ?? entry.imageUrl ?? entry.video ?? entry.image, `${label}: الوسيط`);
    if (!ref) throw new Error(`${label}: أضف صورة أو فيديو`);
    const caption = str(entry.caption, 1000, `${label}: التعليق`);
    return { type, ref, caption };
  });
  const caption = str(cfg.caption, 1000, 'نص الرسالة');
  const footer = str(cfg.footer, 60, 'التذييل');
  const imageCount = items.filter((i) => i.type === 'image').length;
  const videoCount = items.filter((i) => i.type === 'video').length;
  return { items, caption, footer, imageCount, videoCount };
}

/** الحمولة الأولى: عدّاد الألبوم (رسالة الوالد) */
export function albumRootContent(cfg) {
  return {
    album: {
      expectedImageCount: cfg.imageCount,
      expectedVideoCount: cfg.videoCount,
    },
  };
}

/** حمولة كل وسيط — مرتبطة بالألبوم بـ albumParentKey */
export function albumItemContent(cfg, item, buffer) {
  const base = item.type === 'video' ? { video: buffer } : { image: buffer };
  return { ...base, ...(item.caption ? { caption: item.caption } : {}) };
}

export function albumFallback(cfg) {
  const lines = [cfg.caption || '🖼️ ألبوم'];
  for (const [i, item] of cfg.items.entries()) {
    lines.push(`${item.type === 'video' ? '🎬' : '🖼️'} ${i + 1}/${cfg.items.length}${item.caption ? ' — ' + item.caption : ''}`);
  }
  return lines.join('\n');
}

// ═══════════════════════════════ ② دعوة مجموعة ═══════════════════════════════
const INVITE_RE = /chat\.whatsapp\.com\/([0-9A-Za-z]{10,})/u;

export function validateGroupInvite(raw) {
  const cfg = parseJson(raw, 'بيانات الدعوة');
  const link = str(cfg.link ?? cfg.url ?? cfg.inviteLink, 500, 'رابط الدعوة', { required: true });
  const match = link.match(INVITE_RE);
  if (!match) throw new Error('رابط الدعوة غير صالح — الصيغة: https://chat.whatsapp.com/XXXX');
  const inviteCode = match[1];
  const subject = str(cfg.subject ?? cfg.groupName ?? cfg.name, 100, 'اسم المجموعة', { required: true });
  const text = str(cfg.text ?? cfg.caption, 500, 'نص الدعوة');
  const jid = str(cfg.jid ?? cfg.groupJid, 100, 'معرّف المجموعة');
  // مدة الصلاحية بالثواني — افتراضي 3 أيام
  const days = Math.max(1, Math.min(90, Number(cfg.expiresInDays) || 3));
  const inviteExpiration = Math.floor(Date.now() / 1000) + days * 86400;
  return { link, inviteCode, subject, text, jid, inviteExpiration, expiresInDays: days };
}

export function groupInviteContent(cfg) {
  return {
    groupInvite: {
      inviteCode: cfg.inviteCode,
      inviteExpiration: cfg.inviteExpiration,
      text: cfg.text || `انضم إلى «${cfg.subject}»`,
      jid: cfg.jid || '',
      subject: cfg.subject,
    },
  };
}

export function groupInviteFallback(cfg) {
  return [`👥 ${cfg.subject}`, cfg.text, cfg.link].filter(Boolean).join('\n');
}

// ═══════════════════════════════ ③ فيديو دائري ═══════════════════════════════
export function validatePtv(raw) {
  const cfg = parseJson(raw, 'بيانات الفيديو');
  const ref = resolveRef(cfg.ref ?? cfg.videoLocal ?? cfg.videoUrl ?? cfg.video, 'ملف الفيديو');
  if (!ref) throw new Error('أضف ملف فيديو');
  const caption = str(cfg.caption, 200, 'التعليق');
  return { ref, caption };
}

export function ptvContent(cfg, buffer) {
  return { ptv: true, video: buffer, ...(cfg.caption ? { caption: cfg.caption } : {}) };
}

export function ptvFallback(cfg) {
  return (cfg.caption || '🎥 رسالة فيديو دائرية') + '\n(تعذّر إرسالها كفيديو دائري)';
}

// ══════════════════════════════ ④ مشاركة الرقم ══════════════════════════════
export function validateSharePhone(raw) {
  const cfg = parseJson(raw, 'بيانات مشاركة الرقم');
  const message = str(cfg.message, 300, 'نص الرسالة');
  return { message };
}

export function sharePhoneContent() {
  return { sharePhoneNumber: true };
}

export function sharePhoneFallback(cfg) {
  return cfg.message || '📱 مشاركة رقم الهاتف غير مدعومة في هذا العميل.';
}

// ═══════════════════════════════ ⑤ طلب الرقم ═══════════════════════════════
export function validateRequestPhone(raw) {
  const cfg = parseJson(raw, 'بيانات طلب الرقم');
  const message = str(cfg.message, 300, 'نص الرسالة');
  return { message };
}

export function requestPhoneContent() {
  return { requestPhoneNumber: true };
}

export function requestPhoneFallback(cfg) {
  return cfg.message || '📱 أرسل رقمك من فضلك.';
}

// ═════════════════════════════ واجهة موحّدة ═════════════════════════════
export const RICH_TYPES_2 = ['album', 'group_invite', 'ptv', 'share_phone', 'request_phone'];

const BUILDERS = {
  album: { validate: validateAlbum, content: albumRootContent, fallback: albumFallback, multi: true },
  group_invite: { validate: validateGroupInvite, content: groupInviteContent, fallback: groupInviteFallback },
  ptv: { validate: validatePtv, content: ptvContent, fallback: ptvFallback, needsMedia: true },
  share_phone: { validate: validateSharePhone, content: sharePhoneContent, fallback: sharePhoneFallback },
  request_phone: { validate: validateRequestPhone, content: requestPhoneContent, fallback: requestPhoneFallback },
};

export function richType2Builder(type) {
  return BUILDERS[type] || null;
}

export function describeRich2(type, raw) {
  const b = BUILDERS[type];
  if (!b) throw new Error('نوع غير معروف: ' + type);
  const cfg = b.validate(raw);
  const summary = (() => {
    if (type === 'album') return `${cfg.items.length} وسائط (${cfg.imageCount} صورة · ${cfg.videoCount} فيديو)`;
    if (type === 'group_invite') return `${cfg.subject} · ${cfg.expiresInDays} يوم`;
    if (type === 'ptv') return 'فيديو دائري';
    return 'بروتوكول';
  })();
  return { type, ok: true, summary };
}
