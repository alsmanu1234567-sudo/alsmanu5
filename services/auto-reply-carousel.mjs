import { observeRelayAck } from './relay-ack.mjs';
/**
 * services/auto-reply-carousel.mjs
 * ─────────────────────────
 * المسؤولية: ردود «البطاقات» (carousel) — التحقق، والبناء، والإرسال عبر بروتوكول Baileys.
 * تعتمد على: services/interactive.js، services/image-tools.mjs، services/reply-media.mjs
 * Exports: validateCarousel, carouselAnswer, carouselFallback, describeCarousel, sendCarouselAutoReply
 *
 * [CAROUSEL-V2] إصلاح 2026-11: صور البطاقات صارت اختيارية (من المعرض أو برابط)،
 * والإرسال يُجرَّب بأربع طرق متتالية بدل طريقة واحدة، ومعه رسالة الخطأ الحقيقية
 * حتى لا يفشل الرد بصمت.
 */
import zlib from 'node:zlib';
import { quickReply, urlButton } from './interactive.js';
import { safeImageDownload } from './image-tools.mjs';
import { readImageRef } from './reply-media.mjs';

// ═══ [CAROUSEL-V3 v8.99.12] الصورة إلزامية لكل بطاقة ═══
// بحسب forks حديثة من Baileys (renz/veru/vinzz/arkana): «كل بطاقة يجب أن تحمل
// وسيطاً (hasMediaAttachment: true مع imageMessage أو videoMessage) حتى
// يرسمها واتساب». البطاقة بلا صورة = البطاقة لا تظهر.
// لذلك نُولّد PNG صلباً بلون واتساب الأخضر عند غياب صورة المستخدم.
export function solidPng(width = 640, height = 360, rgb = [37, 211, 102]) {
  const w = Math.max(16, Math.min(1080, Math.trunc(width)));
  const h = Math.max(16, Math.min(1080, Math.trunc(height)));
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let o = 0;
  for (let y = 0; y < h; y++) {
    raw[o++] = 0; // filter byte
    for (let x = 0; x < w; x++) { raw[o++] = rgb[0]; raw[o++] = rgb[1]; raw[o++] = rgb[2]; }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    let c = 0xffffffff;
    for (let i = 0; i < body.length; i++) { c ^= body[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); }
    const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit · truecolor
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// لون مشتق من نص البطاقة ⇒ كل بطاقة بلون مختلف aesthetically
export function cardPlaceholderPng(seedText) {
  const str = String(seedText || '');
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) & 0xffffff;
  const palettes = [
    [37, 211, 102],   // واتساب أخضر
    [18, 140, 126],   // أخضر داكن
    [83, 189, 235],   // أزرق
    [168, 100, 224],  // بنفسجي
    [242, 168, 74],   // برتقالي
    [232, 92, 122],   // وردي
  ];
  return solidPng(640, 360, palettes[h % palettes.length]);
}

const MAX_CARDS = 10;
const MIN_CARDS = 2;
const MAX_CARD_BUTTONS = 3;

function optionalText(value, max, label) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(label + ' غير صالح');
  const text = value.trim();
  if (text.length > max) throw new Error(`${label} أطول من ${max} حرفاً`);
  return text;
}

function httpUrl(value, label) {
  if (!value) return '';
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(label + ' غير صالح؛ استخدم رابطاً يبدأ بـ https://');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error(label + ' غير صالح؛ استخدم رابطاً يبدأ بـ https://');
  }
  return parsed.href;
}

