// services/forward-types.mjs — [v8.86.0]
// ═══════════════════════════════════════════════════════════════════
// تصنيف أنواع رسائل واتساب للتحويل — «أي نوع: نص · صوت · صورة · فيديو
// · صورة مع نص · أي شيء».
//
// لماذا وحدة مستقلة؟ الكود القديم كان `if/else if` على أنواع يعرفها مسبقاً،
// فأي نوع لم يُذكر صراحةً كان يقع في «نوع غير مدعوم من القنوات» ويُسقَط
// صامتاً. التصنيف هنا يغطّي الأنواع **كلها** بترتيب أولوية واضح، وما لا
// يُعرف يُرسَل كإعادة توجيه بدل أن يضيع.
// ═══════════════════════════════════════════════════════════════════

/** أنواع تُعاد كتابتها (تحتاج تنزيل وسائط وإرسالاً جديداً) */
export const REWRITE_KINDS = new Set([
  "text", "image", "video", "audio", "ptt", "voice", "sticker", "document",
  "gif", "ptv",
  // [v8.98.21] 🔴 الألبوم: قنوات واتساب تنشر «فيديو + نص + صورة» كألبوم
  // (albumMessage). كان يُعامَل كـrelay فقط ⇒ forward مباشر من قناة يرفضه
  // واتساب ⇒ الرسالة تُفقد صامتة. الآن يُصنَّف كقابل لإعادة الكتابة.
  "album",
]);

/** أنواع تُرسل بإعادة توجيه كما هي (لا تحتاج تنزيل) */
export const RELAY_KINDS = new Set([
  "contact", "location", "liveLocation", "poll", "quiz", "event",
  "buttons", "list", "template", "album", "product", "order",
  "groupInvite", "payment", "reaction", "unknown",
]);

/** المفاتيح التي ليست «نوعاً» — أغلفة أو بيانات وصفية */
const WRAPPERS = new Set([
  "ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2",
  "viewOnceMessageV2Extension", "documentWithCaptionMessage",
  "editedMessage", "deviceSentMessage", "messageContextInfo",
  "messageSecret", "senderKeyDistributionMessage",
  "protocolMessage", "fastRatchetKeySenderKeyDistributionMessage",
  "pollUpdateMessage", "reactionMessage", "keepInChatMessage",
  "ptvMessage", // يُعالج كـptv لا كنوع مستقل
]);

/**
 * يفكّ كل الأغلفة ويرجع الرسالة الداخلية.
 * يعيد أيضاً `viewOnce` و`deviceSent` كمعلومة لا كنوع.
 */
export function unwrapMessage(message) {
  let m = message || {};
  let viewOnce = false;
  let deviceSent = false;
  for (let i = 0; i < 8; i++) {
    if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) viewOnce = true;
    if (m.deviceSentMessage) deviceSent = true;
    const next = m.ephemeralMessage?.message
      || m.viewOnceMessage?.message
      || m.viewOnceMessageV2?.message
      || m.viewOnceMessageV2Extension?.message
      || m.documentWithCaptionMessage?.message
      || m.editedMessage?.message
      || m.deviceSentMessage?.message
      || null;
    if (!next) break;
    m = next;
  }
  return { message: m, viewOnce, deviceSent };
}

/**
 * يحدّد نوع الرسالة ونصّها في نداء واحد.
 * @returns {{kind:string, text:string, media:object|null, viewOnce:boolean, key:string}}
 */
