// services/reply-rich-types.mjs — [RICH-TYPES v8.99.13]
// ═══════════════════════════════════════════════════════════════════════════════
// خمسة أنواع ردود جديدة، مبنية على مسارات Baileys 7.2.1 المضمَّنة فعلياً:
//   • poll     → pollCreationMessage / V2 / V3 (+ <meta polltype="creation">)
//   • contact  → contactMessage / contactsArrayMessage (vCard)
//   • location → locationMessage · liveLocationMessage
//   • event    → eventMessage (+ <biz><event>…)
//   • product  → productMessage
//
// كل دالة هنا:
//   ① تُحقِّق من المدخل (validate)
//   ② تُطابق الشكل الذي يتوقعه generateWAMessageContent في index.mjs
//   ③ تُرتجع نصاً بديلاً (fallback) حين يرفض العميل النوع
//
// لماذا هذه الخمسة أولاً: مساراتها في Baileys مكتملة (لا تحتاج بناءً مخصصاً)،
// وطلب المستخدم «ابدأ بخمسة».
// ═══════════════════════════════════════════════════════════════════════════════

const MAX_POLL_OPTIONS = 12;
const MIN_POLL_OPTIONS = 2;

function str(value, max, label, { required = false } = {}) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  if (required && !text) throw new Error(label + ' مطلوب');
  if (text.length > max) throw new Error(`${label} أطول من ${max} حرفاً`);
  return text;
}