/** يقبل JSON نصياً أو كائناً. الصور اختيارية: رابط أو صورة من المعرض (local: أو مسار). */
export function validateCarousel(raw) {
  let cfg;
  if (typeof raw === 'string') {
    try {
      cfg = JSON.parse(raw || '{}');
    } catch {
      throw new Error('بيانات البطاقات غير صالحة (JSON)');
    }
  } else {
    cfg = raw || {};
  }
  if (!cfg || !Array.isArray(cfg.cards)) throw new Error('أضف البطاقات أولاً');
  if (cfg.cards.length < MIN_CARDS || cfg.cards.length > MAX_CARDS) {
    throw new Error(`أضف من ${MIN_CARDS} إلى ${MAX_CARDS} بطاقات`);
  }
  const caption = optionalText(cfg.caption, 1000, 'نص الرسالة');
  const footer = optionalText(cfg.footer, 60, 'التذييل');
  const cards = cfg.cards.map((card, index) => {
    const label = `البطاقة ${index + 1}`;
    if (!card || typeof card !== 'object') throw new Error(`${label}: بيانات غير صالحة`);
    const title = optionalText(card.title, 60, `${label}: العنوان`);
    const body = optionalText(card.body, 1000, `${label}: الوصف`);
    if (!title && !body) throw new Error(`${label}: اكتب عنواناً أو وصفاً`);
    const imageUrl = httpUrl(optionalText(card.imageUrl, 2000, `${label}: رابط الصورة`), `${label}: رابط الصورة`);
    let imageLocal = optionalText(card.imageLocal, 2000, `${label}: صورة المعرض`);
    if (!imageLocal && typeof card.localImage === 'string') imageLocal = optionalText(card.localImage, 2000, `${label}: صورة المعرض`);
    if (imageLocal && !imageLocal.startsWith('local:')) {
      // مسار مطلق يُقبل ويُعامَل داخلياً؛ يُمنع أي شيء آخر.
      imageLocal = /^[A-Za-z]:?[\\/]|^\//.test(imageLocal) ? 'local:' + imageLocal : '';
      if (!imageLocal) throw new Error(`${label}: صورة المعرض غير صالحة`);
    }
    const rawButtons = Array.isArray(card.buttons) ? card.buttons.filter(Boolean) : [];
    if (rawButtons.length > MAX_CARD_BUTTONS) throw new Error(`${label}: الحد ${MAX_CARD_BUTTONS} أزرار`);
    const buttons = rawButtons.map((button, buttonIndex) => {
      const name = `الزر ${buttonIndex + 1}`;
      const type = button.type === 'cta_url' || button.type === 'url' ? 'cta_url' : 'quick_reply';
      const buttonLabel = optionalText(button.label ?? button.title, 24, `${label}: عنوان ${name}`);
      if (!buttonLabel) throw new Error(`${label}: اكتب عنوان ${name}`);
      const rawValue = optionalText(button.value ?? button.id, 1000, `${label}: قيمة ${name}`);
      if (type === 'cta_url') {
        return { type, label: buttonLabel, value: httpUrl(rawValue, `${label}: رابط ${name}`) };
      }
      return { type, label: buttonLabel, value: rawValue || buttonLabel };
    });
    return { title, body, imageUrl, imageLocal, buttons };
  });
  if (!caption && !cards.some((card) => card.title || card.body)) throw new Error('اكتب نصاً للبطاقات');
  return { caption, footer, cards };
}

export function carouselAnswer(rule, index) {
  if (rule?.replyType !== 'carousel') return null;
  let cfg;
  try {
    cfg = validateCarousel(rule.replyContent);
  } catch {
    return null;
  }
  const buttons = cfg.cards.flatMap((card) => card.buttons);
  return Number.isInteger(index) && buttons[index]?.type === 'quick_reply' ? buttons[index].value : null;
}

export function carouselFallback(rule) {
  const cfg = validateCarousel(rule.replyContent);
  const lines = [];
  if (cfg.caption) lines.push(cfg.caption);
  cfg.cards.forEach((card, index) => {
    const head = [card.title, card.body].filter(Boolean).join('\n');
    const actions = card.buttons.map((button) => `• ${button.label}${button.type === 'cta_url' ? ': ' + button.value : ''}`);
    lines.push([`🃏 ${index + 1}`, head, ...actions].filter(Boolean).join('\n'));
  });
  return lines.join('\n\n');
}

/** وصف مبسّط للبطاقات — يُستخدم للاختبار والتشخيص في الواجهة. */
export function describeCarousel(raw) {
  const cfg = validateCarousel(raw);
  return {
    caption: cfg.caption,
    footer: cfg.footer,
    cards: cfg.cards.map((card, index) => ({
      index: index + 1,
      title: card.title,
      body: card.body,
      image: card.imageLocal ? 'معرض' : card.imageUrl ? 'رابط' : 'بدون صورة',
      buttons: card.buttons.length,
    })),
    totalButtons: cfg.cards.reduce((sum, card) => sum + card.buttons.length, 0),
  };
}

// [CAROUSEL-V3] نوع الزر في <biz> يجب أن يطابق نوع زر البطاقة الأولى
// (لا "mixed" كما كنا نفعل). المصدر: vinzz-baileys / arkana-baileys.
// للكاروسيل: name = نوع أول زر في أول بطاقة (quick_reply أو cta_url).
function bizNode(flowName = 'mixed') {
  const name = ['quick_reply', 'cta_url', 'cta_copy', 'cta_call', 'single_select'].includes(flowName)
    ? flowName : 'quick_reply';
  return {
    tag: 'biz',
    attrs: {
      actual_actors: '2',
      host_storage: '2',
      privacy_mode_ts: String(Math.floor(Date.now() / 1000)),
    },
    content: [
      {
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name } }],
      },
    ],
  };
}

function additionalNodesFor(jid, flowName = 'mixed') {
  const nodes = [bizNode(flowName)];
  if (!String(jid).endsWith('@g.us')) nodes.unshift({ tag: 'bot', attrs: { biz_bot: '1' } });
  return nodes;
}

