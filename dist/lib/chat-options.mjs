// dist/lib/chat-options.mjs — [CHAT-OPTIONS v8.60.0] ترجمة واردة/صادرة + السبام
// ═══════════════════════════════════════════════════════════════════════════════
// إعدادات لكل محادثة على حدة (فردي أو مجموعة) تُحفظ في bot-data:
//   translateIncoming: { enabled, lang }            ← ترجمة كل رسالة واردة
//   translateOutgoing: { enabled, langs: [..] }     ← ترجمة رسائلي قبل الإرسال
//   spam: { lastCount, lastText }                   ← آخر استخدام لزر السبام
// القراءة آمنة دائماً: أي ملف تالف = إعدادات فارغة، ولا شيء يرمي.
// ═══════════════════════════════════════════════════════════════════════════════
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isLanguage } from "./translate.mjs";

const PROJECT_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const DATA_DIR = process.env.BOT_DATA_DIR || join(process.env.BOT_BASE_DIR || PROJECT_DIR, "bot-data");
const FILE = join(DATA_DIR, "wa-chat-options.json");

export const LIMITS = { spamMin: 1, spamMax: 50, delayMin: 250, delayMax: 5000, langsMax: 4 };
const MAX_CHATS = 600;

let cache = null;

function load() {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(readFileSync(FILE, "utf8"));
    cache = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch { cache = {}; }
  return cache;
}

function persist() {
  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(FILE, JSON.stringify(load(), null, 2), "utf8");
  } catch { }
}

// Keep the authoritative Telegram uid; unverified legacy aliases are not
// mapped to another account or copied to a new owner.
function canonKey(uid) {
  // Account identifiers are authoritative; never infer ownership from a global
  // developer identity. Existing settings remain on disk, without migration.
  return String(uid || "").trim();
}

const key = (uid) => canonKey(uid);
const chatKey = (jid, sourceNumberId = null) => {
  const target=String(jid || '').trim();
  if(sourceNumberId == null)return target;
  if(typeof sourceNumberId !== 'string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sourceNumberId))throw Error('معرّف الرقم غير صالح');
  return `number:${sourceNumberId}|${target}`;
};

function book(uid, create = false) {
  const id = key(uid);
  if (!id) return {};
  const all = load();
  if (!all[id] || typeof all[id] !== "object") {
    if (!create) return {};
    all[id] = {};
  }
  return all[id];
}

/** إعدادات محادثة (كائن فارغ إن لم تُضبط). */
export function getOptions(uid, jid, {sourceNumberId = null} = {}) {
  const chat = book(uid)[chatKey(jid, sourceNumberId)];
  const incoming = chat?.incoming || chat?.translateIncoming || {};
  const outgoing = chat?.outgoing || chat?.translateOutgoing || {};
  return {
    incoming: { enabled: incoming.enabled === true, lang: isLanguage(incoming.lang) ? incoming.lang : null },
    outgoing: {
      enabled: outgoing.enabled === true,
      langs: Array.isArray(outgoing.langs) ? outgoing.langs.filter(isLanguage).slice(0, LIMITS.langsMax) : [],
    },
    spam: { lastCount: Number(chat?.spam?.lastCount) || 0, lastText: String(chat?.spam?.lastText || "").slice(0, 200) },
    updatedAt: Number(chat?.updatedAt) || 0,
  };
}

/** تعديل جزئي آمن (يقبل { incoming:{...}, outgoing:{...}, spam:{...} }). */
export function patchOptions(uid, jid, patch = {}, {sourceNumberId = null} = {}) {
  const id = key(uid);
  const target = chatKey(jid, sourceNumberId);
  if (!id) throw new Error("معرّف المستخدم غير صالح");
  if (!target) throw new Error("معرّف المحادثة مطلوب");
  const chats = book(uid, true);
  const current = getOptions(uid, jid, {sourceNumberId});
  const next = { ...current, updatedAt: Date.now() };

  if (patch.incoming && typeof patch.incoming === "object") {
    const enabled = patch.incoming.enabled === true;
    const lang = String(patch.incoming.lang || "").toLowerCase();
    if (enabled && !isLanguage(lang)) throw new Error("اختر لغة ترجمة صحيحة للرسائل الواردة");
    next.incoming = { enabled, lang: isLanguage(lang) ? lang : current.incoming.lang };
  }
  if (patch.outgoing && typeof patch.outgoing === "object") {
    const enabled = patch.outgoing.enabled === true;
    const list = (Array.isArray(patch.outgoing.langs) ? patch.outgoing.langs : [patch.outgoing.lang])
      .map((value) => String(value || "").toLowerCase())
      .filter(isLanguage)
      .slice(0, LIMITS.langsMax);
    if (enabled && !list.length) throw new Error("اختر لغة واحدة على الأقل لترجمة رسائلك");
    next.outgoing = { enabled, langs: list.length ? list : current.outgoing.langs };
  }
  if (patch.spam && typeof patch.spam === "object") {
    next.spam = {
      lastCount: Math.max(0, Math.min(LIMITS.spamMax, Number(patch.spam.lastCount) || 0)),
      lastText: String(patch.spam.lastText || "").slice(0, 200),
    };
  }

  chats[target] = next;
  // حدّ أعلى لعدد المحادثات المحفوظة
  const entries = Object.entries(chats).filter(([k]) => sourceNumberId == null ? !k.startsWith("number:") : k.startsWith(`number:${sourceNumberId}|`));
  if (entries.length > MAX_CHATS) {
    entries.sort((a, b) => Number(a[1]?.updatedAt || 0) - Number(b[1]?.updatedAt || 0));
    for (const [oldJid] of entries.slice(0, entries.length - MAX_CHATS)) delete chats[oldJid];
  }
  persist();
  return getOptions(uid, jid, {sourceNumberId});
}

/** اللغة التي تُترجم إليها الرسائل الواردة (أو null). */
export function incomingLanguage(uid, jid, scope = {}) {
  const cfg = getOptions(uid, jid, scope).incoming;
  return cfg.enabled && cfg.lang ? cfg.lang : null;
}

/** لغات ترجمة الرسائل الصادرة (مصفوفة فارغة = معطّل). */
export function outgoingLanguages(uid, jid, scope = {}) {
  const cfg = getOptions(uid, jid, scope).outgoing;
  return cfg.enabled && cfg.langs.length ? cfg.langs : [];
}

export function _resetChatOptionsForTest() { cache = {}; try { writeFileSync(FILE, "{}", "utf8"); } catch { } }
export const OPTIONS_FILE = FILE;
