import {resolveGroupMemberName} from '../../services/group-member-names.mjs';
// dist/lib/group-profile.mjs — [GROUP-PROFILE v8.59.0] بروفايل المجموعة + خياراتها
// ═══════════════════════════════════════════════════════════════════════════════
// رأس المحادثة كان جمجمة ثابتة: لا صورة للمجموعة ولا أي زر يفتح خياراتها.
// هنا: صورة المجموعة (كـ Buffer من نفس السوكت المستخدم في المحادثة) + بيانات
// المجموعة + خيارات الحماية/الإدارة الحقيقية التي يدعمها واتساب فعلاً.
// كل شيء best-effort: فشل خاصية واحدة لا يُسقط البروفايل كله.
// ═══════════════════════════════════════════════════════════════════════════════
import * as groupGuard from "../../services/group-guard.mjs";
import { getWebGroupDetails, findGroupSocket } from "../handlers/groups-handler.mjs";

const picCache = new Map(); // `${uid}|${jid}|${phone}` → { at, buffer, mimetype }
const PIC_TTL_MS = 10 * 60 * 1000;
const MAX_GUARD_VALUES = 40;
const PUBLIC_GROUP = "https://chat.whatsapp.com/";

function digits(value) {
  return String(value || "").replace(/[^0-9]/g, "");
}

function maskMember(member, sock = null, metadata = null) {
  if (!member) return null;
  const id = String(member.id || member.jid || "");
  const phone = [member.pn, member.phoneNumber, id].find(x => /@(?:s\.whatsapp\.net|c\.us)$/i.test(String(x || "")));
  const number = phone ? digits(String(phone).split("@")[0]) : null;
  const resolved = sock ? resolveGroupMemberName(sock, member, metadata) : (member.name || member.notify || member.pushName || null);
  return {
    id,
    number,
    name: resolved && resolved !== "عضو" ? resolved : null,
    aliases: [member.id,member.jid,member.pn,member.lid,member.phoneNumber].map(x=>String(x || "").toLowerCase().replace(/:\d+(?=@)/, "")).filter(x=>/^\d{1,30}@(s\.whatsapp\.net|lid)$/.test(x)),
    isAdmin: member.admin === "admin" || member.admin === "superadmin" || member.isAdmin === true,
    isSuperAdmin: member.admin === "superadmin",
  };
}

/** صورة المجموعة كـ Buffer (مع كاش قصير في الرام). */
export async function groupPicture(sock, { uid, jid, phoneNumber = null }) {
  const chatJid = String(jid || "").trim();
  if (!chatJid.endsWith("@g.us") || !sock?.profilePictureUrl) return null;
  const key = `${uid}|${chatJid}|${digits(phoneNumber)}`;
  const hit = picCache.get(key);
  if (hit && Date.now() - hit.at < PIC_TTL_MS) return hit;
  let url = null;
  try { url = await sock.profilePictureUrl(chatJid, "image"); } catch { url = null; }
  if (!url) { try { url = await sock.profilePictureUrl(chatJid, "preview"); } catch { url = null; } }
  if (!url) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 4 * 1024 * 1024) return null;
    const out = { at: Date.now(), buffer, mimetype: response.headers.get("content-type") || "image/jpeg" };
    if (picCache.size > 60) picCache.delete(picCache.keys().next().value);
    picCache.set(key, out);
    return out;
  } catch { return null; }
}

/** تفاعل مشرف المجموعة مع الخيارات (بلا إسقاط البروفايل إن فشل أحدها). */
async function applyGroupSettings(sock, jid, { announcement, locked, approvalMode }, validateSocket = null) {
  const results = [];
  const steps = [
    { on: announcement, field: "announcement", value: announcement ? "announcement" : "not_announcement" },
    { on: locked, field: "locked", value: locked ? "locked" : "unlocked" },
    { on: approvalMode, field: "memberAddMode", value: approvalMode ? "admin_add" : "all_member_add" },
  ];
  for (const step of steps) {
    if (typeof step.on !== "boolean") continue;
    if (typeof sock.groupSettingUpdate !== "function") { results.push({ field: step.field, ok: false, error: "غير مدعوم في هذا الإصدار" }); continue; }
    try {
      if(validateSocket)await validateSocket();
      await sock.groupSettingUpdate(jid, step.value);
      results.push({ field: step.field, ok: true, enabled: step.on });
    } catch (error) {
      results.push({ field: step.field, ok: false, error: String(error?.message || error).slice(0, 120) });
    }
  }
  return results;
}