async function cardImageBuffer(card, { userId, download }) {
  if (card.imageLocal) {
    const fromGallery = userId ? await readImageRef(userId, card.imageLocal).catch(() => null) : null;
    if (fromGallery?.buffer?.length) return fromGallery.buffer;
    // صورة معرض بلا مالك محدد (استدعاء داخلي): اقرأها مباشرة.
    if (!userId) {
      const { readFile } = await import('node:fs/promises');
      const buffer = await readFile(card.imageLocal.slice(6)).catch(() => null);
      if (buffer?.length) return buffer;
    }
  }
  if (card.imageUrl) return download(card.imageUrl, { limit: 4 * 1024 * 1024 });
  return null;
}

// [CAROUSEL-V3 v8.99.12] إعادة بناء بثلاث إصلاحات جذرية مستخلصة من فوركات
// Baileys الحديثة التي تعمل فعلياً:
//   ① carouselCardType: 1 (HSCROLL_CARDS) — حقل مطلوب في proto، كان ناقصاً.
//   ② الصورة إلزامية لكل بطاقة — نولّد placeholder ملوّن عند عدم وجود صورة.
//   ③ header + body + nativeFlowMessage على كل بطاقة (لا حقل ناقص).
async function buildPreparedCards({ sock, jid, cfg, rule, userId, lib, download }) {
  const { proto, prepareWAMessageMedia } = lib;
  const I = proto.Message.InteractiveMessage;
  let counter = 0;
  const prepared = [];

  for (const card of cfg.cards) {
    // ── صورة البطاقة (إلزامية) ──
    let image = await cardImageBuffer(card, { userId, download }).catch(() => null);

    // [v8.99.12] لا صورة ⇒ نولّد واحدة ملوّنة من نص البطاقة
    if (!image?.length) {
      image = cardPlaceholderPng(card.title || card.body || `card-${prepared.length + 1}`);
    }

    let imageMessage;
    if (typeof sock?.waUploadToServer === 'function') {
      try {
        const media = await prepareWAMessageMedia(
          { image },
          { upload: sock.waUploadToServer.bind(sock), jid },
        );
        imageMessage = media?.imageMessage || null;
      } catch { imageMessage = null; }
    }

    // ── الأزرار — كل زر له name + buttonParamsJson ──
    const buttons = card.buttons.map((button) => {
      const id = counter++;
      return button.type === 'quick_reply'
        ? quickReply(button.label, `arbtn:${rule.id}:${id}`)
        : urlButton(button.label, button.value);
    });

    // ── الأزرار: 0 زر ⇒ زر افتراضي (البطاقة بلا أزرار لا تُرسم أحياناً) ──
    const finalButtons = buttons.length
      ? buttons
      : [quickReply(card.title || 'اختيار', `arbtn:${rule.id}:${counter++}`)];

    // ── الرأس: title + media (عند وجودها) ──
    const header = I.Header.create({
      title: card.title || '',
      subtitle: '',
      hasMediaAttachment: Boolean(imageMessage),
      ...(imageMessage ? { imageMessage } : {}),
    });

    // ── البطاقة كاملة ──
    const interactiveCard = I.create({
      header,
      body: I.Body.create({
        text: card.body || card.title || cfg.caption || '—',
      }),
      ...(cfg.footer ? { footer: I.Footer.create({ text: cfg.footer }) } : {}),
      nativeFlowMessage: I.NativeFlowMessage.create({
        buttons: finalButtons.map((button) => I.NativeFlowMessage.NativeFlowButton.create(button)),
        messageParamsJson: '{}',
        messageVersion: 1,
      }),
    });

    prepared.push({ card, interactiveCard, image, imageMessage, firstButtonName: finalButtons[0]?.name || 'quick_reply' });
  }
  return prepared;
}

function wrapFor(strategy, interactiveMessage) {
  if (strategy === 'direct') return { interactiveMessage };
  const inner = {
    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
    interactiveMessage,
  };
  return { [strategy]: { message: inner } };
}

async function relayOnce({ sock, jid, lib, message, extraNodes = [], flowName = 'mixed' }) {
  const { generateWAMessageFromContent } = lib;
  const generated = generateWAMessageFromContent(jid, message, { userJid: sock.user?.id });
  if (!generated?.key?.id || !generated?.message) throw new Error('تعذر إنشاء رسالة واتساب');
  const watch = /@(s\.whatsapp\.net|c\.us|lid)$/i.test(String(jid)) ? observeRelayAck(sock, generated.key.id) : null;
  try {
    await sock.relayMessage(jid, generated.message, {
      messageId: generated.key.id,
      additionalNodes: [...extraNodes, ...additionalNodesFor(jid, flowName)],
    });
  } catch (error) { watch?.cancel(); throw error; }
  const ack = watch ? await watch.result : {status:'unknown'};
  if (ack.status === 'rejected') throw new Error(`WhatsApp rejected carousel${ack.code ? ` (${ack.code})` : ''}`);
  try { sock[Symbol.for('alsmanu.chat.richSent')]?.(jid, generated); } catch {}
  return { messageId: generated.key.id, serverStatus: ack.status };
}

