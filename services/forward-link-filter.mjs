// Inspect user-visible content, not WhatsApp's media transport URLs or quoted messages.
const LINK = /(?:https?:\/\/|www\.)[^\s<>]+|(?<![\p{L}\p{N}_@.-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}]{2,63}(?::\d+)?(?:\/[^\s<>]*)?/iu;
const TEXT_KEYS = new Set(['conversation','text','caption','title','description','footerText','contentText','hydratedContentText','hydratedTitleText','hydratedFooterText','displayText','selectedDisplayText','matchedText','canonicalUrl','urlButton','url']);
const MEDIA = new Set(['imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage','ptvMessage']);
export function hasForwardLink(message) {
  const seen = new WeakSet();
  function visit(node, parent = '', depth = 0) {
    if (!node || typeof node !== 'object' || depth > 30 || seen.has(node) || ArrayBuffer.isView(node)) return false;
    seen.add(node);
    for (const [key, value] of Object.entries(node)) {
      if (key === 'contextInfo' || key === 'messageContextInfo' || key === 'quotedMessage') continue;
      if (typeof value === 'string') {
        if ((key === 'buttonParamsJson' || key === 'paramsJson') && value.length <= 65536) {
          try { if (visit(JSON.parse(value), key, depth + 1)) return true; } catch {}
        }
        if (TEXT_KEYS.has(key) && !(key === 'url' && MEDIA.has(parent)) && LINK.test(value)) return true;
      } else if (value && typeof value === 'object' && visit(value, key, depth + 1)) return true;
    }
    return false;
  }
  return visit(message);
}