/**
 * بروفايل المجموعة الكامل كما تعرضه الواجهة.
 * @returns {Promise<{jid, name, description, pictureUrl, members, config, guard}>}
 */
export async function groupProfile({ uid, jid, phoneNumber = null, sock = null, guard = null, strictSocket = false }) {
  const chatJid = String(jid || "").trim();
  if (!chatJid.endsWith("@g.us")) throw new Error("معرّف المجموعة غير صالح");
  // [GROUP-PROFILE v8.59.0] قد لا يملك سجل المحادثة سوكتاً بعد إعادة التشغيل،
  // فنبحث عن سوكت الرقم الذي يملك هذه المجموعة قبل أن نستسلم.
  let socket = sock;
  if (!socket && !strictSocket) {
    try { socket = await findGroupSocket(uid, chatJid, phoneNumber); } catch { socket = null; }
  }
  sock = socket;
  const result = {
    jid: chatJid,
    name: null,
    description: "",
    createdAt: null,
    memberCount: 0,
    adminCount: 0,
    isAdmin: false,
    announcement: false,
    locked: false,
    approvalMode: false,
    inviteCode: null,
    inviteLink: null,
    members: [],
    pictureUrl: null,
    hasPicture: false,
    guard: null,
  };

  // ① بيانات المجموعة من نفس مسار لوحة المجموعات (يحمل صلاحياتنا)
  try {
    if(strictSocket)throw Error('strict profile uses only the supplied socket');
    const detail = await getWebGroupDetails(String(uid), chatJid, phoneNumber || undefined);
    result.name = detail.name || null;
    result.description = detail.description || "";
    result.createdAt = detail.createdAt || null;
    result.memberCount = Number(detail.memberCount) || 0;
    result.adminCount = Number(detail.adminCount) || 0;
    result.isAdmin = detail.isAdmin === true;
    result.locked = detail.locked === true;
    result.announcement = detail.locked === true;
    result.members = Array.isArray(detail.members) ? detail.members.slice(0, 1200).map(member=>maskMember(member,sock,null)).filter(Boolean) : [];
  } catch { }

  // ② metadata مباشرة: تُكمل القيم وتكشف approvalMode (announce من locked)
  try {
    const meta = typeof sock?.groupMetadata === "function" ? await sock.groupMetadata(chatJid) : null;
    if (meta) {
      result.name = result.name || meta.subject || null;
      result.description = result.description || String(meta.desc || "");
      const participants = Array.isArray(meta.participants) ? meta.participants : [];
      if(strictSocket) {
        const canon=(value)=>{const x=String(value || '').trim().toLowerCase();const at=x.lastIndexOf('@');if(at<1)return null;const domain=x.slice(at+1),local=x.slice(0,at).replace(/:\d+$/,'');if(!/^\d+$/.test(local))return null;if(domain==='s.whatsapp.net'||domain==='c.us')return 'pn:'+local;if(domain==='lid')return 'lid:'+local;return null;};
        const own=new Set([sock?.user?.id,sock?.user?.jid,sock?.user?.pn,sock?.user?.lid].map(canon).filter(Boolean));
        const me=participants.find(p=>[p?.id,p?.jid,p?.pn,p?.lid].map(canon).some(v=>v && own.has(v)));
        result.isAdmin=me?.admin==='admin' || me?.admin==='superadmin' || me?.isAdmin===true;
      }
      if (!result.memberCount) result.memberCount = Number(meta.size) || participants.length;
      if (!result.adminCount) result.adminCount = participants.filter((p) => p?.admin === "admin" || p?.admin === "superadmin").length;
      if (!result.members.length) result.members = participants.slice(0, 1200).map(member=>maskMember(member,sock,meta)).filter(Boolean);
      result.announcement = meta.announce === true;
      result.locked = meta.restrict === true;
      result.approvalMode = meta.memberAddMode === "admin_add";
      if (Number(meta.creation) > 0) {
        const created = Number(meta.creation);
        result.createdAt = new Date(created < 1e12 ? created * 1000 : created).toISOString();
      }
    }
  } catch { }

  // ③ رابط الدعوة (متاح للمشرفين فقط حسب واتساب)
  try {
    if (result.isAdmin && typeof sock?.groupInviteCode === "function") {
      const code = await sock.groupInviteCode(chatJid);
      if (code) { result.inviteCode = String(code); result.inviteLink = PUBLIC_GROUP + code; }
    }
  } catch { }

  // ④ الحماية (نفس إعدادات قسم المجموعات — لا مصدر ثانٍ للحقيقة)
  try {
    if(strictSocket)throw Error('unscoped guard settings unavailable in strict profile');
    const config = groupGuard.getGroupConfig(String(uid), chatJid);
    const { cards: _drop, ...rest } = config;
    result.guard = {
      ...rest,
      warnings: Number(groupGuard.listWarnings(String(uid), chatJid)?.length || 0),
      kicked: Number(groupGuard.listKicked(String(uid), chatJid)?.length || 0),
      stats: (() => { try { return groupGuard.getGuardStats(String(uid), chatJid) || null; } catch { return null; } })(),
      values: Array.isArray(config?.reactionEmojis) ? config.reactionEmojis.slice(0, MAX_GUARD_VALUES) : [],
    };
  } catch { result.guard = null; }

  if(strictSocket)result.guardIsolationPending=true;
  result.pictureUrl = `/api/wa/chat/group/pic?jid=${encodeURIComponent(chatJid)}&v=${Date.now()}`;
  result.hasPicture = true; // الواجهة تُخفي الصورة عند 404 وتُبقي الأيقونة
  return result;
}

