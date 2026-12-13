// services/button-template.mjs — [BUTTON-TEMPLATE v8.99.19]
// ═══════════════════════════════════════════════════════════════════════════════
// 🔴 تصحيح جذري لـ v8.99.18.
//
// ⛔ ما كان خطأً: وعدت في v8.99.18 أن bottom_sheet.in_thread_buttons_limit
//    «يتحكم في شكل الأزرار» وأن نمط «زرّان جنب بعض» سيعرض زرّين صغيرين
//    أفقيّين. هذا **غير صحيح**:
//      • in_thread_buttons_limit يخص زر**single_select** في الورقة السفلية
//        فقط — لا الأزرار المستقلة.
//      • أزرار interactiveMessage.nativeFlowMessage تُعرض **عمودية**
//        دائماً في واتساب الحديث (لكل جهاز عرض عمودي كامل العرض).
//    ⇒ الاختبار الفعلي للمستخدم: «اخترت زرّان جنب بعض، جرّبت، جاؤوا فوق
//      لتحت» — هذا هو السلوك الصحيح للمنصة، لا عيب شبكة.
//
// ✅ الشكل المطلوب موجود في رسالة **أخرى**: TemplateMessage.
//    templateMessage.hydratedFourRowTemplate (proto سطر 191920)
//      hydratedButtons[] كل زر هو HydratedTemplateButton (162330):
//        { index, quickReplyButton:{displayText,id} }   ← زر رد
//        { index, urlButton:{displayText,url} }          ← زر رابط
//        { index, callButton:{displayText,phoneNumber} } ← زر اتصال
//    هذه الرسالة القديمة تُعرض بأزرار **صغيرة أفقية جنب بعض** حتى 3 أزرار
//    في الصف — وهذا بالضبط «زرّان جنب بعض».
//
// ⚠️ لماذا relayMessage: generateWAMessageContent لا يعرف مفتاح
//    templateMessage (صفر مطابقة في 247180-247440). proto يعرفه، ونحن
//    نبنيه يدوياً — نفس المسار الذي نجح في الكاروسيل و poll_result.
//
// 📌 ملاحظة أمانة: هذه الرسالة قديمة وتُعرَض أفضل على بعض الأجهزة.
//    نُبقيها خياراً **إضافياً** بجانب الأزرار الحديثة، ونشرح الفرق بوضوح
//    في الواجهة — لا ندّعي أننا «نغيّر شكل» الأزرار الحديثة.
// ═══════════════════════════════════════════════════════════════════════════════

export const TEMPLATE_MAX_BUTTONS = 3;      // hydratedFourRowTemplate = 4 صفوف، 3 أزرار آمنة
const MAX_TEXT = 1024;
const MAX_TITLE = 60;
const MAX_FOOTER = 60;

function txt(value, max, label) {
  const s = String(value ?? '').trim();
  if (s.length > max) throw new Error(`${label} أطول من ${max} حرفاً`);
  return s;
}
function httpUrl(value, label) {
  try {
    const u = new URL(String(value || ''));
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('bad');
    return u.toString();
  } catch { throw new Error(`${label}: رابط غير صالح، استخدم https://`); }
}

/** يحوّل entries الخاصة بردّ الأزرار إلى hydratedButtons */
export function buildHydratedButtons(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('أضف زراً واحداً على الأقل');
  if (entries.length > TEMPLATE_MAX_BUTTONS) {
    throw new Error(`الشكل القديم يقبل ${TEMPLATE_MAX_BUTTONS} أزرار كحد أقصى`);
  }
  return entries.map((entry, i) => {
    const label = txt(entry?.label ?? entry?.title, 20, `عنوان الزر ${i + 1}`);
    if (!label) throw new Error(`الزر ${i + 1}: اكتب عنواناً`);
    const type = String(entry?.type || 'quick').toLowerCase();
    if (type === 'url' || type === 'link' || type === 'رابط') {
      return { index: i, urlButton: { displayText: label, url: httpUrl(entry?.value ?? entry?.url, `الزر ${i + 1}`) } };
    }
    if (type === 'call' || type === 'اتصال') {
      const digits = String(entry?.value ?? entry?.phone ?? '').replace(/\D/gu, '');
      if (digits.length < 7 || digits.length > 15) throw new Error(`الزر ${i + 1}: رقم الاتصال غير صالح`);
      return { index: i, callButton: { displayText: label, phoneNumber: '+' + digits } };
    }
    const id = txt(entry?.value ?? entry?.id ?? label, 256, `قيمة الزر ${i + 1}`) || label;
    return { index: i, quickReplyButton: { displayText: label, id } };
  });
}

/**
 * يبني كائن templateMessage الجاهز لـ relayMessage.
 * @param {object} cfg  {text, title, footer, buttons[], imageKey?}
 */
export function buildTemplateMessage(cfg) {
  const body = txt(cfg?.text, MAX_TEXT, 'نص الرسالة');
  if (!body) throw new Error('اكتب نص الرسالة');
  const buttons = buildHydratedButtons(cfg?.buttons);
  const title = txt(cfg?.title, MAX_TITLE, 'العنوان');
  const footer = txt(cfg?.footer, MAX_FOOTER, 'التذييل');

  return {
    templateMessage: {
      hydratedFourRowTemplate: {
        ...(title ? { hydratedTitleText: title } : {}),
        hydratedContentText: body,
        ...(footer ? { hydratedFooterText: footer } : {}),
        hydratedButtons: buttons,
        templateId: 'ALSMANU_' + Date.now().toString(36).toUpperCase(),
        maskLinkedDevices: false,
      },
    },
  };
}

/** هل هذا النوع يطلب الشكل القديم؟ يُقرأ من replyContent */
export function wantsTemplateLayout(rawContent) {
  try {
    const cfg = JSON.parse(String(rawContent || '{}'));
    return cfg?.buttonStyle === 'template' || cfg?.buttonLayout === 'template';
  } catch { return false; }
}

export function describeTemplate(cfg) {
  const b = buildHydratedButtons(cfg?.buttons);
  return { type: 'template', buttons: b.length, kinds: b.map((x) => Object.keys(x).find((k) => k !== 'index')) };
}
