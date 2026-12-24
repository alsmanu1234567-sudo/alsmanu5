// dist/lib/contacts.mjs — [CHATS v8.58.0] دفتر جهات وأسماء محادثات الويب آب
// ═══════════════════════════════════════════════════════════════════════════════
// قسم «الشات» يعرض كل من راسلك على واتساب. مصدر المحادثات هو سجل الرسائل
// (chat-log) لأنه يسجّل كل رسالة واردة تلقائياً، وهذا الملف يضيف ما لا يعرفه
// السجل: اسم مخصّص يغيّره المالك، وجهات مضافة يدوياً برقم، وإخفاء محادثة.
// كل شيء محفوظ في bot-data (خارج المستودع) وبحدود صريحة.
// ═══════════════════════════════════════════════════════════════════════════════
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const DATA_DIR = process.env.BOT_DATA_DIR || join(process.env.BOT_BASE_DIR || PROJECT_DIR, "bot-data");
const FILE = join(DATA_DIR, "wa-contacts.json");

const MAX_CONTACTS = 800;
const MAX_NAME = 60;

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

const uidKey = (uid) => String(uid || "").trim();

/** أرقام فقط، مع إزالة الأصفار والبادئات غير الرقمية. */
export function normalizePhone(phone) {
  return String(phone || "").replace(/[^\d]/g, "").replace(/^0+/, "");
}

export function jidForPhone(phone, domain = "s.whatsapp.net") {
  const digits = normalizePhone(phone);
  if (!/^\d{7,15}$/.test(digits)) throw new Error("رقم غير صالح — اكتب الرقم مع رمز الدولة بلا + أو مسافات");
  return `${digits}@${domain}`;
}

/** Only an explicit PN JID is a phone number; LID is an opaque identifier. */
export function numberFromJid(jid) {
  const raw=String(jid || '');
  if(!/@(?:s\.whatsapp\.net|c\.us)$/i.test(raw))return null;
  return raw.split('@')[0].split(':')[0].replace(/[^\d]/g, '') || null;
}

export function isDirectJid(jid) {
  return /@s\.whatsapp\.net$/i.test(String(jid || ""));
}

// [CHATS v8.59.1] واتساب صار يخفي أرقام كثير من المرسلين ويرسل معرّفاً
// داخلياً @lid. كان قسم الشات يستبعدها تماماً ⇒ «الناس تراسلني ولا يظهر أحد».
export function isLidJid(jid) {
  return /@lid$/i.test(String(jid || ""));
}

/** أي معرّف محادثة فردية: رقم @s.whatsapp.net أو معرّف @lid. */
export function isChatJid(jid) {
  return isDirectJid(jid) || isLidJid(jid);
}

/** LID must never be presented as a verified telephone number. */
export function displayNumber(jid) {
  return numberFromJid(jid);
}

// Number-scoped contacts are stored separately; existing flat books remain
// untouched and are never implicitly assigned to a number.
const SCOPED_ROOT = '__number_scopes_v1__';
function numberBook(uid, sourceNumberId, create = false) {
  const owner=uidKey(uid);
  if (!owner) throw new Error("معرّف المستخدم غير صالح");
  if (typeof sourceNumberId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sourceNumberId)) throw new Error("معرّف الرقم غير صالح");
  const all=load();
  if (!all[SCOPED_ROOT] || typeof all[SCOPED_ROOT] !== 'object' || Array.isArray(all[SCOPED_ROOT])) {
    if (!create) return {};
    all[SCOPED_ROOT]={};
  }
  const root=all[SCOPED_ROOT];
  if (!root[owner] || typeof root[owner] !== 'object' || Array.isArray(root[owner])) {
    if (!create) return {};
    root[owner]={};
  }
  const idKey='n:'+sourceNumberId;
  if (!root[owner][idKey] || typeof root[owner][idKey] !== 'object' || Array.isArray(root[owner][idKey])) {
    if (!create) return {};
    root[owner][idKey]={};
  }
  return root[owner][idKey];
}
function ensureBook(uid, sourceNumberId = null, create = true) {
  if (sourceNumberId != null) return numberBook(uid,sourceNumberId,create);
  const key=uidKey(uid);
  if (!key) throw new Error("معرّف المستخدم غير صالح");
  const all=load();
  if (!all[key] || typeof all[key] !== "object") {
    if (!create) return {};
    all[key]={};
  }
  return all[key];
}
export function getContact(uid, jid, {sourceNumberId = null} = {}) {
  return ensureBook(uid,sourceNumberId,false)[String(jid || "")] || null;
}
export function listContacts(uid, {sourceNumberId = null} = {}) {
  return Object.entries(ensureBook(uid,sourceNumberId,false)).map(([jid, value]) => ({ jid, ...value }));
}

function bounded(book) {
  const entries = Object.entries(book);
  if (entries.length <= MAX_CONTACTS) return;
  entries.sort((a, b) => Number(a[1]?.updatedAt || 0) - Number(b[1]?.updatedAt || 0));
  for (const [jid] of entries.slice(0, entries.length - MAX_CONTACTS)) delete book[jid];
}

/** يضيف/يحدّث جهة. `manual` تعني أنها أُضيفت بالرقم من القسم. */
export function upsertContact(uid, jid, patch = {}, {sourceNumberId = null} = {}) {
  const cleanJid = String(jid || "").trim();
  if (!cleanJid) throw new Error("معرّف المحادثة مطلوب");
  const book = ensureBook(uid,sourceNumberId);
  const now = Date.now();
  const current = book[cleanJid] || { name: null, number: numberFromJid(cleanJid), manual: false, hidden: false, addedAt: now };
  const next = { ...current, ...patch, updatedAt: now };
  if (patch.name !== undefined) {
    const name = String(patch.name || "").trim().slice(0, MAX_NAME);
    next.name = name || null;
  }
  book[cleanJid] = next;
  bounded(book);
  persist();
  return { jid: cleanJid, ...next };
}

export function setName(uid, jid, name, scope = {}) {
  return upsertContact(uid, jid, { name }, scope);
}

export function addByPhone(uid, phone, name = "", scope = {}) {
  const jid = jidForPhone(phone);
  const contact = upsertContact(uid, jid, { name, manual: true, hidden: false }, scope);
  return contact;
}

export function hideChat(uid, jid, hidden = true, scope = {}) {
  return upsertContact(uid, jid, { hidden: hidden === true }, scope);
}

export function removeContact(uid, jid, {sourceNumberId = null} = {}) {
  const book = ensureBook(uid,sourceNumberId);
  const key = String(jid || "");
  if (!book[key]) return false;
  if (book[key].manual) { delete book[key]; persist(); return true; }
  // محادثة موجودة من واتساب: لا تُحذف لأنها ستظهر مجدداً بأول رسالة — تُخفى.
  book[key] = { ...book[key], hidden: true, updatedAt: Date.now() };
  persist();
  return true;
}

export function _resetContactsForTest() { cache = {}; try { writeFileSync(FILE, "{}", "utf8"); } catch { } }

export const CONTACTS_FILE = FILE;
export const CONTACTS_MAX = MAX_CONTACTS;
