// services/button-layout.mjs — [BUTTON-LAYOUT v8.99.18]
// ═══════════════════════════════════════════════════════════════════════════════
// 🎛️ التحكم في شكل الأزرار — الجزء الذي كان مفقوداً: messageParamsJson
//
// 🐛 العيب الذي أصلحته هذه الوحدة:
//   services/interactive.js سطر 197 كان دائماً:
//       messageParamsJson: "{}"
//   ⇒ واتساب يستخدم سلوكه الافتراضي: زرّان صغيران أفقيان داخل الفقاعة
//     والباقي في ورقة سفلية. لا يستطيع المستخدم تغيير ذلك.
//
// ✅ الحل: bottom_sheet.{in_thread_buttons_limit, divider_indices,
//    list_title, button_title} — موثَّق في 8 مستودعات Baileys
//    (kucingbails · fvckerss · isolatedlabs · zaileys · luna-lib …).
//
// ⚠️ ملاحظة سلوكية حقيقية (من zaileys/DeepWiki):
//   الأزرار بلا bottom_sheet تُعرض **بشكل مختلف على iOS و Android**.
//   تحديد limit صريح يُوحّد الشكل بين المنصتين.
// ═══════════════════════════════════════════════════════════════════════════════

export const BUTTON_STYLES = ['auto', 'compact', 'split', 'stacked', 'sheet'];

export const STYLE_PRESETS = {
  // auto = لا messageParamsJson ⇒ شكل واتساب الافتراضي (سلوك ما قبل الإصلاح)
  auto:    { inThread: null, dividers: null, label: 'افتراضي واتساب' },
  // compact = كل الأزرار داخل الفقاعة (حتى 10) — أزرار صغيرة أفقيّة
  compact: { inThread: 10,   dividers: null, label: 'كلها معاً (مضغوطة)' },
  // split = زرّان داخل الفقاعة، الباقي في ورقة سفلية ← ما وصفه المستخدم
  split:   { inThread: 2,    dividers: null, label: 'زرّان جنب بعض' },
  // stacked = زر واحد فقط داخل الفقاعة، الباقي في ورقة
  stacked: { inThread: 1,    dividers: null, label: 'زر واحد فوق' },
  // sheet = الكل داخل الورقة السفلية، فلا أزرار في الفقاعة
  sheet:   { inThread: 0,    dividers: null, label: 'الكل في ورقة سفلية' },
};

function int(value, min, max, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} يجب أن يكون بين ${min} و${max}`);
  return n;
}

/**
 * يبني messageParamsJson من إعدادات المستخدم.
 * يعيد '' (سلسلة فارغة) في وضع auto — وهي ما تفعله zaileys أيضاً
 * عند عدم وجود أي إعداد ⇒ لا نكسر السلوك الافتراضي.
 */
export function buildMessageParams(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const style = String(cfg.buttonStyle || 'auto');
  if (!BUTTON_STYLES.includes(style)) throw new Error('شكل الأزرار غير معروف');

  if (style === 'auto') return '';

  const preset = STYLE_PRESETS[style];
  const inThread = cfg.inThreadButtonsLimit === undefined || cfg.inThreadButtonsLimit === ''
    ? preset.inThread
    : int(cfg.inThreadButtonsLimit, 0, 10, 'عدد الأزرار داخل الفقاعة');

  const out = { bottom_sheet: { in_thread_buttons_limit: inThread } };

  // فواصل اختيارية — تُطبَّع: أعداد صحيحة 1..999، فريدة، مرتّبة
  if (Array.isArray(cfg.dividerIndices)) {
    const divs = cfg.dividerIndices
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 1 && d <= 999);
    const uniq = [...new Set(divs)].sort((a, b) => a - b).slice(0, 10);
    if (uniq.length) out.bottom_sheet.divider_indices = uniq;
  } else if (cfg.dividerIndices === true) {
    // «فاصل بين كل زرين» = 1,2,3,…,999
    out.bottom_sheet.divider_indices = Array.from({ length: inThread + 1 }, (_, i) => i + 1).concat(999);
  }

  // نصوص الورقة السفلية — اختيارية، بحدود واتساب (40 حرفاً)
  const listTitle = String(cfg.listTitle || '').trim().slice(0, 40);
  const buttonTitle = String(cfg.buttonTitle || '').trim().slice(0, 40);
  if (listTitle) out.bottom_sheet.list_title = listTitle;
  if (buttonTitle) out.bottom_sheet.button_title = buttonTitle;

  return JSON.stringify(out);
}

/** يقرأ الإعداد من replyContent (JSON) — يعيد '' إن غاب */
export function messageParamsFromContent(rawContent) {
  let cfg;
  try { cfg = JSON.parse(String(rawContent || '{}')); } catch { return ''; }
  if (!cfg || typeof cfg !== 'object') return '';
  // [v8.99.20] 'template' نوع رسالة آخر (أزرار أفقية) — لا نمط تخطيط هنا.
  // نُعيد '' حتى لا ينفجر التحقق على قيمة لا تخصّه.
  if (cfg.buttonStyle === 'template') return '';
  return buildMessageParams({
    buttonStyle: cfg.buttonStyle,
    inThreadButtonsLimit: cfg.inThreadButtonsLimit,
    dividerIndices: cfg.dividerIndices,
    listTitle: cfg.listTitle,
    buttonTitle: cfg.buttonTitle,
  });
}

export function describeLayout(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const style = BUTTON_STYLES.includes(String(cfg.buttonStyle)) ? String(cfg.buttonStyle) : 'auto';
  return {
    style,
    label: STYLE_PRESETS[style].label,
    inThread: cfg.inThreadButtonsLimit === undefined ? STYLE_PRESETS[style].inThread : cfg.inThreadButtonsLimit,
  };
}
