import { observeRelayAck } from './relay-ack.mjs';
// Classic location-thumbnail buttons; also used by the isolated developer probe.
import { validateInteractiveConfig } from './auto-reply-interactive.mjs';

export function buildClassicButtons(rule, { imageMessage = null, locationThumbnail = null, footer = '' } = {}) {
  const ruleId = String(rule?.id ?? '');
  if (!ruleId || ruleId.includes(':')) throw new Error('معرّف الرد غير صالح');
  const config = validateInteractiveConfig(rule.replyType, rule.replyContent);
  if (rule.replyType !== 'button_quick' || config.entries.some(e => e.type !== 'quick')) {
    throw new Error('التجربة تدعم أزرار الرد فقط، وليس الرابط أو النسخ أو الاتصال');
  }
  if (config.entries.length > 3) throw new Error('التجربة تقبل حتى ثلاثة أزرار');
  return { buttonsMessage: {
    ...(locationThumbnail ? { headerType: 6, locationMessage: { degreesLatitude: 0, degreesLongitude: 0, jpegThumbnail: locationThumbnail } } : imageMessage ? { imageMessage, headerType: 4 } : { headerType: 1 }),
    contentText: config.text,
    footerText: String(footer || '').slice(0, 60),
    buttons: config.entries.map((entry, i) => ({
      buttonId: `arbtn:${ruleId}:${i}`,
      buttonText: { displayText: entry.label },
      type: 1,
    })),
  } };
}

export async function sendClassicButtonsExperiment(sock, jid, rule, { image = null, footer = '', quoted = null, baileys = null, bizNode = false, locationThumbnail = null } = {}) {
  if (!sock?.relayMessage) throw new Error('الجلسة لا تدعم إرسال التجربة');
  // Validate before media upload or any network activity.
  buildClassicButtons(rule, { footer });
  const lib = baileys || await import('@whiskeysockets/baileys');
  let imageMessage = null;
  if (image) {
    if (typeof sock.waUploadToServer !== 'function') throw new Error('الجلسة لا تدعم رفع الصورة');
    const media = await lib.prepareWAMessageMedia({ image }, { upload: sock.waUploadToServer.bind(sock), jid });
    imageMessage = media?.imageMessage;
    if (!imageMessage) throw new Error('تعذّر تجهيز صورة التجربة');
  }
  const content = buildClassicButtons(rule, { imageMessage, locationThumbnail, footer });
  const generated = lib.generateWAMessageFromContent(jid, content, { userJid: sock.user?.id, quoted: quoted || undefined });
  if (!generated?.key?.id || !generated.message) throw new Error('تعذّر بناء رسالة التجربة');
  const options = { messageId: generated.key.id };
  if (bizNode) options.additionalNodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }];
  const watch = /@(s\.whatsapp\.net|c\.us|lid)$/i.test(String(jid)) ? observeRelayAck(sock, generated.key.id) : null;
  try { await sock.relayMessage(jid, generated.message, options); }
  catch (error) { watch?.cancel(); throw error; }
  const ack = watch ? await watch.result : {status:'unknown'};
  if (ack.status === 'rejected') throw new Error(`WhatsApp rejected classic buttons${ack.code ? ` (${ack.code})` : ''}`);
  // Server acceptance is not delivery, rendering, or click confirmation.
  return { messageId: generated.key.id, relayCompleted: true, visible: 'unknown', serverStatus: ack.status };
}

/** Uses the location-thumbnail form confirmed in the group probe. */
export async function sendClassicLocationAutoReply(sock, jid, rule, { image = null, footer = '', quoted = null, baileys = null, sharpFactory = null } = {}) {
  // Validate before transforming images or emitting any network traffic.
  buildClassicButtons(rule);
  const sharp = sharpFactory || (await import('sharp')).default;
  const source = image || { create: { width: 640, height: 320, channels: 3, background: '#128c7e' } };
  const locationThumbnail = await sharp(source).rotate().resize(300, 150, { fit: 'cover' }).jpeg({ quality: 80 }).toBuffer();
  return sendClassicButtonsExperiment(sock, jid, rule, { locationThumbnail, footer, quoted, baileys, bizNode: true });
}