export function classifyMessage(message) {
  const { message: m, viewOnce } = unwrapMessage(message);
  // `{}` صادق في JS — لا يكفي `!m`. الرسالة بلا أي حقل ليست رسالة.
  if (!m || !m.constructor || Object.keys(m).length === 0) {
    return { kind: "empty", text: "", media: null, viewOnce: false, key: "" };
  }

  const caption = m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || m.ptvMessage?.caption
    // [v8.98.21] بعض إصدارات واتساب تضع تعليق الألبوم هنا
    || m.albumMessage?.caption
    || "";
  const _albumText = m.albumMessage?.caption || "";
  void _albumText;

  // ── نص (بما فيه النص المُعاد تحريره والردود) ──
  if (m.conversation != null && m.conversation !== "") {
    return { kind: "text", text: m.conversation, media: null, viewOnce, key: "conversation" };
  }
  if (m.extendedTextMessage) {
    return {
      kind: "text",
      text: m.extendedTextMessage.text || "",
      media: null,
      viewOnce,
      key: "extendedTextMessage",
    };
  }

  // ── وسائط تحتاج تنزيلاً ──
  if (m.imageMessage) {
    return { kind: "image", text: caption, media: m.imageMessage, viewOnce, key: "imageMessage" };
  }
  if (m.ptvMessage) {
    return { kind: "ptv", text: caption, media: m.ptvMessage, viewOnce, key: "ptvMessage" };
  }
  if (m.videoMessage) {
    const isGif = !!m.videoMessage.gifPlayback;
    return {
      kind: isGif ? "gif" : "video",
      text: caption,
      media: m.videoMessage,
      viewOnce,
      key: "videoMessage",
    };
  }
  if (m.audioMessage) {
    const isVoice = !!m.audioMessage.ptt;
    return {
      kind: isVoice ? "ptt" : "audio",
      text: "",
      media: m.audioMessage,
      viewOnce,
      key: "audioMessage",
    };
  }
  if (m.stickerMessage) {
    return { kind: "sticker", text: "", media: m.stickerMessage, viewOnce, key: "stickerMessage" };
  }
  if (m.documentMessage) {
    return { kind: "document", text: caption, media: m.documentMessage, viewOnce, key: "documentMessage" };
  }

  // ── أنواع تُرسل كما هي ──
  const RELAY = [
    ["contactMessage", "contact"],
    ["contactsArrayMessage", "contact"],
    ["locationMessage", "location"],
    ["liveLocationMessage", "liveLocation"],
    ["pollCreationMessage", "poll"],
    ["pollCreationMessageV2", "poll"],
    ["pollCreationMessageV3", "poll"],
    ["eventMessage", "event"],
    ["buttonsMessage", "buttons"],
    ["templateMessage", "template"],
    ["listMessage", "list"],
    // [v8.98.21] الألبوم: نحمل تعليقه هنا (إن وُجد) بدل إسقاطه فارغاً
    ["albumMessage", "album"],
    ["productMessage", "product"],
    ["orderMessage", "order"],
    ["groupInviteMessage", "groupInvite"],
    ["paymentMessage", "payment"],
    ["reactionMessage", "reaction"],
  ];
  for (const [k, kind] of RELAY) {
    if (m[k]) {
      // [v8.98.21] الألبوم قد يحمل تعليقاً — لا نُسقطه
      const _t = kind === "album" ? (m[k]?.caption || "") : "";
      return { kind, text: _t, media: null, viewOnce, key: k };
    }
  }

  // ── غير معروف: لا نُسقطه ──
  const firstReal = Object.keys(m).find((k) => !WRAPPERS.has(k)) || "";
  return { kind: "unknown", text: "", media: null, viewOnce, key: firstReal };
}

/** النص الظاهر لأي رسالة (يُستخدم للحجب وكشف الروابط) */
export function textOf(message) {
  return classifyMessage(message).text;
}

/** هل هذه الرسالة قابلة لإعادة الكتابة (تنزيل ثم إرسال)؟ */
export function isRewritable(kind) {
  return REWRITE_KINDS.has(kind);
}

/** وصف عربي للنوع — لسجل النشاط والواجهة */
export function describeKind(kind) {
  return {
    text: "نص",
    image: "صورة",
    video: "فيديو",
    gif: "صورة متحركة",
    ptv: "فيديو دائري",
    audio: "صوت",
    ptt: "رسالة صوتية",
    sticker: "ملصق",
    document: "ملف",
    contact: "جهة اتصال",
    location: "موقع",
    liveLocation: "موقع مباشر",
    poll: "استبيان",
    event: "حدث",
    buttons: "أزرار",
    template: "قالب",
    list: "قائمة",
    album: "ألبوم",
    product: "منتج",
    order: "طلب",
    groupInvite: "دعوة مجموعة",
    payment: "دفعة",
    reaction: "تفاعل",
    unknown: "نوع آخر",
    empty: "بدون محتوى",
  }[kind] || "نوع آخر";
}

/**
 * [v8.98.22] يستخرج المصغّر المضمَّن في رسالة واتساب الواردة.
 * واتساب يرسل `jpegThumbnail` مع كل صورة/فيديو — نُمرّره كما هو
 * حتى لا تحتاج Baileys إلى sharp/jimp لتوليده من جديد.
 * @returns {Buffer|null}
 */