/**
 * يرسل رد البطاقات. يجرّب: بطاقات مغلّفة بـ viewOnce → viewOnceMessageV2 → مباشرة →
 * بطاقة منفصلة لكل عنصر (صورة + أزرار) → وأخيراً يرمي الخطأ الحقيقي ليستخدم المستدعي النص البديل.
 */
export async function sendCarouselAutoReply(sock, jid, rule, { baileys, download = safeImageDownload, userId = null, footer = '' } = {}) {
  const cfg = validateCarousel(rule.replyContent);
  if (!cfg.footer && footer) cfg.footer = String(footer).slice(0, 60);
  if (typeof sock?.relayMessage !== 'function') throw new Error('جلسة واتساب لا تدعم البطاقات');
  const lib = baileys || await import('@whiskeysockets/baileys');
  const { proto } = lib;
  const I = proto.Message.InteractiveMessage;

  const prepared = await buildPreparedCards({ sock, jid, cfg, rule, userId, lib, download });

  // ═══ [CAROUSEL-V3 v8.99.12] الإصلاح الجذري ═══
  // ① carouselCardType: 1 = HSCROLL_CARDS — حقل مطلوب في proto.Message.
  //    InteractiveMessage.CarouselMessage. بلا هذا الحقل واتساب يرد:
  //    «لقد أرسلت رسالة لا يدعمها إصدار واتساب الذي تستعمله».
  // ② <biz> name يجب أن يطابق نوع زر البطاقة الأولى (لا "mixed" دائماً).
  const carouselMessage = I.CarouselMessage.create({
    cards: prepared.map((entry) => entry.interactiveCard),
    messageVersion: 1,
    carouselCardType: 1,         // ← الحقل المفقود
  });
  const outer = I.create({
    ...(cfg.caption ? { body: I.Body.create({ text: cfg.caption }) } : {}),
    ...(cfg.footer ? { footer: I.Footer.create({ text: cfg.footer }) } : {}),
    carouselMessage,
  });

  const firstFlow = prepared[0]?.firstButtonName || 'quick_reply';
  const errors = [];
  for (const strategy of ['viewOnceMessage', 'viewOnceMessageV2', 'direct']) {
    try {
      const {messageId, serverStatus} = await relayOnce({ sock, jid, lib, message: wrapFor(strategy, outer), flowName: firstFlow });
      return { sent: true, strategy: `carousel:${strategy}`, messageId, serverStatus, cards: prepared.length };
    } catch (error) {
      errors.push(`${strategy}: ${String(error?.message || error).slice(0, 140)}`);
    }
  }

  // خطة بديلة: كل بطاقة رسالة تفاعلية مستقلة (تعمل غالباً حين يفشل الكاروسيل نفسه).
  try {
    let sent = 0;
    for (const entry of prepared) {
      const { card } = entry;
      if (!card.buttons.length) {
        if (entry.image?.length) {
          await sock.sendMessage(jid, {
            image: entry.image,
            caption: [card.title, card.body].filter(Boolean).join('\n').slice(0, 1000),
          });
          sent += 1;
          continue;
        }
        await sock.sendMessage(jid, { text: [card.title, card.body].filter(Boolean).join('\n').slice(0, 4000) });
        sent += 1;
        continue;
      }
      const single = I.create({
        ...(entry.interactiveCard.header ? { header: entry.interactiveCard.header } : {}),
        body: entry.interactiveCard.body,
        footer: I.Footer.create({ text: cfg.footer || 'اختر من الخيارات' }),
        nativeFlowMessage: entry.interactiveCard.nativeFlowMessage,
      });
      let done = false;
      for (const strategy of ['viewOnceMessage', 'viewOnceMessageV2', 'direct']) {
        try {
          await relayOnce({ sock, jid, lib, message: wrapFor(strategy, single) });
          done = true;
          break;
        } catch (error) {
          errors.push(`card-${strategy}: ${String(error?.message || error).slice(0, 120)}`);
        }
      }
      if (!done) throw new Error('تعذر إرسال بطاقة مفردة');
      sent += 1;
    }
    if (sent) return { sent: true, strategy: 'cards', messageId: null, cards: sent };
  } catch (error) {
    errors.push(`cards: ${String(error?.message || error).slice(0, 140)}`);
  }

  const detail = errors.slice(0, 2).join(' · ') || 'خطأ غير معروف';
  throw new Error(`تعذر إرسال البطاقات (${detail})`);
}
