/**
 * Native WhatsApp Meta AI client.
 *
 * Meta AI is a first-party native bot, not a phone contact.  Targets are
 * discovered from real WhatsApp events and must be JIDs ending in @bot.
 * There is deliberately no legacy phone-number fallback here.
 */
import { rememberScopedBotPrompt } from "./meta-bot-scope.mjs";
import { inspectMetaResponse, textFromMessage, waitForMetaResponse } from "./meta-response.mjs";

// Kept as exports for callers that imported the old names; there is no default
// target. A target is accepted only after a real @bot JID is discovered/passed.
export const META_AI_JID = null;
export const META_AI_JID_BOT = null;

export function isNativeBotJid(jid) {
  const s = String(jid || "").trim().toLowerCase();
  return Boolean(s && /^[^@]+@bot$/.test(s));
}

/** Meta AI/native bot recognition is domain based, never a phone-number guess. */
export function isMetaAiJid(jid) {
  return isNativeBotJid(jid);
}

/** Compare chat identities without collapsing a bot into a linked-device @lid. */
export function sameChat(a, b) {
  const x = String(a || "").trim().toLowerCase();
  const y = String(b || "").trim().toLowerCase();
  if (!x || !y) return false;
  // Native bot JIDs remain exact: no ordinary phone/LID normalization is
  // allowed to turn another WhatsApp chat into a Meta target.
  return x === y;
}

export function extractReplyText(msg) {
  return textFromMessage(msg);
}

export function inspectReply(msg) {
  return inspectMetaResponse(msg);
}

/**
 * Builds the user prompt while keeping the bot's own conversation memory in the
 * application. The WhatsApp target itself remains one native bot chat.
 */
export function buildMetaPrompt({ system, history, senderName, text, maxTurns = 6, maxLength = 3500 } = {}) {
  const budget=Math.min(12000,Math.max(3500,Number(maxLength)||3500));
  const sys=String(system||'').trim().slice(0,2000),who=String(senderName||'').trim();
  const question=(who&&who!=='user'?`${who}: `:'')+String(text||'').trim();
  const tail=question.slice(-Math.max(500,budget-sys.length-80));
  const turns=Array.isArray(history)?history.slice(-Math.max(2,maxTurns*2)):[];
  const lines=[];let remaining=Math.max(0,budget-sys.length-tail.length-100);
  for(let i=turns.length-1;i>=0;i--){const t=turns[i],body=String(t.content||'').replace(/\s+/g,' ').slice(0,maxTurns>6?800:400);if(!body)continue;const line=(t.role==='assistant'?'أنت':'العميل')+': '+body;if(line.length+1>remaining)break;lines.unshift(line);remaining-=line.length+1;}
  return [sys,lines.length?'— سياق المحادثة السابقة (لا تتجاهله) —\n'+lines.join('\n')+'\n— نهاية السياق —':'',tail].filter(Boolean).join('\n\n');
}

/**
 * Create a serialized client for a single Baileys socket. `jids` must be the
 * actual bot JIDs found in events or explicitly selected by the operator.
 */
const socketQueues = new WeakMap();
function serialized(sock,task){const previous=socketQueues.get(sock)||Promise.resolve();const result=previous.then(task,task);socketQueues.set(sock,result.catch(()=>{}));return result;}

export function createMetaAiClient({
  sock,
  jid = null,
  jids = null,
  userId = "",
  logger,
  timeoutMs = 25000,
  perChatTimeoutMs,
  onHit,
  onSent,
} = {}) {
  if (!sock || typeof sock.sendMessage !== "function") throw Error("لا توجد جلسة واتساب متصلة");
  const targets = (() => {
    const list = [jid, ...(Array.isArray(jids) ? jids : [])]
      .filter(isNativeBotJid)
      .map((x) => String(x).trim());
    const seen = [];
    for (const t of list) if (!seen.some((x) => sameChat(x, t))) seen.push(t);
    return seen;
  })();

  async function askOnce(prompt, target, budget) {
    const text = String(prompt || "").trim();
    if (!text || !isNativeBotJid(target)) return null;
    const response = await waitForMetaResponse({
      sock,
      target,
      timeoutMs: budget,
      logger,
      needMedia: false,
      send: () => sock.sendMessage(target, { text }),
      onSent: (sent) => {
        try { rememberScopedBotPrompt(userId, sock, sent, target); } catch { }
        try { onSent?.(sent, target); } catch { }
      },
    });
    const reply = String(response?.text || "").trim();
    if (reply) {
      try { onHit?.(target, reply, response); } catch { }
      return reply;
    }
    return null;
  }

  return {
    jid: targets[0] || null,
    jids: targets,
    ask(prompt, opts = {}) {
      const run = async () => {
        const requested = opts?.only ? String(opts.only).trim() : "";
        const list = requested
          ? targets.filter((target) => sameChat(target, requested))
          : targets;
        const budget = opts?.perChatTimeoutMs || perChatTimeoutMs || timeoutMs;
        for (const target of list) {
          if (!isNativeBotJid(target)) continue;
          const reply = await askOnce(prompt, target, budget);
          if (reply) return reply;
        }
        return null;
      };
      return serialized(sock,run);
    },
    probe({ text = "مرحبا", perChatTimeoutMs: budget = 6000 } = {}) {
      return serialized(sock,async()=>{for (const target of targets) {
        const reply = await askOnce(text, target, budget).catch(() => null);
        if (reply) return { jid: target, reply };
      }return null;});
    },
  };
}

export function sockReady(sock) {
  const r = sock?.ws?.readyState;
  return r === 1 || (r === undefined && typeof sock?.sendMessage === "function");
}