function num(value, label, { min = -Infinity, max = Infinity, required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new Error(label + ' مطلوب');
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(label + ' رقم غير صالح');
  if (n < min || n > max) throw new Error(`${label} يجب أن يكون بين ${min} و${max}`);
  return n;
}

function parseJson(raw, label) {
  if (typeof raw === 'object' && raw !== null) return raw;
  try {
    return JSON.parse(String(raw || '{}'));
  } catch {
    throw new Error(label + ' غير صالح (JSON)');
  }
}

// ═══════════════════════════════════ ① تصويت ═══════════════════════════════════
export function validatePoll(raw) {
  const cfg = parseJson(raw, 'بيانات التصويت');
  const name = str(cfg.name ?? cfg.question ?? cfg.title, 255, 'سؤال التصويت', { required: true });
  const options = (Array.isArray(cfg.options) ? cfg.options : Array.isArray(cfg.values) ? cfg.values : [])
    .map((o) => str(o?.label ?? o, 100, 'خيار'))
    .filter(Boolean);
  if (options.length < MIN_POLL_OPTIONS) throw new Error(`أضف ${MIN_POLL_OPTIONS} خيارين على الأقل`);
  if (options.length > MAX_POLL_OPTIONS) throw new Error(`الحد ${MAX_POLL_OPTIONS} خياراً`);
  if (new Set(options).size !== options.length) throw new Error('لا تكرّر الخيارات');
  const selectable = cfg.selectableCount ?? cfg.selectable ?? 1;
  const selectableCount = Math.max(0, Math.min(options.length, Number(selectable) || 0));
  return { name, options, selectableCount };
}

/** الشكل المتوقع من generateWAMessageContent في Baileys */
export function pollContent(cfg) {
  return {
    poll: {
      name: cfg.name,
      values: cfg.options.slice(),
      selectableCount: cfg.selectableCount,
    },
  };
}

export function pollFallback(cfg) {
  const mark = cfg.selectableCount === 1 ? '①' : '☐';
  return ['📊 ' + cfg.name, ...cfg.options.map((o) => `${mark} ${o}`)].join('\n');
}

// ═══════════════════════════════ ② جهة اتصال ═══════════════════════════════
export function validateContact(raw) {
  const cfg = parseJson(raw, 'بيانات جهة الاتصال');
  const list = Array.isArray(cfg.contacts) ? cfg.contacts : [cfg];
  const contacts = list.map((entry, i) => {
    const label = `جهة الاتصال ${i + 1}`;
    const name = str(entry.name ?? entry.displayName, 100, `${label}: الاسم`, { required: true });
    const phone = str(entry.phone ?? entry.number, 32, `${label}: الرقم`, { required: true })
      .replace(/[^\d+]/gu, '');
    if (!/^\+?\d{6,20}$/u.test(phone)) throw new Error(`${label}: رقم غير صالح`);
    const org = str(entry.org ?? entry.company, 100, `${label}: الشركة`);
    const title = str(entry.title ?? entry.jobTitle, 100, `${label}: المسمى`);
    const email = str(entry.email, 120, `${label}: البريد`);
    return { name, phone, org, title, email };
  });
  if (!contacts.length) throw new Error('أضف جهة اتصال واحدة على الأقل');
  if (contacts.length > 50) throw new Error('الحد 50 جهة اتصال');
  const displayName = str(cfg.displayName, 100, 'اسم العرض') || contacts[0].name;
  return { displayName, contacts };
}

/** يبني vCard 3.0 بصيغة واتساب (waid ضروري لزر «حفظ») */
export function buildVcard(contact) {
  const digits = contact.phone.replace(/^\+/u, '');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${contact.name}`,
    `N:${contact.name};;;;`,
  ];
  if (contact.org) lines.push(`ORG:${contact.org}`);
  if (contact.title) lines.push(`TITLE:${contact.title}`);
  if (contact.email) lines.push(`EMAIL;type=INTERNET:${contact.email}`);
  lines.push(`TEL;type=CELL;type=VOICE;waid=${digits}:${contact.phone}`);
  lines.push('END:VCARD');
  return lines.join('\n');
}

export function contactContent(cfg) {
  return {
    contacts: {
      displayName: cfg.displayName,
      contacts: cfg.contacts.map((c) => ({ vcard: buildVcard(c) })),
    },
  };
}

export function contactFallback(cfg) {
  return cfg.contacts
    .map((c) => ['👤 ' + c.name, `📱 ${c.phone}`, c.org ? `🏢 ${c.org}` : '', c.email ? `✉️ ${c.email}` : '']
      .filter(Boolean).join('\n'))
    .join('\n\n');
}

// ═════════════════════════════════ ③ موقع ═════════════════════════════════
export function validateLocation(raw) {
  const cfg = parseJson(raw, 'بيانات الموقع');
  const latitude = num(cfg.latitude ?? cfg.lat, 'خط العرض', { min: -90, max: 90, required: true });
  const longitude = num(cfg.longitude ?? cfg.lng ?? cfg.lon, 'خط الطول', { min: -180, max: 180, required: true });
  const name = str(cfg.name ?? cfg.title, 100, 'اسم الموقع');
  const address = str(cfg.address, 255, 'العنوان');
  const url = str(cfg.url, 500, 'الرابط');
  const live = cfg.live === true;
  const accuracy = live ? Math.max(0, Math.min(1500, Number(cfg.accuracyInMeters) || 0)) : 0;
  return { latitude, longitude, name, address, url, live, accuracyInMeters: accuracy };
}

// [v8.99.13] liveLocation غير مدعوم في generateWAMessageContent لهذا الإصدار
// (grep على 'hasNonNullishProperty(message, "liveLocation")' = صفر مطابقة،
//  بينما 'location' = مطابقة واحدة). لذلك نرسل locationMessage دائماً.
export function locationContent(cfg) {
  const base = {
    degreesLatitude: cfg.latitude,
    degreesLongitude: cfg.longitude,
    name: cfg.name || undefined,
    address: cfg.address || (cfg.live ? 'موقع حيّ — النسخة الثابتة' : undefined),
    url: cfg.url || undefined,
  };
  return { location: base };
}

export function locationFallback(cfg) {
  const maps = `https://maps.google.com/?q=${cfg.latitude},${cfg.longitude}`;
  return ['📍 ' + (cfg.name || 'الموقع'), cfg.address, maps].filter(Boolean).join('\n');
}

// ═════════════════════════════════ ④ حدث ═════════════════════════════════
export function validateEvent(raw) {
  const cfg = parseJson(raw, 'بيانات الحدث');
  const name = str(cfg.name ?? cfg.title, 255, 'اسم الحدث', { required: true });
  const description = str(cfg.description, 1000, 'الوصف');
  const startRaw = cfg.startDate ?? cfg.startTime ?? cfg.start;
  const endRaw = cfg.endDate ?? cfg.endTime ?? cfg.end;
  const startDate = startRaw ? new Date(startRaw) : null;
  if (!startDate || Number.isNaN(startDate.getTime())) throw new Error('تاريخ البداية مطلوب وصالح');
  const endDate = endRaw ? new Date(endRaw) : null;
  if (endDate && Number.isNaN(endDate.getTime())) throw new Error('تاريخ النهاية غير صالح');
  if (endDate && endDate < startDate) throw new Error('تاريخ النهاية قبل البداية');
  const call = cfg.call === 'audio' || cfg.call === 'video' ? cfg.call : null;
  let location = null;
  if (cfg.location && (cfg.location.degreesLatitude != null || cfg.location.latitude != null)) {
    location = {
      degreesLatitude: Number(cfg.location.degreesLatitude ?? cfg.location.latitude),
      degreesLongitude: Number(cfg.location.degreesLongitude ?? cfg.location.longitude),
      name: str(cfg.location.name, 100, 'اسم مكان الحدث'),
    };
  }
  return {
    name,
    description,
    startDate,
    endDate,
    call,
    location,
    isCancelled: cfg.isCancelled === true,
    extraGuestsAllowed: cfg.extraGuestsAllowed === true,
  };
}

export function eventContent(cfg) {
  return {
    event: {
      name: cfg.name,
      description: cfg.description || undefined,
      startDate: cfg.startDate,
      endDate: cfg.endDate || undefined,
      isCancelled: cfg.isCancelled,
      extraGuestsAllowed: cfg.extraGuestsAllowed,
      ...(cfg.call ? { call: cfg.call } : {}),
      ...(cfg.location ? { location: cfg.location } : {}),
    },
  };
}

export function eventFallback(cfg) {
  const fmt = (d) => (d ? d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '');
  return [
    '📅 ' + cfg.name,
    cfg.description,
    '▶️ يبدأ: ' + fmt(cfg.startDate),
    cfg.endDate ? '⏹ ينتهي: ' + fmt(cfg.endDate) : '',
    cfg.location ? '📍 ' + (cfg.location.name || `${cfg.location.degreesLatitude},${cfg.location.degreesLongitude}`) : '',
  ].filter(Boolean).join('\n');
}

// ═════════════════════════════════ ⑤ منتج ═════════════════════════════════
export function validateProduct(raw) {
  const cfg = parseJson(raw, 'بيانات المنتج');
  const title = str(cfg.title ?? cfg.name, 150, 'اسم المنتج', { required: true });
  const description = str(cfg.description, 1000, 'وصف المنتج');
  const currency = str(cfg.currencyCode ?? cfg.currency, 3, 'العملة') || 'USD';
  if (!/^[A-Za-z]{3}$/u.test(currency)) throw new Error('رمز العملة 3 أحرف مثل SAR أو USD');
  // السعر يُخزَّن بالألف من الوحدة (priceAmount1000) في بروتوكول واتساب
  const price = num(cfg.price ?? cfg.priceAmount, 'السعر', { min: 0, required: true });
  const priceAmount1000 = String(Math.round(price * 1000));
  const productId = str(cfg.productId, 100, 'معرّف المنتج') || 'reply-' + Date.now();
  const retailerId = str(cfg.retailerId, 100, 'معرّف المتجر');
  const url = str(cfg.url, 500, 'رابط المنتج');
  const businessOwnerJid = str(cfg.businessOwnerJid, 100, 'معرّف المتجر (JID)');
  const body = str(cfg.body, 1000, 'نص الرسالة');
  const footer = str(cfg.footer, 60, 'التذييل');
  const image = cfg.imageRef || cfg.imageUrl ? { ref: str(cfg.imageRef, 2000, 'صورة المنتج'), url: str(cfg.imageUrl, 2000, 'رابط صورة المنتج') } : null;
  return {
    title, description, currencyCode: currency.toUpperCase(), priceAmount1000,
    productId, retailerId, url, businessOwnerJid, body, footer, image,
  };
}

// [v8.99.13 — مُصحَّح] product مدعوم فعلاً في generateWAMessageContent
// (سطر 247292: hasNonNullishProperty(message, "product") ⇒ productMessage).
// يرفع الصورة بنفسه عبر prepareWAMessageMedia، فلا نحتاج relayMessage.
// الشكل المطلوب: { product: {...}, businessOwnerJid, body, footer }
export function productContent(cfg, imageBuffer) {
  return {
    product: {
      productImage: imageBuffer || undefined,
      productId: cfg.productId,
      title: cfg.title,
      description: cfg.description,
      currencyCode: cfg.currencyCode,
      priceAmount1000: cfg.priceAmount1000,
      retailerId: cfg.retailerId || undefined,
      url: cfg.url || undefined,
      productImageCount: 1,
    },
    ...(cfg.businessOwnerJid ? { businessOwnerJid: cfg.businessOwnerJid } : {}),
    ...(cfg.body ? { body: cfg.body } : {}),
    ...(cfg.footer ? { footer: cfg.footer } : {}),
  };
}

export function productFallback(cfg) {
  const price = (Number(cfg.priceAmount1000) / 1000).toFixed(2);
  return [
    '🛍️ ' + cfg.title,
    cfg.description,
    `💰 ${price} ${cfg.currencyCode}`,
    cfg.url,
  ].filter(Boolean).join('\n');
}

// ═════════════════════════ واجهة موحّدة للاستدعاء ═════════════════════════
export const RICH_TYPES = ['poll', 'contact', 'location', 'event', 'product'];

const BUILDERS = {
  poll: { validate: validatePoll, content: pollContent, fallback: pollFallback },
  contact: { validate: validateContact, content: contactContent, fallback: contactFallback },
  location: { validate: validateLocation, content: locationContent, fallback: locationFallback },
  event: { validate: validateEvent, content: eventContent, fallback: eventFallback },
  product: { validate: validateProduct, content: productContent, fallback: productFallback },
};

export function richTypeBuilder(type) {
  return BUILDERS[type] || null;
}

/** وصف تشخيصي — يستخدمه زر «اختبار» في الواجهة */
export function describeRich(type, raw) {
  const builder = BUILDERS[type];
  if (!builder) throw new Error('نوع غير معروف: ' + type);
  const cfg = builder.validate(raw);
  const summary = (() => {
    if (type === 'poll') return `${cfg.options.length} خيارات · ${cfg.selectableCount === 1 ? 'اختيار واحد' : 'اختيار متعدد'}`;
    if (type === 'contact') return `${cfg.contacts.length} جهة اتصال`;
    if (type === 'location') return cfg.live ? 'موقع حيّ' : 'موقع ثابت';
    if (type === 'event') return cfg.startDate.toISOString().slice(0, 16);
    if (type === 'product') return `${(Number(cfg.priceAmount1000) / 1000).toFixed(2)} ${cfg.currencyCode}`;
    return '';
  })();
  return { type, ok: true, summary };
}