function _thumbnailOf(media) {
  try {
    const th = media?.jpegThumbnail;
    if (!th) return null;
    if (Buffer.isBuffer(th)) return th.length ? th : null;
    if (typeof th === "string") {
      const b = Buffer.from(th, "base64");
      return b.length ? b : null;
    }
    if (th instanceof Uint8Array) {
      const b = Buffer.from(th);
      return b.length ? b : null;
    }
    // protobufjs قد يُعيد { type: 'Buffer', data: [...] }
    if (th?.type === "Buffer" && Array.isArray(th.data)) {
      const b = Buffer.from(th.data);
      return b.length ? b : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * [v8.98.22] أبعاد الوسيط — تمنع `requiresVideoMetadata` ⇒ لا ffmpeg.
 * @returns {{width:number,height:number}|null}
 */
function _dimensionsOf(media) {
  const w = Number(media?.width);
  const h = Number(media?.height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { width: w, height: h };
}

/**
 * يبني وسيط الإرسال المناسب لنوع الرسالة.
 * @returns {{payload:object, needsDownload:boolean}|null}
 * null ⇒ لا يُعاد كتابته، أرسله كإعادة توجيه.
 */
export function buildPayload({ kind, text, media, viewOnce }, buf) {
  const caption = text || undefined;
  const sec = viewOnce ? { viewOnce: true } : {};
  switch (kind) {
    case "text":
      return text ? { payload: { text }, needsDownload: false } : null;
    // ═══ [v8.98.22] 🔴🔴 السبب الجذري لفقدان الصور/الفيديو من القنوات ═══
    // Baileys 7.2.1 (Utils/messages.js prepareWAMessageMedia):
    //   requiresThumbnailComputation = (image||video) && !uploadData.jpegThumbnail
    //   ⇒ إن لم يُمرَّر jpegThumbnail يستدعي extractImageThumb
    //   ⇒ يحتاج sharp أو jimp — وليسا في dependencies البايلـس
    //   ⇒ يرمي Boom('No image processing library available')
    //   ⇒ sendMessage يفشل ⇒ الرسالة تُفقد (أو forward يُرفض من قناة).
    //
    // الحل الجذري: واتساب نفسه يضمّن jpegThumbnail + seconds/width/height
    // في كل رسالة وسائط واردة. نُمرّرها كما هي ⇒ Baileys لا يحسب شيئاً
    // ⇒ لا sharp ولا jimp ولا ffmpeg.
    case "image": {
      if (!buf) return null;
      const _th = _thumbnailOf(media);
      return {
        payload: {
          image: buf,
          caption,
          ...(media?.mimetype ? { mimetype: media.mimetype } : {}),
          // [v8.99.5] الأبعاد تُمرَّر — كانت تُسقط فتُظهر الرسالة بلا قياس
          // صحيح في بعض العملاء، وتُفشل تحسين المعاينة في القنوات.
          ...(Number.isFinite(media?.width) ? { width: media.width } : {}),
          ...(Number.isFinite(media?.height) ? { height: media.height } : {}),
          ...(_th ? { jpegThumbnail: _th } : {}),
          ...sec,
        },
        needsDownload: true,
      };
    }
    case "video": {
      if (!buf) return null;
      const _th = _thumbnailOf(media);
      const _dims = _dimensionsOf(media);
      return {
        payload: {
          video: buf,
          caption,
          mimetype: media?.mimetype || "video/mp4",
          ...(_th ? { jpegThumbnail: _th } : {}),
          // seconds/width/height تمنع requiresVideoMetadata ⇒ ffmpeg
          ...(typeof media?.seconds === "number" ? { seconds: media.seconds } : {}),
          ...(_dims || {}),
          ...sec,
        },
        needsDownload: true,
      };
    }
    case "gif":
      return buf
        ? { payload: { video: buf, caption, gifPlayback: true, mimetype: media?.mimetype || "video/mp4" }, needsDownload: true }
        : null;
    case "ptv":
      // الفيديو الدائري يُرسل فيديواً عادياً لأن واتساب لا يقبل ptv صريحاً
      return buf
        ? { payload: { video: buf, caption, mimetype: media?.mimetype || "video/mp4" }, needsDownload: true }
        : null;
    case "audio":
      return buf
        ? { payload: { audio: buf, mimetype: media?.mimetype || "audio/mp4", ptt: false }, needsDownload: true }
        : null;
    case "ptt":
      return buf
        ? { payload: { audio: buf, mimetype: media?.mimetype || "audio/ogg; codecs=opus", ptt: true }, needsDownload: true }
        : null;
    case "sticker":
      return buf ? { payload: { sticker: buf }, needsDownload: true } : null;
    case "album":
      // ═══ [v8.98.21] الألبوم: لا يمكن forward منه كوحدة من قناة ═══
      // نُرسل النص/التعليق (إن وُجد) — والعناصر تُرسل بإعادة توجيه فردية
      // من المعالج. هنا نعيد payload نصياً حتى لا تُفقد الرسالة.
      return text
        ? { payload: { text }, needsDownload: false }
        : null;
    case "document":
      return buf
        ? {
            payload: {
              document: buf,
              mimetype: media?.mimetype || "application/octet-stream",
              fileName: media?.fileName || "ملف",
              caption,
            },
            needsDownload: true,
          }
        : null;
    default:
      return null; // يُرسل كإعادة توجيه
  }
}