/** تنفيذ فعل على المجموعة (خيارات/طرد/ترقية/نشر/وصف/مغادرة). */
export async function groupAction({ uid, jid, action, sock, payload = {}, validateSocket = null, strictSocket = false }) {
  const chatJid = String(jid || "").trim();
  if (!chatJid.endsWith("@g.us")) throw new Error("معرّف المجموعة غير صالح");
  if (!sock) throw new Error("واتساب غير متصل");
  const name = String(action || "").trim().toLowerCase();

  if (name === "settings") {
    const results = await applyGroupSettings(sock, chatJid, {
      announcement: typeof payload.announcement === "boolean" ? payload.announcement : undefined,
      locked: typeof payload.locked === "boolean" ? payload.locked : undefined,
      approvalMode: typeof payload.approvalMode === "boolean" ? payload.approvalMode : undefined,
    }, validateSocket);
    if (!results.length) throw new Error("لم تُرسل أي خيار للتغيير");
    const failed = results.filter((row) => !row.ok);
    if (failed.length === results.length) throw new Error(failed[0].error || "رفض واتساب التغيير");
    return { ok: true, action: name, results, message: failed.length ? "بعض الخيارات لم تُطبَّق" : "تم تحديث خيارات المجموعة" };
  }

  if (name === "subject") {
    const subject = String(payload.subject || "").trim();
    if (!subject || subject.length > 100) throw new Error("اسم المجموعة من 1 إلى 100 حرف");
    if(validateSocket)await validateSocket();
    await sock.updateSubject(chatJid, subject);
    return { ok: true, action: name, message: "تم تغيير اسم المجموعة" };
  }

  if (name === "description") {
    const description = String(payload.description || "").slice(0, 900);
    if(validateSocket)await validateSocket();
    await sock.updateGroupDescription(chatJid, description);
    return { ok: true, action: name, message: "تم تحديث وصف المجموعة" };
  }

  if (name === "leave") {
    if(validateSocket)await validateSocket();
    await sock.groupLeave(chatJid);
    return { ok: true, action: name, message: "خرجت من المجموعة" };
  }

  if (name === "revoke-invite") {
    if(validateSocket)await validateSocket();
    const code = await sock.groupRevokeInvite(chatJid);
    return { ok: true, action: name, inviteLink: code ? PUBLIC_GROUP + code : null, message: "تم تجديد رابط الدعوة" };
  }

  if (name === "guard") {
    if(strictSocket)throw new Error('إعدادات الحماية لم تُعزل على مستوى الرقم بعد؛ لم يُغيَّر أي إعداد');
    const patch = payload.patch && typeof payload.patch === "object" ? payload.patch : {};
    const allowed = {};
    for (const [key, value] of Object.entries(patch)) allowed[key] = value;
    const config = groupGuard.updateGroupConfig(String(uid), chatJid, allowed);
    const { cards: _drop, ...rest } = config;
    return { ok: true, action: name, guard: rest, message: "تم تحديث الحماية" };
  }

  throw new Error("إجراء غير معروف: " + name);
}

export function _resetGroupProfileForTest() { picCache.clear(); }
