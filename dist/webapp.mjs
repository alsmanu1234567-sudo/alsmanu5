import {publishSelectedStatus} from '../services/status-selected-publish.mjs';
import {groupMembershipEpoch,groupMembershipChanges,reconcileGroupMembership} from '../services/group-membership-events.mjs';
import {createGroupListDelta} from '../services/group-list-delta.mjs';
import {resolveGroupMemberName,bindGroupNameScope,persistGroupNameScope} from '../services/group-member-names.mjs';
import {downloadPreviewVideo} from '../services/chat-preview-video.mjs';
import {gifToWhatsappVideo} from '../services/chat-gif-video.mjs';
import {newAdultSearch,adultSearchPage,adultSearchImage} from '../services/chat-adult-image-search.mjs';
import {newImageSearch,imageSearchPage,imageSearchDownload} from '../services/chat-image-search.mjs';
import {validateGroupMentions} from '../services/chat-mentions.mjs';
import {chatTruecallerLookup} from '../services/chat-truecaller.mjs';
import {chatTimestamp,compareChatMessages} from '../services/chat-message-order.mjs';
import {resolveKnownLidPhones,coalesceEmptyAliases} from '../services/chat-identity.mjs';
import {createChatPresence} from '../services/chat-presence.mjs';
import {createHash} from 'node:crypto';
import {Transform} from 'node:stream';
import {safeArchiveMedia} from '../services/private-chat-archive.mjs';
import {createReplyUploadCache} from '../services/reply-upload-cache.mjs';
import {registerNumberReplyRoutes} from '../services/number-reply-routes.mjs';
import {importNewOwnedSession} from '../services/safe-session-import.mjs';
import {ownedSessionDirectories,selectOwnedSessionDirectory} from '../services/owned-session-directories.mjs';
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as groupGuard from "../services/group-guard.mjs";
import * as aiCard from "../services/ai-card.mjs";
import { createZip } from "../services/zip-lite.mjs";
// ═══════════════════════════════════════════════════════════════════
// webapp.mjs — واجهة ويب داخلية لإدارة التحويلات
// تعمل داخل نفس خادم البوت — لا تحتاج أي شيء خارجي
// كل مستخدم يرى بياناته فقط عبر token خاص به
// ═══════════════════════════════════════════════════════════════════
import { userForToken, resolveUid, webappOpenWithoutToken, ownerUid, webappBaseUrl, pagesPasswordLogin, pagesAccountDetails, pagesAccountSetName, pagesAccountChangePassword } from "./webapp-auth.mjs";
import * as MemberCard from "./lib/member-card.mjs";
import * as AutoJoinRT from "../services/wa-auto-join-runtime.mjs";   // [AUTO-JOIN v8.56.0] محرّك الانضمام + سوكت حيّ
import { createLiveHub, makeSameBucket } from "./lib/chat-live.mjs";
import * as Receipts from "./lib/receipts.mjs";
import * as Contacts from "./lib/contacts.mjs";      // [CHATS v8.58.0] دفتر جهات المحادثات الفردية
import * as ChatOptions from "./lib/chat-options.mjs";       // [CHAT-OPTIONS v8.60.0] ترجمة واردة/صادرة + سبام
import * as Typing from "./lib/typing.mjs";                   // [TYPING v8.63.0] مؤشر الكتابة في الاتجاهين
import * as Translate from "./lib/translate.mjs";             // [TRANSLATE v8.60.0] مزوّد الترجمة
import {enrichMemberIdentities} from '../services/group-member-identities.mjs';
import * as GroupProfile from "./lib/group-profile.mjs";   // [GROUP-PROFILE v8.59.0] بروفايل المجموعة + خياراتها
import * as DmSend from "./lib/dm-send.mjs";        // [CHATS v8.58.0] إرسال مباشر لشخص   // [RECEIPTS v8.57.0] علامات صح حقيقية من واتساب   // [LIVE-HUB v8.55.0] بثّ لا يضيع رسالة
import * as TgSend from "./lib/tg-send.mjs";
import {
  webGetOverview,
  webToggleGroupPin,
  webPreviewChannel,
  webAddChannel,
  webDeleteChannel,
  webCheckChannelMembership,
  webFollowSavedChannel,
  webSearchChannels,
  webPreviewChannelFromSearch,
  webChannelImage,
  webEnsureChannelImages,
  webAddGroupByInvite,   // [v8.98.7] 👥 إضافة مجموعة برابط
  webAddGroupsBulk,      // [v8.98.7] 📥 عدة مجموعات دفعة واحدة
  webAddChannelsBulk,    // [v8.98.7] 📥 عدة قنوات من روابط متعددة
  webExportForwardConfig,
  webImportForwardConfig,
  webRefreshGroups,
  webResolveGroupSocket,
  webSendGroupMessage,
  webForwardStats,
  webCreateRule,
  webUpdateRule,
  webDeleteRule,
  webChatPicture,
} from "./forward.mjs";
import {
  applyWebGroupAction,
  getWebGroupDetails,
  getWebGroupInvite,
  setWebGroupSetting,
  saveWebGroupLinkWarningMessage,
  saveWebGroupWordFilterSettings,
  saveWebGroupMessageSettings,
  saveWebGroupLockSchedule,
  saveWebGroupReminder,
  setWebGroupReminderEnabled,
  deleteWebGroupReminder,
  saveWebGroupAutoPost,
  setWebGroupAutoPostEnabled,
  deleteWebGroupAutoPost,
  previewWebGroupAutoPost,
  publishWebGroupAutoPostNow,
  webGuardTestWelcome,
  webGuardDirectory,
  webGuardMemberAction,
  webGuardReAdd,
  webGuardKick,
  webGuardKickOffenders,
} from "./handlers/groups-handler.mjs";
import {ludoEngine,loadLudoHtml} from "../services/ludo-game.mjs";
import { getSharedState, joinShared, moveShared } from "../services/xo-shared.mjs";
import { getMultiState, moveMulti, acceptMulti } from "../services/xo-multiplayer.mjs";
import { registerGroupWorldWebApp } from "./group-world-web.mjs";
// [GROUP-CHAT v8.39.0] فتح المحادثة: سجل الرسائل + الردّ عليها
import * as chatLog from "./lib/chat-log.mjs";
import * as reactCopyMod from "./react-copy.mjs";
import * as reactCopyStore from "./lib/react-copy-store.mjs";
import * as voRam from "./lib/vo-ram.mjs";
import * as ChatMedia from "./lib/chat-media-scope.mjs";
// [v8.46.0] نستخدم نفس نسخة سجل المحادثة التي يستخدمها البوت (لو مشاركة عبر globalThis)
const CL = () => globalThis.__CHATLOG__ || chatLog;

// ─── مصادقة ────────────────────────────────────────────────────────
function authUid(req) {
  // [WEBAPP-OPEN v8.27.0] التوكن إن وُجد، وإلا حساب المالك ⇒ الويب آب يفتح بلا أي شرط.
  const uid = resolveUid(req);
  return uid || null;
}

function guard(handler) {
  return async (req, res) => {
    const uid = authUid(req);
    if (!uid) return res.status(401).json({ error: "غير مصرح — افتح الرابط من البوت" });
    try {
      const out = await handler(uid, req, res);
      if (out !== undefined) res.json(out);
    } catch (e) {
      const status = Number(e?.status || e?.httpStatus);
      res.status(Number.isInteger(status) && status >= 400 && status <= 599 ? status : 400).json({
        error: e?.message || "خطأ غير متوقع",
        code: e?.code || null,
      });
    }
  };
}

// ─── التسجيل في تطبيق Express ──────────────────────────────────────
export function registerWebApp(app, { privateChatArchive, privatePushNotifications, chatAudioSticker, chatNumberResolver, numberReplyService, scheduleService, replyService, aiService, myMsgsService, siteGenService, messagesService, memberService, statusService, devDiag, sessionBridge, health, replyBackupSend, sendSavedChatReply } = {}) {
  const replyUploadCache=createReplyUploadCache();
  const chatContext=(uid,sourceNumberId,requireConnected=false)=>{
    if(!chatNumberResolver || typeof chatNumberResolver.resolve !== 'function') {
      const e=Error('عزل أرقام الشات غير جاهز؛ لم تُستخدم جلسة أخرى');e.status=503;throw e;
    }
    return chatNumberResolver.resolve(String(uid),sourceNumberId,{requireConnected});
  };
  // Live group memberships are bound to the actual socket, not a phone-shaped JID.
  const groupMemberships=new Map();
  const groupMembershipKey=(uid,numberId)=>JSON.stringify([String(uid),String(numberId)]);
  const rememberGroups=(uid,context,groups)=>{
    if(groupMemberships.size>100)groupMemberships.clear();
    const list=Object.values(groups||{}).map(g=>({id:String(g?.id||''),subject:String(g?.subject||'').slice(0,200)})).filter(g=>g.id.endsWith('@g.us'));
    groupMemberships.set(groupMembershipKey(uid,context.numberId),{socket:context.socket,until:Date.now()+60000,metadataUntil:Date.now()+30000,groups:list,ids:new Set(list.map(g=>g.id)),membershipEpoch:groupMembershipEpoch(uid,context.numberId)});
  };
  const chatGroupSocket=async(uid,jid,sourceNumberId,{requireLive=false}={})=>{
    const context=chatContext(uid,sourceNumberId,true);
    if(groupMembershipChanges(uid,context.numberId)[jid])throw Error('لم تعد ضمن هذه المجموعة وفق آخر حدث عضوية');
    let valid=false;
    if(!requireLive)try{const selected=await webResolveGroupSocket(uid,jid,context.phone);valid=selected.sock===context.socket}catch{}
    if(!valid){
      let membership=groupMemberships.get(groupMembershipKey(uid,context.numberId));
      if((!membership||membership.socket!==context.socket||membership.until<Date.now()||membership.membershipEpoch!==groupMembershipEpoch(uid,context.numberId))&&typeof context.socket.groupFetchAllParticipating==='function'){
        const epoch=groupMembershipEpoch(uid,context.numberId);
        const groups=await context.socket.groupFetchAllParticipating();
        if(!groups||typeof groups!=='object'||groupMembershipEpoch(uid,context.numberId)!==epoch||chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم أو عضوية المجموعة تغيّرت');
        rememberGroups(uid,context,groups);membership=groupMemberships.get(groupMembershipKey(uid,context.numberId));
      }
      valid=!!membership&&membership.socket===context.socket&&membership.until>=Date.now()&&membership.membershipEpoch===groupMembershipEpoch(uid,context.numberId)&&membership.ids.has(jid);
    }
    if(!valid || chatContext(uid,context.numberId,true).socket!==context.socket)
      throw Error('المجموعة غير مؤكدة لهذا الرقم أو أن الاتصال تغيّر');
    return context;
  };
  const singleStreamSafe=(req,uid,sourceNumberId)=>{
    if(req.query?.singleAccount!=='1')return true;
    try{if(chatNumberResolver?.singleAccountVerified?.(uid)!==true)return false;const rows=chatNumberResolver.list(uid).filter(n=>n.connected===true);return rows.length===1&&rows[0].id===sourceNumberId}catch{return false;}
  };
  // Opt-in fence used by the single-account WebAPK. Legacy clients remain
  // explicitly scoped as before; this UI additionally refuses every chat
  // request if another connection is present or cannot be verified.
  app.use((req,res,next)=>{
    if(req.method==='OPTIONS'||req.query?.singleAccount!=='1'||!/^\/api\/wa\/(?:chat|chats)(?:\/|$)/.test(req.path)||req.path==='/api/wa/chat/numbers')return next();
    try{
      const uid=authUid(req);if(!uid)return res.status(401).json({error:'غير مصرح'});
      if(chatNumberResolver?.singleAccountVerified?.(uid)!==true)throw Error('تعذر التحقق من جميع جلسات واتساب');
      const connected=chatNumberResolver.list(uid).filter(n=>n.connected===true);
      if(connected.length!==1)throw Error(connected.length?'يوجد أكثر من رقم واتساب متصل؛ توقف العرض':'لا يوجد رقم واتساب متصل');
      const requested=String(req.query?.sourceNumberId||'');if(requested&&requested!==connected[0].id)throw Error('تغيّر رقم واتساب؛ توقف العرض');
      return next();
    }catch(error){return res.status(409).json({error:error.message,code:'SINGLE_ACCOUNT_BLOCKED'});}
  });
  // JSON body parsing خاص بمسارات الويب آب فقط (لا يؤثر على بقية البوت)
  const parseJson = (req, res, next) => {
    if (req.headers["content-type"]?.includes("application/json") && !req.body) {
      let raw = "";
      req.on("data", (c) => { raw += c; if (raw.length > (req.path === "/api/status/publish-selected" ? 29e6 : 26e6)) req.destroy(); });
      req.on("end", () => {
        try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
        next();
      });
    } else next();
  };

  // Device notifications require an actual bearer token, even if anonymous mode is configured.
  const notificationGuard=fn=>guard(async(uid,req,res)=>{
    const token=String(req?.query?.token||req?.headers?.['x-webapp-token']||(req?.headers?.authorization||'').replace(/^Bearer\s+/i,'')).trim();
    if(!token || String(userForToken(token)||'')!==String(uid)){const e=Error('سجّل الدخول لتفعيل الإشعارات');e.status=401;throw e;}
    if(!privatePushNotifications){const e=Error('خدمة الإشعارات غير جاهزة؛ أعد تشغيل البوت وتحقق من مكتباته');e.status=503;throw e;}
    res.setHeader('Cache-Control','no-store');
    const tokenHash=createHash('sha256').update(token).digest('hex');
    return fn(uid,tokenHash,req,res);
  });
  app.get('/api/settings/notifications/key',notificationGuard(async()=>({publicKey:await privatePushNotifications.publicKey()})));
  app.post('/api/settings/notifications/status',parseJson,notificationGuard((uid,hash,req)=>({enabled:privatePushNotifications.subscribed(uid,hash,req.body?.endpoint)})));
  app.post('/api/settings/notifications/subscribe',parseJson,notificationGuard((uid,hash,req)=>privatePushNotifications.subscribe(uid,hash,req.body?.subscription)));
  app.post('/api/settings/notifications/unsubscribe',parseJson,notificationGuard((uid,_hash,req)=>privatePushNotifications.unsubscribe(uid,req.body?.endpoint)));
  app.post('/api/settings/notifications/test',parseJson,notificationGuard((uid,hash,req)=>privatePushNotifications.sendTest(uid,hash,req.body?.endpoint)));

  // Archive operations never accept the optional anonymous-owner mode.
  const archiveOwner=(uid,req)=>{
    const token=String(req?.query?.token||req?.headers?.['x-webapp-token']||(req?.headers?.authorization||'').replace(/^Bearer\s+/i,'')).trim();
    return Boolean(token && String(userForToken(token)||'')===String(ownerUid()) && String(uid)===String(ownerUid()));
  };
  const archiveGuard=fn=>guard(async(uid,req,res)=>{
    if(!archiveOwner(uid,req)){const e=Error('أرشيف الشات للمالك المصادق عليه فقط');e.status=403;throw e}
    if(!privateChatArchive){const e=Error('أرشيف الشات غير جاهز؛ تحقق من سجل البوت');e.status=503;throw e}
    res.setHeader('Cache-Control','no-store');return fn(uid,req,res);
  });
  app.get('/api/settings/chat-archive',archiveGuard(()=>privateChatArchive.status()));
  app.post('/api/settings/chat-archive/enabled',parseJson,archiveGuard(async(_uid,req)=>{
    if(typeof req.body?.enabled!=='boolean')throw Error('اختر تفعيل الأرشيف أو إيقافه');
    const result=await privateChatArchive.setEnabled(req.body.enabled);
    if(req.body.enabled){
      let contactsSaved=0,contactErrors=0;
      if(typeof privateChatArchive.captureContact==='function')for(const n of chatNumberResolver.list(_uid))for(const c of Contacts.listContacts(_uid,{sourceNumberId:n.id}))try{if(privateChatArchive.captureContact(n.id,canonChatJid(c.jid),c))contactsSaved++}catch{contactErrors++}
      privateChatArchive.runSync().catch(()=>{});
      return {...result,contactsSaved,contactErrors};
    }
    return result;
  }));
  app.post('/api/settings/chat-archive/sync',parseJson,archiveGuard(()=>privateChatArchive.runSync()));
  app.post('/api/settings/chat-archive/clear',parseJson,archiveGuard(async(uid,req)=>{
    const target=req.body?.target;if(!['local','github','both'].includes(target))throw Error('اختر نسخة التنظيف');
    const result={};if(target==='github'||target==='both')result.github=await privateChatArchive.clearRemote();
    if(target==='local'||target==='both'){
      result.local=await privateChatArchive.clearLocal();result.ram=CL().clearDirectMessages(uid);result.mediaCache=ChatMedia.clearDirectMedia(uid);
    }return result;
  }));

  // ─── صفحة تشخيص الرد (للمطور) ───────────────────────────────────
  if (devDiag) {
    app.get("/dev-diag", (req, res) => {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.end(readFileSync(fileURLToPath(new URL("../public/dev-diag.html", import.meta.url))));
    });
    app.get("/api/dev-diag/overview", guard(async (uid) => devDiag.overview(uid)));
    app.post("/api/dev-diag/action", parseJson, guard(async (uid, req) => devDiag.action(uid, req.body?.name, req.body?.payload || {})));
  }

  app.get("/webapp", (req, res) => {
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const navigation = '<a class="btn btn-s btn-sm" style="margin-top:10px;text-decoration:none" href="/group-world" onclick="location.href=\'/group-world\'+location.search;return false">🌍 عالم المجموعات</a>\n  <a class="btn btn-s btn-sm" style="margin-top:10px;text-decoration:none" href="/dev-diag" onclick="location.href=\'/dev-diag\'+location.search;return false">🩺 تشخيص الرد</a>';
    res.end(HTML_PAGE.replace('<div class="hdr">', `<div class="hdr">\n  ${navigation}`));
  });

  app.get("/steam-games/:name", async (req,res) => {res.setHeader("Cache-Control","no-store");res.setHeader("Referrer-Policy","no-referrer");try{const {loadSteamGame}=await import("../services/steam-games.mjs");res.type("html").send(await loadSteamGame(req.params.name));}catch{res.status(404).send("اللعبة غير موجودة");}});
  app.get("/ludo", async (_req, res) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); try {res.end(await loadLudoHtml());} catch {res.status(500).end("تعذر تحميل اللعبة");} });
  // The embedded game may be hosted by WhatsApp at an opaque origin. Game/seat
  // capability tokens, not browser cookies, authorize these isolated endpoints.
  const ludoCors = (req,res,next) => {res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Methods","GET, POST, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Content-Type, X-Ludo-Game, X-Ludo-Seat");res.setHeader("Cache-Control","no-store");if(req.method === "OPTIONS")return res.status(204).end();next();};
  if (typeof app.options === "function") app.options("/api/ludo/:action",ludoCors);
  const ludoGuard = fn => async(req,res) => {res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Cache-Control","no-store");try{res.json(await fn(req.headers["x-ludo-game"],req.headers["x-ludo-seat"],req));}catch(e){res.status(400).json({error:e?.message||"تعذر تنفيذ الحركة"});}};
  app.get("/api/ludo/state",ludoGuard(async(id,seat)=>ludoEngine.state(id,seat)));
  app.post("/api/ludo/join",parseJson,ludoGuard(async(id,seat,req)=>ludoEngine.join(id,seat,req.body?.name)));
  app.post("/api/ludo/start",parseJson,ludoGuard(async(id,seat)=>ludoEngine.start(id,seat)));
  app.post("/api/ludo/roll",parseJson,ludoGuard(async(id,seat)=>ludoEngine.roll(id,seat)));
  app.post("/api/ludo/move",parseJson,ludoGuard(async(id,seat,req)=>ludoEngine.move(id,seat,req.body?.piece)));
  app.post("/api/ludo/chat",parseJson,ludoGuard(async(id,seat,req)=>ludoEngine.chat(id,seat,req.body)));

  app.get("/xo-shared", (_req, res) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); res.end(readFileSync(fileURLToPath(new URL("../public/xo-shared.html", import.meta.url)))); });
  const sharedGuard = fn => async(req,res) => { res.setHeader("Cache-Control","no-store"); try {res.json(await fn(req.headers["x-xo-game"],req.headers["x-xo-seat"],req));}catch(e){res.status(400).json({error:e?.message||"تعذر تنفيذ الحركة"});} };
  app.get("/api/xo-shared/state",sharedGuard(async(id,seat)=>getSharedState(id,seat)));
  app.post("/api/xo-shared/join",parseJson,sharedGuard(async(id,seat)=>joinShared(id,seat)));
  app.post("/api/xo-shared/move",parseJson,sharedGuard(async(id,seat,req)=>moveShared(id,seat,req.body?.position)));

  app.get("/xo-multi", (_req, res) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); res.end(readFileSync(fileURLToPath(new URL("../public/xo-multi.html", import.meta.url)))); });
  const xoGuard = fn => async (req,res) => { res.setHeader("Cache-Control","no-store"); try { res.json(await fn(req.headers["x-xo-token"],req)); } catch (e) {res.status(400).json({error:e?.message||"تعذر تنفيذ الحركة"});} };
  app.get("/api/xo-multi/state", xoGuard(async t => getMultiState(t)));
  app.post("/api/xo-multi/join", parseJson, xoGuard(async t => acceptMulti(t)));
  app.post("/api/xo-multi/move", parseJson, xoGuard(async (t,req) => moveMulti(t,req.body?.position)));

  app.get("/xo-ultra", (_req, res) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(readFileSync(fileURLToPath(new URL("../public/xo-ultra.html", import.meta.url)))); });

  const siteWeb = () => {if(!siteGenService)throw Error('الأداة غير جاهزة');return siteGenService;};
  app.get('/sitegen-web.js',(_req,res)=>{ servePublicJs(res, 'sitegen-web.js'); });
  app.get('/settings-web.js',(_req,res)=>{ servePublicJs(res, 'settings-web.js'); });
  app.get('/fonts.js',(_req,res)=>{servePublicJs(res,'fonts.js');});
  app.get('/sticker-codec/:part/:name',(req,res)=>{const part=String(req.params.part),name=String(req.params.name);const allowed=part==='client'?['index.js','classes.js','const.js','errors.js','utils.js','worker.js']:part==='core'?['ffmpeg-core.js','ffmpeg-core.wasm']:[];if(!allowed.includes(name))return res.status(404).end();try{res.setHeader('Content-Type',name.endsWith('.wasm')?'application/wasm':'text/javascript; charset=utf-8');res.setHeader('Cache-Control','public, max-age=31536000, immutable');res.sendFile(fileURLToPath(new URL('../public/sticker-codec/'+part+'/'+name,import.meta.url)));}catch{res.status(404).end();}});
  app.get('/sticker-codec/convert.js',(_req,res)=>{res.setHeader('Content-Type','text/javascript; charset=utf-8');res.setHeader('Cache-Control','public, max-age=3600');res.sendFile(fileURLToPath(new URL('../public/sticker-codec/convert.js',import.meta.url)));});
  app.get('/sticker-codec/voice.js',(_req,res)=>{res.setHeader('Content-Type','text/javascript; charset=utf-8');res.setHeader('Cache-Control','public, max-age=3600');res.sendFile(fileURLToPath(new URL('../public/sticker-codec/voice.js',import.meta.url)));});

  app.get('/fonts.css',(_req,res)=>{res.setHeader('Content-Type','text/css; charset=utf-8');res.setHeader('Cache-Control','public, max-age=3600');res.end(readFileSync(fileURLToPath(new URL('../public/fonts.css',import.meta.url))));});
  app.get('/fonts/:name',(req,res)=>{const name=String(req.params?.name||'');if(!/^[a-z0-9-]+\.woff2$/.test(name))return res.status(404).end();try{const file=fileURLToPath(new URL('../public/fonts/'+name,import.meta.url));res.setHeader('Content-Type','font/woff2');res.setHeader('Cache-Control','public, max-age=31536000, immutable');res.end(readFileSync(file));}catch{res.status(404).end();}});
  app.get('/service-worker.js',(_req,res)=>{ res.setHeader('Service-Worker-Allowed','/');servePublicJs(res, 'service-worker.js'); });
  app.get('/push-icon.png',(_req,res)=>{res.setHeader('Content-Type','image/png');res.setHeader('Cache-Control','public, max-age=86400');res.end(readFileSync(fileURLToPath(new URL('../public/apple-icon.png',import.meta.url))));});
  app.get('/theme.js',(_req,res)=>{ servePublicJs(res, 'theme.js'); });
  app.get('/theme.css',(_req,res)=>{ res.setHeader('Content-Type','text/css; charset=utf-8'); res.setHeader('Cache-Control','no-store'); res.end(readFileSync(fileURLToPath(new URL('../public/theme.css', import.meta.url)))); });
  app.get('/nav-shell.js',(_req,res)=>{servePublicJs(res,'nav-shell.js');});
  app.get('/nav-shell.css',(_req,res)=>{res.setHeader('Content-Type','text/css; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(readFileSync(fileURLToPath(new URL('../public/nav-shell.css',import.meta.url))));});
  app.get('/chat-design.css',(_req,res)=>{try{res.setHeader('Content-Type','text/css; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(readFileSync(fileURLToPath(new URL('../public/chat-design.css',import.meta.url))))}catch{res.status(404).end()}});
  app.get('/chat-paper.jpg',(_req,res)=>{try{res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','public, max-age=86400');res.end(readFileSync(fileURLToPath(new URL('../public/chat-paper.jpg',import.meta.url))))}catch{res.status(404).end()}});
  app.get('/api/sitegen/overview',guard(async uid=>siteWeb().overview(uid)));
  app.post('/api/sitegen/start',parseJson,guard(async(uid,req)=>siteWeb().start(uid,req.body||{})));
  app.post('/api/sitegen/stop',parseJson,guard(async(uid,req)=>siteWeb().stop(uid,req.body?.code)));

  // [WEBAPP-ASSETS v8.95.3] 🐞 قراءة ملف واجهة بلا حماية تُغلق الطلب بلا استجابة
  // إذا فُقد الملف (وهو ما حدث فعلاً مع status-web.js) ⇒ الصفحة تعلق للأبد.
  // هذا الغلاف يُسجّل الخطأ ويُرجع 404 واضحاً بدل استثناء مفتوح.
  const servePublicJs = (res, name) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const full = fileURLToPath(new URL('../public/' + name, import.meta.url));
      const body = readFileSync(full);
      if (!body || !body.length) throw Error('ملف فارغ');
      res.end(body);
    } catch (e) {
      try { console.error('[WEBAPP-ASSETS] تعذّر تقديم ' + name + ':', e?.message || e); } catch { }
      res.status(404);
      res.end('/* interface asset missing: ' + name + ' */');
    }
  };
  const statusWeb=()=>{if(!statusService)throw Error('قسم الحالات غير جاهز');return statusService;};
  // [STATUS-UI v8.95.3] 🐞 كان الملف نفسه مفقوداً من المستودع ⇒ readFileSync يرمي
  // داخل المعالج ⇒ 404/بلا استجابة ⇒ window.StatusUI غير معرّف ⇒ «جارٍ تحميل الحالات…» للأبد.
  app.get('/status-web.js',(_req,res)=>{ servePublicJs(res, 'status-web.js'); });
  app.get('/api/status/overview',guard(async(uid,req)=>{
    if(chatNumberResolver?.singleAccountVerified?.(uid)!==true)throw Error('تعذر التحقق من جميع جلسات واتساب');
    const rows=chatNumberResolver.list(uid).filter(r=>r.connected===true),source=String(req.query?.sourceNumberId||'');
    if(rows.length!==1||rows[0].id!==source)throw Error('يجب اتصال الرقم المحدد وحده');
    const ctx=chatContext(uid,source,true),phone=String(ctx.phone||'').replace(/^\+/,'');
    const data=statusWeb().overview(uid);
    if(String(data?.active||'').replace(/^\+/,'')!==phone||chatContext(uid,source,true).socket!==ctx.socket)throw Error('رقم الحالات لا يطابق الرقم المتحقق');
    // Legacy contact caches and unbound status records may contain other numbers.
    return {connected:true,active:phone,contacts:[],audience:[],contactsMeta:{total:0},history:(data.history||[]).filter(h=>String(h.account||'')===phone)};
  }));
  // [STATUS-PRIVACY v8.95.4] 🌍 واتساب لا يسمح باختيار أفراد لكل حالة — المتغيّر هو
  // خصوصية الحالة في الحساب. نقرأها ونغيّرها من هنا بدل واجهة «جمهور» وهمية.
  app.get('/api/status/privacy',guard(async()=>{throw Error('لا يمكن تأكيد خصوصية الحالة من هذا القسم؛ تحقق منها في واتساب');}));
  app.post('/api/status/privacy',parseJson,guard(async()=>{throw Error('تعديل جمهور الحالة من هنا متوقف مؤقتاً؛ غيّره من واتساب نفسه');}));
  app.post('/api/status/audience',parseJson,guard(async()=>{throw Error('تعديل جمهور الحالة من هنا متوقف مؤقتاً');}));
  app.post('/api/status/publish',parseJson,guard(async()=>{throw Error('حدّث التطبيق وحدد أرقام المستلمين قبل النشر؛ لم تُرسل الحالة');}));
  // Explicit per-post recipients only; no legacy cached list or automatic fallback.
  app.post('/api/status/publish-selected',parseJson,guard(async(uid,req)=>{
    const source=String(req.body?.sourceNumberId||'');
    const check=()=>{
      if(chatNumberResolver?.singleAccountVerified?.(uid)!==true)throw Error('تعذر التحقق من جميع جلسات واتساب');
      const rows=chatNumberResolver.list(uid).filter(r=>r.connected===true);
      if(rows.length!==1 || rows[0].id!==source)throw Error('يجب اتصال الرقم المحدد وحده؛ لم تُستخدم جلسة أخرى');
      return chatContext(uid,source,true);
    };
    const ctx=check(),phone=String(ctx.phone||'').replace(/^\+/,'');
    const result=await publishSelectedStatus({socket:ctx.socket,phone,input:req.body,verifyIdentity:()=>{const now=check();if(now.socket!==ctx.socket||now.phone!==ctx.phone)throw Error('اتصال الرقم تغيّر؛ لم تُرسل الحالة')}});
    // History failure after a send must not turn an ambiguous success into a retry.
    try{statusService?.noteSelected?.(uid,{phone,type:req.body?.type,text:req.body?.text,caption:req.body?.caption,messageId:result.messageId,recipients:result.requestedRecipients})}catch{}
    return result;
  }));

  const membersWeb=()=>{if(!memberService)throw Error('مركز الأعضاء غير جاهز');return memberService;};
  app.get('/member-manager.js',(_req,res)=>{ servePublicJs(res, 'member-manager.js'); });
  app.get('/api/member-manager/overview',guard(async uid=>membersWeb().overview(uid)));
  app.get('/api/member-manager/groups',guard(async uid=>({groups:await membersWeb().groups(uid)})));
  app.get('/api/member-manager/members',guard(async(uid,req)=>membersWeb().members(uid,req.query?.id,req.query?.q)));
  app.get('/api/member-manager/job',guard(async(uid,req)=>membersWeb().jobDetail(uid,req.query?.id)));
  app.post('/api/member-manager/extract',parseJson,guard(async(uid,req)=>membersWeb().extract(uid,req.body)));
  app.post('/api/member-manager/delete-list',parseJson,guard(async(uid,req)=>membersWeb().removeList(uid,req.body?.id)));
  app.post('/api/member-manager/start',parseJson,guard(async(uid,req)=>membersWeb().createJob(uid,req.body)));
  app.post('/api/member-manager/control',parseJson,guard(async(uid,req)=>membersWeb().control(uid,req.body?.id,req.body?.action)));
  // ═══ [GROUP-GUARD] حماية المجموعات: تحذيرات تصاعدية، كروت، أوامر النقطة ═══
  const guardGroupId = (req) => {
    const id = String(req.body?.groupId || req.query?.groupId || "").trim();
    if (!id.endsWith("@g.us")) throw new Error("اختر مجموعة أولاً");
    return id;
  };
  const publicGuardConfig = (config) => {
    const cards = {};
    for (const [kind, file] of Object.entries(config.cards || {})) {
      try { cards[kind] = Boolean(file) && existsSync(file); } catch { cards[kind] = false; }
    }
    const { cards: _drop, ...rest } = config;
    return { ...rest, cards, cardVersion: Date.now() };
  };
  app.get('/groups-guard-web.js',(_req,res)=>{ servePublicJs(res, 'groups-guard-web.js'); });
  // ═══ [PRESENCE v8.66.0] «متصل دائماً» — إعداد الحساب (ليس المجموعة) ═══
  const presenceSock = (uid) => {
    try {
      const bot = globalThis.bot || null;
      const live = globalThis.__WA_LIVE_SOCK__;
      if (typeof live === "function") {
        const found = live(String(uid), null);
        if (found?.sendPresenceUpdate) return found;
      }
      const st = bot?.sessions?.get?.(String(uid)) || null;
      if (st?.sock?.sendPresenceUpdate) return st.sock;
    } catch { }
    return null;
  };
  app.get('/api/fw/presence', guard(async (uid) => {
    const presenceModule = await import("./lib/always-online.mjs");
    const phoneNumber = String(globalThis.__WA_ACTIVE_NUMBER__?.(String(uid)) || "");
    return { presence: groupGuard.getPresenceConfig(uid), runtime: presenceModule.alwaysOnlineStatus({ uid: String(uid), phoneNumber }), connected: Boolean(presenceSock(uid)) };
  }));
  app.post('/api/fw/presence', parseJson, guard(async (uid, req) => {
    const presenceModule = await import("./lib/always-online.mjs");
    const body = req.body || {};
    const next = groupGuard.setPresenceConfig(uid, {
      alwaysOnline: "alwaysOnline" in body ? Boolean(body.alwaysOnline) : undefined,
      refreshSec: "refreshSec" in body ? body.refreshSec : undefined,
    });
    const phoneNumber = String(globalThis.__WA_ACTIVE_NUMBER__?.(String(uid)) || "");
    presenceModule.applyAlwaysOnline({ uid: String(uid), phoneNumber, sock: presenceSock(String(uid)), enabled: next.alwaysOnline, refreshSec: next.refreshSec });
    return { presence: next, runtime: presenceModule.alwaysOnlineStatus({ uid: String(uid), phoneNumber }), connected: Boolean(presenceSock(uid)) };
  }));
  app.get('/api/fw/groups/guard', guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return { groupId, config: publicGuardConfig(groupGuard.getGroupConfig(uid, groupId)), warnings: groupGuard.listWarnings(uid, groupId), kicked: groupGuard.listKicked(uid, groupId), stats: groupGuard.getGuardStats(uid, groupId), audit: groupGuard.listAudit(uid, groupId, 40), commands: groupGuard.commandsCatalog() };
  }));
  app.get('/api/fw/groups/guard/card', guard(async (uid, req, res) => {
    const groupId = guardGroupId(req);
    const kind = String(req.query?.kind || "warn1");
    const file = groupGuard.getGroupConfig(uid, groupId).cards?.[kind];
    if (!file || !existsSync(file)) throw new Error("لا يوجد كرت بهذا النوع");
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.end(readFileSync(file));
  }));
  app.post('/api/fw/groups/guard', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const patch = req.body?.patch || {};
    const allowed = {};
    for (const key of ["enabled", "linkGuard", "wordGuard", "stickerGuard", "imageGuard", "cardImages", "cardsOff", "deleteMax", "audioGuard", "contactGuard", "buttonGuard", "reactionGuard", "reactionEmojis", "reactionKickSec", "kickOnLimit", "maxWarnings", "stickerWarnEvery", "kickDelaySec", "words", "welcome", "goodbye", "floodGuard", "floodCount", "floodWindowSec", "repeatGuard", "autoReKick", "whitelist", "quiet", "blockedDomains", "allowedDomains", "dailyReport", "dailyReportHour"]) {
      if (key in patch) allowed[key] = patch[key];
    }
    return { groupId, config: publicGuardConfig(groupGuard.updateGroupConfig(uid, groupId, allowed)) };
  }));
  // ═══ [DEPUTY v8.32.0] نواب المشرفين: صلاحيات لكل عضو + حدّ طرد محفوظ ═══
  app.get('/api/fw/groups/deputies', guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const deputy = await import("./lib/deputy-admins.mjs");
    return { groupId, ...deputy.overview(uid, groupId) };
  }));
  app.post('/api/fw/groups/deputies', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const deputy = await import("./lib/deputy-admins.mjs");
    const action = String(req.body?.action || "").trim();
    const jid = String(req.body?.jid || "").trim();
    const target = jid && !jid.includes("@")
      ? (String(req.body?.lid || "").trim() || `${String(jid).replace(/\D/g, "")}@s.whatsapp.net`)
      : jid;
    if (action === "add") {
      if (!target.includes("@")) throw new Error("اختر عضواً أو أدخل رقمه بالدولة");
      const before = deputy.isDeputy(uid, groupId, target);
      deputy.addDeputy(uid, groupId, target, { name: String(req.body?.name || "").slice(0, 80), addedBy: String(uid) });
      if (!before) deputy.setDeputyPerms(uid, groupId, target, req.body?.perms || {});
      return { groupId, ok: true, ...deputy.overview(uid, groupId) };
    }
    if (action === "remove") {
      if (!deputy.removeDeputy(uid, groupId, target)) throw new Error("هذا العضو ليس نائب مشرف");
      return { groupId, ok: true, ...deputy.overview(uid, groupId) };
    }
    if (action === "perms") {
      deputy.setDeputyPerms(uid, groupId, target, req.body?.perms || {});
      return { groupId, ok: true, ...deputy.overview(uid, groupId) };
    }
    if (action === "reset-quota") {
      deputy.resetKickUsage(uid, groupId, target);
      return { groupId, ok: true, ...deputy.overview(uid, groupId) };
    }
    if (action === "settings") {
      deputy.setGroupSettings(uid, groupId, req.body?.settings || {});
      return { groupId, ok: true, ...deputy.overview(uid, groupId) };
    }
    throw new Error("إجراء غير معروف");
  }));
  app.post('/api/fw/groups/guard/card', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return { ok: true, config: publicGuardConfig(groupGuard.saveCardImage(uid, groupId, String(req.body?.kind || ""), req.body?.dataUrl)) };
  }));
  // ═══ [AI-CARD] كرت ردود الذكاء الاصطناعي ═══
  // ═══ [COMMANDS-WINDOW v8.29.0] نافذة أوامر مستقلة (بحث/أقسام/نسخ) ═══
  app.get('/commands-web.js',(_req,res)=>{ servePublicJs(res, 'commands-web.js'); });
  app.get('/api/fw/commands', guard(async (uid) => {
    const hc = await import("./help-center.mjs");
    const isDev = String(uid) === String(process.env.DEVELOPER_ID || process.env.OWNER_ID || "");
    const data = await hc.catalogForWeb(isDev);
    return { ...data, isDev };
  }));
  app.get('/ai-card-web.js',(_req,res)=>{ servePublicJs(res, 'ai-card-web.js'); });
  app.get('/api/ai/card', guard(async () => {
    const config = aiCard.getAiCardConfig();
    return { enabled: config.enabled, custom: config.custom, exists: config.exists, version: config.version };
  }));
  app.get('/api/ai/card/image', guard(async (_uid, _req, res) => {
    const file = aiCard.aiCardFile();
    if (!file || !existsSync(file)) throw new Error("لا يوجد كرت");
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.end(readFileSync(file));
  }));
  app.post('/api/ai/card', parseJson, guard(async (_uid, req) => {
    let config;
    if (req.body?.reset) config = aiCard.resetAiCardImage();
    else if (req.body?.dataUrl) config = aiCard.saveAiCardImage(req.body.dataUrl);
    else if (typeof req.body?.enabled === "boolean") config = aiCard.setAiCardEnabled(req.body.enabled);
    else throw new Error("طلب غير صالح");
    return { enabled: config.enabled, custom: config.custom, exists: config.exists, version: config.version };
  }));

  app.post('/api/fw/groups/guard/readd', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return webGuardReAdd(uid, groupId, String(req.body?.jid || ""), req.body?.phoneNumber || null);
  }));
  app.post('/api/fw/groups/guard/kick', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return webGuardKick(uid, groupId, String(req.body?.jid || ""), req.body?.phoneNumber || null, String(req.body?.reason || ""));
  }));
  app.post('/api/fw/groups/guard/kick-offenders', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return webGuardKickOffenders(uid, groupId, req.body?.phoneNumber || null);
  }));
  app.post('/api/fw/groups/guard/whitelist', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const cfg = groupGuard.getGroupConfig(uid, groupId);
    const jid = String(req.body?.jid || "").trim();
    const action = String(req.body?.action || "add").toLowerCase();
    if (!/(@s\.whatsapp\.net|@lid)$/.test(jid)) throw new Error("معرّف العضو غير صالح");
    const list = Array.isArray(cfg.whitelist) ? cfg.whitelist : [];
    const next = action === "remove" ? list.filter((item) => item !== jid) : [...list, jid];
    return { groupId, config: publicGuardConfig(groupGuard.updateGroupConfig(uid, groupId, { whitelist: next })) };
  }));
  app.post('/api/fw/groups/guard/kicked/remove', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const left = groupGuard.removeKicked(uid, groupId, String(req.body?.jid || ""));
    return { ok: true, kicked: left };
  }));
  app.post('/api/fw/groups/guard/test-welcome', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return webGuardTestWelcome(uid, groupId, req.body?.phoneNumber || null, Array.isArray(req.body?.jids) ? req.body.jids : []);
  }));
  // [MEMBERS-VIEW] أعضاء المجموعة: الاسم + الرقم الكامل + عدد الرسائل (قائمة مطويّة في الواجهة)
  app.get('/api/fw/groups/guard/members', guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return webGuardDirectory(uid, groupId, req.query?.phoneNumber || null, {
      search: req.query?.q || '',
      limit: req.query?.limit || 400,
    });
  }));
  // [MEMBERS-ACTIONS] ترقية/تنزيل مشرف، إزالة عضو، إضافة عضو — من داخل قائمة الأعضاء
  app.post('/api/fw/groups/guard/members/action', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    return webGuardMemberAction(uid, groupId, req.body?.phoneNumber || null, req.body || {});
  }));
  // ═══ [GENERAL] إعدادات عامة تسري على كل البوت + صحة النظام + بحث شامل ═══
  app.get('/api/fw/general', guard(async (uid) => {
    const { getGeneralSettings, describeGeneralSettings, globalReplyCount, GENERAL_PRESET_MINUTES } = await import('../services/general-settings.mjs');
    const settings = getGeneralSettings(uid);
    let healthData = null;
    try { healthData = typeof health === 'function' ? health(uid) : null; } catch (e) { healthData = { error: String(e?.message || e) }; }
    return {
      settings,
      pause: describeGeneralSettings(uid),
      usedToday: globalReplyCount(uid),
      presetMinutes: [...GENERAL_PRESET_MINUTES],
      health: healthData,
      replyStats: (() => { try { const list = reply().list(uid).replies || []; return { total: list.length, active: list.filter(r => r.isActive).length }; } catch { return { total: 0, active: 0 }; } })(),
    };
  }));
  app.post('/api/fw/general', parseJson, guard(async (uid, req) => {
    const { saveGeneralSettings, describeGeneralSettings } = await import('../services/general-settings.mjs');
    const settings = saveGeneralSettings(uid, req.body || {});
    return { ok: true, settings, pause: describeGeneralSettings(uid) };
  }));
  app.post('/api/fw/general/pause', parseJson, guard(async (uid, req) => {
    const { pauseAutoReplies, resumeAutoReplies, describeGeneralSettings } = await import('../services/general-settings.mjs');
    const minutes = Number(req.body?.minutes ?? 0);
    if (minutes > 0) pauseAutoReplies(uid, minutes, req.body?.reason || 'إيقاف مؤقت من اللوحة');
    else resumeAutoReplies(uid);
    return { ok: true, pause: describeGeneralSettings(uid) };
  }));
  // بحث شامل: ردود + حماية مجموعات + قوالب جاهزة + إعدادات عامة
  app.get('/api/fw/search', guard(async (uid, req) => {
    const { searchAll, describeSearchIndex } = await import('../services/general-search.mjs');
    const { listPresets } = await import('../services/wordlist-presets.mjs');
    const { getGeneralSettings } = await import('../services/general-settings.mjs');
    let replies = [];
    try { replies = reply().list(uid).replies || []; } catch { replies = []; }
    let guardData = {};
    try { guardData = groupGuard.exportGuardSettings(uid) || {}; } catch { guardData = {}; }
    const presets = listPresets();
    const general = getGeneralSettings(uid);
    const extra = [
      { kind: 'general', title: 'التذييل الافتراضي', subtitle: general.defaultFooter || '(فارغ)', tags: 'اعدادات عامة footer تذييل' },
      { kind: 'general', title: 'الحد اليومي العام', subtitle: String(general.dailyGlobalLimit || 'بلا حد'), tags: 'اعدادات عامة حد يومي limit' },
      { kind: 'general', title: 'صورة الافتراضية للردود', subtitle: general.defaultImageRef ? 'محددة' : '(بلا صورة)', tags: 'اعدادات عامة صورة image' },
    ];
    const result = searchAll(req.query?.q || '', { replies, guard: guardData, presets, extra });
    return { ...result, index: describeSearchIndex({ replies, guard: guardData, presets }) };
  }));
  // [WORDS-PRESET] قوائم كلمات ممنوعة جاهزة (شديدة جداً) تُحمَّل بضغطة
  app.get('/api/fw/groups/guard/words/presets', guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const { listPresets, describeGuardWords } = await import('../services/wordlist-presets.mjs');
    const config = groupGuard.getGroupConfig(uid, groupId);
    return { groupId, presets: listPresets(), active: config.wordPresets || [], stats: describeGuardWords(config), wordGuard: Boolean(config.wordGuard) };
  }));
  app.post('/api/fw/groups/guard/words/preset', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const { listPresets, describeGuardWords, normalizePresetKeys } = await import('../services/wordlist-presets.mjs');
    const presetId = String(req.body?.presetId || '').trim();
    if (!listPresets().some((preset) => preset.id === presetId)) throw new Error('قائمة الكلمات غير معروفة');
    const enable = req.body?.enable !== false;
    const config = groupGuard.getGroupConfig(uid, groupId);
    const current = normalizePresetKeys(config.wordPresets);
    const next = enable ? [...new Set([...current, presetId])] : current.filter((id) => id !== presetId);
    const patch = { wordPresets: next };
    // تشغيل فلتر الكلمات تلقائياً عند تحميل القائمة حتى تعمل فعلاً
    if (enable && !config.wordGuard) patch.wordGuard = true;
    groupGuard.updateGroupConfig(uid, groupId, patch);
    const updated = groupGuard.getGroupConfig(uid, groupId);
    return { ok: true, active: updated.wordPresets || [], wordGuard: Boolean(updated.wordGuard), stats: describeGuardWords(updated) };
  }));
  app.post('/api/fw/groups/guard/undo', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const result = groupGuard.undoWarning(uid, groupId, String(req.body?.jid || ""));
    return { ok: Boolean(result?.ok), count: Number(result?.count) || 0, warnings: groupGuard.listWarnings(uid, groupId) };
  }));
  app.post('/api/fw/groups/guard/reset', parseJson, guard(async (uid, req) => {
    const groupId = guardGroupId(req);
    const cleared = groupGuard.resetWarnings(uid, groupId, req.body?.memberJid || null);
    return { ok: true, cleared, warnings: groupGuard.listWarnings(uid, groupId) };
  }));

  // ═══ [SESSION-PORT] تصدير واستيراد جلسة واتساب كملف مضغوط ═══
  // [SESSION-PORT] مسار جلسات واتساب: كان يعتمد على process.cwd() فقط، ولو كان مجلد
  // التشغيل مختلفاً عن مجلد البوت تظهر «لا توجد جلسة» رغم وجودها. نجرّب عدة مسارات.
  const sessionRoot = () => {
    const explicit = process.env.WA_SESSIONS_ROOT || process.env.BOT_WA_SESSIONS_DIR;
    if (explicit) return explicit;
    const candidates = [
      join(process.cwd(), "wa-sessions"),
      process.env.BOT_BASE_DIR ? join(process.env.BOT_BASE_DIR, "wa-sessions") : "",
      "/home/container/alsmanu6/wa-sessions",
    ].filter(Boolean);
    for (const dir of candidates) { try { if (existsSync(dir)) return dir; } catch { } }
    return candidates[0] || "wa-sessions";
  };
  const sessionDirsFor = (uid) => ownedSessionDirectories(sessionRoot(),uid);
  app.get('/api/session/list', guard(async (uid) => ({
    sessions: sessionDirsFor(uid).map((key) => ({ key, phone: sessionBridge?.numberForSession?.(uid,key) || (key.includes("_") ? key.split("_").pop() : 'الجلسة القديمة') })),
  })));
  app.post('/api/session/delete', parseJson, guard(async (uid, req) => {
    if (req.body?.confirm !== true) throw Error('أكّد حذف الجلسة المحددة');
    if (typeof sessionBridge?.deleteSession !== 'function') throw Error('حذف الجلسة غير متاح');
    const key=selectOwnedSessionDirectory(sessionDirsFor(uid),req.body?.key);
    return sessionBridge.deleteSession(uid,key);
  }));
  app.get('/api/session/export', guard(async (uid, req, res) => {
    const dirs = sessionDirsFor(uid);
    if (!dirs.length) throw new Error("لا توجد جلسة محفوظة لهذا الحساب بعد");
    const key = selectOwnedSessionDirectory(dirs,req.query?.key);
    const base = join(sessionRoot(), key);
    const files = [];
    const walk = (dir, prefix) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(full, rel);
        else if (entry.isFile()) {
          try {
            if (statSync(full).size > 20 * 1024 * 1024) continue;
            files.push({ name: rel, data: readFileSync(full) });
          } catch { }
        }
      }
    };
    walk(base, "");
    if (!files.some((file) => file.name === "creds.json" || file.name.endsWith("/creds.json"))) {
      throw new Error("الجلسة غير مكتملة (creds.json مفقود) — أعد ربط الرقم أولاً");
    }
    const zip = createZip(files);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="wa-session-${key}.zip"`);
    res.setHeader("Cache-Control", "no-store");
    res.end(zip);
  }));
  // [SESSION-TELEGRAM] إرسال ملف الجلسة إلى محادثة تيليجرام (بدل تنزيل قد يُحجب في المتصفح)
  app.post('/api/session/send-telegram', parseJson, guard(async (uid, req) => {
    if (typeof sessionBridge?.sendExport !== "function") throw new Error("الإرسال إلى تيليجرام غير متاح في هذه النسخة");
    return await sessionBridge.sendExport(uid, req.body?.key || "");
  }));
  // QR uses the same QR session engine as Telegram; guarded by the web owner token.
  app.post('/api/session/qr',parseJson,guard(async uid=>{if (!sessionBridge?.startQr) throw Error('ربط QR غير متاح'); return sessionBridge.startQr(uid);}));
  app.get('/api/session/qr/status',guard(async (uid,req)=>{if (!sessionBridge?.qrStatus) throw Error('حالة QR غير متاحة'); return sessionBridge.qrStatus(uid,req.query?.key || '');}));
  app.post('/api/session/qr/cancel',parseJson,guard(async (uid,req)=>{if (!sessionBridge?.cancelQr) throw Error('إلغاء QR غير متاح'); return sessionBridge.cancelQr(uid,req.body?.sessKey || '');}));

  // [ANDROID-PAIRING] ربط جلسة Android companion مباشرة من قسم الربط،
  // مع إعادة كود WhatsApp إلى الواجهة بدلاً من إلزام المستخدم بفتح تيليجرام.
  app.post('/api/session/pair-android', parseJson, guard(async (uid, req) => {
    if (typeof sessionBridge?.pairAndroid !== "function") throw new Error("ربط Android برقم الهاتف غير متاح في هذه النسخة");
    return await sessionBridge.pairAndroid(uid, req.body?.phone || "");
  }));
  app.get('/api/session/pair-android/status', guard(async (uid, req) => {
    if (typeof sessionBridge?.pairAndroidStatus !== "function") throw new Error("حالة ربط Android غير متاحة في هذه النسخة");
    return await sessionBridge.pairAndroidStatus(uid, req.query?.key || "");
  }));
  app.post('/api/session/pair-android/cancel', parseJson, guard(async (uid, req) => {
    if (typeof sessionBridge?.cancelPairAndroid !== "function") throw new Error("إلغاء ربط Android غير متاح في هذه النسخة");
    return await sessionBridge.cancelPairAndroid(uid, req.body?.sessKey || req.body?.phone || "");
  }));
  app.post('/api/session/import', parseJson, guard(async (uid, req) => {
    const raw = String(req.body?.zipBase64 || "").replace(/^data:[^;]*;base64,/, "");
    if (!raw) throw new Error("لم يتم إرسال ملف الجلسة");
    const zipBuf = Buffer.from(raw, "base64");
    if (!zipBuf.length) throw new Error("الملف فارغ");
    if (zipBuf.length > 24 * 1024 * 1024) throw new Error("حجم الملف يتجاوز 24 ميغابايت");
    const {key,written}=importNewOwnedSession({root:sessionRoot(),uid,zip:zipBuf,requestedPhone:req.body?.phone || ''});
    // reconnect(uid) reconnects every number, not just this imported one.
    // Never start other sessions implicitly as a side-effect of an import.
    return { ok: true, key, written, reconnected:false, warning:'استُوردت الجلسة دون اتصال تلقائي؛ اربط الرقم المطلوب صراحةً' };
  }));

  const messagesWeb = () => {if(!messagesService)throw Error('قسم الرسائل غير جاهز');return messagesService;};
  app.get('/messages-web.js',(_req,res)=>{ servePublicJs(res, 'messages-web.js'); });
  app.get('/api/messages/overview',guard(async uid=>messagesWeb().overview(uid)));
  app.post('/api/messages/settings',parseJson,guard(async(uid,req)=>messagesWeb().save(uid,req.body?.settings)));
  app.post('/api/messages/list',parseJson,guard(async(uid,req)=>messagesWeb().list(uid,req.body?.type,req.body?.items)));
  app.post('/api/messages/broadcast/preview',parseJson,guard(async(uid,req)=>messagesWeb().preview(uid,req.body)));
  app.post('/api/messages/broadcast/send',parseJson,guard(async(uid,req)=>messagesWeb().send(uid,req.body?.id)));

  const myMsgsWeb = () => {if(!myMsgsService)throw Error('قسم رسائلي غير جاهز');return myMsgsService;};
  app.get('/my-msgs-web.js',(_req,res)=>{ servePublicJs(res, 'my-msgs-web.js'); });
  app.get('/api/my-msgs/overview',guard(async(uid,req)=>myMsgsWeb().overview(uid,req.query?.phone)));
  // [RC-PICKER v8.21.2] قائمة مجموعات حقيقية لاختيار المصدر/الهدف من لوحة الويب
  app.get('/api/my-msgs/groups',guard(async(uid,req)=>myMsgsWeb().groups(uid,req.query?.phone)));
  app.post('/api/my-msgs/feature',parseJson,guard(async(uid,req)=>myMsgsWeb().feature(uid,req.body?.phone,req.body?.id,req.body||{})));
  app.post('/api/my-msgs/custom',parseJson,guard(async(uid,req)=>myMsgsWeb().custom(uid,req.body?.phone,req.body||{})));
  app.post('/api/my-msgs/delete',parseJson,guard(async(uid,req)=>myMsgsWeb().remove(uid,req.body?.phone,req.body?.id)));
  app.post('/api/my-msgs/group',parseJson,guard(async(uid,req)=>myMsgsWeb().group(uid,req.body?.phone,req.body?.jid)));
  app.post('/api/my-msgs/react-copy',parseJson,guard(async(uid,req)=>myMsgsWeb().reactCopy(uid,req.body?.phone,req.body||{})));
  // [RC-DIAG v8.22.1] تشخيص: لماذا لا تُنسخ التفاعلات
  app.get('/api/my-msgs/react-copy/diag',guard(async(uid,req)=>myMsgsWeb().reactCopyDiag(uid,req.query?.phone)));
  // ═══ [NUMBER-INFO v8.67.0] معلومات الرقم + حساب تروكولر ═══
  app.get('/number-info-web.js',(_req,res)=>{ servePublicJs(res, 'number-info-web.js'); });
  app.get('/api/my-msgs/number-info',guard(async(uid,req)=>myMsgsWeb().numberInfo(uid,req.query?.phone,{number:req.query?.number,defaultCountry:req.query?.cc})));
  app.get('/api/my-msgs/number-info/text',guard(async(uid,req)=>myMsgsWeb().numberInfoText(uid,req.query?.phone,{number:req.query?.number,defaultCountry:req.query?.cc})));
  app.get('/api/my-msgs/truecaller',guard(async(uid)=>myMsgsWeb().truecallerOverview(uid)));
  app.post('/api/my-msgs/truecaller/start',parseJson,guard(async(uid,req)=>myMsgsWeb().truecallerStart(uid,req.body||{})));
  app.post('/api/my-msgs/truecaller/verify',parseJson,guard(async(uid,req)=>myMsgsWeb().truecallerVerify(uid,req.body||{})));
  app.post('/api/my-msgs/truecaller/token',parseJson,guard(async(uid,req)=>myMsgsWeb().truecallerToken(uid,req.body||{})));
  app.post('/api/my-msgs/truecaller/logout',parseJson,guard(async(uid)=>myMsgsWeb().truecallerLogout(uid)));
  // [TRUECALLER v8.68.0] فحص ذاتي حيّ: DNS + حياة النقاط + قبول clientsecret — بلا إرسال أي رمز
  app.get('/api/my-msgs/truecaller/selftest',guard(async(uid,req)=>myMsgsWeb().truecallerSelfTest(req.query?.probe||'')));
  // [TRUECALLER v8.69.0] تصدير/استعادة الجلسة ككود نصي (TC1-…)
  app.get('/api/my-msgs/truecaller/export',guard(async(uid)=>myMsgsWeb().truecallerExport(uid)));
  app.post('/api/my-msgs/truecaller/import',parseJson,guard(async(uid,req)=>myMsgsWeb().truecallerImport(uid,req.body||{})));
  app.post('/api/my-msgs/pair',parseJson,guard(async(uid,req)=>{if(typeof sessionBridge?.pairAndroid!=='function')throw Error('ربط Android غير متاح في هذه النسخة');return await sessionBridge.pairAndroid(uid,req.body?.phone||'')}));
  app.post('/api/my-msgs/ai-image',parseJson,guard(async(uid,req)=>myMsgsWeb().aiImage(uid,req.body?.phone,req.body||{})));

  const aiWeb = () => { if (!aiService) throw Error("خدمة الذكاء غير جاهزة"); return aiService; };
  app.get('/ai-web.js',(_req,res)=>{ servePublicJs(res, 'ai-web.js'); });
  app.get('/api/ai/overview',guard(async uid=>aiWeb().overview(uid)));
  app.get('/api/ai/models',guard(async (uid,req)=>aiWeb().models(uid,{refresh:req.query?.refresh==='1'})));
  app.get('/api/ai/scan-status',guard(async uid=>aiWeb().scanStatus(uid)));
  app.post('/api/ai/scan',parseJson,guard(async uid=>aiWeb().scan(uid)));
  app.post('/api/ai/key',parseJson,guard(async(uid,req)=>aiWeb().saveKey(uid,req.body?.key)));
  app.post('/api/ai/key/delete',parseJson,guard(async uid=>aiWeb().deleteKey(uid)));
  app.post('/api/ai/model',parseJson,guard(async(uid,req)=>aiWeb().select(uid,req.body?.id)));
  app.post('/api/ai/settings',parseJson,guard(async(uid,req)=>aiWeb().settings(uid,req.body||{})));
  app.post('/api/ai/number',parseJson,guard(async(uid,req)=>aiWeb().saveNumber(uid,req.body?.id,req.body||{})));
  app.post('/api/ai/number/hide',parseJson,guard(async(uid,req)=>aiWeb().hideOfflineNumber(uid,req.body?.id)));
  app.post('/api/ai/test',parseJson,guard(async(uid,req)=>aiWeb().test(uid,req.body?.text,req.body?.sourceNumberId)));
  app.post('/api/ai/memory/clear',parseJson,guard(async uid=>aiWeb().clear(uid)));
  app.post('/api/ai/meta',parseJson,guard(async(uid,req)=>aiWeb().metaAi(uid,!!req.body?.enabled)));
  app.post('/api/ai/meta/test',parseJson,guard(async (uid,req)=>aiWeb().metaAiTest(uid,req.body?.sourceNumberId)));

  const schedule = () => { if (!scheduleService) throw Error('خدمة الجدولة غير جاهزة'); return scheduleService; };
  app.get('/schedule-web.js',(_req,res)=>{ servePublicJs(res, 'schedule-web.js'); });
  app.get('/api/schedule/overview',guard(async uid=>schedule().overview(uid)));
  app.post('/api/schedule/save',parseJson,guard(async(uid,req)=>schedule().save(uid,req.body||{})));
  app.post('/api/schedule/bind-legacy',parseJson,guard(async(uid,req)=>schedule().bindLegacy(uid,req.body?.id,req.body?.numberId)));
  app.post('/api/schedule/pause',parseJson,guard(async(uid,req)=>schedule().pause(uid,req.body?.id)));
  app.post('/api/schedule/delete',parseJson,guard(async(uid,req)=>schedule().remove(uid,req.body?.id)));

  const reply = () => { if (!replyService) throw new Error('خدمة الردود غير جاهزة'); return replyService; };
  app.get('/auto-replies.js',(_req,res)=>{ servePublicJs(res, 'auto-replies.js'); });
  app.get('/auto-replies.css', (_req, res) => { res.setHeader('Content-Type','text/css; charset=utf-8'); res.setHeader('Cache-Control','no-store'); res.end(readFileSync(fileURLToPath(new URL('../public/auto-replies.css', import.meta.url)))); });
  app.get('/api/replies/list', guard(async uid => ({replies:reply().list(uid), numbers:reply().numbers(uid)})));
  app.post('/api/replies/save', parseJson, guard(async (uid, req) => reply().save(uid, req.body || {})));
  app.post('/api/replies/match-preview', parseJson, guard(async (uid, req) => reply().previewMatch(uid, req.body || {})));
  app.post('/api/replies/export-telegram', guard(async (uid, req) => {
    // Never accept a recipient from the browser, nor allow anonymous-owner mode.
    const token=String(req.query?.token||req.headers?.['x-webapp-token']||(req.headers?.authorization||'').replace(/^Bearer\s+/i,'')).trim();
    if(!token||String(userForToken(token)||'')!==String(uid)||!/^\d+$/.test(String(uid))) {const error=Error('افتح رابطك الشخصي المصادق عليه من البوت');error.status=401;throw error;}
    if(typeof replyBackupSend!=='function')throw Error('إرسال النسخة إلى تيليجرام غير جاهز');
    const data=Buffer.from(JSON.stringify(reply().exportJSON(uid),null,2),'utf8');
    if(data.length>20*1024*1024)throw Error('نسخة JSON أكبر من 20 ميغابايت');
    await replyBackupSend(String(uid),data);
    return {ok:true,bytes:data.length};
  }));
  app.post('/api/replies/delete', parseJson, guard(async (uid, req) => reply().delete(uid, req.body?.id)));
  app.post('/api/replies/toggle', parseJson, guard(async (uid, req) => reply().toggle(uid, req.body?.id, req.body?.enabled)));
  app.post('/api/replies/all', parseJson, guard(async (uid, req) => reply().all(uid, req.body?.enabled)));
  app.post('/api/replies/duplicate', parseJson, guard(async (uid, req) => reply().duplicate(uid, req.body?.id)));
  app.post('/api/replies/import', parseJson, guard(async (uid, req) => reply().import(uid, req.body?.replies)));
  const parseReplyUpload = (req,res,next) => {
    if (!req.headers['content-type']?.includes('application/octet-stream') || Buffer.isBuffer(req.body)) return next();
    const chunks=[]; let total=0, tooLarge=false;
    req.on('data', chunk => { total+=chunk.length; if(total>40*1024*1024){tooLarge=true;chunks.length=0;} else if(!tooLarge)chunks.push(chunk); });
    req.on('end',()=>{if(tooLarge)return res.status(413).json({error:'الملف أكبر من 40 ميغابايت'});req.body=Buffer.concat(chunks,total);next();});
    req.on('error',next);
  };
  registerNumberReplyRoutes(app,{guard,parseJson,parseReplyUpload,numberReplyService,numberResolver:chatNumberResolver});
  app.post('/api/replies/upload', parseReplyUpload, parseJson, guard(async (uid, req) => {
    if (Buffer.isBuffer(req.body)) {
      let name='file'; try { name=decodeURIComponent(String(req.headers['x-reply-media-name']||'file')); } catch {}
      const data={name,buffer:req.body,type:String(req.headers['x-reply-media-type']||''),mime:String(req.headers['x-reply-media-mime']||'')};
      return replyUploadCache.run(uid,req.headers['x-reply-upload-id'],data,()=>reply().upload(uid,data));
    }
    return reply().upload(uid,req.body || {});
  }));
  // [REPLY-TEST] اختبار فعلي لرد (بطاقة/أزرار/نص) مع إرجاع الطريقة الناجحة أو الخطأ الحقيقي
  app.post('/api/replies/test', parseJson, guard(async (uid, req) => {
    const id = String(req.body?.id || '');
    const rule = reply().list(uid).find(r => String(r.id) === id);
    if (!rule) throw new Error('الرد غير موجود');
    const { webReplyTest } = await import('./reply-test.mjs');
    return webReplyTest(uid, rule, { groupId: req.body?.groupId || null, phoneNumber: req.body?.phoneNumber || null });
  }));
  // [REPLY-IMAGE] معاينة صورة محفوظة داخل محرر الردود (لا يخرج عن مجلد صاحب الحساب)
  app.get('/api/replies/image', guard(async (uid, req, res) => {
    const { readImageRef } = await import('../services/reply-media.mjs');
    const image = await readImageRef(uid, req.query?.ref || '');
    if (!image) throw new Error('لا توجد صورة بهذا المرجع');
    res.setHeader('Content-Type', image.mimetype);
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.end(image.buffer);
  }));
  // Saved album videos: authenticated, owner-scoped and byte-range streamed.
  const previewStoredMedia = kind => guard(async (uid, req, res) => {
    const {openVideoPreview,openAudioPreview,videoPreviewRange}=await import('../services/reply-media.mjs');
    const video=await (kind==='audio'?openAudioPreview:openVideoPreview)(uid,req.query?.ref||'');
    const range=videoPreviewRange(req.headers.range,video.size);
    if(!range){await video.fd.close();res.status(416);res.setHeader('Content-Range',`bytes */${video.size}`);res.end();return;}
    res.setHeader('Content-Type',video.mimetype);res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','private, max-age=120');res.setHeader('Accept-Ranges','bytes');
    res.setHeader('Content-Length',range.end-range.start+1);
    if(range.partial){res.status(206);res.setHeader('Content-Range',`bytes ${range.start}-${range.end}/${video.size}`);}
    const stream=video.fd.createReadStream({start:range.start,end:range.end,autoClose:true});
    stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
  });
  app.get('/api/replies/video-preview',previewStoredMedia('video'));
  app.get('/api/replies/audio-preview',previewStoredMedia('audio'));
  // ═══ [v8.98.9] 🛡️ حرس البيانات الدائمة — عرض/لقطة/استعادة ═══
  // سبب الحاجة: bot-data وdata/auto-reply-media وdata/channel-images محجوبة عن git
  // ⇒ أي إعادة بناء للمجلد تمسح القنوات والردود وصورها. هذه المسارات تمنح
  // المستخدم إدارةً كاملة للنسخ الاحتياطية من الويب آب بلا سطر أوامر.
  const PG = () => import('../services/persist-guard.mjs');
  app.get('/api/data-guard/status', guard(async () => {
    const m = await PG();
    const latest = m.latestSnapshotOnDisk();
    const fs = await import('node:fs');
    let bytes = 0, at = 0;
    if (latest) { try { const st = fs.statSync(latest); bytes = st.size; at = st.mtimeMs; } catch { } }
    return {
      ok: true,
      protectedDirs: [...m.PROTECTED_DIRS],
      backupsDir: m.backupsDirFor(),
      latest: latest ? { file: String(latest).split('/').pop(), bytes, at } : null,
    };
  }));
  app.post('/api/data-guard/snapshot', parseJson, guard(async () => {
    const m = await PG();
    const snap = m.buildSnapshot({ rootDir: process.cwd() });
    if (!snap.ok) throw new Error(snap.error || 'لا توجد بيانات لحفظها');
    const saved = m.saveSnapshotToDisk(snap.payload, { keep: 5 });
    if (!saved.ok) throw new Error(saved.error || 'تعذّر حفظ اللقطة');
    return { ok: true, files: snap.files, bytes: snap.bytes, dirs: snap.dirs, file: String(saved.file).split('/').pop(), savedAt: snap.at };
  }));
  app.post('/api/data-guard/restore', parseJson, guard(async (uid, req) => {
    const m = await PG();
    const fs = await import('node:fs');
    const want = String(req.body?.file || '').trim();
    const target = want ? String(m.backupsDirFor()).replace(/\/+$/, '') + '/' + want.replace(/[^\w.-]/g, '') : m.latestSnapshotOnDisk();
    if (!target || !fs.existsSync(target)) throw new Error('لا توجد لقطة بهذا الاسم');
    const res = m.restoreSnapshot(fs.readFileSync(target), { rootDir: process.cwd() });
    return { ok: true, ...res, file: String(target).split('/').pop() };
  }));
  // [FACILITATIONS-L3] قوالب جاهزة + عمليات جماعية على الردود
  app.get('/api/replies/templates', guard(async () => reply().templates()));
  app.post('/api/replies/template', parseJson, guard(async (uid, req) => reply().applyTemplate(req.body?.id)));
  app.post('/api/replies/bulk', parseJson, guard(async (uid, req) => reply().bulk(uid, req.body || {})));
  // ═══ [v8.98.9] 🚫 استثناء مجموعات/أشخاص من رد بعينه ═══
  // الميزة لم تكن موجودة في الويب آب إطلاقاً (المحرّك يدعمها عبر blockedChats).
  app.get('/api/replies/exclusions', guard(async (uid, req) => reply().exclusions(uid, req.query?.id)));
  app.post('/api/replies/exclusions', parseJson, guard(async (uid, req) => reply().setExclusions(uid, req.body?.id, req.body?.chats)));
  app.post('/api/replies/exclusions/add', parseJson, guard(async (uid, req) => reply().addExclusion(uid, req.body?.id, req.body?.chat)));
  app.post('/api/replies/exclusions/remove', parseJson, guard(async (uid, req) => reply().removeExclusion(uid, req.body?.id, req.body?.chat)));
  app.get('/api/replies/typing',guard(async uid=>reply().typing(uid)));
  // ══ [SITE-PROJECTS v8.94.0] 📦 مشاريع مواقع على القرص + معاينة + استيراد رابط ══
  const SP = () => import('../services/site-projects.mjs');
  app.get('/api/sites/list', guard(async (uid) => ({ projects: await (await SP()).listProjects(uid) })));
  app.post('/api/sites/create', parseJson, guard(async (uid, req) => (await SP()).createProject(uid, req.body || {})));
  app.post('/api/sites/from-html', parseJson, guard(async (uid, req) => (await SP()).createFromHtml(uid, req.body?.html, { name: req.body?.name, projectId: req.body?.projectId || null })));
  app.post('/api/sites/import', parseJson, guard(async (uid, req) => (await SP()).importFromUrl(uid, req.body?.url, { name: req.body?.name })));
  app.get('/api/sites/files', guard(async (uid, req) => ({ projectId: req.query?.projectId, files: await (await SP()).listProjectFiles(uid, req.query?.projectId) })));
  app.get('/api/sites/file', guard(async (uid, req, res) => {
    const out = await (await SP()).readProjectFile(uid, req.query?.projectId, req.query?.name);
    res.setHeader('Content-Type', out.mime);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // لا تُنفَّذ صفحات المشروع في أصل اللوحة: عرض فقط داخل sandbox
    if (out.text !== null) res.end(out.text); else res.end(out.buffer);
  }));
  app.post('/api/sites/file', parseJson, guard(async (uid, req) => (await SP()).writeProjectFile(uid, req.body?.projectId, req.body?.name, req.body?.content, { base64: req.body?.base64 === true })));
  app.post('/api/sites/file/delete', parseJson, guard(async (uid, req) => (await SP()).deleteProjectFile(uid, req.body?.projectId, req.body?.name)));
  app.post('/api/sites/delete', parseJson, guard(async (uid, req) => (await SP()).deleteProject(uid, req.body?.projectId)));
  app.get('/api/sites/preview', guard(async (uid, req, res) => {
    const doc = await (await SP()).buildProjectDocument(uid, req.query?.projectId);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline' data:; script-src 'unsafe-inline'; font-src data:;");
    res.end(doc);
  }));

  app.post('/api/replies/typing',parseJson,guard(async(uid,req)=>reply().saveTyping(uid,req.body)));
  app.post('/api/replies/delay', parseJson, guard(async (uid, req) => reply().delay(uid, req.body?.id, req.body?.enabled)));

  app.get("/api/fw/overview", guard(async (uid) => webGetOverview(uid)));

  // [FORWARD-V2 v8.81.0] 📊 إحصاءات كل قاعدة + سجل النشاط الحيّ
  app.get("/api/fw/stats", guard(async (uid) => webForwardStats(uid)));

  // [GROUP-PIN v8.21.0] تثبيت/إزالة تثبيت مجموعة من لوحة الويب
  app.post("/api/fw/groups/pin", parseJson, guard(async (uid, req) => webToggleGroupPin(uid, req.body?.groupId)));

  app.post("/api/fw/channel/preview", parseJson, guard(async (uid, req) => {
    return await webPreviewChannel(uid, req.body?.input);
  }));

  app.post("/api/fw/channel/add", parseJson, guard(async (uid, req) => {
    return webAddChannel(uid, req.body || {});
  }));

  // ── [v8.98.7] 👥 إضافة مجموعات برابط الدعوة ───────────────────────────────
  app.post("/api/fw/groups/add-by-invite", parseJson, guard(async (uid, req) => {
    return await webAddGroupByInvite(uid, req.body || {});
  }));

  // 📥 عدة مجموعات دفعة واحدة
  app.post("/api/fw/groups/add-bulk", parseJson, guard(async (uid, req) => {
    return await webAddGroupsBulk(uid, req.body || {});
  }));

  // 📥 عدة قنوات دفعة واحدة (روابط متعددة)
  app.post("/api/fw/channels/add-bulk", parseJson, guard(async (uid, req) => {
    return await webAddChannelsBulk(uid, req.body || {});
  }));

  app.post("/api/fw/channels/check-membership", parseJson, guard(async (uid, req) => webCheckChannelMembership(uid,req.body?.ids,req.body?.phone)));
  app.post("/api/fw/channel/follow-saved", parseJson, guard(async (uid, req) => webFollowSavedChannel(uid,req.body?.id,req.body?.phone)));

  app.post("/api/fw/channel/delete", parseJson, guard(async (uid, req) => {
    return webDeleteChannel(uid, req.body?.id);
  }));

  // [CH-SEARCH v8.95.0] 🔎 بحث قنوات واتساب العامة (whatschan.com) + صورها المحلية
  app.post("/api/fw/channels/search", parseJson, guard(async (uid, req) => {
    // [v8.98.7] 🔴 كان MAX_RESULTS=40 يقتطع نتائج whatschan (الذي يُرجع 48-60).
    //    الآن: page/limit + نتائج إضافية من تصنيفات مطابقة + إشارة hasMore.
    return await webSearchChannels(uid, req.body?.q || req.body?.query || "", {
      page: Number(req.body?.page) || 0,
      limit: Number(req.body?.limit) || 60,
      deep: req.body?.deep !== false,
    });
  }));

  app.post("/api/fw/channels/preview", parseJson, guard(async (uid, req) => {
    return await webPreviewChannelFromSearch(uid, req.body || {});
  }));

  app.get("/api/fw/channel/image/:name", async (req, res) => {
    try {
      const img = await webChannelImage(req.params?.name);
      if (!img) return res.status(404).send("no-image");
      res.setHeader("content-type", img.mime);
      res.setHeader("cache-control", "public, max-age=604800, immutable");
      res.send(img.buffer);
    } catch { res.status(404).send("no-image"); }
  });

  app.post("/api/fw/channels/repair-images", parseJson, guard(async (uid) => {
    return await webEnsureChannelImages(uid);
  }));

  // [FW-BACKUP v8.95.0] 📦 تصدير/استرجاع كل إعدادات التحويل
  app.get("/api/fw/config/export", guard(async (uid) => {
    return webExportForwardConfig(uid);
  }));

  app.post("/api/fw/config/import", parseJson, guard(async (uid, req) => {
    return await webImportForwardConfig(uid, req.body?.data, { phoneNumber: req.body?.phoneNumber || null });
  }));

  app.post("/api/fw/groups/refresh", parseJson, guard(async (uid, req) => {
    return await webRefreshGroups(uid, req.body?.number);
  }));

  app.post("/api/fw/groups/send", parseJson, guard(async (uid, req) => {
    return await webSendGroupMessage(uid, req.body?.id, req.body?.text, req.body?.phoneNumber);
  }));

  app.post("/api/fw/groups/detail", parseJson, guard(async (uid, req) => {
    return await getWebGroupDetails(uid, req.body?.id, req.body?.phoneNumber);
  }));

  app.post("/api/fw/groups/invite", parseJson, guard(async (uid, req) => {
    return await getWebGroupInvite(uid, req.body?.id, req.body?.phoneNumber);
  }));

  app.post("/api/fw/groups/settings", parseJson, guard(async (uid, req) => {
    return await setWebGroupSetting(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.setting,
      req.body?.enabled,
    );
  }));

  app.post("/api/fw/groups/link-warning", parseJson, guard(async (uid, req) => {
    return await saveWebGroupLinkWarningMessage(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.message,
    );
  }));

  app.post("/api/fw/groups/word-filter", parseJson, guard(async (uid, req) => {
    return await saveWebGroupWordFilterSettings(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body || {},
    );
  }));

  app.post("/api/fw/groups/messages", parseJson, guard(async (uid, req) => {
    return await saveWebGroupMessageSettings(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body || {},
    );
  }));

  app.post("/api/fw/groups/lock-schedule", parseJson, guard(async (uid, req) => {
    return await saveWebGroupLockSchedule(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body || {},
    );
  }));

  app.post("/api/fw/groups/reminders/save", parseJson, guard(async (uid, req) => {
    return await saveWebGroupReminder(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      {
        reminderId: req.body?.reminderId,
        message: req.body?.message,
        time: req.body?.time,
        days: req.body?.days,
      },
    );
  }));

  app.post("/api/fw/groups/reminders/toggle", parseJson, guard(async (uid, req) => {
    return await setWebGroupReminderEnabled(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.reminderId,
      req.body?.enabled,
    );
  }));

  app.post("/api/fw/groups/reminders/delete", parseJson, guard(async (uid, req) => {
    return await deleteWebGroupReminder(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.reminderId,
    );
  }));

  app.post("/api/fw/groups/action", parseJson, guard(async (uid, req) => {
    return await applyWebGroupAction(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.action,
      req.body?.value,
    );
  }));

  app.post("/api/fw/groups/autopost/save", parseJson, guard(async (uid, req) => {
    return await saveWebGroupAutoPost(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      {
        id: req.body?.autoPostId,
        topic: req.body?.topic,
        times: req.body?.times,
        excerptLength: req.body?.excerptLength,
        excerptMode: req.body?.excerptMode,
        aiPrompt: req.body?.aiPrompt,
      },
    );
  }));

  app.post("/api/fw/groups/autopost/toggle", parseJson, guard(async (uid, req) => {
    return await setWebGroupAutoPostEnabled(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.autoPostId,
      req.body?.enabled,
    );
  }));

  app.post("/api/fw/groups/autopost/delete", parseJson, guard(async (uid, req) => {
    return await deleteWebGroupAutoPost(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.autoPostId,
    );
  }));

  app.post("/api/fw/groups/autopost/test", parseJson, guard(async (uid, req) => {
    return await previewWebGroupAutoPost(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.autoPostId,
    );
  }));

  app.post("/api/fw/groups/autopost/publish", parseJson, guard(async (uid, req) => {
    return await publishWebGroupAutoPostNow(
      uid,
      req.body?.id,
      req.body?.phoneNumber,
      req.body?.autoPostId,
    );
  }));

  app.post("/api/fw/rule/create", parseJson, guard(async (uid, req) => {
    return webCreateRule(uid, req.body || {});
  }));

  app.post("/api/fw/rule/update", parseJson, guard(async (uid, req) => {
    return webUpdateRule(uid, req.body?.id, req.body?.patch || {});
  }));

  app.post("/api/fw/rule/delete", parseJson, guard(async (uid, req) => {
    return webDeleteRule(uid, req.body?.id);
  }));

  app.get("/api/fw/pic", guard(async (uid, req, res) => {
    const url = await webChatPicture(uid, String(req.query.jid || ""));
    res.json({ url: url || null });
  }));

  // ── [GROUP-CHAT v8.39.0] «فتح المحادثة»: عرض رسائل المجموعة بكل أنواعها + الردّ على أي رسالة ──
  // [HACKER-UI v8.57.0] خلفية الواجهة (لا يوجد express.static في هذا المشروع)
  app.get("/hacker-bg.jpg", (_req, res) => {
    try {
      const buffer = readFileSync(fileURLToPath(new URL("../public/hacker-bg.jpg", import.meta.url)));
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.end(buffer);
    } catch { res.status(404).end(); }
  });
  // [AUTO-JOIN v8.56.0] واجهة قسم الانضمام التلقائي (ملف عام يُقرأ عند الطلب)
  app.get("/auto-join-web.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(readFileSync(fileURLToPath(new URL("../public/auto-join-web.js", import.meta.url))));
  });
  app.get('/whatsapp-send.mp3',(_req,res)=>{res.setHeader('Content-Type','audio/mpeg');res.setHeader('Cache-Control','public, max-age=86400');res.end(readFileSync(fileURLToPath(new URL('../public/whatsapp-send.mp3',import.meta.url))));});
  app.get("/group-chat-web.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(readFileSync(fileURLToPath(new URL("../public/group-chat-web.js", import.meta.url))));
  });
  // [CHATS v8.58.0] واجهة قسم «الشات» (المحادثات الفردية)
  app.get("/chats-web.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(readFileSync(fileURLToPath(new URL("../public/chats-web.js", import.meta.url))));
  });
  // [CHATS v8.58.0] الدردشة الفردية صارت مسموحة بجانب المجموعة
  const isChatJid = (jid) => /@g\.us$/i.test(String(jid || "")) || /@s\.whatsapp\.net$/i.test(String(jid || "")) || /@lid$/i.test(String(jid || ""));
  const chatKind = (jid) => (/@g\.us$/i.test(String(jid || "")) ? "group" : "direct");
  const canonChatJid = (value) => {
    const raw = String(value || "").trim();
    const at = raw.lastIndexOf("@");
    if (at < 1) return raw;
    let left = raw.slice(0, at).replace(/:(?:device|\d+)$/i, "");
    const domain = raw.slice(at + 1).toLowerCase();
    if (domain === "g.us") return `${left}@g.us`;
    if (domain === "c.us" || domain === "s.whatsapp.net") return `${left}@s.whatsapp.net`;
    if (domain === "lid") return `${left}@lid`;
    if (domain === "newsletter") return `${left}@newsletter`;
    return raw;
  };
  // [PROFILE-PIC v8.60.0] رقم مقروء من أي معرّف (يعمل مع @lid)
  const ContactNumberOf = (jid) => Contacts.displayNumber(jid);
  const overviewGroupFor = (uid, jid) => {
    try {
      return (webGetOverview(uid).groups || []).find((group) => canonChatJid(group.id) === jid) || null;
    } catch { return null; }
  };

  // ══════════ [LIVE-HUB v8.55.0] لماذا تأخّرت/ضاعت رسائل الأعضاء؟ ══════════
  // ① SSE وحده كان بلا ذاكرة: أي حدث لا يصل = ضاع نهائياً بلا أن يعرف العميل.
  //    الآن كل حدث يأخذ seq ويُخزَّن في حلقة رام ⇒ العميل يعيد الاتصال بـ«آخر seq»
  //    فيُعاد إليه ما فاته (at-least-once، بلا فجوة).
  // ② المطابقة كانت بمُعرّف المستخدم الخام؛ البوت يكتب بمُعرّف داخلي والويب يقرأ
  //    بمُعرّف تيليجرام ⇒ الأحداث تُسقَط بصمت. الآن المطابقة بمجموعة أسماء
  //    (الخام + المُوحَّد + مُعرّف المالك) فلا تختفي رسالة اختلافُ مُعرّف.
  // ③ SSE قد يُخزَّن خلف وسيط/نفق ⇒ أُضيف long-poll على نفس الحلقة: يعمل خلف
  //    أي وسيط ويُرجع فور وصول الرسالة.
  const _liveOwnerIds = () => {
    const out = [];
    try { if (globalThis.__OWNER_UID__) out.push(globalThis.__OWNER_UID__); } catch { }
    for (const key of ["DEVELOPER_ID", "OWNER_ID", "OWNER_UID"]) {
      try { if (process.env[key]) out.push(process.env[key]); } catch { }
    }
    try { out.push(ownerUid()); } catch { }
    return out.filter(Boolean);
  };
  const _liveCanonUid = (uid) => {
    try { if (typeof globalThis.__UID_CANON__ === "function") return String(globalThis.__UID_CANON__(uid) || uid); } catch { }
    return String(uid || "");
  };
  const sameLiveUid = makeSameBucket(_liveCanonUid, _liveOwnerIds());
  const liveHub = createLiveHub({ max: 1200, ttlMs: 10 * 60 * 1000 });
  const presenceStore=createChatPresence();
  const addStickerSound=(uid,source,jid,message)=>{
    if(!message || message.type!=='sticker')return message;
    try{return {...message,hasStickerSound:Boolean(ChatMedia.getChatMedia(uid,source,jid,String(message.id)+':sound'))};}catch{return message;}
  };
  let _liveAttached = false;
  const liveAttach = () => {
    if (_liveAttached) return;
    _liveAttached = true;
    try {
      const events = CL().chatEvents;
      if (!events || typeof events.on !== "function") { _liveAttached = false; return; }
      events.on("entry", (payload = {}) => {
        try {
          // [CHAT-INTERACT v8.59.0] تحديث رسالة قائمة (تفاعل/حذف-لدي) يجب أن
          // يصل فوراً للواجهة بدل انتظار التحميل الكامل.
          const kind = payload.entry?.updated ? "update" : "message";
          liveHub.push({ kind, uid: String(payload.uid || ""), sourceNumberId:payload.sourceNumberId ?? null, jid: canonChatJid(payload.jid), message: addStickerSound(payload.uid,payload.sourceNumberId,canonChatJid(payload.jid),payload.entry) });
          if (privatePushNotifications) void privatePushNotifications.handleEntry(payload).catch(()=>{});
        } catch { }
      });
      events.on("ack", (payload = {}) => {
        try { liveHub.push({ kind: "ack", uid: String(payload.uid || ""), sourceNumberId:payload.sourceNumberId ?? null, jid: canonChatJid(payload.jid), id: payload.id, ack: payload.ack, ackVersion:payload.ackVersion }); } catch { }
      });
      // [TYPING v8.63.0] «فلان يكتب…» يصل فوراً بدون إعادة تحميل
      events.on('presence',(payload={})=>{
        try{const jid=canonChatJid(payload.jid),participant=canonChatJid(payload.participant);const status=presenceStore.note({...payload,jid,participant});if(status)liveHub.push({kind:'presence',uid:String(payload.uid||''),sourceNumberId:payload.sourceNumberId,jid,presence:status});}catch{}
      });
      events.on("typing", (payload = {}) => {
        try {
          liveHub.push({ kind: "typing", uid: String(payload.uid || ""), sourceNumberId:payload.sourceNumberId ?? null, jid: canonChatJid(payload.jid), typing: payload.typing || [] });
        } catch { }
      });
      // [RECEIPTS v8.57.0] إيصال عضو أو حالة مجمّعة ⇒ حدث لحظي للواجهة
      events.on("receipt", (payload = {}) => {
        try {
          liveHub.push({
            kind: "receipt", uid: String(payload.uid || ""), sourceNumberId:payload.sourceNumberId ?? null, jid: canonChatJid(payload.jid), id: payload.id,
            receipt: { ack: payload.ack, ackVersion:payload.ackVersion, label: payload.label, delivered: payload.delivered, read: payload.read, played: payload.played },
          });
        } catch { }
      });
    } catch { _liveAttached = false; }
  };
  // Always attach at server startup: background notifications must not depend on an open chat page.
  liveAttach();
  const liveMatch = (uid, jid, sourceNumberId) => (event) => {
    if (!event || event.jid!==jid || event.sourceNumberId!==sourceNumberId || !sameLiveUid(event.uid,uid)) return false;
    try { chatContext(uid,sourceNumberId,false);return true; } catch { return false; }
  };
  const liveEncode = (event) => {
    if (event.kind === "ack") return { type: "ack", id: event.id, ack: event.ack, ackVersion:event.ackVersion, seq: event.seq };
    if (event.kind === "receipt") return { type: "receipt", id: event.id, receipt: event.receipt, seq: event.seq };
    if (event.kind === "update") return { type: "update", message: event.message, seq: event.seq };
    if (event.kind === "typing") return { type: "typing", typing: event.typing || [], seq: event.seq };
    if (event.kind === "presence") return {type:'presence',presence:event.presence,seq:event.seq};
    return { type: "message", message: event.message, seq: event.seq };
  };
  // ما فات العميل منذ آخر seq رآه (يعيده SSE عند إعادة الاتصال أو long-poll)
  const liveCatch = (uid, jid, sourceNumberId, afterSeq, limit = 80) => liveHub
    .since(Number(afterSeq) || 0, liveMatch(uid, jid, sourceNumberId))
    .filter((event) => event.kind === "message" || event.kind === "update" || event.kind === "ack" || event.kind === "receipt" || event.kind === "presence")
    .slice(-limit)
    .map(liveEncode);

  // Bounded local-device sync from the in-memory log, scoped to one verified
  // live number. Does not claim messages that expired or were never logged.
  app.get("/api/wa/chat/local-sync",guard(async(uid,req)=>{
    if(chatNumberResolver.singleAccountVerified?.(uid)!==true)throw Error('تعذر التحقق من جميع جلسات واتساب');
    const connected=chatNumberResolver.list(uid).filter(r=>r.connected);if(connected.length!==1)throw Error('يجب اتصال رقم واحد فقط');
    const context=chatContext(uid,req.query?.sourceNumberId,true);if(context.numberId!==connected[0].id)throw Error('تغيّر الرقم المتصل');
    const scope={sourceNumberId:context.numberId},log=CL(),chats=log.listChats(uid,scope).filter(c=>isChatJid(c.jid)&&(req.query?.kind!=='direct'||chatKind(c.jid)==='direct'));
    const offset=Math.max(0,Math.min(10000,Number.parseInt(req.query?.offset,10)||0)),page=chats.slice(offset,offset+4);
    const batches=page.map(c=>({jid:c.jid,messages:log.listMessages(uid,c.jid,log.CHAT_LOG_LIMITS?.perChat||60,scope).map(m=>{
      if(m.viewOnce||m.type==='viewOnce'||m.type==='view-once')return {id:m.id,viewOnce:true};
      if(m.revoked)return {id:m.id,revoked:true};
      const {thumb,raw,...safe}=m;return safe;
    })}));
    if(chatNumberResolver.singleAccountVerified?.(uid)!==true||chatNumberResolver.list(uid).filter(r=>r.connected).length!==1||chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('تغيّر اتصال واتساب أثناء المزامنة');
    return {ok:true,sourceNumberId:context.numberId,batches,nextOffset:offset+page.length<chats.length?offset+page.length:null};
  }));

  const groupListDelta=createGroupListDelta();
  // The conversation list is fetched from the one verified connected socket,
  // never from the shared legacy overview of all numbers.
  app.get("/api/wa/chat/groups-list", guard(async (uid, req) => {
    if(chatNumberResolver.singleAccountVerified?.(uid)!==true)throw Error('تعذر التحقق من جميع جلسات واتساب');
    const connected=chatNumberResolver.list(uid).filter(row=>row.connected);
    if(connected.length!==1)throw Error(connected.length?'يوجد أكثر من رقم متصل':'لا يوجد رقم متصل');
    const context=chatContext(uid,req.query?.sourceNumberId,true);
    if(context.numberId!==connected[0].id)throw Error('تغيّر رقم واتساب');
    if(typeof context.socket.groupFetchAllParticipating!=='function')throw Error('تعذر جلب مجموعات الرقم من واتساب');
    const cached=groupMemberships.get(groupMembershipKey(uid,context.numberId));
    const changeEpoch=groupMembershipEpoch(uid,context.numberId);
    const useCache=req.query?.refresh!=='1'&&cached?.socket===context.socket&&cached.metadataUntil>Date.now()&&cached.membershipEpoch===changeEpoch;
    const groups=useCache?cached.groups:await context.socket.groupFetchAllParticipating();
    if(groupMembershipEpoch(uid,context.numberId)!==changeEpoch)throw Error('تغيّرت عضوية المجموعات أثناء التحميل؛ حاول مجدداً');
    if(chatNumberResolver.singleAccountVerified?.(uid)!==true || chatNumberResolver.list(uid).filter(r=>r.connected).length!==1 || chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('تغيّر اتصال واتساب أثناء التحميل');
    if(!groups || typeof groups!=='object')throw Error('تعذّر التحقق من قائمة المجموعات؛ احتُفظ بالمحفوظ محلياً');
    if(!useCache){reconcileGroupMembership(uid,context.numberId,groups);rememberGroups(uid,context,groups)}
    const membershipChanges=groupMembershipChanges(uid,context.numberId);
    const log=CL(),scope={sourceNumberId:context.numberId},rows=[];
    const canonSelf=x=>String(x||'').toLowerCase().replace(/:\d+(?=@)/,'').replace(/@c\.us$/,'@s.whatsapp.net');
    const selfIds=new Set([context.socket.user?.id,context.socket.user?.lid,context.socket.user?.pn,context.socket.user?.phoneNumber,context.phone.replace(/^\+/,'')+'@s.whatsapp.net'].map(canonSelf).filter(x=>/^\d+@(lid|s\.whatsapp\.net)$/.test(x)));
    for(const group of Object.values(groups||{})){
      const jid=canonChatJid(group?.id);if(!/^[A-Za-z0-9._-]{1,100}@g\.us$/i.test(jid))throw Error('قائمة المجموعات غير مكتملة؛ احتُفظ بالمحفوظ محلياً');
      if(membershipChanges[jid])continue;
      const recent=log.listMessages(uid,jid,log.CHAT_LOG_LIMITS?.perChat||60,scope),last=recent[recent.length-1]||null;
      const observed=recent.filter(m=>m?.id).map(m=>({id:String(m.id),fromMe:!!m.fromMe,silent:!!m.silent,mentioned:!m.fromMe&&(m.mentionedMe||(m.mentions||[]).some(id=>selfIds.has(canonSelf(id)))),replied:!m.fromMe&&Boolean(m.replyToMe)}));
      rows.push({jid,name:String(group.subject||'مجموعة').slice(0,200),lastTs:Number(last?.ts)||0,observed,
        preview:last?.revoked?'حُذفت هذه الرسالة':last?.viewOnce?'رسالة عرض مرة':String(last?.text||last?.type||'').slice(0,250),
        fromMe:!!last?.fromMe});
    }
    rows.sort((a,b)=>b.lastTs-a.lastTs||a.name.localeCompare(b.name,'ar'));
    if(req.query?.delta==='1')return {ok:true,sourceNumberId:context.numberId,membershipChanges,...groupListDelta({uid,sourceNumberId:context.numberId,socket:context.socket,rows,knownVersion:req.query?.version})};
    return {ok:true,sourceNumberId:context.numberId,groups:rows};
  }));

  // Fetch only IDs newly observed by this device, not a chat-history sync.
  app.post('/api/wa/chat/group-new-messages',parseJson,guard(async(uid,req)=>{
    const batches=req.body?.batches;if(!Array.isArray(batches)||batches.length>100)throw Error('طلب الرسائل الجديدة غير صالح');
    const context=chatContext(uid,req.body?.sourceNumberId,true),sourceNumberId=context.numberId;
    if(!singleStreamSafe(req,uid,sourceNumberId))throw Error('تعذر التحقق من الرقم الوحيد');
    let count=0;const out=[],missing=[];
    for(const batch of batches){
      const jid=canonChatJid(batch?.jid),ids=batch?.ids;
      if(!/^[A-Za-z0-9._-]{1,100}@g\.us$/i.test(jid)||!Array.isArray(ids)||ids.length>60||ids.some(id=>typeof id!=='string'||!id||id.length>256))throw Error('معرّفات الرسائل الجديدة غير صالحة');
      count+=ids.length;if(count>200)throw Error('عدد الرسائل الجديدة كبير جداً');
      const verified=await chatGroupSocket(uid,jid,sourceNumberId);if(verified.socket!==context.socket||!singleStreamSafe(req,uid,sourceNumberId))throw Error('تغيّر اتصال واتساب أثناء الحفظ');
      const messages=[];for(const id of new Set(ids)){
        const m=CL().getMessage(uid,jid,id,{sourceNumberId});if(!m){missing.push({jid,id});continue}
        if(m.viewOnce||m.type==='viewOnce'||m.type==='view-once')messages.push({id:m.id,viewOnce:true});
        else if(m.revoked)messages.push({id:m.id,revoked:true});
        else {const {raw,thumb,...safe}=m;messages.push(safe)}
      }
      out.push({jid,messages});
    }
    if(chatContext(uid,sourceNumberId,true).socket!==context.socket||!singleStreamSafe(req,uid,sourceNumberId))throw Error('تغيّر اتصال واتساب أثناء الحفظ');
    return {ok:true,sourceNumberId,batches:out,missing};
  }));

  app.get("/api/wa/chat/messages", guard(async (uid, req) => {
    const context=chatContext(uid,req.query?.sourceNumberId,false);
    liveAttach();
    const snapshotCursor=liveHub.seq;
    const jid=canonChatJid(req.query?.jid);
    if(!isChatJid(jid))throw Error("اختر مجموعة أو محادثة أولاً");
    const sourceNumberId=context.numberId, scope={sourceNumberId};
    const limit=Math.min(150,Math.max(10,Number(req.query?.limit)||80)),since=Number(req.query?.since)||0;
    const info=CL().groupInfo(uid,jid,scope);
    let messages=CL().listMessages(uid,jid,since>0?Math.min(150,Math.max(limit,60)):Math.max(limit,CL().CHAT_LOG_LIMITS?.perChat||60),scope);
    const isDirect=chatKind(jid)==='direct';let archiveWarning='',archiveHasMore=false,archiveHasNewer=false;
    if(!since) {
      const combined=new Map();
      if(privateChatArchive && archiveOwner(uid,req)) {
        const archive=await privateChatArchive.read(sourceNumberId,jid);archiveWarning=archive.warning;
        for(const record of archive.records)if(record?.message?.id){const m=record.message,ts=chatTimestamp(m.ts);let time='';try{if(ts)time=new Date(ts).toLocaleTimeString('ar',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Khartoum'})}catch{}combined.set(String(m.id),{...m,ts,time});}
      }
      // Read live state after GitHub returns: messages arriving during an archive
      // request must not disappear or be replaced by an older snapshot.
      messages=CL().listMessages(uid,jid,Math.max(limit,CL().CHAT_LOG_LIMITS?.perChat||60),scope);
      for(const message of messages){
        const old=combined.get(String(message.id)), merged={...old,...message,ts:chatTimestamp(message.ts)||chatTimestamp(old?.ts)};
        if(old?.transcript&&!message.transcript){merged.transcript=old.transcript;merged.transcriptAt=old.transcriptAt}
        if(old?.messageOrder)merged.messageOrder=old.messageOrder;
        if(old?.timestampSource==='wa'&&message.timestampSource!=='wa'){merged.ts=chatTimestamp(old.ts);merged.timestampSource='wa';merged.time=old.time;}
        combined.set(String(message.id),merged);
      }
      const all=[...combined.values()].sort(compareChatMessages);
      const before=String(req.query?.beforeId||''),around=String(req.query?.aroundId||'');
      if(before&&around)throw Error('اختر موضعاً واحداً للرسائل');if(before.length>256||around.length>256)throw Error('معرّف الرسالة غير صالح');
      let start=0,end=all.length;
      if(around){const anchor=all.findIndex(x=>String(x.id)===around);if(anchor<0)throw Error('تعذر العثور على الرسالة في الأرشيف');start=Math.max(0,anchor-Math.floor(limit/2));end=Math.min(all.length,start+limit);}
      else {end=before?all.findIndex(x=>String(x.id)===before):all.length;if(end<0)throw Error('تعذر تحديد موضع الرسائل القديمة؛ أعد فتح المحادثة');start=Math.max(0,end-limit);}
      messages=all.slice(start,end);archiveHasMore=start>0;archiveHasNewer=end<all.length;
    }
    if(since>0)messages=messages.map(m=>({...m,ts:chatTimestamp(m.ts)})).filter(m=>m.ts>since).sort(compareChatMessages);
    messages=messages.map(m=>addStickerSound(uid,sourceNumberId,jid,m));
    const directNumber=isDirect&&!Contacts.isLidJid(jid)?Contacts.numberFromJid(jid):null;
    const contact=isDirect?Contacts.getContact(uid,jid,scope):null;
    const lastEntry=isDirect?(CL().listMessages(uid,jid,60,scope).reverse().find(m=>!m.fromMe && m.name)||null):null;
    return {kind:chatKind(jid),sourceNumberId,group:{jid,
      name:isDirect?(contact?.name || lastEntry?.name || (directNumber?'+'+directNumber:'جهة اتصال')):(info.name||null),
      customName:contact?.name || null,contactName:isDirect?(lastEntry?.name||null):null,number:directNumber,
      phoneNumber:isDirect?null:context.phone,sourceNumberId,count:info.count,connected:context.connected},
      messages,since,archiveWarning,archiveHasMore,archiveHasNewer,cursor:snapshotCursor,lastTs:messages.reduce((max,m)=>Math.max(max,chatTimestamp(m.ts)),0),
      receipts:Receipts.snapshot(uid,jid,messages.map(m=>m.id),scope)};
  }));
  // Search only the authenticated owner's selected private chat and number.
  // Queries are POST bodies, not written to URLs, search history, or the archive.
  app.post('/api/wa/chat/archive-search',parseJson,archiveGuard(async(uid,req)=>{
    const jid=canonChatJid(req.body?.jid);if(!/^[A-Za-z0-9_.-]{1,100}@(s\.whatsapp\.net|lid)$/.test(jid))throw Error('البحث في الأرشيف متاح للمحادثات الفردية فقط');
    const {numberId:sourceNumberId}=chatContext(uid,req.body?.sourceNumberId,false);
    const normalize=value=>String(value||'').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي');
    const query=normalize(req.body?.query).trim();if(query.length<2||query.length>100)throw Error('اكتب كلمتين أو حرفين على الأقل (حتى 100 حرف)');
    const archive=await privateChatArchive.read(sourceNumberId,jid),map=new Map();
    for(const row of archive.records||[])if(row?.message?.id)map.set(String(row.message.id),row.message);
    for(const m of CL().listMessages(uid,jid,CL().CHAT_LOG_LIMITS?.perChat||60,{sourceNumberId})){const old=map.get(String(m.id));map.set(String(m.id),{...old,...m,transcript:m.transcript||old?.transcript});}
    chatContext(uid,sourceNumberId,false);
    const matches=[...map.values()].filter(m=>!m.revoked&&!m.viewOnce&&!m.silent && [m.text,m.transcript,m.fileName].some(value=>normalize(value).includes(query))).sort(compareChatMessages).reverse();
    return {matches:matches.slice(0,40).map(m=>{const text=[m.text,m.transcript,m.fileName].find(x=>normalize(x).includes(query))||'';const index=normalize(text).indexOf(query),start=Math.max(0,index-100);return {id:String(m.id),ts:chatTimestamp(m.ts),text:(start?'…':'')+String(text).slice(start,start+300),fromMe:Boolean(m.fromMe),type:m.type||'text'};}),total:matches.length,limited:matches.length>40,warning:archive.warning||''};
  }));
  // ══════════ [CHAT-OPTIONS v8.60.0] ترجمة الرسائل + السبام ══════════
  const chatJidOf = (value) => {
    const jid = canonChatJid(value);
    if (!isChatJid(jid)) throw new Error("اختر محادثة أولاً");
    return jid;
  };

  // Only the authenticated owner's validated records are returned. Selection
  // is explicitly local to the chat UI; no global active number is changed.
  app.get("/api/wa/chat/numbers",guard(async uid=>{
    if(!chatNumberResolver || typeof chatNumberResolver.list!=='function')throw Error('عزل أرقام الشات غير جاهز');
    return {numbers:chatNumberResolver.list(uid),autoSelectionSafe:chatNumberResolver.autoSelectionSafe?.(uid)!==false,singleAccountVerified:chatNumberResolver.singleAccountVerified?.(uid)===true};
  }));

  // Account card is explicitly scoped to the authenticated owner's chosen number.
  app.get('/api/wa/chat/account',guard(async (uid,req)=>{
    const context=chatContext(uid,req.query?.sourceNumberId,false);
    const user=context.socket?.user || {};
    const name=String(user.name || user.notify || user.verifiedName || '').trim().slice(0,150);
    return {sourceNumberId:context.numberId,number:context.phone,connected:context.connected,name:name||null};
  }));

  // اللغات المتاحة للواجهة (مصدر واحد)
  app.get("/api/wa/chat/languages", guard(async () => ({ ok: true, languages: Translate.LANGUAGES })));

  // إعدادات المحادثة: ترجمة واردة، ترجمة صادرة (عدة لغات)، آخر سبام
  app.get("/api/wa/chat/options", guard(async (uid, req) => {
    const jid = chatJidOf(req.query?.jid);
    const {numberId:sourceNumberId}=chatContext(uid,req.query?.sourceNumberId,false);
    return { ok: true, jid, sourceNumberId, options: ChatOptions.getOptions(uid, jid, {sourceNumberId}), languages: Translate.LANGUAGES };
  }));

  app.post("/api/wa/chat/options", parseJson, guard(async (uid, req) => {
    const jid = chatJidOf(req.body?.jid);
    const patch = {};
    if (req.body?.incoming) patch.incoming = req.body.incoming;
    if (req.body?.outgoing) patch.outgoing = req.body.outgoing;
    const {numberId:sourceNumberId}=chatContext(uid,req.body?.sourceNumberId,false);
    const options = ChatOptions.patchOptions(uid, jid, patch, {sourceNumberId});
    return { ok: true, jid, sourceNumberId, options };
  }));

  // ترجمة فورية لنص أو لرسالة موجودة (للتجربة قبل تفعيل التلقائي)
  app.post("/api/wa/chat/translate", parseJson, guard(async (uid, req) => {
    const lang = String(req.body?.lang || "").trim().toLowerCase();
    if (!Translate.isLanguage(lang)) throw new Error("اختر لغة صحيحة");
    const jid = req.body?.jid ? chatJidOf(req.body.jid) : null;
    const {numberId:sourceNumberId}=chatContext(uid,req.body?.sourceNumberId,false);
    let source = String(req.body?.text || "").trim();
    let messageId = null;
    if (!source && jid && req.body?.id) {
      const entry = CL().getMessage(uid, jid, String(req.body.id), {sourceNumberId});
      if (!entry) throw new Error("الرسالة غير موجودة في السجل");
      source = String(entry.text || "");
      messageId = String(req.body.id);
    }
    if (!source) throw new Error("لا يوجد نص لترجمته");
    const out = await Translate.translateText(source, lang);
    if (messageId && out.ok && out.translated) {
      try { CL().setTranslated?.(uid, jid, messageId, { text: out.text, lang, detected: out.detected, source, sourceNumberId }); } catch { }
    }
    return { ok: out.ok, jid, lang, text: out.text, translated: out.translated, detected: out.detected, error: out.error || null };
  }));

  // السبام: نفس الرسالة عدداً محدوداً (يخدم الفردي والمجموعة)
  app.post("/api/wa/chat/spam", parseJson, guard(async (uid, req) => {
    const jid = chatJidOf(req.body?.jid);
    const text = String(req.body?.text || "").trim();
    const count = Number(req.body?.count) || 0;
    const delayMs = Number(req.body?.delayMs) || 800;
    if (!text) throw new Error("اكتب الرسالة التي تريد تكرارها");
    if (count < ChatOptions.LIMITS.spamMin || count > ChatOptions.LIMITS.spamMax) {
      throw new Error(`العدد من ${ChatOptions.LIMITS.spamMin} إلى ${ChatOptions.LIMITS.spamMax} رسالة`);
    }
    const context=chatContext(uid,req.body?.sourceNumberId,true),sourceNumberId=context.numberId;
    const resolveSocket=async()=>{
      const current=chatContext(uid,sourceNumberId,true);
      if(chatKind(jid)==='group') {
        const selected=await chatGroupSocket(uid,jid,sourceNumberId);
        if(selected.socket!==current.socket || chatContext(uid,sourceNumberId,true).socket!==current.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
      }
      return current.socket;
    };
    if(await resolveSocket()!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    const out=await DmSend.sendSpam({uid,jid,text,count,delayMs,sock:context.socket,sourceNumberId,resolveSocket});
    try { ChatOptions.patchOptions(uid,jid,{spam:{lastCount:out.sent,lastText:text}},{sourceNumberId}); } catch {}
    return { ok: out.ok, jid, sent: out.sent, requested: out.requested, delayMs: out.delayMs, errors: out.errors, translations: out.translations };
  }));

  // ══════════ [PROFILE-PIC v8.60.0] تنزيل/إرسال صورة البروفايل ══════════
  // كان هذا متاحاً في إعدادات الشخص فقط (قسم الشات)، وبروفايل المجموعة لم
  // يكن له زر تنزيل. الآن مسار واحد يخدم الفردي والمجموعة.
  app.get("/api/wa/chat/profile/pic", async (req,res) => {
    try {
      const uid=resolveUid(req);if(!uid){res.status(401).json({error:'غير مصرح'});return;}
      const jid=canonChatJid(req.query?.jid),isGroup=jid.endsWith('@g.us');
      if(!isChatJid(jid)){res.status(400).json({error:'معرّف غير صالح'});return;}
      const context=isGroup?await chatGroupSocket(uid,jid,req.query?.sourceNumberId):chatContext(uid,req.query?.sourceNumberId,true);
      const pic=isGroup?await GroupProfile.groupPicture(context.socket,{uid,jid,phoneNumber:context.phone}):await MemberCard.memberPicture(context.socket,jid,jid);
      if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
      if(!pic?.buffer?.length){res.status(404).json({error:'لا توجد صورة بروفايل ظاهرة لهذا الحساب'});return;}
      const filename=(isGroup?'group-':'profile-')+String(jid).split('@')[0]+'.jpg';
      res.setHeader('Content-Type',pic.mimetype || 'image/jpeg');res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Content-Disposition',`attachment; filename="${filename}"`);res.end(pic.buffer);
    }catch(error){res.status(error.status || 404).json({error:String(error.message || error)});}
  });

  // إرسال صورة البروفايل إلى تيليجرام (فردي أو مجموعة)
  app.post("/api/wa/chat/profile/pic/telegram", parseJson, guard(async (uid, req) => {
    const jid = canonChatJid(req.body?.jid);
    const isGroup = jid.endsWith("@g.us");
    if (!isGroup && !/@s\.whatsapp\.net$/i.test(jid) && !/@lid$/i.test(jid)) throw new Error("معرّف غير صالح");
    const name = String(req.body?.name || "").trim();
    const context=isGroup?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const pic=isGroup?await GroupProfile.groupPicture(context.socket,{uid,jid,phoneNumber:context.phone}):await MemberCard.memberPicture(context.socket,jid,jid);
    if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    const label = name || (isGroup ? 'مجموعة' : (Contacts.isLidJid(jid) ? jid : '+' + ContactNumberOf(jid)));
    const caption = `${isGroup ? "👥 *صورة مجموعة*" : "👤 *صورة بروفايل*"}\n` +
      `الاسم: ${label}\n` +
      `المعرّف: ${jid}` +
      (isGroup || Contacts.isLidJid(jid) ? "" : `\nالرقم: +${ContactNumberOf(jid)}`);
    let sent = false;
    if (pic?.buffer?.length) {
      try { sent = Boolean(await sendTelegramPhoto(uid, pic.buffer, caption)); } catch { sent = false; }
    }
    if (!sent) {
      try { sent = Boolean(await sendTelegramText(uid, caption + (pic?.buffer?.length ? "" : "\n\n(لا توجد صورة بروفايل ظاهرة للأصل)"))); } catch { sent = false; }
    }
    if (!sent) throw new Error("تعذّر الإرسال إلى تيليجرام — افتح البوت وأرسل /start أولاً");
    return { ok: true, sent: true, hadPicture: Boolean(pic?.buffer?.length), message: "أُرسلت صورة البروفايل إلى تيليجرام ✅" };
  }));

  // ══════════ [GROUP-PROFILE v8.59.0] بروفايل المجموعة + خياراتها ══════════
  // الرأس كان جمجمة ثابتة بلا أي مفتاح للخيارات. هنا: بطاقة المجموعة (اسم،
  // وصف، أعضاء، مشرفون، رابط دعوة) + خيارات واتساب الحقيقية + الحماية.
  const _groupPicCache = new Map(); // `${uid}|${jid}` → { at, buffer, type }
  const GROUP_PIC_TTL = 10 * 60 * 1000;

  app.post("/api/wa/chat/group/profile", parseJson, guard(async (uid,req) => {
    const jid=canonChatJid(req.body?.jid);if(!jid.endsWith('@g.us'))throw Error('معرّف المجموعة غير صالح');
    const context=await chatGroupSocket(uid,jid,req.body?.sourceNumberId);
    if(!bindGroupNameScope(context.socket,uid,context.numberId))throw Error('تعذّر التحقق من هوية الرقم المحدد');
    const profile=await GroupProfile.groupProfile({uid,jid,phoneNumber:context.phone,sock:context.socket,strictSocket:true});
    if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    await enrichMemberIdentities(context.socket,jid,profile.members);
    if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    // Only names actually present in this owner's selected number's contacts
    // and recent group log; never infer a phone number from an opaque LID.
    const scope={sourceNumberId:context.numberId},canon=x=>String(x||'').toLowerCase().replace(/:\d+(?=@)/,'');
    const realName=x=>{const n=String(x||'').trim();return n && n!=='عضو' && !n.includes('@') && !/^[+\d\s().-]+$/.test(n) ? n.slice(0,150) : '';};
    const log=CL(),names=new Map(),chats=log.listChats(uid,scope);
    // The same person may have spoken in another group or a direct chat.
    // Inspect only this number's already-recorded recent messages.
    for(const chat of chats){for(const message of log.listMessages(uid,chat.jid,log.CHAT_LOG_LIMITS?.perChat||60,scope)){
      if(message.fromMe || !realName(message.name))continue;
      const ids=String(chat.jid||'').endsWith('@g.us')?[message.participant,message.participantAlt,message.senderKey]:[chat.jid,message.remoteJidAlt];
      for(const id of ids.map(canon).filter(Boolean)){const old=names.get(id);if(!old||Number(message.ts)>old.ts)names.set(id,{name:realName(message.name),ts:Number(message.ts)||0});}
    }}
    for(const member of profile.members||[]){
      const ids=[...new Set([member.id,...(member.aliases||[])].map(canon).filter(Boolean))];
      const saved=ids.map(id=>Contacts.getContact(uid,id,scope)).find(c=>realName(c?.name));
      const observed=ids.map(id=>names.get(id)).filter(Boolean).sort((a,b)=>b.ts-a.ts)[0];
      // Alias enrichment can now connect a cached push name to the metadata id.
      const resolved=resolveGroupMemberName(context.socket,{id:member.id,phoneNumber:ids.find(x=>/@s\.whatsapp\.net$/.test(x)),lid:ids.find(x=>/@lid$/.test(x))},null);
      member.name=realName(saved?.name)||realName(member.name)||realName(resolved)||realName(observed?.name)||null;
    }
    persistGroupNameScope(context.socket);profile.sourceNumberId=context.numberId;profile.phoneNumber=context.phone;profile.connected=true;
    profile.pictureUrl=`/api/wa/chat/group/pic?jid=${encodeURIComponent(jid)}&sourceNumberId=${encodeURIComponent(context.numberId)}`;
    return profile;
  }));

  // Per-recipient read identities are scoped to the authenticated owner, source
  // number, group and a known outgoing message. Aggregate status is not a reader.
  app.post('/api/wa/chat/group/readers', parseJson, guard(async (uid,req) => {
    const jid=canonChatJid(req.body?.jid),id=String(req.body?.id || '');
    if(!jid.endsWith('@g.us') || !id || id.length>256)throw Error('معرّف الرسالة أو المجموعة غير صالح');
    const context=await chatGroupSocket(uid,jid,req.body?.sourceNumberId),scope={sourceNumberId:context.numberId};
    const message=CL().getMessage(uid,jid,id,scope);
    if(!message?.fromMe)throw Error('تفاصيل القراءة متاحة لرسائلك في هذه المحادثة فقط');
    const readers=Receipts.readersFor(uid,jid,id,scope);
    let metadata=null;try{metadata=await context.socket.groupMetadata(jid)}catch{}
    if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    const canon=x=>String(x||'').toLowerCase().replace(/:\d+(?=@)/,'');
    const members=(readers||[]).map(id=>{
      const person=(metadata?.participants||[]).find(p=>[p.id,p.jid,p.pn,p.lid].some(x=>canon(x)===canon(id)))||{id};
      const name=resolveGroupMemberName(context.socket,person,metadata);
      const pn=[person.pn,person.phoneNumber,person.id,id].find(x=>/^\d{7,15}@s\.whatsapp\.net$/i.test(String(x||'')));
      return {name:name==='عضو'?null:name,number:pn?String(pn).split('@')[0]:null};
    });
    return {members,available:readers!==null,note:'تُعرض الإيصالات التي وصلتنا فقط؛ قد لا تتوفر الإيصالات القديمة بعد إعادة تشغيل البوت.'};
  }));

  app.get("/api/wa/chat/group/pic", async (req,res) => {
    try {
      const uid=resolveUid(req);if(!uid){res.status(401).json({error:'غير مصرح'});return;}
      const jid=canonChatJid(req.query?.jid);if(!jid.endsWith('@g.us')){res.status(400).json({error:'معرّف غير صالح'});return;}
      const context=await chatGroupSocket(uid,jid,req.query?.sourceNumberId);
      const key=JSON.stringify([String(uid),context.numberId,context.phone,jid]),hit=_groupPicCache.get(key);
      if(hit && Date.now()-hit.at<GROUP_PIC_TTL){res.setHeader('Content-Type',hit.type);res.setHeader('Cache-Control','private, no-store');res.end(hit.buffer);return;}
      const pic=await GroupProfile.groupPicture(context.socket,{uid,jid,phoneNumber:context.phone});
      if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
      if(!pic?.buffer?.length){res.status(404).json({error:'لا توجد صورة'});return;}
      if(_groupPicCache.size>120)_groupPicCache.clear();
      _groupPicCache.set(key,{at:Date.now(),buffer:pic.buffer,type:pic.mimetype || 'image/jpeg'});
      res.setHeader('Content-Type',pic.mimetype || 'image/jpeg');res.setHeader('Cache-Control','private, no-store');res.end(pic.buffer);
    }catch(error){res.status(error.status || 404).json({error:String(error.message || error)});}
  });

  app.post("/api/wa/chat/group/action", parseJson, guard(async (uid,req) => {
    const jid=canonChatJid(req.body?.jid);if(!jid.endsWith('@g.us'))throw Error('معرّف المجموعة غير صالح');
    const context=await chatGroupSocket(uid,jid,req.body?.sourceNumberId),sourceNumberId=context.numberId;
    const validateSocket=async()=>{const current=await chatGroupSocket(uid,jid,sourceNumberId);if(current.socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');};
    return GroupProfile.groupAction({uid,jid,action:String(req.body?.action || '').trim().toLowerCase(),sock:context.socket,
      payload:req.body || {},strictSocket:true,validateSocket});
  }));

  // ══════════ [CHAT-INTERACT v8.59.0] تفاعل بإيموجي على رسالة ══════════
  // كان أي تفاعل يصل كرسالة فارغة في الواجهة. الآن يُرسل من هنا ويُطبَّق على
  // السجل مباشرة، فيظهر تحت الرسالة الأصلية (والقلب أول الإيموجيات).
  app.post("/api/wa/chat/react", parseJson, guard(async (uid, req) => {
    const jid=chatJidOf(req.body?.jid),messageId=String(req.body?.id || '').trim(),emoji=String(req.body?.emoji || '').trim();
    if(typeof req.body?.emoji!=='string')throw Error('اختر تفاعلاً أولاً');
    const context=chatContext(uid,req.body?.sourceNumberId,true),sourceNumberId=context.numberId,scope={sourceNumberId};
    const entry=CL().getMessage(uid,jid,messageId,scope);
    if(!entry)throw new Error('الرسالة غير موجودة في سجل هذا الرقم');
    const out=await DmSend.sendReaction({uid,jid,messageId,emoji,fromMe:Boolean(entry.fromMe),participant:entry.participant || null,
      sock:context.socket,sourceNumberId,resolveSocket:()=>chatContext(uid,sourceNumberId,true).socket});
    return {...out,jid,sourceNumberId,reactions:CL().getMessage(uid,jid,messageId,scope)?.reactions || []};
  }));

  const sendTelegramText = (uid, text) => TgSend.sendText(uid, text).catch(() => false);
  const sendTelegramPhoto = (uid, buf, caption) => (buf?.length ? TgSend.sendPhoto(uid, buf, caption).catch(() => false) : Promise.resolve(false));
  app.post("/api/wa/chat/edit", parseJson, guard(async (uid, req) => {
    const jid=chatJidOf(req.body?.jid),messageId=String(req.body?.id || '').trim(),text=String(req.body?.text || '').trim();
    const context=chatContext(uid,req.body?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId};
    const entry=CL().getMessage(uid,jid,messageId,scope);
    if(!entry)throw new Error('الرسالة غير موجودة في سجل هذا الرقم');
    const live=entry.fromMe?chatContext(uid,sourceNumberId,true):context;
    const out=await DmSend.editMessage({uid,jid,messageId,text,fromMe:Boolean(entry.fromMe),participant:entry.participant || null,
      sock:live.socket,sourceNumberId,resolveSocket:()=>chatContext(uid,sourceNumberId,true).socket,
      validateScope:()=>Boolean(chatContext(uid,sourceNumberId,false))});
    return {...out,jid,sourceNumberId,edited:true,originalText:CL().getMessage(uid,jid,messageId,scope)?.originalText || null};
  }));

  // ══════════ [v8.51.0] بطاقة العضو: بيانات + إجراءات ══════════
  const _memberGuard = () => {
    try { return globalThis.__GROUP_GUARD__ || groupGuard || null; } catch { return null; }
  };

  // Explicit lookup of the sender of a message already in this scoped chat.
  app.post('/api/wa/chat/member/truecaller',parseJson,guard(async(uid,req)=>{
    const jid=canonChatJid(req.body?.jid),id=String(req.body?.id||'');
    if(!isChatJid(jid)||!id||id.length>256)throw Error('المحادثة أو الرسالة غير صالحة');
    const ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    let entry=CL().getMessage(uid,jid,id,{sourceNumberId:ctx.numberId});
    if(!entry && privateChatArchive && archiveOwner(uid,req)){
      const archive=await privateChatArchive.read(ctx.numberId,jid);
      entry=archive.records?.find(row=>String(row?.message?.id)===id)?.message || null;
    }
    const result=await chatTruecallerLookup({uid,jid,message:entry,socket:ctx.socket});
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم المحدد تغيّر');
    return result;
  }));

  app.get("/api/wa/chat/member", guard(async (uid, req) => {
    const jid = String(req.query?.jid || "").trim();
    const id = String(req.query?.id || "").trim();
    if (!jid.endsWith("@g.us")) throw new Error("معرّف المجموعة غير صالح");
    if (!id) throw new Error("معرّف العضو مطلوب");
    const context=await chatGroupSocket(uid,jid,req.query?.sourceNumberId),sock=context.socket;
    const card = await MemberCard.getMemberCard({ uid, jid, id, sock, guard: null });
    if(chatContext(uid,context.numberId,true).socket!==sock)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    card.sourceNumberId=context.numberId;card.guardIsolationPending=true;card.warnings=null;card.violations=null;card.kickedBefore=null;card.guardStats=null;
    // صورة البروفايل بمسار مستقل حتى تبقى البطاقة خفيفة وسريعة
    if (card.hasPicture) card.pictureUrl = `/api/wa/chat/member/pic?jid=${encodeURIComponent(jid)}&id=${encodeURIComponent(id)}&sourceNumberId=${encodeURIComponent(context.numberId)}&v=${card.pictureId || ""}`;
    return card;
  }));

  app.get("/api/wa/chat/member/pic", guard(async (uid, req, res) => {
    const jid = String(req.query?.jid || "").trim();
    const id = String(req.query?.id || "").trim();
    if(!jid.endsWith('@g.us') || !id)throw Error('معرّف المجموعة أو العضو غير صالح');
    const context=await chatGroupSocket(uid,jid,req.query?.sourceNumberId),sock=context.socket;
    const pic = await MemberCard.memberPicture(sock, jid, id);
    if(chatContext(uid,context.numberId,true).socket!==sock)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    if (!pic?.buffer?.length) { res.status(404).json({ error: "لا توجد صورة" }); return; }
    res.setHeader("Content-Type", pic.mimetype || "image/jpeg");
    res.setHeader("Cache-Control", "private, no-store");
    res.end(pic.buffer);
  }));

  app.post("/api/wa/chat/member/action", parseJson, guard(async (uid, req) => {
    const jid = String(req.body?.jid || "").trim();
    const id = String(req.body?.id || "").trim();
    const action = String(req.body?.action || "").trim().toLowerCase();
    if (!jid.endsWith("@g.us")) throw new Error("معرّف المجموعة غير صالح");
    if (!id) throw new Error("معرّف العضو مطلوب");
    const context=await chatGroupSocket(uid,jid,req.body?.sourceNumberId),sock=context.socket;
    const guard = null;
    const validateSocket=async()=>{const current=await chatGroupSocket(uid,jid,context.numberId);if(current.socket!==sock)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');};
    const card = await MemberCard.getMemberCard({ uid, jid, id, sock, guard });
    await validateSocket();

    if (action === "kick" || action === "promote" || action === "demote") {
      await validateSocket();
      const r = await MemberCard.memberAction({ uid, jid, id, action, sock, guard });
      const label = action === "kick" ? "تم الطرد" : action === "promote" ? "تم رفع العضو مشرفاً" : "تم تنزيل العضو من الإشراف";
      return { ok: true, action, message: label, card: { ...card, isAdmin: action === "promote" ? true : action === "demote" ? false : card.isAdmin } };
    }

    if (action === "to-telegram") {
      const buf = await MemberCard.pictureBuffer(sock, jid, id);
      await validateSocket();
      const caption =
        `👤 *بطاقة عضو*\n` +
        `الاسم: ${card.name || "—"}\n` +
        `الرقم: +${card.number || "—"}\n` +
        `الحالة: ${card.isSuperAdmin ? "مالك المجموعة" : card.isAdmin ? "مشرف" : "عضو"}\n` +
        `المخالفات: غير متاحة حتى اكتمال عزل الحماية\n` +
        (card.about ? `الوصف: ${card.about}\n` : "");
      let sent = false;
      try { sent = Boolean(await sendTelegramPhoto(uid, buf, caption)); } catch { sent = false; }
      if (!sent) sent = Boolean(await sendTelegramText(uid, caption + (buf ? "" : "\n\n(لا توجد صورة بروفايل ظاهرة)")));
      if (!sent) throw new Error("تعذّر الإرسال إلى تيليجرام — أرسل /start للبوت أولاً");
      return { ok: true, action, message: "أُرسل البروفايل إلى تيليجرام ✅" };
    }

    if (action === "copy-pic") {
      const r = await MemberCard.copyProfilePicture({ jid, id, sock, validateSocket });
      return { ok: true, action, message: `تم نسخ صورته إلى صورة البوت ✅ (${Math.round(r.bytes / 1024)} ك.ب)` };
    }

    if (action === "copy-name") {
      const r = await MemberCard.copyProfileName({ jid, id, sock, card, validateSocket });
      return { ok: true, action, message: `تم نسخ اسمه إلى اسم البوت: ${r.name} ✅` };
    }

    throw new Error("إجراء غير معروف: " + action);
  }));

  // Ask only the selected WhatsApp connection; the network may withhold presence.
  app.post('/api/wa/chat/presence',parseJson,guard(async(uid,req)=>{
    const jid=canonChatJid(req.body?.jid);if(!/^[^@\s]+@(s\.whatsapp\.net|lid)$/i.test(jid))throw Error('اختر محادثة خاصة');
    const ctx=chatContext(uid,req.body?.sourceNumberId,true),sock=ctx.socket;
    if(typeof sock?.presenceSubscribe==='function' && presenceStore.maySubscribe(uid,ctx.numberId,jid)) {
      try { Promise.resolve(sock.presenceSubscribe(jid)).catch(()=>{}); } catch {}
    }
    return {presence:presenceStore.get(uid,ctx.numberId,jid),available:typeof sock?.presenceSubscribe==='function'};
  }));

  // ══════════ [LIVE-HUB v8.55.0] بثّ لحظي لا يضيع رسالة (SSE + long-poll) ══════════
  // لكل حدث seq؛ والعميل يرسل آخر seq رآه (?since= أو Last-Event-ID) فيُعاد إليه
  // ما فاته قبل الالتحاق بالبث الحي ⇒ لا فجوة عند إعادة الاتصال ولا عند انقطاع النفق.
  // One lightweight stream for the selected number's private-chat list.
  app.get('/api/wa/chats/stream', (req,res) => {
    liveAttach();
    const uid=resolveUid(req); if(!uid)return res.status(401).json({error:'غير مصرح'});
    let sourceNumberId; try { sourceNumberId=chatContext(uid,req.query?.sourceNumberId,false).numberId; }
    catch(e) { return res.status(e.status || 400).json({error:e.message}); }
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
    res.flushHeaders?.(); try{req.socket?.setNoDelay?.(true);res.write(': '+ ' '.repeat(2048)+'\n\n');res.write('data: {"type":"hello"}\n\n');}catch{}
    const sub=liveHub.subscribe(event=>{
      if (!event || !sameLiveUid(event.uid,uid) || event.sourceNumberId!==sourceNumberId || !['message','update'].includes(event.kind) || chatKind(event.jid)!=='direct') return false;
      try { chatContext(uid,sourceNumberId,false);return singleStreamSafe(req,uid,sourceNumberId); } catch{return false;}
    },()=>{try{res.write('data: {"type":"changed"}\n\n')}catch{}});
    const hb=setInterval(()=>{try{res.write(': ping\n\n')}catch{}},15000);hb.unref?.();
    let closed=false;const done=()=>{if(closed)return;closed=true;clearInterval(hb);sub.unsubscribe();try{res.end()}catch{}};
    req.on('close',done);req.on('error',done);
  });

  app.get("/api/wa/chat/stream", (req, res) => {
    liveAttach();
    const uid = resolveUid(req);
    if (!uid) { res.status(401).json({ error: "غير مصرح" }); return; }
    let context;try { context=chatContext(uid,req.query?.sourceNumberId,false); }
    catch(e) { res.status(e.status || 400).json({error:e.message,code:e.code || null});return; }
    const sourceNumberId=context.numberId;
    const jid = canonChatJid(req.query?.jid);
    if (!isChatJid(jid)) { res.status(400).json({ error: "اختر مجموعة أو محادثة أولاً" }); return; }
    const lastEventId = Number(req.headers?.["last-event-id"]) || 0;
    let cursor = Number(req.query?.since) || lastEventId || 0;
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    try { res.flushHeaders?.(); } catch { }
    // حشوة أولى: تمنع وسطاء/أنفاقاً من تخزين الاستجابة حتى تمتلئ (سبب شائع لتأخّر SSE)
    try { res.write(": " + " ".repeat(2048) + "\n\n"); } catch { }
    try { req.socket?.setNoDelay?.(true); } catch { }
    const send = (obj, id) => {
      try { res.write((id ? "id: " + id + "\n" : "") + "data: " + JSON.stringify(obj) + "\n\n"); } catch { }
    };
    const baseMatch=liveMatch(uid,jid,sourceNumberId);
    const match=event=>singleStreamSafe(req,uid,sourceNumberId)&&baseMatch(event);
    send({ type: "hello", jid, at: Date.now(), cursor: liveHub.seq });
    // ① إعادة ما فات قبل الالتحاق (بلا فجوة)
    for (const event of liveCatch(uid, jid, sourceNumberId, cursor)) {
      send(event, event.seq);
      cursor = Math.max(cursor, Number(event.seq) || 0);
    }
    // ② الالتحاق بالحي
    const sub = liveHub.subscribe(match, (event) => {
      const payload = liveEncode(event);
      send(payload, event.seq);
      cursor = Math.max(cursor, event.seq);
    });
    // ③ نبض «data» لا تعليق: العميل يقيس به حياة القناة (وليس مجرد اتصال مفتوح)
    const hb = setInterval(() => {
      try { send({ type: "ping", at: Date.now(), cursor: liveHub.seq }); } catch { }
    }, 5000);
    try { hb.unref?.(); } catch { }
    const done = () => {
      clearInterval(hb);
      try { sub.unsubscribe(); } catch { }
      try { res.end(); } catch { }
    };
    req.on("close", done);
    req.on("error", done);
  });

  // [LIVE-HUB v8.55.0] long-poll: نفس الحلقة لكن عبر طلب HTTP عادي
  // (يعمل خلف أي وسيط يخزّن SSE، ويُرجع فور وصول الرسالة بدل انتظار انتهاء الطلب)
  app.get("/api/wa/chat/wait", async (req, res) => {
    liveAttach();
    const uid = resolveUid(req);
    if (!uid) { res.status(401).json({ error: "غير مصرح" }); return; }
    let context;try { context=chatContext(uid,req.query?.sourceNumberId,false); }
    catch(e) { res.status(e.status || 400).json({error:e.message,code:e.code || null});return; }
    const sourceNumberId=context.numberId;
    const jid = canonChatJid(req.query?.jid);
    if (!isChatJid(jid)) { res.status(400).json({ error: "اختر مجموعة أو محادثة أولاً" }); return; }
    const cursor = Number(req.query?.since) || 0;
    const timeoutMs = Math.min(25000, Math.max(2000, Number(req.query?.timeout) || 20000));
    try {
      const out = await liveHub.wait({ after: cursor, match: liveMatch(uid, jid, sourceNumberId), timeoutMs });
      if(!singleStreamSafe(req,uid,sourceNumberId)){if(!res.headersSent)res.status(409).json({error:"تغيّر اتصال واتساب؛ توقف العرض",code:"SINGLE_ACCOUNT_BLOCKED"});return;}
      const events = out.events.filter((event) => ["message", "update", "ack", "receipt", "typing", "presence"].includes(event.kind)).map(liveEncode);
      if (!res.headersSent) res.json({ ok: true, events, cursor: out.seq, timedOut: out.timedOut, now: Date.now() });
    } catch (error) {
      if (!res.headersSent) res.status(500).json({ error: String(error?.message || error) });
    }
  });

  // ══════════ [TRANSLATE v8.64.0] تشخيص حقيقي للترجمة والمفتاح ══════════
  // يجيب على سؤال «لماذا لا تصل الرسائل/الترجمة؟» برقم لا بتخمين:
  // هل يوجد سجل تحت هذا المُعرّف؟ هل الإعدادات تحت نفس المفتاح؟ ما لغة الواردة؟
  app.get("/api/wa/chat/diag", guard(async (uid, req) => {
    const jid=chatJidOf(req.query?.jid),context=chatContext(uid,req.query?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId};
    const list=CL().listMessages(uid,jid,3,scope),options=ChatOptions.getOptions(uid,jid,scope);
    return {ok:true,jid,sourceNumberId,requestUid:String(uid),connected:context.connected,
      chatExists:CL().chatExists(uid,jid,scope),
      lastMessages:list.map(row=>({id:row.id,fromMe:row.fromMe,text:String(row.text || '').slice(0,40),translated:Boolean(row.translated)})),
      incomingLanguage:ChatOptions.incomingLanguage(uid,jid,scope),outgoingLanguages:ChatOptions.outgoingLanguages(uid,jid,scope),options,translateProvider:{maxText:4000}};
  }));

  // ══════════ [TYPING v8.63.0] مؤشر الكتابة ══════════
  // يُستدعى من الواجهة أثناء الكتابة (throttled في العميل) ⇒ يرى الطرف الآخر «يكتب…»
  app.post("/api/wa/chat/typing", parseJson, guard(async (uid, req) => {
    const jid = canonChatJid(req.body?.jid);
    if (!isChatJid(jid)) throw new Error("اختر محادثة أولاً");
    const {numberId:sourceNumberId,socket}=chatContext(uid,req.body?.sourceNumberId,true);
    const state = String(req.body?.state || "composing").toLowerCase() === "paused" ? "paused" : "composing";
    const out = await Typing.sendTyping({ uid, jid, sock:socket, state, sourceNumberId });
    return { ok: out.ok !== false, state, skipped: Boolean(out.skipped), error: out.error || null };
  }));
  app.get("/api/wa/chat/typing", guard(async (uid, req) => {
    const jid = canonChatJid(req.query?.jid);
    if (!isChatJid(jid)) throw new Error("اختر محادثة أولاً");
    const {numberId:sourceNumberId}=chatContext(uid,req.query?.sourceNumberId,false);
    return { ok: true, typing: Typing.typingIn(uid, jid, Date.now(), {sourceNumberId}) };
  }));

  // Saved replies are the existing account-wide reply collection. The chosen
  // sending socket and every destination are checked separately below.
  app.get("/api/wa/chat/saved-replies", guard(async (uid, req) => {
    chatContext(uid,req.query?.sourceNumberId,false);
    const rows=reply().list(uid);
    return {replies:rows.map(r=>({id:String(r.id),name:String(r.name||r.trigger||'رد محفوظ'),type:String(r.replyType||'text')}))};
  }));
  app.post("/api/wa/chat/send-saved-reply", parseJson, guard(async (uid, req) => {
    const jid=canonChatJid(req.body?.jid),id=String(req.body?.id||'').trim();
    if(!isChatJid(jid) || !id || id.length>128)throw Error('المحادثة أو الرد غير صالح');
    if(typeof sendSavedChatReply!=='function')throw Error('إرسال الردود المحفوظة غير جاهز؛ حدّث البوت');
    const context=chatContext(uid,req.body?.sourceNumberId,true);
    if(chatKind(jid)==='group')await chatGroupSocket(uid,jid,context.numberId);
    if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم تغيّر؛ حاول مجدداً');
    const matches=reply().list(uid).filter(r=>String(r.id)===id);
    if(matches.length!==1)throw Error('الرد غير موجود أو معرّفه مكرر');
    const saved=matches[0];
    let item={};
    if(saved.replyType==='reaction'){
      const target=String(req.body?.replyTo||'').trim();
      const entry=target?CL().getMessage(uid,jid,target,{sourceNumberId:context.numberId}):null;
      if(!entry?.raw?.key)throw Error('لإرسال تفاعل، اختر أولاً الرسالة التي تريد التفاعل معها');
      const key=entry.raw.key;item={targetMessageId:key.id,targetFromMe:!!key.fromMe,targetParticipant:key.participant||''};
    }
    // The dispatch engine may emit multiple messages; never allow it to send to
    // another chat or to continue after the selected socket has changed.
    const raw=context.socket;
    const guarded=new Proxy(raw,{get(target,key){const value=Reflect.get(target,key,target);
      if((key==='sendMessage'||key==='relayMessage') && typeof value==='function')return async (...args)=>{
        if(String(args[0])!==jid)throw Error('أوقف الإرسال: الوجهة لا تطابق المحادثة');
        if(chatContext(uid,context.numberId,true).socket!==raw)throw Error('تغيّر اتصال الرقم أثناء الإرسال');
        return value.apply(target,args);
      };
      return typeof value==='function'?value.bind(target):value;
    }});
    const result=await sendSavedChatReply({sock:guarded,originalSocket:raw,uid:String(uid),jid,reply:saved,item});
    return {sent:true,count:Number(result?.sent)||1};
  }));

  // Generation only: no WhatsApp message is sent until the user confirms.
  const chatAiBusy=new Set();
  app.post('/api/wa/chat/ai',parseJson,guard(async(uid,req)=>{
    const jid=canonChatJid(req.body?.jid);if(!isChatJid(jid))throw Error('معرّف المحادثة غير صالح');
    const context=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const id=String(req.body?.replyTo||'').trim();let contextText='';
    if(id){const entry=CL().getMessage(uid,jid,id,{sourceNumberId:context.numberId});
      if(!entry)throw Error('الرسالة المختارة غير موجودة في سجل هذا الرقم');
      if(entry.viewOnce||entry.revoked)throw Error('لا يمكن إرسال محتوى رسالة محذوفة أو للعرض مرة واحدة للذكاء');
      contextText=String(entry.text||'').trim().slice(0,4000);if(!contextText)throw Error('الرسالة المختارة لا تحتوي نصاً متاحاً');
    }
    const key='chat_ai_'+String(uid)+'_'+createHash('sha256').update(context.numberId+'|'+context.phone+'|'+jid).digest('hex');
    if(chatAiBusy.has(key))throw Error('انتظر اكتمال سؤال الذكاء السابق');
    chatAiBusy.add(key);
    try{
      const out=await aiWeb().chatReply(uid,{text:req.body?.text,contextText,conversationKey:key,sock:context.socket});
      if(chatContext(uid,context.numberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
      return out;
    }finally{chatAiBusy.delete(key)}
  }));
  app.post("/api/wa/chat/send", parseJson, guard(async (uid, req) => {
    const jid = canonChatJid(req.body?.jid);
    const text = String(req.body?.text || "").trim();
    const replyTo = String(req.body?.replyTo || "").trim();
    const requestedPhone = String(req.body?.phoneNumber || "").trim();
    if (!isChatJid(jid)) throw new Error("معرّف المحادثة غير صالح");
    if (!text) throw new Error("اكتب رسالة أولاً");
    // [CHATS v8.58.0] محادثة فردية: مسار إرسال مستقل ثم تسجيل فوري في السجل
    if (chatKind(jid) === "direct") {
      if(req.body?.mentions?.length)throw Error('الذكر متاح في المحادثة الجماعية');
      const context=chatContext(uid,req.body?.sourceNumberId,true),sourceNumberId=context.numberId;
      const quotedEntry = replyTo ? CL().getMessage(uid, jid, replyTo, {sourceNumberId}) : null;
      if(replyTo && !quotedEntry)throw Error('الرسالة المقتبسة غير موجودة ضمن سجل هذا الرقم');
      const out = await DmSend.sendDirectText({ uid, jid, text, quoted: quotedEntry?.raw || null,
        sourceNumberId, sock:context.socket, resolveSocket:()=>chatContext(uid,sourceNumberId,true).socket });
      const saved = out.id ? CL().getMessage(uid, jid, out.id, {sourceNumberId}) : null;
      const pubSaved = saved ? Object.fromEntries(Object.entries(saved).filter(([k]) => k !== "raw")) : null;
      return {
        sent: true, jid, kind: "direct", quoted: Boolean(quotedEntry),
        message: pubSaved ? { ...pubSaved, time: new Date(pubSaved.ts).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Khartoum" }) } : null,
      };
    }
    const context=await chatGroupSocket(uid,jid,req.body?.sourceNumberId,{requireLive:true}),sourceNumberId=context.numberId,scope={sourceNumberId};
    const quotedEntry=replyTo?CL().getMessage(uid,jid,replyTo,scope):null;
    if(replyTo && !quotedEntry)throw Error('الرسالة المقتبسة غير موجودة ضمن سجل هذا الرقم');
    const mentions=await validateGroupMentions(context.socket,jid,req.body?.mentions,text);
    if(chatContext(uid,sourceNumberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    const out=await webSendGroupMessage(uid,jid,text,context.phone,{
      quoted:quotedEntry?.raw || null,mentions,chat:true,expectedSocket:context.socket,
      resolveChatGroup:async()=>{
        const verified=await chatGroupSocket(uid,jid,sourceNumberId,{requireLive:true});
        if(verified.socket!==context.socket||!singleStreamSafe(req,uid,sourceNumberId))throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
        const row=groupMemberships.get(groupMembershipKey(uid,sourceNumberId))?.groups?.find(g=>g.id===jid);
        return {sock:context.socket,group:{id:jid,name:row?.subject||jid},phoneNumber:context.phone};
      },
      validateSelected:()=>{
        if(groupMembershipChanges(uid,sourceNumberId)[jid]||!singleStreamSafe(req,uid,sourceNumberId))return null;
        return chatContext(uid,sourceNumberId,true).socket;
      },
    });
    CL().recordMessage(uid,jid,{key:out?.key || {id:`local-${Date.now()}`,remoteJid:jid,fromMe:true},
      message:mentions.length?{extendedTextMessage:{text,contextInfo:{mentionedJid:mentions}}}:{conversation:text},messageTimestamp:Math.floor(Date.now()/1000),pushName:'أنت'},
      {sock:context.socket,groupName:out.groupName || null,sourceNumberId});
    const saved=out?.key?.id?CL().getMessage(uid,jid,out.key.id,scope):null;
    const pubSaved=saved?Object.fromEntries(Object.entries(saved).filter(([k])=>k!=='raw')):null;
    return {sent:true,jid,sourceNumberId,quoted:Boolean(quotedEntry),phoneNumber:out.phoneNumber || null,message:pubSaved};
  }));
  // [v8.50.0] مُحلّل جسم خام للوسائط (في الرام فقط — لا قرص، حد 16MB)
  function expressRaw(req, res, next) {
    const chunks = [];
    let size = 0;
    let aborted = false;
    req.on("data", (c) => {
      size += c.length;
      if (size > 16 * 1024 * 1024) { aborted = true; try { req.destroy(); } catch {} return; }
      chunks.push(c);
    });
    req.on("end", () => { if (aborted) return; req.body = Buffer.concat(chunks); next(); });
    req.on("error", () => { if (!aborted) next(); });
  }

  // Server-side chat voice conversion is disabled: the browser handles it.
  app.post('/api/wa/chat/voice-effect', (req,res)=>{
    const uid=authUid(req);if(!uid)return res.status(401).json({error:'غير مصرح — افتح الرابط من البوت'});
    try{if(!isChatJid(canonChatJid(req.query?.jid)))throw Error('معرّف المحادثة غير صالح');chatContext(uid,req.query?.sourceNumberId,false);}
    catch(error){return res.status(400).json({error:error.message})}
    return res.status(410).json({error:'تحويل الصوت على السيرفر متوقف؛ حدّث التطبيق لاستخدام التحويل على جهازك'});
  });

  // Admit only one upload before buffering, not just one FFmpeg job: this keeps
  // concurrent 16 MB request bodies from accumulating on small servers.
  let stickerUploadActive=false;
  app.post('/api/wa/chat/send-sound-sticker', (req,res,next)=>{
    const uid=authUid(req);if(!uid)return res.status(401).json({error:'غير مصرح'});
    try {
      if(!isChatJid(canonChatJid(req.query?.jid)))throw Error('المحادثة غير صالحة');
      chatContext(uid,req.query?.sourceNumberId,true);
      if(req.headers['x-sticker-format']!=='v3')return res.status(426).json({error:'حدّث الصفحة لتحويل الملصق على جهازك'});
      if(Number(req.headers['content-length'])>2*1024*1024)return res.status(413).json({error:'الملصق المحوّل أكبر من المسموح'});
      if(stickerUploadActive)return res.status(429).json({error:'يوجد ملصق قيد الرفع أو التحويل؛ انتظر قليلاً'});
      stickerUploadActive=true;let released=false;
      const release=()=>{if(!released){released=true;stickerUploadActive=false}};
      res.once('finish',release);res.once('close',release);req.once('aborted',release);
      next();
    } catch(e){res.status(e.status||400).json({error:e.message});}
  },expressRaw,guard(async(uid,req)=>{
    if(!chatAudioSticker)throw Error('خدمة الملصقات غير جاهزة؛ أعد تشغيل البوت');
    const jid=canonChatJid(req.query?.jid),ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.query?.sourceNumberId):chatContext(uid,req.query?.sourceNumberId,true);
    const scope={sourceNumberId:ctx.numberId},replyId=String(req.query?.replyTo||'').trim();
    const quoted=replyId?CL().getMessage(uid,jid,replyId,scope):null;
    if(replyId&&!quoted)throw Error('الرسالة المقتبسة غير موجودة ضمن هذا الرقم');
    let buffer=req.body,audioBuffer=null,duration=5,start=0,audioStart=0,prepared=false,animated=false;
    if(req.headers['x-sticker-format']==='v3'){
      if(!Buffer.isBuffer(buffer)||buffer.length<5||buffer.length>2*1024*1024)throw Error('بيانات الملصق ناقصة أو كبيرة جداً');
      const head=buffer.readUInt32BE(0);if(head<2||head>2048||4+head>buffer.length)throw Error('بيانات الملصق غير صالحة');
      let options;try{options=JSON.parse(buffer.subarray(4,4+head).toString('utf8'));}catch{throw Error('بيانات الملصق غير صالحة');}
      const visual=Number(options.visualBytes),audio=Number(options.audioBytes||0),pos=4+head;
      if(!Number.isSafeInteger(visual)||visual<=0||!Number.isSafeInteger(audio)||audio<0||pos+visual+audio!==buffer.length)throw Error('أحجام الوسائط غير متطابقة');
      audioBuffer=audio?buffer.subarray(pos+visual):null;buffer=buffer.subarray(pos,pos+visual);duration=options.duration;start=options.start;audioStart=options.audioStart;prepared=req.headers['x-sticker-format']==='v3';animated=options.animated===true;
    }
    const result=await chatAudioSticker({buffer,audioBuffer,duration,start,audioStart,prepared,animated,sock:ctx.socket,jid,replyToKey:quoted?.raw?.key||null,ensureSocket:async()=>{
      if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر أثناء التحويل');
      if(chatKind(jid)==='group')await chatGroupSocket(uid,jid,ctx.numberId);
    }});
    ChatMedia.putChatMedia(uid,ctx.numberId,jid,result.id,result.sticker);
    ChatMedia.putChatMedia(uid,ctx.numberId,jid,result.id+':sound',result.audio);
    CL().recordMessage(uid,jid,{key:{id:result.id,remoteJid:jid,fromMe:true},status:1,message:{stickerMessage:{mimetype:'image/webp',fileLength:result.sticker.length,isAnimated:result.animated!==false}},messageTimestamp:Math.floor(Date.now()/1000),pushName:'أنت'},{sock:ctx.socket,sourceNumberId:ctx.numberId});
    return {sent:true,id:result.id};
  }));
  app.get('/api/wa/chat/sticker-audio',guard(async(uid,req,res)=>{
    const jid=canonChatJid(req.query?.jid);if(!isChatJid(jid))throw Error('المحادثة غير صالحة');
    const ctx=chatContext(uid,req.query?.sourceNumberId,false),id=String(req.query?.id||'');
    const entry=CL().getMessage(uid,jid,id,{sourceNumberId:ctx.numberId});
    if(!entry||entry.type!=='sticker')throw Error('الملصق غير موجود');
    const audio=ChatMedia.getChatMedia(uid,ctx.numberId,jid,id+':sound');if(!audio)throw Error('الصوت لم يعد متاحاً محلياً');
    res.setHeader('Content-Type','audio/ogg; codecs=opus');res.setHeader('Cache-Control','no-store');res.end(audio);
  }));

  // A previously saved, pre-converted WebP is sent as a WhatsApp sticker,
  // not as an ordinary image. No client-supplied URL is downloaded here.
  app.post('/api/wa/chat/send-sticker',(req,res,next)=>{
    const uid=authUid(req);if(!uid)return res.status(401).json({error:'غير مصرح'});
    try{if(!isChatJid(canonChatJid(req.query?.jid)))throw Error('المحادثة غير صالحة');chatContext(uid,req.query?.sourceNumberId,true)}catch(e){return res.status(400).json({error:e.message})}
    let size=0,failed=false;const chunks=[];req.on('data',chunk=>{size+=chunk.length;if(size>900*1024){if(!failed){failed=true;res.status(413).json({error:'الملصق أكبر من المسموح'});}return;}chunks.push(chunk)});req.on('end',()=>{if(!failed){req.body=Buffer.concat(chunks);next()}});req.on('error',()=>{if(!failed){failed=true;res.status(400).json({error:'تعذّر قراءة الملف'})}});
  },guard(async(uid,req)=>{
    const jid=canonChatJid(req.query?.jid);if(!isChatJid(jid))throw Error('المحادثة غير صالحة');
    const ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.query?.sourceNumberId):chatContext(uid,req.query?.sourceNumberId,true);
    const bytes=req.body;if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>900*1024||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)!==bytes.length-8)throw Error('ملصق WebP غير صالح أو أكبر من المسموح');
    const replyId=String(req.query?.replyTo||'').trim(),quoted=replyId?CL().getMessage(uid,jid,replyId,{sourceNumberId:ctx.numberId}):null;
    if(replyId&&!quoted)throw Error('الرسالة المقتبسة غير موجودة ضمن هذا الرقم');
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    const out=await ctx.socket.sendMessage(jid,{sticker:bytes},quoted?.raw?{quoted:quoted.raw}:undefined);const id=out?.key?.id;
    if(!id)return {sent:true,id:null,warning:'قُبل طلب الإرسال لكن لم يصل معرّف الرسالة'};
    ChatMedia.putChatMedia(uid,ctx.numberId,jid,id,bytes);
    CL().recordMessage(uid,jid,{key:{...out.key,remoteJid:jid,fromMe:true},status:1,message:out.message||{stickerMessage:{mimetype:'image/webp',fileLength:bytes.length}},messageTimestamp:Math.floor(Date.now()/1000),pushName:'أنت'},{sock:ctx.socket,sourceNumberId:ctx.numberId});
    return {sent:true,id};
  }));

  // [v8.54.0] إرسال صورة/فيديو/صوت/ملف من الويب آب (في الرام فقط — لا قرص)
  // Search provider matches the existing text-image command in My Messages.
  app.post('/api/wa/chat/image-search',parseJson,guard(async(uid,req)=>{
    const jid=chatJidOf(req.body?.jid),ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const result=req.body?.searchId?await imageSearchPage(uid,ctx.numberId,jid,req.body.searchId,req.body.offset):await newImageSearch(uid,ctx.numberId,jid,req.body?.query);
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم المحدد تغيّر');return result;
  }));
  // Separate, explicitly opted-in search; preview and send can access only
  // results in the authenticated owner/number/chat search session. Never use
  // anonymous-owner fallback for these endpoints.
  const adultImageGuard=fn=>guard(async(uid,req,res)=>{
    const token=String(req.query?.token||req.headers?.['x-webapp-token']||'').trim();
    if(!token||String(userForToken(token)||'')!==String(uid)){const e=Error('سجّل الدخول أولاً');e.status=401;throw e;}
    return fn(uid,req,res);
  });
  app.post('/api/wa/chat/adult-image-search',parseJson,adultImageGuard(async(uid,req)=>{
    const jid=chatJidOf(req.body?.jid),ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const out=req.body?.searchId?await adultSearchPage(uid,ctx.numberId,jid,req.body.searchId,req.body.offset):await newAdultSearch(uid,ctx.numberId,jid,req.body?.query,{confirmed:req.body?.adultConfirmed===true,source:req.body?.provider||'pornpics'});
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');return out;
  }));
  app.get('/api/wa/chat/adult-image-preview',adultImageGuard(async(uid,req,res)=>{
    const jid=chatJidOf(req.query?.jid),ctx=chatContext(uid,req.query?.sourceNumberId,false);
    const data=await adultSearchImage(uid,ctx.numberId,jid,req.query?.searchId,req.query?.index,{preview:true});
    const mime=data.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':data.subarray(0,4).toString()==='RIFF'?'image/webp':data.subarray(0,4).toString()==='GIF8'?'image/gif':'image/png';
    res.setHeader('Content-Type',mime);res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.end(data);
  }));
  // Browser searches and plays the site's public previews. Only the selected,
  // allowlisted MP4 is fetched here after the user confirms sending it.
  app.post('/api/wa/chat/send-short-preview',parseJson,adultImageGuard(async(uid,req)=>{
    const jid=chatJidOf(req.body?.jid),ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const media=await downloadPreviewVideo(req.body?.url);
    if(chatKind(jid)==='group'&&(await chatGroupSocket(uid,jid,ctx.numberId)).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    const out=await ctx.socket.sendMessage(jid,{video:media,mimetype:'video/mp4'}),id=out?.key?.id||null;
    if(id){try{ChatMedia.putChatMedia(uid,ctx.numberId,jid,id,media);CL().recordMessage(uid,jid,{key:out.key,status:1,message:{videoMessage:{mimetype:'video/mp4',fileLength:media.length}},messageTimestamp:Math.floor(Date.now()/1000),pushName:'أنت'},{sock:ctx.socket,sourceNumberId:ctx.numberId})}catch{}}
    return {sent:true,id};
  }));
  app.post('/api/wa/chat/adult-image-send',parseJson,adultImageGuard(async(uid,req)=>{
    const jid=chatJidOf(req.body?.jid),ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const data=await adultSearchImage(uid,ctx.numberId,jid,req.body?.searchId,req.body?.index);
    if(chatKind(jid)==='group'&&(await chatGroupSocket(uid,jid,ctx.numberId)).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    const animated=data.subarray(0,4).toString()==='GIF8';const media=animated?await gifToWhatsappVideo(data):data;
    if(chatKind(jid)==='group'&&(await chatGroupSocket(uid,jid,ctx.numberId)).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم تغيّر');
    const payload=animated?{video:media,mimetype:'video/mp4',gifPlayback:true}:{image:media};
    const out=await ctx.socket.sendMessage(jid,payload);const id=out?.key?.id||null;
    if(id){try{ChatMedia.putChatMedia(uid,ctx.numberId,jid,id,media);const message=animated?{videoMessage:{mimetype:'video/mp4',gifPlayback:true,fileLength:media.length}}:{imageMessage:{fileLength:media.length}};CL().recordMessage(uid,jid,{key:out.key,status:1,message,messageTimestamp:Math.floor(Date.now()/1000),pushName:'أنت'},{sock:ctx.socket,sourceNumberId:ctx.numberId});}catch{}}
    return {sent:true,id,animated};
  }));
  app.post('/api/wa/chat/image-search/send',parseJson,guard(async(uid,req)=>{
    const jid=chatJidOf(req.body?.jid),ctx=chatKind(jid)==='group'?await chatGroupSocket(uid,jid,req.body?.sourceNumberId):chatContext(uid,req.body?.sourceNumberId,true);
    const buffer=await imageSearchDownload(uid,ctx.numberId,jid,req.body?.searchId,req.body?.index);
    if(chatKind(jid)==='group'){const selected=await chatGroupSocket(uid,jid,ctx.numberId);if(selected.socket!==ctx.socket)throw Error('اتصال الرقم المحدد تغيّر');}
    if(chatContext(uid,ctx.numberId,true).socket!==ctx.socket)throw Error('اتصال الرقم المحدد تغيّر');
    const out=await ctx.socket.sendMessage(jid,{image:buffer});const id=out?.key?.id||null;
    if(id){try{ChatMedia.putChatMedia(uid,ctx.numberId,jid,id,buffer);CL().recordMessage(uid,jid,{key:out.key,status:1,message:{imageMessage:{fileLength:buffer.length}},messageTimestamp:Math.floor(Date.now()/1000),pushName:'أنت'},{sock:ctx.socket,sourceNumberId:ctx.numberId});}catch{}}
    return {sent:true,id};
  }));

  // Videos stream through the existing WhatsApp library, without an app size
  // cap or a full in-memory buffer. Other media retains its existing limit.
  let chatUploadBusy=false;
  function chatMediaRaw(req,res,next){
    const uid=authUid(req);if(!uid){req.resume();return res.status(401).json({error:'غير مصرح'});}
    try{if(!isChatJid(canonChatJid(req.query?.jid)))throw Error('معرّف المحادثة غير صالح');chatContext(uid,req.query?.sourceNumberId,true)}
    catch(error){req.resume();return res.status(Number(error.status)||400).json({error:error.message||'تعذّر التحقق من الرقم'})}
    const video=String(req.query?.kind||'').toLowerCase()==='video',limit=16*1024*1024,declared=Number(req.headers['content-length']);
    if(!video&&Number.isFinite(declared)&&declared>limit){req.resume();return res.status(413).json({error:'حجم الملف أكبر من 16 ميجابايت'});}
    if(chatUploadBusy){req.resume();return res.status(429).json({error:'يوجد ملف آخر قيد الإرسال؛ انتظر انتهاءه'});}
    chatUploadBusy=true;let released=false,size=0,chunks=[],ended=false;
    const release=()=>{if(!released){released=true;chatUploadBusy=false;chunks=[]}};
    req._chatUploadRelease=release;
    if(video){req.on('error',()=>{});return next();}
    res.once('close',()=>{if(!ended)release()});req.once('aborted',()=>{if(!ended)release()});
    req.on('data',chunk=>{if(ended)return;size+=chunk.length;if(size>limit){ended=true;chunks=[];release();req.resume();if(!res.headersSent)res.status(413).json({error:'حجم الملف أكبر من 16 ميجابايت'});return;}chunks.push(chunk)});
    req.once('end',()=>{if(ended)return;ended=true;req.body=Buffer.concat(chunks,size);chunks=[];next()});
    req.once('error',()=>{if(ended)return;ended=true;release();if(!res.headersSent)res.status(400).json({error:'انقطع رفع الملف'})});
  }
  function guardedVideoStream(req,validate){
    if(req.aborted||req.destroyed)throw Error('انقطع رفع الفيديو');
    let bytes=0,verified=false;
    const stream=new Transform({transform(chunk,encoding,cb){bytes+=chunk.length;cb(null,chunk)},flush(cb){
      if(!bytes)return cb(Error('لم يُرسل أي ملف'));
      Promise.resolve().then(validate).then(()=>{verified=true;cb()},cb);
    }});
    stream.on('error',()=>{});
    req.once('aborted',()=>stream.destroy(Error('انقطع رفع الفيديو')));
    req.once('error',error=>stream.destroy(error));
    req.pipe(stream);
    return {stream,bytes:()=>bytes,verified:()=>verified,close(){req.unpipe(stream);if(!stream.destroyed)stream.destroy();}};
  }
  const chatMediaGuard=handler=>{const handle=guard(handler);return async(req,res)=>{try{await handle(req,res)}finally{if(!req.complete&&!req.destroyed)req.resume();req._chatUploadRelease?.()}}};
  app.post("/api/wa/chat/send-media", chatMediaRaw, chatMediaGuard(async (uid, req, res) => {
    const jid = canonChatJid(req.query?.jid);
    const kind = String(req.query?.kind || "image").toLowerCase();
    // Optional display metadata only: never alter or pad the encoded audio.
    const rawVoiceSeconds=req.query?.voiceDisplaySeconds;
    let voiceDisplaySeconds=null;
    if(rawVoiceSeconds!==undefined){
      if(kind!=='ptt'||typeof rawVoiceSeconds!=='string'||!/^\d{1,10}$/.test(rawVoiceSeconds))throw Error('مدة عرض الصوت يجب أن تكون عدداً صحيحاً بالثواني');
      voiceDisplaySeconds=Number(rawVoiceSeconds);
      if(!Number.isSafeInteger(voiceDisplaySeconds)||voiceDisplaySeconds<1||voiceDisplaySeconds>4294967295)throw Error('مدة عرض الصوت خارج النطاق المسموح');
    }
    const caption = String(req.query?.caption || "").slice(0, 900);
    const replyTo = String(req.query?.replyTo || "").trim();
    const phoneNumber = String(req.query?.phoneNumber || "").trim();
    const fileName = (()=>{const value=String(req.headers["x-file-name"] || "");try{return decodeURIComponent(value).slice(0,180);}catch{return value.slice(0,180);}})();
    if (!isChatJid(jid)) throw new Error("معرّف المحادثة غير صالح");
    const buffer = req.body,streamingVideo=kind === "video";
    if (!streamingVideo && !buffer?.length) throw new Error("لم يُرسل أي ملف");
    if (!streamingVideo && buffer.length > 16*1024*1024) throw new Error("الحجم أكبر من 16 ميجابايت");
    // [CHATS v8.58.0] وسائط المحادثة الفردية
    if (chatKind(jid) === "direct") {
      const {numberId:sourceNumberId,socket}=chatContext(uid,req.query?.sourceNumberId,true);
      if(!singleStreamSafe(req,uid,sourceNumberId))throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
      const quotedEntry = replyTo ? CL().getMessage(uid, jid, replyTo, {sourceNumberId}) : null;
      if(replyTo && !quotedEntry)throw Error('الرسالة المقتبسة غير موجودة ضمن سجل هذا الرقم');
      const valid=()=>singleStreamSafe(req,uid,sourceNumberId)&&chatContext(uid,sourceNumberId,true).socket===socket;
      const upload=streamingVideo?guardedVideoStream(req,()=>{if(!valid())throw Error('اتصال الرقم المحدد تغيّر أو انقطع')}):null;
      try{
        const out = await DmSend.sendDirectMedia({ uid, jid, buffer, stream:upload?.stream,streamBytes:upload?.bytes,streamVerified:upload?.verified,kind, caption, fileName,
          mime: String(req.headers["x-mime"] || ""), sourceNumberId, sock:socket, voiceDisplaySeconds,
          quoted:quotedEntry?.raw || null, resolveSocket:()=>valid()?socket:null,
        });
        if(upload&&!upload.verified())throw Error('تعذّر تأكيد رفع الفيديو كاملاً؛ راجع المحادثة');
        if(out.id && !streamingVideo && !String(req.headers['x-mime']||'').startsWith('video/'))ChatMedia.putChatMedia(uid,sourceNumberId,jid,out.id,buffer);
        return { sent: true, jid, sourceNumberId, kind: "direct", id: out.id || null, ...(voiceDisplaySeconds!==null?{voiceDisplaySeconds}: {}) };
      }finally{upload?.close()}
    }
    const context=await chatGroupSocket(uid,jid,req.query?.sourceNumberId,{requireLive:true}),sourceNumberId=context.numberId,scope={sourceNumberId};
    const sock=context.socket;
    if(chatContext(uid,sourceNumberId,true).socket!==sock||!singleStreamSafe(req,uid,sourceNumberId))throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    const quotedEntry = replyTo ? CL().getMessage(uid, jid, replyTo, scope) : null;
    if(replyTo && !quotedEntry)throw Error('الرسالة المقتبسة غير موجودة ضمن سجل هذا الرقم');
    const quoted = quotedEntry?.raw ? { quoted: quotedEntry.raw } : undefined;
    const mime = String(req.headers["x-mime"] || "").trim();
    const isVoice = kind !== "document" && (kind === "ptt" || kind === "voice" || mime.startsWith("audio/"));
    const isVideo = kind !== "document" && (kind === "video" || mime.startsWith("video/"));
    const isImage = kind !== "document" && (kind === "image" || mime.startsWith("image/"));
    const isDocument = kind === "document" || (!isVoice && !isVideo && !isImage);
    const actualKind = isVoice ? (kind === "ptt" ? "ptt" : "audio") : isVideo ? "video" : isDocument ? "document" : "image";
    if(groupMembershipChanges(uid,sourceNumberId)[jid]||chatContext(uid,sourceNumberId,true).socket!==sock||!singleStreamSafe(req,uid,sourceNumberId))throw Error('اتصال الرقم أو عضوية المجموعة تغيّرت');
    const upload=streamingVideo?guardedVideoStream(req,async()=>{
      if(groupMembershipChanges(uid,sourceNumberId)[jid]||!singleStreamSafe(req,uid,sourceNumberId))throw Error('اتصال الرقم أو عضوية المجموعة تغيّرت');
      const verified=await chatGroupSocket(uid,jid,sourceNumberId,{requireLive:true});
      if(verified.socket!==sock||!singleStreamSafe(req,uid,sourceNumberId))throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
    }):null;
    const payload = isVoice
      ? { audio: buffer, mimetype: mime || "audio/ogg; codecs=opus", ptt: kind === "ptt", ...(voiceDisplaySeconds!==null?{seconds:voiceDisplaySeconds}:{}) }
      : isVideo
        ? { video: upload?{stream:upload.stream}:buffer, caption: caption || undefined, mimetype: mime || "video/mp4" }
        : isDocument
          ? { document: buffer, fileName: fileName || "ملف", caption: caption || undefined, mimetype: mime || "application/octet-stream" }
          : { image: buffer, caption: caption || undefined, mimetype: mime || "image/jpeg" };
    let out;try{out=await sock.sendMessage(jid,payload,quoted);if(upload&&!upload.verified())throw Error('تعذّر تأكيد رفع الفيديو كاملاً؛ راجع المحادثة')}finally{upload?.close()}
    const mediaBytes=upload?upload.bytes():buffer.length;
    const id = out?.key?.id || null;
    if (id) {
      if(!isVideo)try { ChatMedia.putChatMedia(uid,sourceNumberId,jid,id,buffer); } catch {}
      try {
        const message = out?.message || (isVoice
          ? { audioMessage: { mimetype: mime || "audio/ogg; codecs=opus", ptt: kind === "ptt", fileLength:buffer.length, ...(voiceDisplaySeconds!==null?{seconds:voiceDisplaySeconds}:{}) } }
          : isVideo
            ? { videoMessage: { mimetype: mime || "video/mp4", caption: caption || null, fileLength: mediaBytes } }
            : isDocument
              ? { documentMessage: { mimetype: mime || "application/octet-stream", fileName: fileName || "ملف", caption: caption || null, fileLength: buffer.length } }
              : { imageMessage: { mimetype: mime || "image/jpeg", caption: caption || null, fileLength: buffer.length } });
        CL().recordMessage(uid, jid, {
          key: out.key,
          status: 1,
          message,
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: "أنت",
        }, { sock, sourceNumberId, groupName: groupMemberships.get(groupMembershipKey(uid,sourceNumberId))?.groups?.find(g=>g.id===jid)?.subject || null });
      } catch {}
      const saved = CL().getMessage(uid, jid, id, scope);
      const pubSaved = saved ? Object.fromEntries(Object.entries(saved).filter(([k]) => k !== "raw")) : null;
      res.json({ sent: true, jid, id, kind: actualKind, bytes: mediaBytes, phoneNumber: context.phone, message: pubSaved, ...(voiceDisplaySeconds!==null?{voiceDisplaySeconds}:{}) });
      return;
    }
    res.json({ sent: true, jid, id: null, kind: actualKind, bytes: mediaBytes, phoneNumber: context.phone, message: null });
  }));

  // [NO-DISK v8.54.0] بثّ الوسائط عند الطلب: من الرام → store قديم → تنزيل لحظي من واتساب
  async function fetchChatMedia(uid, jid, id, requestedSourceNumberId, req) {
    jid=canonChatJid(jid);
    const context=chatContext(uid,requestedSourceNumberId,false),sourceNumberId=context.numberId;
    let entry=CL().getMessage(uid,jid,id,{sourceNumberId});
    const rawNode=entry?.raw?.message ? CL().classifyMessage(entry.raw.message)?.node : null;
    if((!entry||!rawNode?.mediaKey) && privateChatArchive && archiveOwner(uid,req)) {
      const archived=await privateChatArchive.read(sourceNumberId,jid);
      const record=archived.records.find(x=>String(x?.message?.id)===String(id));
      const ref=record?safeArchiveMedia(record.media,jid,id):null;
      if(record)entry={...record.message,...(entry||{}),raw:ref||entry?.raw};
    }
    if(!entry)return {error:'الرسالة غير مسجلة في سجل هذا الرقم'};
    let buffer=ChatMedia.getChatMedia(uid,sourceNumberId,jid,id);
    if(!buffer && entry.raw?.message) {
      const live=chatContext(uid,sourceNumberId,true);
      const raw=entry.raw,cls=CL().classifyMessage(raw.message);
      try { buffer=await reactCopyMod.downloadWithFallbacks(live.socket,null,{key:raw.key,message:raw.message,sourceJid:jid},cls?.node); } catch {}
      if(chatContext(uid,sourceNumberId,true).socket!==live.socket)throw Error('اتصال الرقم المحدد تغيّر أو انقطع');
      if(buffer?.length)ChatMedia.putChatMedia(uid,sourceNumberId,jid,id,buffer);
    }
    if(!buffer?.length)return {error:'تعذّر جلب الوسائط من واتساب — قد تكون انتهت أو لم تُنزَّل بعد',entry};
    return {buffer,entry};
  }

  // Local UI transcription: the only network recipient of audio is FreeTTS;
  // it never invokes a WhatsApp send, edit, react, or read-receipt operation.
  const transcriptJobs=new Set();
  app.post('/api/wa/chat/transcript',parseJson,archiveGuard(async(uid,req)=>{
    const jid=chatJidOf(req.body?.jid),id=String(req.body?.id||'').trim();
    if(!id||id.length>256)throw Error('معرّف الرسالة غير صالح');
    const {numberId:sourceNumberId}=chatContext(uid,req.body?.sourceNumberId,false);
    if(!privateChatArchive.status().enabled)throw Error('فعّل أرشفة الشات أولاً لحفظ النص في GitHub');
    const key=JSON.stringify([uid,sourceNumberId,jid,id]);
    if(transcriptJobs.has(key))throw Error('يجري تحويل هذه الرسالة بالفعل');
    if(transcriptJobs.size>=2)throw Error('خدمة التحويل مشغولة؛ حاول لاحقاً');
    transcriptJobs.add(key);
    try{
      const archived=await privateChatArchive.read(sourceNumberId,jid);
      if(archived.warning)throw Error('تعذر قراءة الأرشيف؛ حاول لاحقاً');
      const saved=archived.records.find(r=>String(r?.message?.id)===id)?.message;
      const live=CL().getMessage(uid,jid,id,{sourceNumberId});
      const entry=live||saved;
      if(!entry||!['audio','ptt'].includes(entry.type)||entry.viewOnce||entry.revoked)throw Error('الرسالة الصوتية غير متاحة للتحويل');
      let text=String(saved?.transcript||live?.transcript||'').trim();
      if(!text){
        const bytes=Number(entry.fileLength),seconds=Number(entry.seconds);
        if(!Number.isFinite(bytes)||bytes<=0||bytes>15*1024*1024)throw Error('يجب أن يكون حجم الصوت معروفاً ولا يتجاوز 15 ميغابايت');
        const out=await fetchChatMedia(uid,jid,id,sourceNumberId,req);
        if(out.error)throw Error(out.error);
        if(out.buffer.length>15*1024*1024)throw Error('حجم الصوت يتجاوز 15 ميغابايت');
        if(out.entry?.viewOnce||out.entry?.revoked||!['audio','ptt'].includes(out.entry?.type))throw Error('الرسالة غير متاحة للتحويل');
        if(Number.isFinite(seconds)&&seconds>280){
          // Display metadata can be deliberately different. Fail closed if the
          // actual file duration cannot be checked or exceeds the same limit.
          let actual;try{const {getAudioDuration}=await import('@whiskeysockets/baileys/lib/Utils/messages-media.js');actual=await getAudioDuration(out.buffer)}catch{}
          if(!Number.isFinite(actual)||actual<=0||actual>280)throw Error('الحد الأقصى حالياً 4 دقائق و40 ثانية للصوت الواحد، أو تعذّر التحقق من مدته');
        }
        const {speechToText}=await import('./services/media/freetts-stt-client.mjs');
        const result=await speechToText(out.buffer,{mimetype:out.entry.mimetype||'audio/ogg'});
        if(!result.ok)throw Error(result.error||'تعذر تحويل الصوت');
        text=result.text;if(text.length>40000)throw Error('النص الناتج طويل جداً');
      }
      chatContext(uid,sourceNumberId,false);
      await privateChatArchive.setTranscript(sourceNumberId,jid,id,text);
      CL().setTranscript?.(uid,jid,id,text,{sourceNumberId});
      let savedToGithub=false;
      try{await privateChatArchive.runSync();savedToGithub=!privateChatArchive.isPending(sourceNumberId,jid)}catch{}
      return {text,savedToGithub,warning:savedToGithub?'':'النص محفوظ محلياً فقط ولم يتأكد رفعه إلى GitHub؛ اضغط إعادة الحفظ.'};
    } finally {transcriptJobs.delete(key)}
  }));

  app.get("/api/wa/chat/media", guard(async (uid, req, res) => {
    const jid = canonChatJid(req.query?.jid);
    const id = String(req.query?.id || "").trim();
    const out = await fetchChatMedia(uid, jid, id, req.query?.sourceNumberId, req);
    if (out.error) { res.status(404).json({ error: out.error }); return; }
    const mime = out.entry?.mimetype || (out.entry?.type === "image" ? "image/jpeg" : out.entry?.type === "video" ? "video/mp4" : out.entry?.type === "audio" || out.entry?.type === "ptt" ? "audio/ogg" : "application/octet-stream");
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Disposition", `${req.query?.dl === "1" ? "attachment" : "inline"}; filename="${encodeURIComponent(out.entry?.fileName || out.entry?.id || "media")}"`);
    res.setHeader("Cache-Control", "no-store");
    res.end(out.buffer);
  }));

  // زر «تنزيل» في الويب آب ⇒ يُرسل الوسيط إلى محادثة تيليجرام الخاصة بالمالك
  app.post("/api/wa/chat/to-telegram", parseJson, guard(async (uid, req) => {
    const jid = canonChatJid(req.body?.jid);
    const id = String(req.body?.id || "").trim();
    const out = await fetchChatMedia(uid, jid, id, req.body?.sourceNumberId, req);
    if (out.error) throw new Error(out.error);
    const bridge = globalThis.__ALSMANU_TG__;
    if (!bridge?.sendMedia) throw new Error("جسر تيليجرام غير جاهز — أعد تشغيل البوت");
    const kind = out.entry?.viewOnce && (out.entry?.type === "image" || out.entry?.type === "video") ? out.entry.type : (out.entry?.type || "document");
    const caption = `📥 من الويب آب — «${out.entry?.name || ""}»${out.entry?.viewOnce ? " · 👁️ عرض مرة واحدة (بدون غلاف)" : ""}\n${new Date().toLocaleString("ar", { timeZone: "Africa/Khartoum" })}`;
    const res = await bridge.sendMedia(uid, out.buffer, kind === "ptt" ? "audio" : kind, caption, out.entry?.mimetype || null, out.entry?.fileName || null);
    if (!res?.ok) throw new Error((res?.errors || ["فشل الإرسال"]).slice(0, 2).join(" | "));
    return { sent: true, via: res.method, bytes: out.buffer.length };
  }));

  // 🩺 فحص ذاتي: يُثبت هل الرسائل تُسجَّل فعلاً وهل الصنبور يعمل
  app.get("/api/wa/chat/selftest", guard(async (uid,req) => {
    const context=chatContext(uid,req.query?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId},store=CL();
    const chats=store.listChats(uid,scope).slice(0,10),first=chats[0];liveAttach();
    return {sameModule:Boolean(globalThis.__CHATLOG__),sourceNumberId,connected:context.connected,
      chats:chats.map(c=>({jid:c.jid,name:c.name,count:c.count,lastTs:c.lastTs})),
      totalMessages:chats.reduce((n,c)=>n+(c.count || 0),0),
      sample:first?store.listMessages(uid,first.jid,5,scope).map(m=>({id:m.id,type:m.type,viewOnce:m.viewOnce,text:String(m.text || '').slice(0,40),ts:m.ts})):[],
      live:{attached:_liveAttached},tap:{installed:typeof globalThis.__WA_RAW_TAP__==='function'}};
  }));

  // ══════════ [CHATS v8.58.0] قسم «الشات»: كل من راسلك + إضافة برقم + اسم مخصّص ══════════
  // مصدر المحادثات = سجل الرسائل (يسجّل كل رسالة واردة تلقائياً)، ويضيف عليه
  // دفتر الجهات: اسم مخصّص، جهات مضافة يدوياً، وإخفاء محادثة بلا حذفها.
  const _chatPicCache = new Map(); // jid → { at, buffer, type }
  const CHAT_PIC_TTL = 10 * 60 * 1000;

  const directJidNumber = (jid) => Contacts.isLidJid(jid) ? null : Contacts.numberFromJid(jid);
  const directDisplay = (jid) => directJidNumber(jid) ? '+'+directJidNumber(jid) : 'جهة اتصال';
  const archiveContact=(uid,req,source,jid,contact)=>{
    if(!privateChatArchive || !archiveOwner(uid,req) || typeof privateChatArchive.captureContact!=='function')return '';
    try{privateChatArchive.captureContact(source,jid,contact);return ''}catch{return 'تعذر حفظ جهة الاتصال في الأرشيف المحلي'}
  };
  app.get("/api/wa/chats", guard(async (uid, req) => {
    const context=chatContext(uid,req.query?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId};
    const store=CL(),chats=store.listChats(uid,scope),book=Contacts.listContacts(uid,scope);
    let archived=[],archiveWarning='';
    if(privateChatArchive && archiveOwner(uid,req) && typeof privateChatArchive.list==='function'){
      for(const contact of book){const error=archiveContact(uid,req,sourceNumberId,canonChatJid(contact.jid),contact);if(error)archiveWarning=error;}
      try{const result=await privateChatArchive.list(sourceNumberId);archived=result.chats||[];archiveWarning=[archiveWarning,result.warning].filter(Boolean).join(' · ')}
      catch{archiveWarning='تعذر استعادة قائمة الأرشيف؛ حاول مجدداً لاحقاً'}
      chatContext(uid,sourceNumberId,false);
    }
    const map=new Map();
    for(const contact of book){const jid=canonChatJid(contact?.jid);if(Contacts.isChatJid(jid))map.set(jid,{jid,contact});}
    for(const row of archived){const jid=canonChatJid(row?.jid);if(!Contacts.isChatJid(jid))continue;const x=map.get(jid)||{jid};x.archived=row;
      const c=row.contact;if(c && (!x.contact || Number(c.updatedAt||0)>Number(x.contact.updatedAt||0)))x.contact=c;map.set(jid,x);}
    for(const chat of chats){const jid=canonChatJid(chat?.jid);if(!Contacts.isChatJid(jid))continue;const x=map.get(jid)||{jid};x.chat=chat;x.last=store.listMessages(uid,jid,1,scope)[0]||null;map.set(jid,x);}
    const rows=[];for(const {jid,contact,archived:archive,chat,last:recent} of map.values()){
      const previous=archive?.last||null,last=previous&&(!recent||Number(previous.ts||0)>Number(recent.ts||0))?previous:recent;
      rows.push({jid,sourceNumberId,kind:'direct',number:directJidNumber(jid),isLid:Contacts.isLidJid(jid),
        name:contact?.name || last?.name || directDisplay(jid),customName:contact?.name || null,pushName:last?.name || null,
        manual:Boolean(contact?.manual),_hidden:contact?.hidden===true,_contactAt:Number(contact?.updatedAt||0),preview:last?String(last.text || last.type || ''):'',fromMe:Boolean(last?.fromMe),
        lastTs:Number(last?.ts || chat?.lastTs || 0),count:Math.max(Number(chat?.count||0),Number(archive?.count||0)),hasLiveSocket:context.connected});
    }
    const mapping=await resolveKnownLidPhones(context.socket,rows);
    const verifiedContext=chatContext(uid,sourceNumberId,false);
    const unified=coalesceEmptyAliases(rows,verifiedContext.socket===context.socket?mapping:new Map());
    return {ok:true,sourceNumberId,chats:unified,total:unified.length,archiveWarning};
  }));

  app.post("/api/wa/chats/add", parseJson, guard(async (uid, req) => {
    const context=chatContext(uid,req.body?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId};
    const normalized=Contacts.normalizePhone(req.body?.phone);
    if(!/^\d{7,15}$/.test(normalized))throw new Error("رقم غير صالح — اكتب الرقم مع رمز الدولة");
    const name=String(req.body?.name || '').trim();
    let jid=Contacts.jidForPhone(normalized),verified=false;
    if(context.socket && typeof context.socket.onWhatsApp==='function') {
      try {
        const result=await context.socket.onWhatsApp(jid);
        const hit=(result || []).find(row=>row?.exists && row?.jid);
        if(hit && Contacts.isChatJid(canonChatJid(hit.jid))) { jid=canonChatJid(hit.jid);verified=true; }
      } catch {}
    }
    // Recheck ownership after async onWhatsApp; no use of an unrelated socket.
    chatContext(uid,sourceNumberId,false);
    const old=Contacts.getContact(uid,jid,scope);
    const contact=Contacts.upsertContact(uid,jid,{...(name?{name}:old?{}:{name:''}),manual:true,hidden:false},scope);
    const archiveWarning=archiveContact(uid,req,sourceNumberId,jid,contact);
    return {ok:true,verified,sourceNumberId,archiveWarning,message:verified?'تمت الإضافة ✅':'أُضيف الرقم، لكن واتساب لم يؤكّد وجوده الآن — تأكد من رمز الدولة ثم أرسل أول رسالة',
      chat:{jid,sourceNumberId,kind:'direct',number:directJidNumber(jid),isLid:Contacts.isLidJid(jid),
        name:contact.name || directDisplay(jid),customName:contact.name || null,pushName:null,manual:true,
        preview:'',fromMe:false,lastTs:Date.now(),count:0,hasLiveSocket:context.connected}};
  }));
  const restoreContactForEdit=async(uid,req,sourceNumberId,jid)=>{
    const scope={sourceNumberId};if(Contacts.getContact(uid,jid,scope) || !privateChatArchive || !archiveOwner(uid,req) || typeof privateChatArchive.list!=='function')return;
    const result=await privateChatArchive.list(sourceNumberId);chatContext(uid,sourceNumberId,false);
    const contact=(result.chats||[]).find(x=>x.jid===jid)?.contact;
    if(!contact && result.warning)throw Error('تعذر قراءة الأرشيف قبل تعديل جهة الاتصال؛ حاول مجدداً');
    if(contact)Contacts.upsertContact(uid,jid,{name:contact.name,manual:contact.manual,hidden:contact.hidden,addedAt:contact.addedAt},scope);
  };
  app.post("/api/wa/chats/name", parseJson, guard(async (uid, req) => {
    const jid=canonChatJid(req.body?.jid);
    if(!Contacts.isChatJid(jid))throw new Error('معرّف المحادثة غير صالح');
    const {numberId:sourceNumberId}=chatContext(uid,req.body?.sourceNumberId,false);
    const name=String(req.body?.name || '').trim();
    if(name.length>60)throw new Error('الاسم أطول من 60 حرفاً');
    const contact=Contacts.setName(uid,jid,name,{sourceNumberId});
    const archiveWarning=archiveContact(uid,req,sourceNumberId,jid,contact);
    return {ok:true,jid,sourceNumberId,archiveWarning,name:contact.name || null,number:directJidNumber(jid)};
  }));
  app.post("/api/wa/chats/hide", parseJson, guard(async (uid, req) => {
    const jid=canonChatJid(req.body?.jid);
    if(!Contacts.isChatJid(jid))throw new Error('معرّف المحادثة غير صالح');
    const {numberId:sourceNumberId}=chatContext(uid,req.body?.sourceNumberId,false);
    const hidden=req.body?.hidden !== false;
    await restoreContactForEdit(uid,req,sourceNumberId,jid);
    const contact=Contacts.hideChat(uid,jid,hidden,{sourceNumberId});
    const archiveWarning=archiveContact(uid,req,sourceNumberId,jid,contact);
    return {ok:true,jid,sourceNumberId,hidden,archiveWarning};
  }));
  app.get("/api/wa/chats/profile", guard(async (uid, req) => {
    const jid=canonChatJid(req.query?.jid);
    if(!Contacts.isChatJid(jid))throw new Error('معرّف المحادثة غير صالح');
    const context=chatContext(uid,req.query?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId};
    const contact=Contacts.getContact(uid,jid,scope),list=CL().listMessages(uid,jid,150,scope),last=list.at(-1) || null;
    let about=null;
    try { if(context.socket?.fetchStatus)about=(await context.socket.fetchStatus(jid))?.status || null; } catch {}
    chatContext(uid,sourceNumberId,false);
    return {ok:true,jid,sourceNumberId,kind:'direct',number:directJidNumber(jid),isLid:Contacts.isLidJid(jid),
      name:contact?.name || last?.name || directDisplay(jid),customName:contact?.name || null,pushName:last?.name || null,
      about,manual:Boolean(contact?.manual),hasLiveSocket:context.connected,
      pictureUrl:`/api/wa/chats/pic?jid=${encodeURIComponent(jid)}&sourceNumberId=${encodeURIComponent(sourceNumberId)}&v=${Number(contact?.updatedAt || last?.ts || 0)}`,totalMessages:list.length};
  }));
  app.get("/api/wa/chats/pic", async (req,res) => {
    try {
      const uid=resolveUid(req);
      if(!uid){res.status(401).json({error:'غير مصرح'});return;}
      const jid=canonChatJid(req.query?.jid);
      if(!Contacts.isChatJid(jid)){res.status(400).json({error:'معرّف غير صالح'});return;}
      const context=chatContext(uid,req.query?.sourceNumberId,true),sourceNumberId=context.numberId;
      const key=JSON.stringify([String(uid),sourceNumberId,context.phone,jid]);
      const hit=_chatPicCache.get(key);
      if(hit && Date.now()-hit.at<CHAT_PIC_TTL) {res.setHeader('Content-Type',hit.type);res.setHeader('Cache-Control','private, no-store');res.end(hit.buffer);return;}
      const pic=await MemberCard.memberPicture(context.socket,jid,jid);
      if(chatContext(uid,sourceNumberId,true).socket!==context.socket)throw Error('اتصال الرقم المحدد تغيّر');
      if(!pic?.buffer?.length){res.status(404).json({error:'لا توجد صورة'});return;}
      if(_chatPicCache.size>200)_chatPicCache.clear();
      _chatPicCache.set(key,{at:Date.now(),buffer:pic.buffer,type:pic.mimetype || 'image/jpeg'});
      res.setHeader('Content-Type',pic.mimetype || 'image/jpeg');res.setHeader('Cache-Control','private, no-store');res.end(pic.buffer);
    } catch(error) {res.status(error.status || 404).json({error:String(error.message || error)});}
  });

  // ══════════ [AUTO-JOIN v8.56.0] قسم الانضمام التلقائي: إعدادات + معالجة + سجل ══════════
  // المحرّك يعيش في services/wa-auto-join.mjs (سياسة + قرار + سجل)، وهذا القسم
  // يعرضه ويمرّر إليه السوكت الحيّ الذي التقطه البوت من رسالة واردة.
  app.get("/api/wa/auto-join/settings", guard(async (uid) => {
    return AutoJoinRT.snapshot(uid);
  }));

  app.post("/api/wa/auto-join/settings", parseJson, guard(async (uid, req) => {
    const body = req.body || {};
    const patch = {};
    if (body.enabled !== undefined) patch.enabled = body.enabled === true || body.enabled === "true";
    if (body.dailyLimit !== undefined) patch.dailyLimit = Number(body.dailyLimit) || 0;
    if (body.memberThreshold !== undefined) patch.memberThreshold = Number(body.memberThreshold) || 0;
    // ── [v8.98.8] 🔴 سبب «أحفظ فيرجع الحد للصفر» ──────────────────────────
    // الواجهة تُرسل `minMembers` (الحد الأدنى للأعضاء) — والمحرّك يدعمه تماماً
    // في normalizeAutoJoinSettings. لكن **هذا المسار لم يكن يقرأه** فكان يُسقطه
    // بصمت، فيعود الحقل إلى 0 (قيمته الافتراضية) عند كل حفظ.
    // هذا هو العطل الكلاسيكي: الحقل موجود في الواجهة والمحرّك، وغائب في الرابط.
    if (body.minMembers !== undefined) patch.minMembers = Number(body.minMembers) || 0;
    // [v8.98.8] نفس الثغرة في أسماء بديلة كانت تُهمل
    if (body.minMemberCount !== undefined && body.minMembers === undefined) patch.minMembers = Number(body.minMemberCount) || 0;
    if (body.dailyLimit !== undefined && Number(body.dailyLimit) < 0) patch.dailyLimit = 0;
    if (body.requireJoinRequest !== undefined) patch.requireJoinRequest = body.requireJoinRequest === true || body.requireJoinRequest === "true";
    if (body.notifyTelegram !== undefined) patch.notifyTelegram = body.notifyTelegram === true || body.notifyTelegram === "true";
    // [v8.98.8] 🎉 خيارات الترحيب (ميزة v8.98.8)
    if (body.welcomeEnabled !== undefined) patch.welcomeEnabled = body.welcomeEnabled === true || body.welcomeEnabled === "true";
    if (body.welcomeText !== undefined) patch.welcomeText = String(body.welcomeText || "").slice(0, 1000);
    if (body.welcomeCount !== undefined) patch.welcomeCount = Math.max(1, Math.min(200, Number(body.welcomeCount) || 50));
    if (body.welcomeDelayMs !== undefined) patch.welcomeDelayMs = Math.max(0, Math.min(2000, Number(body.welcomeDelayMs) || 0));
    // [v8.100.0] 🚪 الخروج التلقائي من القروبات المقفلة (شات المشرفين فقط)
    // بدون هذا الربط كان الحقل موجوداً في المحرّك والواجهة لكنه يُسقط عند الحفظ
    // (نفس عطل minMembers الكلاسيكي) ⇒ الميزة تبدو غير شغالة.
    if (body.leaveLockedEnabled !== undefined) patch.leaveLockedEnabled = body.leaveLockedEnabled === true || body.leaveLockedEnabled === "true";
    if (body.leaveLockedMode !== undefined) patch.leaveLockedMode = ["announcement", "locked", "both"].includes(String(body.leaveLockedMode)) ? String(body.leaveLockedMode) : "announcement";
    AutoJoinRT.engine.saveAutoJoinSettings(uid, patch);
    return { ok: true, ...AutoJoinRT.snapshot(uid) };
  }));

  // [v8.100.0] 🚪 القائمة الجانبية: مجموعات خرجنا منها لأن شاتها مقفل —
  // زر «إعادة السماح بالانضمام» يحذفها منها فتعود قابلة للانضمام.
  app.post("/api/wa/auto-join/left-groups/remove", parseJson, guard(async (uid, req) => {
    const jid = String(req.body?.jid || "").trim();
    if (!jid) throw new Error("أرسل معرّف المجموعة");
    AutoJoinRT.engine.clearLeftGroup(uid, jid);
    return { ok: true, ...AutoJoinRT.snapshot(uid) };
  }));

  // «انضم الآن»: نص يحتوي رابط دعوة أو رمزاً مباشراً
  // ── [v8.98.8] 🎉 مسارات الترحيب المتكرر ──────────────────────────────────
  // إرسال تجريبي مباشر إلى مجموعة (للاختبار أو لطلب معلّق قُبل لاحقاً)
  app.post("/api/wa/auto-join/welcome/test", parseJson, guard(async (uid, req) => {
    const raw = String(req.body?.groupId || "").trim();
    const count = req.body?.count != null ? Number(req.body.count) : null;
    const text = req.body?.text != null ? String(req.body.text) : null;
    if (!raw) throw new Error("أرسل معرّف المجموعة (@g.us) أو رابط دعوة");

    // رابط دعوة ⇒ نحلّه أولاً (نفس منطق الإضافة)
    let gid = raw;
    if (!gid.endsWith("@g.us")) {
      const m = raw.match(new RegExp("chat[.]whatsapp[.]com/(?:invite/)?([A-Za-z0-9_-]{6,80})"));
      if (!m) throw new Error("معرّف غير صالح — الصق معرّفاً ينتهي بـ@g.us أو رابط دعوة");
      const info = await AutoJoinRT.engine.inspectInvite(
        AutoJoinRT.sockForUid ? AutoJoinRT.sockForUid(uid) : null, m[1]
      ).catch(() => null);
      if (info?.id) gid = info.id;
      else {
        // نجرب عبر محرك الانضمام للتحقق
        const pv = await AutoJoinRT.processNow({ uid, text: raw, welcome: false }).catch(() => null);
        const acc = pv?.accepted?.[0];
        if (acc?.jid) gid = acc.jid;
        else throw new Error("تعذّر تحويل الرابط إلى معرّف مجموعة — انضم إليها أولاً");
      }
    }

    const run = await AutoJoinRT.sendWelcomeNow({ uid, groupId: gid, count, text });
    return {
      ok: !!run.ok, sent: run.sent, failed: run.failed,
      error: run.error || null, stoppedEarly: !!run.stoppedEarly,
      groupId: gid, ...AutoJoinRT.snapshot(uid),
    };
  }));

  // آخر سجلات الترحيب
  app.get("/api/wa/auto-join/welcome/log", guard(async (uid) => {
    const s = AutoJoinRT.engine.getAutoJoinSettings(String(uid));
    return { log: Array.isArray(s.welcomeLog) ? s.welcomeLog.slice(-50).reverse() : [] };
  }));

  app.post("/api/wa/auto-join/process", parseJson, guard(async (uid, req) => {
    const raw = String(req.body?.text || req.body?.code || "").trim();
    if (!raw) throw new Error("ألصق رابط الدعوة أو رمزه أولاً");
    const text = /^[A-Za-z0-9_-]{6,80}$/.test(raw) ? ("chat.whatsapp.com/" + raw) : raw;
    const out = await AutoJoinRT.processNow({ uid, text });
    if (!out.ok) throw new Error(out.error || "تعذّر تنفيذ الانضمام");
    return { ok: true, accepted: out.accepted || [], skipped: out.skipped || [], failed: out.failed || [], ...AutoJoinRT.snapshot(uid) };
  }));

  app.get("/api/wa/auto-join/history", guard(async (uid, req) => {
    const limit = Math.min(500, Math.max(1, Number(req.query?.limit) || 200));
    const rows = AutoJoinRT.engine.getAutoJoinHistory(uid, { limit, status: String(req.query?.status || "") });
    const counts = { joined: 0, pending: 0, skipped: 0, failed: 0 };
    for (const row of AutoJoinRT.engine.getAutoJoinHistory(uid, { limit: 500 })) if (counts[row.status] !== undefined) counts[row.status] += 1;
    return { ok: true, rows, counts, total: rows.length };
  }));

  app.post("/api/wa/auto-join/history/clear", parseJson, guard(async (uid) => {
    return { ok: true, ...AutoJoinRT.engine.clearAutoJoinHistory(uid), ...AutoJoinRT.snapshot(uid) };
  }));

  // معاينة دعوة قبل الانضمام (عدد الأعضاء + هل تتطلب موافقة)
  app.get("/api/wa/auto-join/preview", guard(async (uid, req) => {
    const raw = String(req.query?.code || "").trim();
    if (!raw) throw new Error("رمز الدعوة مطلوب");
    const sock = AutoJoinRT.sockForUid(uid);
    if (!sock) throw new Error("واتساب غير متصل — لا يوجد سوكت حيّ بعد. أرسل رسالة واحدة من البوت لتثبيته.");
    const out = await AutoJoinRT.engine.inspectInvite(sock, raw);
    if (!out.ok) throw new Error(out.error || "تعذّر جلب معاينة الدعوة");
    return { ok: true, metadata: out.metadata, skip: AutoJoinRT.engine.joinSkipReason(AutoJoinRT.engine.getAutoJoinSettings(uid), out.metadata) };
  }));

  // Account management always requires an explicit owner token, even in open-webapp mode.
  const pagesAccountGuard = (handler) => async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    try {
      const token=String(req.headers?.['x-webapp-token'] || '');
      const uid=token && userForToken(token);
      if (!uid || String(uid)!==String(ownerUid())) return res.status(401).json({ok:false,error:'يجب تسجيل الدخول بحساب المالك'});
      const result=await handler(req);
      return res.status(result?.ok===false ? (result.status||400) : 200).json(result);
    } catch (error) { return res.status(400).json({ok:false,error:error?.message||'تعذر تعديل الحساب'}); }
  };
  app.get('/api/webapp/account', pagesAccountGuard(() => pagesAccountDetails()));
  app.post('/api/webapp/account/name', parseJson, pagesAccountGuard(req => pagesAccountSetName(req.body?.name)));
  app.post('/api/webapp/account/password', parseJson, pagesAccountGuard(req => pagesAccountChangePassword(req.body?.currentPassword,req.body?.newPassword)));

  // Password remains server-side in bol; the browser receives a revocable device credential.
  app.post('/api/webapp/password-login', parseJson, (req,res) => {
    res.setHeader('Cache-Control','no-store');
    try { const out=pagesPasswordLogin(req.body?.password); res.status(out.ok ? 200 : out.status).json(out); }
    catch { res.status(500).json({ok:false,error:'تعذر حفظ جلسة الجهاز'}); }
  });

  // [v8.49.0] تشخيص المصادقة: افتح /api/webapp/whoami?token=… لتعرف السبب بالضبط
  app.get("/api/webapp/whoami", (req, res) => {
    try {
      const raw = String(req.query?.token || req.headers?.["x-webapp-token"] || "");
      const uid = userForToken(raw);
      let open = true;
      try { open = webappOpenWithoutToken(); } catch {}
      res.json({
        ok: true,
        tokenPresent: Boolean(raw),
        tokenLength: raw.length,
        tokenValid: Boolean(uid),
        uid: uid || null,
        openWithoutToken: open,
        effectiveUid: resolveUid(req),
        isolation: "strict", // [v8.80.0] كل مستخدم يرى بياناته فقط
        hint: uid ? "التوكن صالح" : "التوكن غير معروف ⇒ مرفوض 401 (لا تُمنح هوية أحد بلا توكن)",
      });
    } catch (e) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // تشخيص الرابط الموحّد — لا يعرض أي أساس محلي أو IP:PORT.
  app.get("/api/webapp/link", async (_req, res) => {
    const out = { ok: true, base: null, provider: null, verified: false, probe: null };
    try {
      const T = await import("./tunnel.mjs");
      out.provider = T.tunnelProvider?.() || null;
      out.base = webappBaseUrl();
      out.verified = Boolean(out.base && T.tunnelHealth?.().verified === true);
    } catch (e) { out.error = String(e?.message || e); }
    if (out.base && out.verified) {
      try {
        const t0 = Date.now();
        const r = await fetch(out.base + "/healthz", { signal: AbortSignal.timeout(8000) });
        const body = await r.json().catch(() => null);
        out.probe = { status: r.status, ok: body?.ok === true, ms: Date.now() - t0 };
        if (!r.ok || body?.ok !== true) { out.base = null; out.verified = false; }
      } catch (e) { out.base = null; out.verified = false; out.probe = { error: String(e?.message || e) }; }
    }
    res.json(out);
  });

  // [v8.53.0] تشخيص سجل المحادثة — يكشف فوراً إن كانت الرسائل تُخزَّن بمُعرّف آخر
  app.get("/api/wa/chat/debug", guard(async (uid,req) => {
    const context=chatContext(uid,req.query?.sourceNumberId,false),sourceNumberId=context.numberId,scope={sourceNumberId};
    const jid=canonChatJid(req.query?.jid || '');
    if(jid && !isChatJid(jid))throw Error('معرّف المحادثة غير صالح');
    const messages=jid?CL().listMessages(uid,jid,5,scope):[];
    return {ok:true,jid:jid || null,requestedUid:String(uid),sourceNumberId,connected:context.connected,
      chats:CL().listChats(uid,scope).length,messages:messages.length,last:messages.at(-1)?.text || null,
      tapInstalled:typeof globalThis.__WA_RAW_TAP__==='function'};
  }));

  registerGroupWorldWebApp(app, parseJson, guard);

  console.log("[WEBAPP] ✅ واجهة إدارة التحويلات جاهزة على /webapp");
}

// ═══════════════════════════════════════════════════════════════════
// صفحة الويب — واجهة عربية RTL احترافية مناسبة للهاتف
// ═══════════════════════════════════════════════════════════════════
const HTML_PAGE = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#171331">
<script src="/theme.js"></script>
<script src="/fonts.js?v=1"></script>
<link rel="stylesheet" href="/fonts.css?v=1">
<link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/chat-design.css?v=2">
<link rel="stylesheet" href="/nav-shell.css?v=1">
<title>لوحة البوت</title>
<script>window.__TG_READY__=0;</script>
<script async src="https://telegram.org/js/telegram-web-app.js" onload="window.__TG_READY__=1" onerror="window.__TG_READY__=1"></script>
<link rel="stylesheet" href="/auto-replies.css">
<script defer src="/sitegen-web.js"></script>
<script defer src="/settings-web.js?v=chat-design1" onload="if (typeof TAB !== 'undefined' && TAB === 'settings') render()"></script>
<script defer src="/member-manager.js" onload="if (typeof TAB !== 'undefined' && TAB === 'members') render()"></script>
<script defer src="/schedule-web.js?v=compact9" onload="if (typeof TAB !== 'undefined' && TAB === 'schedule') render()"></script>
<script defer src="/messages-web.js?v=compact9" onload="if (typeof TAB !== 'undefined' && TAB === 'messages') render()"></script>
<script defer src="/number-info-web.js?v=palette8"></script>
<script defer src="/my-msgs-web.js?v=palette8" onload="if (typeof TAB !== 'undefined' && TAB === 'mymsgs') render()"></script>
<script defer src="/ai-web.js" onload="if (typeof TAB !== 'undefined' && TAB === 'ai') render()"></script>
<script defer src="/status-web.js" onload="if (typeof TAB !== 'undefined' && TAB === 'status') render()"></script>
<script defer src="/auto-join-web.js?v=8.100.0" onload="if (typeof TAB !== 'undefined' && TAB === 'autoJoin') render()"></script>
<script defer src="/auto-replies.js" onload="if (typeof TAB !== 'undefined' && TAB === 'replies') render()"></script>
<style>
:root{
  --bg:#0a0e1a;--card:#141927;--card2:#1c2436;--line:#252e45;
  --txt:#eef2fa;--mut:#94a3c0;--acc:#34d399;--accD:#052e22;
  --ok:#34d399;--warn:#fbbf24;--del:#f87171;--r:16px;
}
*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{background:var(--bg);color:var(--txt);font-family:-apple-system,'Segoe UI',Tahoma,Arial,sans-serif;min-height:100%}
body{padding-bottom:88px;font-size:15px;line-height:1.5}
.hdr{position:sticky;top:0;z-index:20;background:rgba(10,14,26,.92);backdrop-filter:blur(12px);padding:16px 18px 10px;border-bottom:1px solid var(--line)}
.hdr h1{font-size:18px;font-weight:800;display:flex;align-items:center;gap:8px;letter-spacing:-.2px}
.hdr .sub{color:var(--mut);font-size:12.5px;margin-top:3px}
.dot{width:9px;height:9px;border-radius:50%;display:inline-block;flex-shrink:0}
.dot.on{background:var(--ok);box-shadow:0 0 0 3px rgba(52,211,153,.18)}
.dot.off{background:var(--del);box-shadow:0 0 0 3px rgba(248,113,113,.15)}
.srch{margin:14px 18px 0;position:relative}
.srch input{width:100%;background:var(--card);border:1.5px solid var(--line);border-radius:var(--r);padding:13px 44px 13px 14px;color:var(--txt);font-size:14.5px;outline:none;transition:border-color .18s}
.srch input::placeholder{color:#5b6a8a}
.srch input:focus{border-color:var(--acc)}
.srch .ic{position:absolute;right:15px;top:50%;transform:translateY(-50%);color:var(--mut);font-size:15px;pointer-events:none}
.container{padding:0 18px}
/* [AJ-OVERFLOW v8.61.0] أي قسم يعرض بيانات طويلة (روابط/أسماء) يجب ألا يوسّع الصفحة */
#view,#view>*{min-width:0;max-width:100%}
#view{overflow-x:clip}
#view table{max-width:100%}
#view td,#view th{overflow-wrap:anywhere}
#view pre,#view code{overflow-x:auto;max-width:100%}
.tabs{display:flex;gap:4px;margin:12px 18px 14px;background:var(--card);border-radius:var(--r);padding:4px;border:1px solid var(--line)}
.tab{flex:1;text-align:center;padding:10px 4px;border-radius:12px;color:var(--mut);font-size:13.5px;font-weight:700;cursor:pointer;transition:background .15s,color .15s;border:none;background:none}
.tab.act{background:var(--acc);color:var(--accD)}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:14px 15px;margin-bottom:10px;transition:border-color .15s}
.card:active{border-color:#31405f}
.row{display:flex;align-items:center;gap:13px}
.avatar{width:48px;height:48px;border-radius:14px;background:var(--card2);display:flex;align-items:center;justify-content:center;font-size:21px;flex-shrink:0;overflow:hidden;border:1px solid var(--line)}
.avatar img{width:100%;height:100%;object-fit:cover}
.grow{flex:1;min-width:0}
.nm{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.1px}
.meta{color:var(--mut);font-size:12.5px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:5px}
.btn{border:none;border-radius:13px;padding:11px 16px;font-size:14px;font-weight:700;cursor:pointer;transition:opacity .15s,transform .1s;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.btn:active{transform:scale(.97);opacity:.9}
.btn-p{background:var(--acc);color:var(--accD)}
.btn-s{background:var(--card2);color:var(--txt);border:1px solid var(--line)}
.btn-d{background:rgba(248,113,113,.12);color:var(--del)}
.btn-sm{padding:8px 13px;font-size:13px;border-radius:11px}
.btn-ic{width:42px;height:42px;padding:0;border-radius:13px;font-size:17px;flex-shrink:0}
.btn:disabled{opacity:.45;pointer-events:none}
.fab{position:fixed;bottom:18px;left:18px;right:18px;z-index:25}
.fab .btn{width:100%;padding:15px;font-size:15.5px;border-radius:var(--r);box-shadow:0 10px 30px rgba(52,211,153,.28)}
.empty{text-align:center;color:var(--mut);padding:52px 24px;font-size:14px;line-height:2}
.empty .big{font-size:44px;margin-bottom:10px;opacity:.85}
.sw{position:relative;width:48px;height:28px;flex-shrink:0}
.sw input{opacity:0;width:0;height:0}
.sw .sl{position:absolute;inset:0;background:var(--card2);border:1px solid var(--line);border-radius:28px;cursor:pointer;transition:background .18s,border-color .18s}
.sw .sl:before{content:"";position:absolute;width:20px;height:20px;right:3px;top:3px;background:var(--mut);border-radius:50%;transition:transform .18s,background .18s}
.sw input:checked+.sl{background:rgba(52,211,153,.22);border-color:var(--ok)}
.sw input:checked+.sl:before{background:var(--ok);transform:translateX(-19px)}
.sheet-bg{position:fixed;inset:0;background:rgba(4,7,14,.68);z-index:40;opacity:0;pointer-events:none;transition:opacity .22s}
.sheet-bg.open{opacity:1;pointer-events:auto}
.sheet{position:fixed;bottom:0;left:0;right:0;z-index:50;background:var(--card);border-radius:24px 24px 0 0;max-height:88vh;overflow-y:auto;transform:translateY(105%);transition:transform .28s cubic-bezier(.32,.9,.35,1);padding:10px 18px 28px;border-top:1px solid var(--line)}
.sheet.open{transform:translateY(0)}
.sheet .grip{width:42px;height:4.5px;background:var(--line);border-radius:4px;margin:8px auto 16px}
.sheet h2{font-size:17px;font-weight:800;margin-bottom:16px;letter-spacing:-.2px}
.fld{margin-bottom:15px}
.fld label{display:block;color:var(--mut);font-size:12.5px;margin-bottom:7px;font-weight:700}
.fld input[type=text]{width:100%;background:var(--card2);border:1.5px solid var(--line);border-radius:13px;padding:12px 14px;color:var(--txt);font-size:14.5px;outline:none;transition:border-color .18s}
.fld input[type=text]:focus{border-color:var(--acc)}
.fld textarea{width:100%;min-height:140px;resize:vertical;background:var(--card2);border:1.5px solid var(--line);border-radius:13px;padding:12px 14px;color:var(--txt);font:inherit;font-size:14.5px;outline:none;transition:border-color .18s}
.fld textarea:focus{border-color:var(--acc)}
.pick{max-height:230px;overflow-y:auto;background:var(--card2);border:1px solid var(--line);border-radius:13px}
.pick .it{display:flex;align-items:center;gap:11px;padding:12px 14px;border-bottom:1px solid var(--line);cursor:pointer;font-size:14px;transition:background .12s}
.pick .it:last-child{border-bottom:none}
.pick .it .chk{width:21px;height:21px;border-radius:7px;border:2px solid #37456a;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0;color:transparent;transition:background .15s,border-color .15s}
.pick .it.sel .chk{background:var(--acc);border-color:var(--acc);color:var(--accD)}
.pick .it.sel{color:var(--acc);background:rgba(52,211,153,.06)}
.flags{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.flag{display:flex;align-items:center;gap:8px;background:var(--card2);border:1.5px solid var(--line);border-radius:13px;padding:11px 13px;font-size:13px;cursor:pointer;transition:border-color .15s,color .15s}
.flag.on{border-color:var(--acc);color:var(--acc);background:rgba(52,211,153,.06)}
.toast{position:fixed;bottom:98px;left:50%;transform:translateX(-50%) translateY(16px);background:#202b42;border:1px solid #31405f;color:var(--txt);padding:12px 20px;border-radius:14px;font-size:14px;z-index:99;opacity:0;transition:opacity .22s,transform .22s;max-width:88vw;text-align:center;box-shadow:0 10px 34px rgba(0,0,0,.5)}
.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
.badge{font-size:11px;padding:3px 10px;border-radius:20px;font-weight:800}
.badge.on{background:rgba(52,211,153,.14);color:var(--ok)}
.badge.off{background:rgba(248,113,113,.12);color:var(--del)}
.prev{border:1.5px dashed var(--acc);background:rgba(52,211,153,.05)}
.spin{display:inline-block;width:15px;height:15px;border:2px solid rgba(148,163,192,.4);border-top-color:var(--acc);border-radius:50%;animation:sp .7s linear infinite;vertical-align:middle}
@keyframes sp{to{transform:rotate(360deg)}}
.group-message-toggle{display:flex;align-items:center;gap:9px;margin:12px 0;color:var(--txt);font-size:13px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
.chip{background:var(--card2);border:1px solid var(--line);border-radius:20px;padding:4px 11px;font-size:11.5px;color:var(--mut);font-weight:600}
.hide{display:none!important}
.sechead{display:flex;align-items:center;justify-content:space-between;margin:2px 0 12px;gap:10px}
.sechead .t{font-size:13.5px;font-weight:800;color:var(--mut)}
.cnt{display:inline-flex;align-items:center;gap:4px;background:var(--card2);border:1px solid var(--line);border-radius:20px;padding:2px 10px;font-size:11.5px;color:var(--mut);font-weight:700;flex-shrink:0}
.group-card{cursor:pointer}
.group-detail-block{background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:13px;margin:0 0 12px}
.group-detail-title{font-size:13px;font-weight:800;margin-bottom:8px}
.group-detail-line{font-size:13px;color:var(--mut);line-height:1.8;overflow-wrap:anywhere}
.group-option{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--line)}
.group-member-list{max-height:230px;overflow:auto}
.group-member{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px}
.group-invite-value{font-size:12px;color:var(--mut);overflow-wrap:anywhere;line-height:1.7;margin-top:8px}
.group-card:hover,.group-card:focus-visible{border-color:var(--acc);outline:none}
.auto-post-item{background:rgba(10,14,26,.45);border:1px solid var(--line);border-radius:13px;padding:12px;margin-top:9px}
.auto-post-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.auto-post-actions .btn{flex:1 1 auto}
.auto-post-form{margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}
.auto-post-preview{font-size:12px;line-height:1.8;overflow-wrap:anywhere;margin-top:8px;color:var(--mut)}
.auto-post-preview a{color:var(--acc);text-decoration:underline}
.auto-post-error{color:var(--del);font-size:12px;margin-top:6px;overflow-wrap:anywhere}

/* A calmer, brighter interface with comfortable touch targets. */
:root{--bg:#100f23;--card:#1d1a38;--card2:#272341;--line:#40395d;--txt:#f8f5ff;--mut:#b6aecf;--acc:#b8a1ff;--accD:#211546;--ok:#65e0bd;--r:18px}
html,body{background:var(--bg)}
body{background:radial-gradient(ellipse at 5% 0%,rgba(192,141,255,.18),transparent 28rem),radial-gradient(ellipse at 95% 26%,rgba(65,196,191,.09),transparent 30rem),var(--bg);background-attachment:fixed}
.hdr{background:rgba(25,20,48,.92);padding:15px 18px 12px;border-bottom:1px solid rgba(191,167,255,.18)}
.brandline{display:flex;align-items:center;gap:11px}.brandicon{display:grid;place-items:center;width:43px;height:43px;border-radius:15px;background:linear-gradient(135deg,#f1b3dc,#a894ff);color:#28153e;font-size:24px;box-shadow:0 8px 28px #9c75ef4d}
.brandeyebrow{font-size:11px;color:#d5b5ff;letter-spacing:.03em}.hdr h1{font-size:19px}.header-refresh{margin-inline-start:auto;border:1px solid var(--line);background:var(--card2);color:var(--txt);width:42px;height:42px;border-radius:14px;font-size:23px;cursor:pointer}
.srch input{box-shadow:0 10px 28px #06041722}.tabs{gap:5px;background:#1d1936;border-radius:18px}.tab{min-height:46px}.tab.act{background:linear-gradient(135deg,#c2aaff,#9f8df3);color:#241642;box-shadow:0 4px 15px #9679ef55}
.card{background:linear-gradient(135deg,#25203f,#1d1a36);box-shadow:0 10px 28px #08041336;transition:transform .18s,border-color .18s}.card:hover{border-color:#806fb5;transform:translateY(-2px)}
.btn{min-height:44px}.btn-p{background:linear-gradient(135deg,#d3b3ff,#a894ff);color:#211438}.btn-s{background:#302a4d}.fab{max-width:620px;margin:auto}.fab .btn{box-shadow:0 10px 30px #9470ef55}
.sheet{background:#1c1935;box-shadow:0 -18px 70px #05031099;scroll-behavior:smooth}.group-detail-block{background:#25213d;box-shadow:0 8px 22px #0603172b;scroll-margin-top:14px}.group-detail-title{color:#eee5ff}.auto-post-item{background:#1c1a34}
.group-shortcuts{display:flex;gap:8px;overflow-x:auto;padding:6px 0 14px;scrollbar-width:thin}.group-shortcuts button{flex:none;min-height:38px;padding:8px 12px;background:#373052;color:#e9e0ff;border:1px solid #5a4e80;border-radius:999px;font-size:12px;cursor:pointer}.group-shortcuts button:focus-visible,.btn:focus-visible,.tab:focus-visible{outline:3px solid #efc7ff;outline-offset:2px}
.group-description{white-space:pre-wrap}.group-detail-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}
.fld select,.fld input[type=number]{width:100%;background:var(--card2);border:1.5px solid var(--line);border-radius:13px;padding:12px;color:var(--txt);font:inherit}
@media(min-width:760px){.hdr,.srch,.tabs,.container{padding-left:max(24px,calc((100% - 1000px)/2));padding-right:max(24px,calc((100% - 1000px)/2))}.srch,.tabs{margin-left:0;margin-right:0}.sheet{left:50%;right:auto;width:min(760px,96vw);transform:translate(-50%,105%)}.sheet.open{transform:translate(-50%,0)}}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;animation-duration:.01ms!important;transition-duration:.01ms!important}}

.dash-card{text-align:right;color:var(--txt);cursor:pointer;font:inherit}.dash-card strong,.dash-card small{display:block}.dash-card small{margin-top:8px;opacity:.75}.msg-hero,.msg-links,.msg-actions{display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin:14px 0}.msg-grid,.msg-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px}.msg-panel{background:var(--card,#1c2536);border:1px solid #ffffff22;border-radius:16px;padding:16px;margin:12px 0}.msg-panel h2{font-size:18px}.msg-field,.msg-toggle{display:flex;gap:8px;margin:12px 0}.msg-field{flex-direction:column}.msg-field textarea,.msg-field input,.msg-field select{width:100%;padding:10px;background:#101827;color:#fff;border:1px solid #ffffff33;border-radius:9px}.msg-toggle{justify-content:space-between}.msg-toggle small,.msg-list-item small{display:block;opacity:.7}.msg-list-item{display:flex;justify-content:space-between;gap:10px;padding:10px;border-bottom:1px solid #ffffff22;overflow-wrap:anywhere}
.tabs{overflow-x:auto;overscroll-behavior-inline:contain;max-width:calc(100% - 36px);scrollbar-width:thin}.tab{flex:0 0 auto;white-space:nowrap;padding-inline:12px}@media(min-width:760px){.tabs{max-width:100%}}
.mm-summary,.mm-actions,.mm-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.mm-head{justify-content:space-between}.mm-summary span,.mm-status{padding:7px 10px;border-radius:999px;background:#ffffff12;font-size:12px}.mm-caution{line-height:1.7;color:#e7d3a4;font-size:12px}.mm-confirm{display:flex;gap:10px;align-items:center;margin:14px 0}.mm-row{display:flex;justify-content:space-between;gap:10px;padding:10px;border-bottom:1px solid #ffffff18;overflow-wrap:anywhere}.mm-search{width:100%;padding:10px;margin-top:12px;border-radius:10px;background:#111426;color:#fff;border:1px solid #ffffff33}.mm-job{padding:14px;margin:10px 0;border:1px solid #ffffff20;border-radius:14px}.mm-job progress{width:100%;margin:10px 0;accent-color:#bea6ff}.mm-job small{color:#bdb5d2}.mm-job p{font-size:12px;color:#e1cf9d}.mm-actions .btn{min-height:39px}
</style>
</head>
<body>
<div class="hdr">
  <div class="brandline"><span class="brandicon" aria-hidden="true">✦</span><div class="brand-copy"><span class="brandeyebrow">لوحة البوت</span><h1>إدارة واتساب <span class="dot off" id="waDot"></span></h1></div><button class="header-refresh" type="button" onclick="load()" aria-label="تحديث البيانات">↻</button></div>
  <div class="sub" id="subTitle">جارٍ التحميل…</div>
</div>

<div class="srch">
  <input id="srchIn" type="text" placeholder="ابحث عن مجموعة أو قناة أو قاعدة…" autocomplete="off">
  <span class="ic">🔍</span>
</div>

<div class="tabs" role="navigation" aria-label="أقسام لوحة البوت">
  <button class="tab" data-tab="dashboard" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></svg></span><span class="tab-label">الرئيسية</span></button>
  <button class="tab act" data-tab="rules" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4H5v16h14V4h-3M9 3h6v3H9zM8 11h8M8 15h8"/></svg></span><span class="tab-label">القواعد</span></button>
  <button class="tab" data-tab="channels" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="m9 3 3 3 3-3M9 21h6"/></svg></span><span class="tab-label">القنوات</span></button>
  <button class="tab" data-tab="status" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8" stroke-dasharray="7 3"/><path d="M12 8v4l3 2"/></svg></span><span class="tab-label">الحالات</span></button>
  <button class="tab" data-tab="members" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5"/></svg></span><span class="tab-label">مركز الأعضاء</span></button>
  <button class="tab" data-tab="groups" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 14a5 5 0 0 1 5 5"/></svg></span><span class="tab-label">المجموعات</span></button>
  <button class="tab" data-tab="chats" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg></span><span class="tab-label">الشات</span></button>
  <button class="tab" data-tab="replies" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 8H9L5 12l4 4h11"/><path d="M4 4v16"/></svg></span><span class="tab-label">الردود</span></button>
  <button class="tab" data-tab="schedule" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6M16 3v6M4 11h16M9 16h3"/></svg></span><span class="tab-label">الجدولة</span></button>
  <button class="tab" data-tab="ai" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 2 7 7 3-7 3-2 7-2-7-7-3 7-3 2-7ZM19 3v4M17 5h4"/></svg></span><span class="tab-label">الذكاء</span></button>
  <button class="tab" data-tab="messages" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg></span><span class="tab-label">الرسائل</span></button>
  <button class="tab" data-tab="mymsgs" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12H9l-5 4z"/><path d="m9 10 2 2 4-4"/></svg></span><span class="tab-label">رسائلي</span></button>
  <button class="tab" data-tab="autoJoin" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg></span><span class="tab-label">الانضمام التلقائي</span></button>
  <button class="tab" data-tab="sessions" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 5h4M11 19h2"/></svg></span><span class="tab-label">ربط الجلسة</span></button>
  <button class="tab" data-tab="settings" type="button"><span class="tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg></span><span class="tab-label">الإعدادات</span></button>
</div>

<div class="container">
  <div id="chPreview" class="hide"></div>
  <div id="view"></div>
</div>

<div class="fab" id="fab">
  <button class="btn btn-p" onclick="openRuleSheet()">➕ قاعدة تحويل جديدة</button>
</div>

<div class="sheet-bg" id="sheetBg" onclick="closeSheet()"></div>
<div class="sheet" id="sheet"></div>
<div class="toast" id="toast"></div>

<style>
/* ═══ مركز المجموعات v8.54 — RTL / mobile-first ═══ */
.gg-shell{display:grid;gap:15px;padding-bottom:22px}
.gg-hero{position:relative;overflow:hidden;border:1px solid #ffffff18;border-radius:25px;padding:21px 20px;background:radial-gradient(120% 180% at 100% 0%,#2563eb35,transparent 48%),linear-gradient(135deg,#17243e,#12182a 58%,#211b3d);box-shadow:0 18px 42px #02061766}
.gg-hero:after{content:"";position:absolute;width:190px;height:190px;left:-75px;bottom:-110px;border-radius:50%;background:#34d39918;filter:blur(4px);pointer-events:none}
.gg-hero-content{position:relative;z-index:1;display:flex;align-items:flex-start;justify-content:space-between;gap:15px}
.gg-eyebrow{color:#93c5fd;font-size:11px;font-weight:800;letter-spacing:.35px;margin-bottom:5px}
.gg-hero h2{font-size:22px;line-height:1.25;letter-spacing:-.5px}
.gg-hero p{margin-top:7px;color:#b6c4dc;font-size:12.5px;max-width:560px}
.gg-connection{display:inline-flex;align-items:center;gap:7px;padding:8px 11px;border-radius:999px;background:#02061755;border:1px solid #ffffff1d;color:#dbeafe;font-size:11px;font-weight:800;white-space:nowrap}
.gg-connection .dot{width:8px;height:8px}
.gg-stats{position:relative;z-index:1;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:18px}
.gg-stat{min-width:0;padding:10px 11px;border:1px solid #ffffff14;border-radius:15px;background:#ffffff0d}
.gg-stat b{display:block;font-size:18px;line-height:1.1;color:#f8fbff}
.gg-stat span{display:block;margin-top:4px;color:#9fb0cb;font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gg-toolbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.gg-actions-main{display:flex;gap:8px;flex-wrap:wrap;flex:1}
.gg-pill{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid #ffffff1b;background:linear-gradient(180deg,#ffffff14,#ffffff08);color:inherit;border-radius:13px;padding:10px 13px;font:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:transform .15s,border-color .15s,box-shadow .15s;box-shadow:0 4px 14px #0000001f}
.gg-pill b{font-size:15px;line-height:1}
.gg-pill:hover{transform:translateY(-1px);border-color:#7dd3fc66;box-shadow:0 8px 20px #00000030}
.gg-pill:active{transform:translateY(0)}
.gg-pill.primary{background:linear-gradient(135deg,#34d399,#22c55e);color:#052e22;border-color:#6ee7b7;box-shadow:0 9px 22px #10b9812e}
.gg-pill:disabled{opacity:.55;pointer-events:none}
.gg-count{margin-inline-start:auto;color:#a9b8d0;font-size:12px;font-weight:700;white-space:nowrap}
.gg-filters{display:flex;gap:7px;overflow-x:auto;padding:1px 0 2px;scrollbar-width:none}
.gg-filters::-webkit-scrollbar{display:none}
.gg-filter{border:1px solid #ffffff18;background:#ffffff08;color:#9fb0cb;border-radius:999px;padding:8px 12px;font:inherit;font-size:11.5px;font-weight:800;white-space:nowrap;cursor:pointer}
.gg-filter.active{background:#2563eb2e;border-color:#60a5fa88;color:#dbeafe}
.gc-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:13px;align-items:start}
.gc-card{box-sizing:border-box;width:100%;max-width:540px;border-radius:22px;border:1px solid #ffffff18;background:linear-gradient(150deg,#ffffff0e,#ffffff05 60%,#0f172a66);overflow:hidden;transition:transform .2s,border-color .2s,box-shadow .2s;box-shadow:0 9px 25px #02061738}
.gc-card:hover{transform:translateY(-2px);border-color:#60a5fa55;box-shadow:0 17px 35px #00000042}
.gc-card.open{max-width:100%;border-color:#60a5faa8;box-shadow:0 17px 40px #00000052}
.gc-head{display:flex;align-items:center;gap:12px;padding:16px 16px 13px;cursor:pointer;user-select:none}
.gc-head:hover{background:#ffffff08}
.gc-pic{position:relative;width:54px;height:54px;border-radius:17px;overflow:hidden;display:grid;place-items:center;font-size:25px;background:linear-gradient(135deg,#1e3a5f,#31235b);border:1px solid #ffffff25;flex:0 0 auto;box-shadow:inset 0 1px 0 #ffffff22}
.gc-pic img{width:100%;height:100%;object-fit:cover;display:block}
.gc-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.gc-name{font-size:14.5px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f3f7ff}
.gc-sub{display:flex;align-items:center;gap:6px;min-width:0;color:#91a4c1;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-sub .gc-count{font-size:10.5px;font-weight:800;padding:2px 7px;border-radius:999px;background:#3b82f628;color:#bfdbfe;border:1px solid #3b82f64d;flex:0 0 auto}
.gc-status{display:inline-flex;align-items:center;gap:4px;color:#86efac;font-weight:800}
.gc-status.off{color:#fca5a5}
.gc-status i{width:6px;height:6px;border-radius:50%;background:#34d399;display:inline-block}
.gc-status.off i{background:#f87171}
.gc-head-actions{display:flex;align-items:center;gap:5px;flex:0 0 auto}
.gc-pin,.gc-caret{width:31px;height:31px;display:grid;place-items:center;border-radius:10px;border:1px solid #ffffff14;background:#ffffff08;color:#9fb0cb;font-size:15px;cursor:pointer}
.gc-pin.on{color:#fcd34d;background:#f59e0b1c;border-color:#f59e0b55}
.gc-caret{border:0;background:transparent;font-size:20px;opacity:.55;transition:transform .22s ease}
.gc-card.open .gc-caret{transform:rotate(180deg);opacity:.95}
.gc-body{max-height:0;overflow:hidden;transition:max-height .3s ease;border-top:1px solid transparent}
.gc-card.open .gc-body{max-height:260px;border-color:#ffffff14}
.gc-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:13px 15px 15px}
.gc-act{display:flex;align-items:center;justify-content:center;gap:6px;min-height:39px;border:1px solid #ffffff1c;background:linear-gradient(180deg,#ffffff14,#ffffff07);color:#dbeafe;border-radius:12px;padding:8px 9px;font:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:transform .14s,border-color .14s,background .14s}
.gc-act:hover{transform:translateY(-1px);border-color:#7dd3fc77;background:#1e3a5f66}
.gc-act.chat{color:#a7f3d0;border-color:#34d39955;background:#064e3b33}
.gc-act.manage{color:#bfdbfe;border-color:#60a5fa55}
.gg-error{display:flex;align-items:flex-start;gap:10px;padding:14px 15px;border:1px solid #f8717144;border-radius:17px;background:#7f1d1d22;color:#fecaca;font-size:13px;line-height:1.7}
.gg-error b{font-size:21px;line-height:1}
.gg-skeleton{height:112px;border-radius:20px;background:linear-gradient(90deg,#ffffff07 25%,#ffffff14 40%,#ffffff07 65%);background-size:300% 100%;animation:gg-shimmer 1.4s infinite}
@keyframes gg-shimmer{to{background-position:-300% 0}}
@media(max-width:560px){.gg-hero{padding:18px 15px;border-radius:21px}.gg-hero h2{font-size:19px}.gg-hero-content{gap:8px}.gg-connection{padding:7px 8px;font-size:10px}.gg-stats{margin-top:14px}.gc-head{padding:14px 13px 12px}.gc-pic{width:48px;height:48px;font-size:22px}.gc-actions{grid-template-columns:1fr 1fr;padding:11px 12px 13px}.gc-act{font-size:10.5px;padding-inline:6px}}
@media(min-width:900px){.gg-shell{max-width:1060px;margin:0 auto}.gc-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
<script src="/groups-guard-web.js"></script>
<script src="/ai-card-web.js"></script>
<script src="/commands-web.js"></script>
<script>
const TG = window.Telegram?.WebApp;
if (TG) { try { TG.ready(); TG.expand(); } catch(e){} }

const qs = new URLSearchParams(location.search);
const TOKEN = qs.get("token") || localStorage.getItem("fw_token") || "";
if (qs.get("token")) localStorage.setItem("fw_token", qs.get("token"));

let ST = { numbers:[], channels:[], groups:[], rules:[], waConnected:false };
let TAB = ["dashboard","schedule","messages","groups","chats","members","replies","channels","ai","mymsgs","autoJoin","status","sessions","settings"].includes(qs.get("section")) ? qs.get("section") : "rules";
let Q = "";
let GROUP_FILTER = "all";
let GROUPS_LOADING = false;
let GROUPS_ERROR = "";
const picCache = {};

function api(path, body){
  // [v8.98.9] ⏱ مهلة صارمة: كان fetch بلا مهلة إطلاقاً. إن علّق السيرفر
  // على أي نقطة تُصبح الواجهة عالقة على «جارٍ التحميل» للأبد بلا أي رسالة.
  // الآن بعد 20 ثانية نُطلق استثناءً صريحاً يُظهر السبب ويُعلّق زر الإعادة.
  const _ctrl = new AbortController();
  const _timer = setTimeout(()=>_ctrl.abort(), 20000);
  const opt = body
    ? { method:"POST", headers:{ "Content-Type":"application/json", "x-webapp-token":TOKEN }, body: JSON.stringify(body), signal:_ctrl.signal }
    : { headers:{ "x-webapp-token":TOKEN }, signal:_ctrl.signal };
  return fetch(path, opt).then(async r => {
    clearTimeout(_timer);
    const txt = await r.text();
    let j = {};
    try { j = JSON.parse(txt); } catch {}
    if (!r.ok) {
      // [v8.49.0] نُظهر السبب الحقيقي (حالة HTTP + نص السيرفر) بدل «تأكد من فتح الرابط»
      const why = j.error || (txt ? txt.slice(0, 120) : "بلا محتوى");
      const e = new Error(why + " — HTTP " + r.status);
      e.status = r.status;
      throw e;
    }
    return j;
  }).catch(e => {
    clearTimeout(_timer);
    throw e.name === "AbortError" ? new Error("انتهت المهلة (20 ثانية) — السيرفر لم يستجب") : e;
  });
}
// ── [v8.98.6] ⏱ api بنَفس مهلة (AbortController) ────────────────────────────
// سبب «بضغط إضافة بنتظر زي 5 دقايق»: fetch كان بلا مهلة إطلاقاً. إذا علّق
// واتساب على نداء newsletterMetadata، يبقى المتصفح منتظراً بلا حد.
// الآن: كل طلب له سقف زمني، ورسالة صريحة عند التجاوز بدل التعليق الصامت.
async function apiT(path, body, ms){
  const ctrl = new AbortController();
  const limit = Number(ms) || 20000;
  const timer = setTimeout(() => ctrl.abort(), limit);
  const opt = body
    ? { method:"POST", headers:{ "Content-Type":"application/json", "x-webapp-token":TOKEN }, body: JSON.stringify(body), signal: ctrl.signal }
    : { headers:{ "x-webapp-token":TOKEN }, signal: ctrl.signal };
  try {
    const r = await fetch(path, opt);
    const txt = await r.text();
    let j = {};
    try { j = JSON.parse(txt); } catch {}
    if (!r.ok) {
      const why = j.error || (txt ? txt.slice(0, 160) : "بلا محتوى");
      const e = new Error(why + " — HTTP " + r.status);
      e.status = r.status;
      throw e;
    }
    return j;
  } catch (err) {
    if (err && (err.name === "AbortError" || err.code === 20)) {
      throw new Error("انتهت المهلة (" + Math.round(limit/1000) + "ث) — واتساب لم يستجب. أعد المحاولة أو تأكد أن الرقم متصل");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function toast(msg){
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(()=>t.classList.remove("show"), 2600);
}
function esc(s){ return String(s??"").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function nameOf(id){
  const all = [...ST.channels, ...ST.groups];
  const f = all.find(x=>x.id===id);
  if (f) return f.name;
  if (String(id).endsWith("@s.whatsapp.net")) return "👤 +" + String(id).split("@")[0];
  return String(id).split("@")[0].slice(-8) + "…";
}
function isChannelJid(id){ return String(id).endsWith("@newsletter"); }

async function load(){
  try {
    ST = await api("/api/fw/overview");
    GROUPS_ERROR = "";
    document.getElementById("waDot").className = "dot " + (ST.waConnected ? "on" : "off");
    document.getElementById("subTitle").textContent =
      (ST.waConnected ? "واتساب متصل" : "واتساب غير متصل") +
      " · " + ST.rules.length + " قاعدة · " + ST.channels.length + " قناة · " + ST.groups.length + " مجموعة";
    // لا نعيد رسم الأقسام التي تحتوي نماذج يحررها المستخدم؛ إعادة الرسم التلقائي
    // كانت تمسح المدخلات غير المحفوظة، بما فيها نموذج الجدولة.
    if(!((TAB === "messages" && document.getElementById("messagesForm")) || TAB === "members" || TAB === "status" || TAB === "schedule" || (TAB === "mymsgs" && document.querySelector("#view .mm"))))render();
  } catch(e){
    document.getElementById("subTitle").textContent = "⚠️ " + e.message;
    if (TAB === "groups") { GROUPS_ERROR = e.message || "تعذّر تحميل المجموعات"; render(); }
    else if (TAB === "schedule") {
      // لا نحذف نموذج الجدولة عند فشل تحديث الملخص العام مؤقتاً.
    } else if (TAB === "mymsgs" && document.querySelector("#view .mm")) {
      // إبقاء مدخلات «رسائلي» كما هي حتى عند فشل تحديث الملخص العام مؤقتاً.
    } else if (TAB === "replies" || TAB === "ai" || TAB === "mymsgs" || TAB === "messages" || TAB === "members" || TAB === "status") render();
    else document.getElementById("view").innerHTML = '<div class="empty"><div class="big">🔒</div>' + esc(e.message) + '<br>افتح الرابط من داخل البوت مجدداً.</div>';
  }
}

// ─── بحث موحّد: أسماء محلية + روابط قنوات واتساب ─────────────────
let srchTimer = null;
document.getElementById("srchIn").addEventListener("input", (e)=>{
  Q = e.target.value.trim();
  clearTimeout(srchTimer);
  const looksLikeChannel = Q.includes("whatsapp.com/channel/") || Q.endsWith("@newsletter");
  if (looksLikeChannel && TAB === "channels") {
    srchTimer = setTimeout(()=>previewChannel(Q), 450);
  } else {
    document.getElementById("chPreview").classList.add("hide");
    // البحث العام لا يعيد رسم «رسائلي» أثناء الكتابة؛ حتى لا تُفقد
    // القيم غير المحفوظة في بطاقة نسخ بالتفاعل.
    if(TAB==="chats"){ if(window.ChatsUI&&window.ChatsUI.setFilter) window.ChatsUI.setFilter(Q); }
    else if(TAB!=="messages" && TAB!=="members" && !(TAB==="mymsgs" && document.querySelector("#view .mm")))render();
  }
});

async function previewChannel(input){
  const box = document.getElementById("chPreview");
  box.classList.remove("hide");
  box.innerHTML = '<div class="card prev"><div class="row"><span class="spin"></span><span style="color:var(--mut);font-size:14px">جارٍ جلب معلومات القناة من واتساب…</span></div></div>';
  try {
    const p = await api("/api/fw/channel/preview", { input });
    const subs = p.subscribers ? Number(p.subscribers).toLocaleString("ar") + " مشترك" : "";
    box.innerHTML =
      '<div class="card prev"><div class="row">' +
      '<div class="avatar">' + (p.picture ? '<img src="'+esc(linkWithToken(p.picture))+'" alt="" onerror="this.remove()">' : "📺") + '</div>' +
      '<div class="grow"><div class="nm">' + esc(p.name) + (p.verified ? " ✅" : "") + '</div>' +
      '<div class="meta">' + esc(subs) + (p.description ? " · " + esc(p.description.slice(0,60)) : "") + '</div></div>' +
      (p.alreadySaved
        ? '<span class="badge on">محفوظة ✓</span>'
        : '<button class="btn btn-p btn-ic" title="إضافة ومتابعة" onclick="addChannel(&quot;' + esc(JSON.stringify({id:p.id,name:p.name,picture:p.picture||null,subscribers:p.subscribers||null,inviteCode:p.inviteCode||null,slug:p.slug||null})).replace(/"/g,'&quot;') + '&quot;)">+</button>') +
      '</div></div>';
  } catch(e){
    box.innerHTML = '<div class="card prev"><div class="meta">❌ ' + esc(e.message) + '</div></div>';
  }
}

// [FORWARD-V2 v8.81.0] فحص رابط قناة من صندوق الإضافة
async function previewChannelUrl(){
  const box = document.getElementById("chPreview");
  const input = (document.getElementById("chUrl")?.value || "").trim();
  if (!input) return toast("⚠️ الصق رابط القناة أولاً");
  box.classList.remove("hide");
  box.innerHTML = '<div class="card prev"><div class="row"><span class="spin"></span>' +
    '<span style="color:var(--mut);font-size:14px">جارٍ فحص القناة…</span></div></div>';
  try {
    const p = await api("/api/fw/channel/preview", { input });
    const subs = p.subscribers ? Number(p.subscribers).toLocaleString("ar") + " مشترك" : "";
    box.innerHTML =
      '<div class="card prev"><div class="row">' +
      '<div class="avatar">' + (p.picture ? '<img src="'+esc(linkWithToken(p.picture))+'" alt="" onerror="this.remove()">' : "📺") + '</div>' +
      '<div class="grow"><div class="nm">' + esc(p.name) + (p.verified ? " ✅" : "") + '</div>' +
      '<div class="meta">' + esc(subs) + (p.description ? " · " + esc(String(p.description).slice(0,60)) : "") + '</div></div>' +
      (p.alreadySaved
        ? '<span class="badge on">محفوظة ✓</span>'
        : '<button class="btn btn-p" onclick="addChannelNow()">➕ إضافة</button>') +
      '</div></div>';
    window.__chPending = input;
    window.__chPreview = { input, id: p.id, name: p.name, picture: p.picture || null, subscribers: p.subscribers || null, inviteCode: p.inviteCode || null, slug: p.slug || null };
  } catch(e){
    box.innerHTML = '<div class="card prev"><div class="meta">❌ ' + esc(e.message) + '</div></div>';
  }
}
async function addChannelNow(){
  const input = window.__chPending || (document.getElementById("chUrl")?.value || "").trim();
  if (!input) return toast("⚠️ لا يوجد رابط");
  try {
    const pic = (window.__chPreview && window.__chPreview.input === input) ? window.__chPreview : null;
    const r = await api("/api/fw/channel/add", pic
      ? { id: pic.id, name: pic.name, picture: pic.picture || null, subscribers: pic.subscribers || null, inviteCode: pic.inviteCode || null, slug: pic.slug || null }
      : { input });
    toast(r.already ? "ℹ️ القناة محفوظة بالفعل" : "✅ تمت إضافة القناة: " + (r.name || ""));
    const el = document.getElementById("chUrl"); if (el) el.value = "";
    const pv = document.getElementById("chPreview"); if (pv) pv.classList.add("hide");
    Q = ""; const si = document.getElementById("srchIn"); if (si) si.value = "";
    await load();
  } catch(e){ toast("❌ " + e.message); }
}

async function addChannel(jsonStr){
  try {
    const ch = JSON.parse(jsonStr);
    await api("/api/fw/channel/add", ch);
    toast("✅ تمت إضافة القناة: " + (ch.name || ""));
    const si = document.getElementById("srchIn"); if (si) si.value = "";
    Q = "";
    const pv = document.getElementById("chPreview"); if (pv) pv.classList.add("hide");
    await load();
  } catch(e){ toast("❌ " + e.message); }
}

// ─── التبويبات ──────────────────────────────────────────────────
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', event=>{if(event.data?.type==='private-chat-notification')selectTab('chats');});
function selectTab(tab, shouldRender=true){
  if (TAB === "chats" && tab !== "chats") window.ChatsUI?.stopAutoRefresh?.();
  if (TAB === "schedule" && tab !== "schedule" && typeof window.ScheduleUI?.leave === "function" && !window.ScheduleUI.leave()) return;
  TAB = ["dashboard", "schedule", "messages", "groups", "chats", "members", "channels", "replies", "ai", "mymsgs", "autoJoin", "status", "sessions", "settings"].includes(tab) ? tab : "rules";
  document.querySelectorAll(".tab").forEach(t=>{const active=t.dataset.tab===TAB;t.classList.toggle("act",active);if(active)t.setAttribute("aria-current","page");else t.removeAttribute("aria-current");});
  document.getElementById("fab").style.display = TAB==="rules" ? "" : "none";
  document.getElementById("srchIn").placeholder = TAB==="chats" ? "ابحث باسم الشخص أو رقمه…" : TAB==="groups"
    ? "ابحث باسم المجموعة أو معرّفها…"
    : TAB==="channels" ? "ابحث بالاسم… أو الصق رابط قناة واتساب" : TAB==="schedule" ? "الجدولة والمواعيد" : TAB==="replies" ? "ابحث عن رد أو مفتاح…" : TAB==="ai" ? "ابحث عن نموذج أو رقم…" : TAB==="mymsgs" ? "ابحث عن ميزة…" : "ابحث باسم القاعدة…";
  const title = document.querySelector(".hdr h1");
  if (title?.firstChild) title.firstChild.nodeValue = TAB==="schedule" ? "⏰ جدولة الرسائل " : TAB==="status" ? "📸 الحالات " : TAB==="groups" ? "👥 إدارة المجموعات " : TAB==="chats" ? "💬 الشات " : TAB==="replies" ? "💬 الردود التلقائية " : TAB==="ai" ? "✦ الذكاء الاصطناعي " : TAB==="mymsgs" ? "📨 رسائلي " : TAB==="autoJoin" ? "🔗 الانضمام التلقائي " : "📡 إدارة التحويلات ";
  if (shouldRender) render();
}

document.querySelectorAll(".tab").forEach(t=>{
  t.addEventListener("click", ()=>{
    selectTab(t.dataset.tab);
  });
});
selectTab(TAB, false);

function nrmSearch(value){
  return String(value==null?"":value)
    .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g,"")
    .replace(/[\u0622\u0623\u0625\u0671]/g,"\u0627")
    .replace(/\u0649/g,"\u064A").replace(/\u0629/g,"\u0647")
    .replace(/[\u0624\u0626]/g,"\u0648")
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g,"")
    .replace(/\u0640+/g,"")
    .replace(/\s+/g," ")
    .trim()
    .toLowerCase();
}

function filt(arr){
  if (!Q || Q.includes("whatsapp.com/") || Q.endsWith("@newsletter")) return arr;
  const q = nrmSearch(Q);
  if (!q) return arr;
  const compact = q.replace(/\s+/g,"");
  return arr.filter(x => {
    const name = nrmSearch(x.name);
    const id = nrmSearch(x.id);
    return name.includes(q) || id.includes(q) || name.replace(/\s+/g,"").includes(compact);
  });
}

function render(){
  const v = document.getElementById("view");
  if (TAB === "status") return window.StatusUI ? window.StatusUI.render(v) : (v.innerHTML='<div class="empty">جارٍ تحميل الحالات…</div>');
  if (TAB === "members") return window.MemberManagerUI ? window.MemberManagerUI.render(v) : (v.innerHTML='<div class="empty">جارٍ تحميل مركز الأعضاء…</div>');
  if (TAB === "dashboard") return renderDashboard(v);
  if (TAB === "rules") return renderRules(v);
  if (TAB === "channels") return renderChannels(v);
  if (TAB === "schedule") return window.ScheduleUI ? window.ScheduleUI.render(v) : (v.innerHTML = '<div class="empty">جارٍ تحميل الجدولة…</div>');
  if (TAB === "messages") return window.MessagesUI ? window.MessagesUI.render(v) : (v.innerHTML = '<div class="empty">جارٍ تحميل الرسائل…</div>');
  if (TAB === "mymsgs") return window.MyMsgsUI ? window.MyMsgsUI.render(v, Q) : (v.innerHTML = '<div class="empty">جارٍ تحميل رسائلي…</div>');
  if (TAB === "ai") return window.AiUI ? window.AiUI.render(v, Q) : (v.innerHTML = '<div class="empty">جارٍ تحميل قسم الذكاء…</div>');
  if (TAB === "replies") return window.RepliesUI ? window.RepliesUI.render(v, Q) : (v.innerHTML = '<div class="empty">جارٍ تحميل قسم الردود…</div>');
  if (TAB === "autoJoin") return window.AutoJoinUI ? window.AutoJoinUI.render(v) : (v.innerHTML = '<div class="empty">جارٍ تحميل الانضمام التلقائي…</div>');
  if (TAB === "sessions") return window.SessionUI ? window.SessionUI.render(v) : (v.innerHTML = '<div class="empty">جارٍ تحميل قسم الجلسات…</div>');
  if (TAB === "settings") return window.SettingsUI ? window.SettingsUI.render(v) : (v.innerHTML = '<div class="empty">جارٍ تحميل الإعدادات…</div>');
  if (TAB === "chats") return window.ChatsUI ? window.ChatsUI.render(v) : (v.innerHTML = '<div class="empty">جارٍ تحميل قسم الشات…</div>');
  renderGroups(v);
}

function renderDashboard(v){
 const active=ST.rules.filter(r=>r.isActive!==false && r.enabled!==false).length;
 const entries=[['rules','📋 قواعد التحويل',ST.rules.length+' قاعدة · '+active+' مفعلة تقريباً'],['channels','📺 القنوات',ST.channels.length+' قناة'],['groups','👥 المجموعات',ST.groups.length+' مجموعة'],['members','👥 مركز الأعضاء','القوائم والمهام'],['replies','💬 الردود التلقائية','إدارة الردود'],['schedule','⏰ الجدولة','رسائل وردود مجدولة'],['messages','✉️ الرسائل','الإعدادات والإرسال الجماعي'],['mymsgs','📨 رسائلي','ميزات الرقم'],['ai','✦ الذكاء','النماذج والإعدادات']];
 const q=Q.trim().toLowerCase(), visible=entries.filter(x=>!q||x.slice(1).join(' ').toLowerCase().includes(q));
 v.innerHTML='<div class="msg-hero"><div><h2>لوحة التحكم</h2><p>حالة واتساب: '+(ST.waConnected?'متصل':'غير متصل')+' · ملخص البيانات المحمّلة</p></div><button class="btn btn-s" onclick="load()">↻ تحديث</button></div><div class="msg-grid">'+visible.map(x=>'<button type="button" class="msg-panel dash-card" data-go="'+x[0]+'"><strong>'+esc(x[1])+'</strong><small>'+esc(x[2])+'</small></button>').join('')+'</div>'+(visible.length?'':'<div class="empty">لا توجد أقسام مطابقة</div>');
 v.querySelectorAll('[data-go]').forEach(button=>button.addEventListener('click',()=>{Q='';document.getElementById('srchIn').value='';selectTab(button.dataset.go)}));
}

// ─── القواعد ────────────────────────────────────────────────────
function renderRules(v){
  const rules = !Q ? ST.rules : ST.rules.filter(r => (r.name||"").toLowerCase().includes(Q.toLowerCase()));
  // [FORWARD-V2 v8.81.0] ملخص حيّ أعلى القائمة
  const st = window.__fwStats || { rules: [], total: { sent: 0, skipped: 0, failed: 0 }, active: 0 };
  const statOf = (id) => (st.rules || []).find(x => x.id === id) || {};
  const active = ST.rules.filter(r => r.isActive !== false && r.enabled !== false).length;

  if (!ST.rules.length) {
    v.innerHTML =
      '<div class="empty"><div class="big">📋</div>' +
      'لا توجد قواعد تحويل بعد<br><br>' +
      '<button class="btn btn-p" onclick="openRuleSheet()">➕ أنشئ أول قاعدة</button>' +
      '<div class="meta" style="margin-top:14px;line-height:1.8">' +
      'القاعدة = مصدر (مجموعة أو قناة) ← وجهة.<br>' +
      'يمكنك اختيار <b>عدة مصادر</b> في نفس القاعدة، وعدة قواعد في نفس الوقت.</div></div>';
    return;
  }

  v.innerHTML =
    // ملخص
    '<div class="card" style="margin-bottom:12px">' +
      '<div class="row" style="gap:14px;flex-wrap:wrap">' +
        '<div class="grow"><div class="nm">📊 ' + active + ' قاعدة مفعّلة من ' + ST.rules.length + '</div>' +
        '<div class="meta">✅ ' + (st.total?.sent || 0) + ' محوَّلة · ⏭️ ' + (st.total?.skipped || 0) + ' متخطّاة · ❌ ' + (st.total?.failed || 0) + ' فاشلة</div></div>' +
        '<button class="btn btn-p" onclick="openRuleSheet()">➕ قاعدة جديدة</button>' +
      '</div>' +
    '</div>' +

    rules.map(r => {
      const s = statOf(r.id);
      const on = (r.isActive !== false && r.enabled !== false);
      const last = s.lastAt ? new Date(s.lastAt).toLocaleString("ar", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "لم تُنفَّذ بعد";
      return '<div class="card"><div class="row">' +
        '<div class="grow" onclick="openRuleSheet(&quot;'+esc(r.id)+'&quot;)" style="cursor:pointer">' +
        '<div class="nm">' + esc(r.name) + (on ? "" : ' <span class="chip">⏸ موقوفة</span>') + '</div>' +
        '<div class="meta">📥 ' + (r.sources || []).length + ' مصدر ← 📤 ' + esc(nameOf(r.destination)) +
        (r.sourceNumber ? ' · 📱 ' + esc(r.sourceNumber) : "") + '</div>' +
        '<div class="meta" style="margin-top:4px">' +
          '✅ ' + (s.sent||0) + ' · ⏭️ ' + (s.skipped||0) + ' · ❌ ' + (s.failed||0) +
          ' · 🕒 ' + esc(last) +
        '</div>' +
        (s.lastError ? '<div class="meta" style="color:#f87171;margin-top:2px">⚠️ ' + esc(String(s.lastError).slice(0,70)) + '</div>' : "") +
        '<div class="chips">' +
        (r.blockLinks?'<span class="chip">🚫 روابط</span>':"") +
        (r.blockImages?'<span class="chip">🚫 صور</span>':"") +
        (r.blockVideos?'<span class="chip">🚫 فيديو</span>':"") +
        (r.blockAudios?'<span class="chip">🚫 صوت</span>':"") +
        (r.noForward?'<span class="chip">↩️ بدون علامة</span>':"") +
        '</div></div>' +
        '<div style="display:flex;flex-direction:column;gap:6px;align-items:center">' +
          '<label class="sw"><input type="checkbox" ' + (on ? "checked" : "") +
            ' onchange="toggleRule(&quot;'+r.id+'&quot;,this.checked)"><span class="sl"></span></label>' +
          '<button class="btn btn-ic" onclick="cloneRule(&quot;'+esc(r.id)+'&quot;)" title="نسخ القاعدة">📄</button>' +
        '</div>' +
        '</div></div>';
    }).join("");

  // جلب الإحصاءات في الخلفية (لا يعطّل الواجهة)
  loadFwStats();
}

// [FORWARD-V2] جلب الإحصاءات وتحديث العرض
async function loadFwStats(){
  try {
    const r = await api("/api/fw/stats", {});
    if (!r) return;
    window.__fwStats = r;
    if (typeof TAB !== "undefined" && TAB === "rules") {
      const v = document.getElementById("view") || document.querySelector(".view");
      if (v) { const sc = v.scrollTop; renderRules(v); v.scrollTop = sc; }
    }
  } catch { }
}

// [FORWARD-V2] نسخ قاعدة سريعاً (نفس المصادر بخيارات مختلفة)
async function cloneRule(id){
  const r = ST.rules.find(x => x.id === id);
  if (!r) return;
  openRuleSheet();
  SHEET.srcSel = [...(r.sources || [])];
  // [MULTI-DEST v8.85.0] الوجهات المتعددة — مع دعم الحقل القديم
  SHEET.dstSel = Array.isArray(r.destinations) && r.destinations.length ? [...r.destinations] : (r.destination ? [r.destination] : []);
  SHEET.dst = SHEET.dstSel[0] || null;
  SHEET.num = r.sourceNumber || SHEET.num;
  SHEET.flags = {
    blockLinks: !!r.blockLinks, blockImages: !!r.blockImages,
    blockVideos: !!r.blockVideos, blockAudios: !!r.blockAudios, noForward: !!r.noForward,
  };
  SHEET.name = (r.name || "") + " (نسخة)";
  drawSheet();
}

async function toggleRule(id, on){
  try { await api("/api/fw/rule/update", { id, patch:{ enabled:on } }); toast(on?"✅ تم تفعيل القاعدة":"⏸️ تم إيقاف القاعدة"); await load(); }
  catch(e){ toast("❌ "+e.message); load(); }
}

// ─── القنوات ────────────────────────────────────────────────────
// يُضيف توكن الواجهة لروابط الصور المحلية
function linkWithToken(u){
  const v=String(u||"");
  if(!v) return "";
  if(v.startsWith("/api/")) return v + (v.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(TOKEN);
  return v;
}

// [CH-SEARCH v8.95.0] 🔎 قسم القنوات: بحث في نت + قائمة بصور + متابعة + تصدير/استرجاع
let CHSR = { q: "", loading: false, results: null, error: "", busy: null, showSaved: true, page: 0, hasMore: false, total: 0, loadingMore: false, sources: null };

// رابط صورة القناة المحفوظة (يعمل مع توكن الواجهة)
function chImg(c){
  const f = c && c.pictureFile;
  if (f) return "/api/fw/channel/image/" + encodeURIComponent(f) + "?token=" + encodeURIComponent(TOKEN);
  const p = c && c.picture ? String(c.picture) : "";
  if (!p) return "";
  if (p.startsWith("/api/fw/channel/image/")) return p + (p.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(TOKEN);
  return p;
}
function chAvatar(src, size){
  const px = size || 44;
  if (!src) return '<div class="chava" style="width:'+px+'px;height:'+px+'px;font-size:'+Math.round(px/2)+'px">📺</div>';
  return '<img class="chava" src="'+esc(src)+'" alt="" loading="lazy" style="width:'+px+'px;height:'+px+'px" onerror="this.replaceWith(Object.assign(document.createElement(&quot;div&quot;),{className:&quot;chava&quot;,textContent:&quot;📺&quot;,style:&quot;width:'+px+'px;height:'+px+'px;font-size:'+Math.round(px/2)+'px&quot;}))">';
}
function fmtFol(n){
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "";
  if (v >= 1e6) return (v/1e6).toFixed(v%1e6?1:0)+"M مشترك";
  if (v >= 1e3) return (v/1e3).toFixed(v%1e3?1:0)+"K مشترك";
  return v.toLocaleString("ar")+" مشترك";
}

function ensureChStyles(){
  if (document.getElementById("chStyles")) return;
  const st = document.createElement("style");
  st.id = "chStyles";
  st.textContent = [
    ".chava{border-radius:50%;object-fit:cover;background:#1e2b33;display:flex;align-items:center;justify-content:center;flex:0 0 auto}",
    ".chrow{display:flex;gap:10px;align-items:center}",
    ".chres{display:flex;flex-direction:column;gap:8px}",
    ".chcard{border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:10px;background:var(--card,#141d23)}",
    ".chcard .nm{font-weight:700;font-size:14px;line-height:1.35}",
    ".chcard .meta{font-size:12px;color:var(--mut,#8fa3ad)}"
  ].join("");
  document.head.appendChild(st);
}

let CHMEM = Object.create(null), CHMEM_BUSY = false, CHMEM_PHONE = "";
function renderChannels(v){
  ensureChStyles();
  const saved = filt(ST.channels || []);
  const total = (ST.channels || []).length;
  const noPic = (ST.channels || []).filter(c => !c.pictureFile && !c.picture).length;
  // ── [v8.98.6] ⑰ إصلاح تلقائي لمرة واحدة عند فتح القسم ────────────────────
  // القنوات التي أُضيفت قبل الإصلاح محفوظة بأسماء رقمية وبلا صور. بدل مطالبة
  // المستخدم بالضغط على زر إصلاح، نُشغّله مرة واحدة بهدوء عند الدخول.
  // throttle: مرة كل 6 ساعات لكل مستخدم (لا نُثقل واتساب في كل تنقل).
  try {
    const _rk = "chAutoRepairAt:" + String(window.__uid || "");
    const _last = Number(sessionStorage.getItem(_rk) || 0);
    const _needs = (ST.channels || []).some(c => !c.pictureFile || /^\d+$/.test(String(c.name || "")));
    if (_needs && Date.now() - _last > 6 * 3600 * 1000) {
      sessionStorage.setItem(_rk, String(Date.now()));
      setTimeout(() => {
        apiT("/api/fw/channels/repair-images", {}, 90000)
          .then(r => {
            if (r && (r.namesFixed || r.imagesFixed)) {
              toast("🔧 أُصلحت " + (r.namesFixed || 0) + " اسم و" + (r.imagesFixed || 0) + " صورة تلقائياً");
              load();
            }
          })
          .catch(() => {});
      }, 1200);
    }
  } catch {}
  let html = "";

  // ───── ① صندوق البحث في النت ─────
  html +=
    '<div class="ch-toolbar"><div class="ch-heading"><strong>قنواتك</strong><small>إدارة ومتابعة القنوات من مكان واحد</small></div><button type="button" class="btn btn-p" id="ch-check-all" onclick="chCheckAll()" '+(CHMEM_BUSY?'disabled':'')+'>'+ (CHMEM_BUSY?'جارٍ الفحص…':'✓ فحص المتابعة') +'</button></div>' +
    ((ST.numbers||[]).length>1?'<label class="ch-phone">رقم القنوات غير المرتبطة <select id="ch-phone"><option value="">اختر رقماً للفحص والمتابعة</option>'+(ST.numbers||[]).map(n=>'<option value="'+esc(n)+'" '+(CHMEM_PHONE===String(n)?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>':'') +
    '<div class="ch-folds"><details class="ch-fold"><summary>🔎 بحث وإضافة قناة <span>⌄</span></summary><div class="card addbox">' +
      '<div class="nm" style="margin-bottom:4px">ابحث عن قنوات واتساب في النت</div>' +
      '<div class="meta" style="margin-bottom:10px">اكتب اسم القناة — أجيب لك قائمة بصورها وعدد متابعيها، وبزر إضافة يتابعها فعلياً</div>' +
      '<div style="display:flex;gap:8px">' +
        '<input type="text" id="chSearchIn" placeholder="مثال: مقهى الأدب العربي" value="'+esc(CHSR.q)+'" style="flex:1" onkeydown="if(event.key===&quot;Enter&quot;)chSearch()">' +
        '<button class="btn btn-p" onclick="chSearch()">بحث</button>' +
      '</div>' +
      '<div id="chSearchOut" style="margin-top:10px"></div>' +
      (CHSR.q ? '' : '<div class="meta" style="margin-top:8px">أو الصق رابط قناة واتساب مباشرة:</div>' +
        (!CHSR.q ? '<div style="display:flex;gap:8px;margin-top:6px">' +
          '<input type="text" id="chUrl" placeholder="https://whatsapp.com/channel/0029Va..." style="flex:1" onkeydown="if(event.key===&quot;Enter&quot;)previewChannelUrl()">' +
          '<button class="btn" onclick="previewChannelUrl()">🔍 فحص</button></div>' : '')) +
      '<div id="chPreview" class="hide" style="margin-top:10px"></div>' +
    '</div></details>' +

  // ───── [v8.98.7] ①-ب إضافة عدة روابط دفعة واحدة ─────
  '<details class="ch-fold"><summary>📥 إضافة عدة قنوات <span>⌄</span></summary><div class="card addbox">' +
    '<div class="nm" style="margin-bottom:4px">📥 إضافة عدة قنوات بروابط متعددة</div>' +
    '<div class="meta" style="margin-bottom:10px">الصق رابطاً في كل سطر — أجيب اسم كل قناة وصورتها وأضيفها كلها مرة واحدة</div>' +
    '<textarea id="chBulkIn" rows="4" placeholder="https://whatsapp.com/channel/0029Va...&#10;https://whatsapp.com/channel/0029Vb...&#10;https://whatsapp.com/channel/0029Vc..." ' +
      'style="width:100%;font-family:monospace;font-size:12px;direction:ltr;padding:8px;border-radius:8px;border:1px solid #ddd"></textarea>' +
    '<div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">' +
      '<button class="btn btn-p" id="chBulkBtn" onclick="chAddBulk()">📥 إضافة الكل</button>' +
      '<span class="meta" id="chBulkCount" style="align-self:center"></span>' +
    '</div>' +
    '<div id="chBulkOut" style="margin-top:10px"></div>' +
  '</div></details></div><div id="ch-check-progress" class="ch-progress" role="status"></div>';

  // ───── ② أدوات: تصدير/استرجاع/إصلاح صور ─────
  html +=
    '<div class="card" style="margin-top:10px">' +
      '<div class="row" style="gap:8px;flex-wrap:wrap">' +
        '<button class="btn" onclick="chExport()">📤 تصدير JSON</button>' +
        '<button class="btn" onclick="chImportPrompt()">📥 استرجاع JSON</button>' +
        (noPic ? '<button class="btn" onclick="chRepair()">🖼 إصلاح صور ('+noPic+')</button>' : '') +
      '</div>' +
      '<div id="chBackupOut" style="margin-top:10px"></div>' +
    '</div>';

  // ───── ③ القنوات المحفوظة ─────
  html += '<div class="sechead"><span class="t">القنوات المحفوظة (' + total + ')</span></div>';
  if (!saved.length) {
    html += '<div class="empty"><div class="big">📺</div>لا توجد قنوات' + (Q?' مطابقة للبحث':'') +
      '<br>ابحث بالأعلى أو الصق رابط قناة واتساب لإضافتها</div>';
  } else {
    html += '<div class="chres">' + saved.map(c => {
      const pic = chImg(c);
      const fol = fmtFol(c.subscribers);
      return '<div class="chcard"><div class="chrow">' +
        chAvatar(pic, 46) +
        '<div class="grow" style="min-width:0">' +
          '<div class="nm">' + esc(c.name || String(c.id).split("@")[0]) + '</div>' +
          '<div class="meta">' + (fol ? esc(fol) : 'قناة واتساب') +
            (c.inviteCode ? ' · <a href="https://whatsapp.com/channel/'+esc(c.inviteCode)+'" target="_blank" rel="noopener">فتح في واتساب</a>' : '') +
          '</div>' +
        '</div>' +
        '<button class="btn btn-d btn-ic" aria-label="حذف القناة" onclick="delChannel(&quot;'+esc(c.id)+'&quot;)">🗑</button>' +
      '</div>' + (CHMEM[c.id] ? '<div class="ch-membership '+esc(CHMEM[c.id].status)+'"><span>' + (CHMEM[c.id].status==='following'?'✓ متابَعة':CHMEM[c.id].status==='not_following'?'غير متابَعة':'لم يتأكد الفحص') + (CHMEM[c.id].phone?' · +'+esc(String(CHMEM[c.id].phone).replace(/\\D/g,'')):'') + '</span>' + (CHMEM[c.id].status!=='following'?'<button class="btn btn-p ch-follow" type="button" data-ch-follow="'+esc(c.id)+'">＋ متابعة</button>':'') + ((CHMEM[c.id].warning||CHMEM[c.id].reason)?'<small>'+esc(CHMEM[c.id].warning||CHMEM[c.id].reason)+'</small>':'') + '</div>':'') + '</div>';
    }).join("") + '</div>';
  }

  v.innerHTML = html;
  v.querySelector('#ch-phone')?.addEventListener('change',e=>{CHMEM_PHONE=e.target.value});
  v.querySelectorAll('[data-ch-follow]').forEach(b=>b.addEventListener('click',()=>chFollowSaved(b)));
  if (CHSR.loading) chRenderSearchBox();
  else if (CHSR.error) chRenderSearchBox();
  else if (CHSR.results) chRenderSearchBox();
}

async function chCheckAll(){
  if(CHMEM_BUSY)return;
  const ids=[...new Set((ST.channels||[]).map(c=>String(c.id)).filter(Boolean))];
  if(!ids.length){toast('لا توجد قنوات لفحصها');return;}
  CHMEM_BUSY=true;const btn=document.getElementById('ch-check-all'),progress=document.getElementById('ch-check-progress');if(btn)btn.disabled=true;
  let done=0,failed=false;
  try{
    for(let i=0;i<ids.length;i+=25){
      if(progress)progress.textContent='جارٍ فحص '+done+' من '+ids.length+' قناة…';
      const batch=ids.slice(i,i+25);const result=await apiT('/api/fw/channels/check-membership',{ids:batch,phone:CHMEM_PHONE},120000);
      if(!Array.isArray(result.results))throw Error('لم يُرجع الخادم نتائج الفحص');
      for(const item of result.results)CHMEM[item.id]=item;
      done+=batch.length;
    }
  }catch(e){failed=true;toast('تعذّر إكمال الفحص: '+e.message)}
  finally{CHMEM_BUSY=false;if(typeof TAB!=='undefined'&&TAB==='channels'){renderChannels(document.getElementById('view'));const p=document.getElementById('ch-check-progress');if(p)p.textContent=failed?'اكتمل فحص '+done+' من '+ids.length+'، حاول مجدداً للبقية.':'اكتمل الفحص: القنوات غير المؤكدة لم تُصنّف كغير متابَعة.';}}
}
async function chFollowSaved(button){
  if(!button||button.disabled)return;button.disabled=true;
  try{
    const id=button.dataset.chFollow;const result=await apiT('/api/fw/channel/follow-saved',{id,phone:CHMEM[id]?.phone||CHMEM_PHONE},30000);
    CHMEM[id]=result;toast(result.warning?'⚠️ '+result.warning:result.status==='following'?'✅ تأكدت متابعة القناة':result.status==='not_following'?'⚠️ لم تتأكد المتابعة؛ حاول لاحقاً':'أُرسل طلب المتابعة، لكن تعذّر تأكيد الحالة');
    if(typeof TAB!=='undefined'&&TAB==='channels')renderChannels(document.getElementById('view'));
  }catch(e){toast('تعذّرت المتابعة: '+e.message);button.disabled=false;}
}

// يرسم نتيجة البحث (قائمة بصور + زر إضافة)
function chRenderSearchBox(){
  const out = document.getElementById("chSearchOut");
  if (!out) return;
  if (CHSR.loading) {
    out.innerHTML = '<div class="card prev"><div class="row"><span class="spin"></span>' +
      '<span style="color:var(--mut);font-size:14px">جبنا لك القنوات… لحظة</span></div></div>';
    return;
  }
  if (CHSR.error) {
    out.innerHTML = '<div class="card prev"><div class="meta">❌ ' + esc(CHSR.error) + '</div></div>';
    return;
  }
  const list = Array.isArray(CHSR.results) ? CHSR.results : [];
  if (!list.length) {
    out.innerHTML = '<div class="card prev"><div class="meta">لا نتائج لهذا الاسم — جرّب كلمة أقصر أو بالإنجليزية</div></div>';
    return;
  }
  // ── [v8.98.7] 🔎 عرض النتائج + عدّاد إجمالي + زر «المزيد» ──────────────
  const shown = list.length;
  const total = CHSR.total || shown;
  const more = CHSR.hasMore
    ? '<div style="margin-top:12px;text-align:center">' +
        '<button class="btn btn-p" style="min-width:200px" ' + (CHSR.loadingMore ? 'disabled' : '') +
          ' onclick="chMore()">' +
          (CHSR.loadingMore ? '⏳ جارٍ جلب المزيد…' : '⬇️ المزيد (' + (total - shown) + ' متبقية)') +
        '</button>' +
        '<div class="meta" style="margin-top:6px">عرض ' + shown + ' من ' + total + '</div>' +
      '</div>'
    : '<div class="meta" style="margin-top:10px;text-align:center">✅ عرضت كل النتائج (' + shown + ')</div>';

  const srcLine = CHSR.sources
    ? '<span style="opacity:.7"> · مصادر: ' +
      Object.entries(CHSR.sources).filter(([,v]) => v > 0).map(([k,v]) => k + ':' + v).join(' · ') + '</span>'
    : '';

  out.innerHTML =
    '<div class="meta" style="margin-bottom:8px">' + shown + ' من ' + total + ' نتيجة لـ «' + esc(CHSR.q) + '»' + srcLine + '</div>' +
    '<div class="chres">' + list.map((r, i) => {
      const busy = CHSR.busy === i;
      const btn = r.already || r.done
        ? '<span class="badge on">مضافة ✓</span>'
        : '<button class="btn btn-p" ' + (busy ? 'disabled' : '') + ' onclick="chAddFromSearch(' + i + ')">' +
            (busy ? '…' : '➕ إضافة') + '</button>';
      return '<div class="chcard"><div class="chrow">' +
        chAvatar(r.imageUrl, 48) +
        '<div class="grow" style="min-width:0">' +
          '<div class="nm">' + esc(r.name) + '</div>' +
          '<div class="meta">' + esc(fmtFol(r.followers) || fmtFol(r.subscribers) || 'عدد المتابعين غير معروف') + '</div>' +
        '</div>' + btn +
      '</div></div>';
    }).join("") + '</div>' + more;
}

async function chSearch(){
  const el = document.getElementById("chSearchIn");
  const q = (el?.value || "").trim();
  if (q.length < 2) return toast("⚠️ اكتب حرفين على الأقل");
  // ── [v8.98.7] 🔎 بحث موسّع + «المزيد» ──────────────────────────────────
  // كان: طلب واحد بلا page ولا limit ⇒ 40 نتيجة كحد أقصى (اقتطاع من 48-60)،
  // ولا طريقة لرؤية المزيد إطلاقاً.
  CHSR.q = q; CHSR.loading = true; CHSR.error = ""; CHSR.results = null;
  CHSR.page = 0; CHSR.hasMore = false; CHSR.total = 0; CHSR.sources = null;
  chRenderSearchBox();
  try {
    const r = await apiT("/api/fw/channels/search", { q, page: 0, limit: 60, deep: true }, 45000);
    CHSR.results = r.results || [];
    CHSR.total = r.total || CHSR.results.length;
    CHSR.hasMore = !!r.hasMore;
    CHSR.page = 0;
    CHSR.sources = r.sources || null;
    CHSR.loading = false;
    chRenderSearchBox();
  } catch(e){
    CHSR.loading = false; CHSR.error = e.message || "تعذّر البحث"; chRenderSearchBox();
  }
}

// ═══ [v8.98.7] 📥 إضافة عدة قنوات بروابط متعددة ═══════════════════════════
async function chAddBulk(){
  const ta = document.getElementById("chBulkIn");
  const out = document.getElementById("chBulkOut");
  const btn = document.getElementById("chBulkBtn");
  const text = (ta?.value || "").trim();
  if (!text) return toast("⚠️ الصق رابطاً واحداً على الأقل");
  const count = (text.match(new RegExp("[w]hatsapp[.]com/channel/", "gi")) || []).length
             + (text.match(/[\d]{8,}@newsletter/gi) || []).length;
  if (!count) return toast("⚠️ لم أجد أي رابط قناة صالح في النص");

  if (btn) { btn.disabled = true; btn.textContent = "⏳ جارٍ الإضافة…"; }
  if (out) out.innerHTML = '<div class="card prev"><div class="row"><span class="spin"></span>' +
    '<span style="color:var(--mut)">أحلّ ' + count + ' رابطاً وأجلب الأسماء والصور… (' + count + ' قناة)</span></div></div>';

  try {
    const r = await apiT("/api/fw/channels/add-bulk", { input: text }, Math.max(60000, count * 12000));
    const rows = (r.results || []).map(x => {
      if (x.ok) {
        return '<div style="padding:6px 0;border-bottom:1px solid #eee">' +
          '<span style="color:#0a0">✅</span> <b>' + esc(x.name || x.id) + '</b> ' +
          (x.already ? '<span class="badge">مضافة مسبقاً</span>' : '<span class="badge on">جديدة</span>') +
          (x.warn ? '<div class="meta" style="color:#c80">⚠️ ' + esc(x.warn) + '</div>' : '') +
        '</div>';
      }
      return '<div style="padding:6px 0;border-bottom:1px solid #eee">' +
        '<span style="color:#c00">❌</span> <span class="meta" style="direction:ltr;display:inline-block">' +
        esc(String(x.input).slice(0, 42)) + '</span>' +
        '<div class="meta" style="color:#c00">' + esc(x.error || 'فشل') + '</div></div>';
    }).join("");
    if (out) out.innerHTML =
      '<div class="card prev"><div class="nm" style="margin-bottom:6px">' +
        '✅ ' + (r.added || 0) + ' جديدة · ' + (r.already || 0) + ' مضافة مسبقاً · ' + (r.failed || 0) + ' فشلت' +
      '</div>' + rows + '</div>';
    toast("✅ أكملت: " + (r.ok || 0) + "/" + (r.total || 0));
    if (ta) ta.value = "";
    updateBulkCount();
    await load();
  } catch(e) {
    if (out) out.innerHTML = '<div class="card prev"><div class="meta" style="color:#c00">❌ ' + esc(e.message) + '</div></div>';
    toast("❌ " + (e.message || "تعذّرت الإضافة"));
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "📥 إضافة الكل"; }
  }
}

function updateBulkCount(){
  const ta = document.getElementById("chBulkIn");
  const el = document.getElementById("chBulkCount");
  if (!ta || !el) return;
  const t = ta.value || "";
  const n = (t.match(new RegExp("[w]hatsapp[.]com/channel/", "gi")) || []).length
          + (t.match(/[\d]{8,}@newsletter/gi) || []).length;
  el.textContent = n ? "🔗 " + n + " رابط" : "";
}
document.addEventListener("input", (e) => {
  if (e.target && e.target.id === "chBulkIn") updateBulkCount();
});

// ═══ [v8.98.7] «المزيد» — يجلب الصفحة التالية ويُلحقها ═══════════════════
async function chMore(){
  if (CHSR.loadingMore || !CHSR.hasMore) return;
  CHSR.loadingMore = true;
  chRenderSearchBox();
  try {
    const r = await apiT("/api/fw/channels/search",
      { q: CHSR.q, page: (CHSR.page || 0) + 1, limit: 60, deep: true }, 45000);
    const add = r.results || [];
    // دمج بلا تكرار (by slug/pageUrl/name)
    const seen = new Set((CHSR.results || []).map(x => String(x.slug || x.pageUrl || x.name || "").toLowerCase()));
    for (const it of add) {
      const k = String(it.slug || it.pageUrl || it.name || "").toLowerCase();
      if (!seen.has(k)) { seen.add(k); (CHSR.results = CHSR.results || []).push(it); }
    }
    CHSR.page = r.page ?? ((CHSR.page || 0) + 1);
    CHSR.hasMore = !!r.hasMore;
    CHSR.total = r.total || CHSR.results.length;
    toast("➕ أُضيفت " + add.length + " نتيجة — الإجمالي " + CHSR.results.length);
  } catch(e){
    toast("❌ " + (e.message || "تعذّر جلب المزيد"));
  } finally {
    CHSR.loadingMore = false;
    chRenderSearchBox();
  }
}

// ➕ إضافة نتيجة بحث: نحلّ صفحة القناة ⇒ كود الدعوة ⇒ متابعة حقيقية
async function chAddFromSearch(i){
  const r = (CHSR.results || [])[i];
  if (!r) return;
  CHSR.busy = i; chRenderSearchBox();
  // ── [v8.98.6] 🔴 سبب «بتنضاف بعد 5 دقايق وبلا اسم/صورة» ──────────────────
  //
  // ① البطء: كان يستدعي /channels/preview ثم /channel/add بالتتابع، وكل واحد
  //    ينادي newsletterMetadata على واتساب **بلا مهلة** ⇒ إن علّق واتساب
  //    ينتظر الطلب عشرات الثواني × 3 نداءات ⇒ الزر يبدو ميتاً دقائق.
  //    الحل: مهلة على مستوى المتصفح (AbortController) + عرض تقدم صريح.
  //
  // ② الاسم/الصورة: عند غياب id كان يبني رابطاً من inviteCode فارغ
  //    ⇒ رابط فارغ بلا كود ⇒ تفشل الإضافة أو تُحفظ
  //    بقيم ناقصة. وكان يرسل name/picture **داخل** هذا الفرع فقط.
  //    الحل: نمرّر دائماً name وpicture والناتج من البحث كخطة احتياطية،
  //    ولا نبني رابطاً فارغاً أبداً.
  //
  // ③ الصورة: نمرّرها من نتيجة البحث مباشرة (imageUrl) حتى لو فشلت المعاينة.
  try {
    let id = null, inviteCode = null;
    let name = r.name || null;                 // اسم نتيجة البحث — مرجع مضمون
    let picture = r.imageUrl || r.picture || null;
    let subs = r.followers ?? null;
    CHSR.stage = "جارٍ قراءة القناة…"; chRenderSearchBox();

    // ① معاينة (بمهلة 12 ثانية — لا تنتظر واتساب أكثر)
    try {
      const p = await apiT("/api/fw/channels/preview", { slug: r.slug, url: r.pageUrl }, 12000);
      id = p.id || null;
      // لا نستبدل اسماً جيداً بأرقام
      if (p.name && !/^\d+$/.test(String(p.name).trim())) name = p.name;
      picture = p.picture || picture;
      inviteCode = p.inviteCode || r.inviteCode || null;
      subs = p.subscribers ?? subs;
      if (p.warn) toast("⚠️ " + p.warn);
    } catch(e){ /* نكمل ببيانات نتيجة البحث */ }

    CHSR.stage = "جارٍ الحفظ…"; chRenderSearchBox();

    // ② نبني الحمولة دائماً بالاسم والصورة من البحث كخطة احتياطية
    const payload = {
      name: name || null,
      picture: picture || null,
      subscribers: subs,
      inviteCode: inviteCode || null,
      slug: r.slug || null,
      channelKey: r.channelKey || null,
    };
    if (id) {
      payload.id = id;
    } else if (inviteCode) {
      payload.input = "https://whatsapp.com/channel/" + inviteCode;
    } else if (r.slug) {
      // معرّف غير متاح بعد — نُرسل الصفحة ليحلّها الخادم
      payload.input = r.pageUrl || ("https://whatschan.com/channel/" + r.slug + "/");
    } else {
      throw new Error("لا يمكن تحديد القناة — لم أجد كود دعوة ولا معرّفاً");
    }

    const res = await apiT("/api/fw/channel/add", payload, 30000);
    r.done = true;
    if (res.warn) toast("⚠️ " + res.warn);
    else toast(res.already ? "ℹ️ القناة مضافة بالفعل" : "✅ تمت إضافة القناة والاشتراك فيها");
    await load();
    chRenderSearchBox();
  } catch(e){
    toast("❌ " + (e.message || "تعذّرت الإضافة"));
  } finally {
    CHSR.busy = null; CHSR.stage = "";
    if (document.getElementById("chSearchOut")) chRenderSearchBox();
  }
}

// 🖼 إصلاح صور القنوات القديمة
async function chRepair(){
  try {
    // [v8.98.6] ⑯ الإصلاح صار يشمل **الأسماء** لا الصور فقط.
    // كان الزر يقول «أُصلحت صور N قناة» بينما الأرقام مكان الأسماء تبقى.
    const r = await apiT("/api/fw/channels/repair-images", {}, 60000);
    const parts = [];
    if (r.namesFixed) parts.push("أسماء " + r.namesFixed);
    if (r.imagesFixed) parts.push("صور " + r.imagesFixed);
    if (!parts.length) {
      // لو لم يجد شيئاً نُصلحه، نُبلغ بالعدد المنتظر بدل «لم أجد»
      toast(r.pending ? "ℹ️ تم إصلاح دفعة — بقي " + r.pending + " قناة، اضغط مرة أخرى" : "ℹ️ كل القنوات مكتملة الاسم والصورة");
    } else {
      toast("✅ أُصلح: " + parts.join(" · ") + (r.pending ? " — بقي " + r.pending + "، اضغط مرة أخرى" : ""));
    }
    await load();
  } catch(e){ toast("❌ " + e.message); }
}

// 📤 تصدير كل الإعدادات كنص JSON
async function chExport(){
  const out = document.getElementById("chBackupOut");
  try {
    const data = await api("/api/fw/config/export");
    const txt = JSON.stringify(data, null, 2);
    if (out) {
      out.innerHTML =
        '<div class="meta" style="margin-bottom:6px">' + data.counts.channels + ' قناة · ' +
        data.counts.groups + ' مجموعة · ' + data.counts.rules + ' قاعدة</div>' +
        '<textarea id="chBackupTxt" readonly style="width:100%;height:150px;font-family:monospace;font-size:11px;direction:ltr">' + esc(txt) + '</textarea>' +
        '<div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">' +
          '<button class="btn btn-p" onclick="chCopyBackup()">📋 نسخ الكل</button>' +
          '<button class="btn" onclick="chDownloadBackup()">💾 تنزيل ملف</button>' +
        '</div>';
      window.__chBackupTxt = txt;
    }
  } catch(e){ toast("❌ " + e.message); }
}
function chCopyBackup(){
  const txt = window.__chBackupTxt || "";
  if (!txt) return;
  const ta = document.getElementById("chBackupTxt");
  try { ta.select(); ta.setSelectionRange(0, txt.length); } catch {}
  const done = () => toast("📋 نُسخ JSON — احفظه عندك");
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(done).catch(()=>{ document.execCommand("copy"); done(); });
  else { document.execCommand("copy"); done(); }
}
function chDownloadBackup(){
  try {
    const blob = new Blob([window.__chBackupTxt || ""], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "forward-config-" + new Date().toISOString().slice(0,10) + ".json";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
  } catch(e){ toast("❌ " + e.message); }
}

// 📥 استرجاع
function chImportPrompt(){
  const out = document.getElementById("chBackupOut");
  if (!out) return;
  out.innerHTML =
    '<div class="meta" style="margin-bottom:6px">الصق نص JSON (تصديرنا أو قائمة روابط) ثم اضغط استرجاع — لا يحذف شيئاً، يُضيف الناقص فقط</div>' +
    '<textarea id="chImportTxt" dir="ltr" placeholder="الصق نص JSON هنا" style="width:100%;height:130px;font-family:monospace;font-size:11px"></textarea>' +
    '<div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">' +
      '<button class="btn btn-p" onclick="chDoImport()">📥 استرجاع</button>' +
      '<button class="btn" onclick="chPickFile()">📂 من ملف</button>' +
      '<input type="file" id="chImportFile" accept=".json,application/json,text/plain" class="hide" onchange="chReadFile(this)">' +
    '</div>' +
    '<div id="chImportOut" style="margin-top:8px"></div>';
}
function chPickFile(){ document.getElementById("chImportFile")?.click(); }
function chReadFile(inp){
  const f = inp?.files?.[0];
  if (!f) return;
  const fr = new FileReader();
  fr.onload = () => { const ta = document.getElementById("chImportTxt"); if (ta) ta.value = String(fr.result || ""); toast("📂 تم تحميل الملف — اضغط استرجاع"); };
  fr.readAsText(f);
}
async function chDoImport(){
  const ta = document.getElementById("chImportTxt");
  const txt = (ta?.value || "").trim();
  const out = document.getElementById("chImportOut");
  if (!txt) return toast("⚠️ الصق نص JSON أولاً");
  let data;
  try { data = JSON.parse(txt); } catch { return toast("❌ النص ليس JSON صالحاً"); }
  if (out) out.innerHTML = '<div class="meta">⏳ جارٍ الاسترجاع…</div>';
  try {
    const r = await api("/api/fw/config/import", { data });
    if (out) {
      const skipped = (r.skipped || []).map(x => "• " + (x.name||"؟") + " — " + x.reason).join("<br>");
      const errs = (r.errors || []).map(x => "• " + (x.name||"؟") + " — " + x.reason).join("<br>");
      out.innerHTML =
        '<div class="card prev"><div class="nm">♻️ نتيجة الاسترجاع</div>' +
        '<div class="meta">قنوات: ' + r.channels + ' · مجموعات: ' + r.groups + ' · قواعد: ' + r.rules + '</div>' +
        (skipped ? '<div class="meta" style="margin-top:6px">تُخطّي:<br>' + skipped + '</div>' : '') +
        (errs ? '<div class="meta" style="margin-top:6px">أخطاء:<br>' + errs + '</div>' : '') +
        '</div>';
    }
    toast("✅ اكتمل الاسترجاع");
    await load();
  } catch(e){
    if (out) out.innerHTML = '<div class="meta">❌ ' + esc(e.message) + '</div>';
    toast("❌ " + e.message);
  }
}

async function delChannel(id){
  if (!confirm("حذف هذه القناة من قائمتك؟")) return;
  try { await api("/api/fw/channel/delete", { id }); toast("🗑 تم حذف القناة"); await load(); }
  catch(e){ toast("❌ "+e.message); }
}

// ─── مركز المجموعات: حالة + بحث + إجراءات سريعة ─────────────────────
function renderGroups(v){
  const all = Array.isArray(ST.groups) ? ST.groups : [];
  const pinned = new Set(Array.isArray(ST.groupsPinned) ? ST.groupsPinned : []);
  const connectedNumbers = (ST.numbers || []).map(n => String(n).replace(/[^0-9]/g, ""));
  const isConnected = g => ST.waConnected && (g.phoneNumber ? connectedNumbers.includes(String(g.phoneNumber).replace(/[^0-9]/g, "")) : connectedNumbers.length === 1);
  let items = filt(all);
  if (GROUP_FILTER === "connected") items = items.filter(isConnected);
  if (GROUP_FILTER === "pinned") items = items.filter(g => pinned.has(g.id));
  if (GROUP_FILTER === "attention") items = items.filter(g => !isConnected(g));
  items = items.slice().sort((a,b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)) || String(a.name||a.id).localeCompare(String(b.name||b.id), 'ar'));

  const connectedCount = all.filter(isConnected).length;
  const attentionCount = all.length - connectedCount;
  let html = '<div class="gg-shell">' +
    '<section class="gg-hero gg-hero-compact" aria-label="ملخص المجموعات">' +
    '<div class="gg-compact-title"><span aria-hidden="true">👥</span><strong>مجموعاتك</strong><span class="gg-total" aria-label="إجمالي المجموعات">'+all.length+'</span></div>' +
    '<div class="gg-compact-info"><span class="gg-connection"><i class="dot '+(ST.waConnected?'on':'off')+'"></i>'+(ST.waConnected?'متصل':'غير متصل')+'</span><span><b>'+connectedCount+'</b> جاهزة</span><span><b>'+attentionCount+'</b> تنبيه</span></div></section>' +
    // ── [v8.98.7] 👥➕ زر «إضافة برابط» — لم يكن موجوداً إطلاقاً.
    //    كان المصدر الوحيد للمجموعات هو «تحديث من واتساب» (التي أنت عضو فيها).
    '<div class="gg-toolbar"><div class="gg-actions-main"><button class="gg-pill primary" data-refresh-groups><b>↻</b> تحديث من واتساب</button>' +
    '<button class="gg-pill" data-add-group-invite><b>🔗</b> إضافة برابط</button>' +
    '<button class="gg-pill" data-open-guard><b>🛡️</b> الحماية</button><button class="gg-pill" data-open-docs><b>📖</b> دليل الأوامر</button></div><span class="gg-count">عرض '+items.length+' من '+all.length+'</span></div>' +
    '<div class="gg-filters"><button class="gg-filter '+(GROUP_FILTER==='all'?'active':'')+'" data-gfilter="all">الكل · '+all.length+'</button><button class="gg-filter '+(GROUP_FILTER==='connected'?'active':'')+'" data-gfilter="connected">🟢 متصلة · '+connectedCount+'</button><button class="gg-filter '+(GROUP_FILTER==='pinned'?'active':'')+'" data-gfilter="pinned">⭐ المثبتة · '+pinned.size+'</button><button class="gg-filter '+(GROUP_FILTER==='attention'?'active':'')+'" data-gfilter="attention">⚠️ تحتاج انتباهاً · '+attentionCount+'</button></div>';
  html += '<div id="grInviteBox" style="display:none"></div>';
  if (GROUPS_LOADING) {
    html += '<div class="gc-list"><div class="gg-skeleton"></div><div class="gg-skeleton"></div><div class="gg-skeleton"></div></div>';
  } else if (GROUPS_ERROR) {
    html += '<div class="gg-error"><b>⚠️</b><div><strong>تعذّر تحميل قائمة المجموعات</strong><br>'+esc(GROUPS_ERROR)+'<br><button class="gg-pill" data-refresh-groups style="margin-top:9px">حاول مرة أخرى</button></div></div>';
  } else if (!items.length) {
    html += '<div class="empty"><div class="big">👥</div>'+(all.length?'لا توجد مجموعة مطابقة لهذا البحث أو الفلتر':'لا توجد مجموعات محفوظة بعد')+'<br><small>حدّث القائمة من واتساب، ثم افتح أي بطاقة لإدارة تفاصيلها أو دردشتها.</small></div>';
  } else {
    html += '<div class="gc-list">'+items.map(g=>{
      const live = isConnected(g);
      const phone = g.phoneNumber ? '+'+String(g.phoneNumber).replace(/[^0-9]/g,'') : 'الرقم يُحدّد عند الاتصال';
      return '<article class="gc-card" data-card="'+esc(g.id)+'"><div class="gc-head">' +
        '<button type="button" class="gc-toggle" data-toggle="1" aria-expanded="false" aria-label="إدارة '+esc(g.name||'المجموعة')+'">' +
        '<span class="gc-pic avatar" data-jid="'+esc(g.id)+'">👥</span><span class="gc-meta"><span class="gc-name">'+esc(g.name||'مجموعة بلا اسم')+'</span><span class="gc-sub"><span class="gc-count">'+(g.members!=null && g.members!==''?esc(g.members)+' عضو':'عدد الأعضاء غير متاح')+'</span><span class="gc-phone" dir="ltr">'+esc(phone)+'</span></span><span class="gc-status '+(live?'':'off')+'"><i></i><span>'+(live?'جاهزة للاتصال':'تحتاج اتصالاً')+'</span></span></span><span class="gc-caret" aria-hidden="true">⌄</span></button>' +
        '<button type="button" class="gc-pin '+(pinned.has(g.id)?'on':'')+'" data-pin="1" aria-label="'+(pinned.has(g.id)?'إلغاء تثبيت المجموعة':'تثبيت المجموعة')+'" title="'+(pinned.has(g.id)?'إلغاء التثبيت':'تثبيت المجموعة')+'">'+(pinned.has(g.id)?'★':'☆')+'</button></div>' +
        '<div class="gc-body" hidden><div class="gc-actions"><button class="gc-act chat" data-act="chat"><b>💬</b> فتح الدردشة</button><button class="gc-act manage" data-act="details"><b>⚙️</b> التفاصيل والإدارة</button><button class="gc-act" data-act="guard"><b>🛡️</b> الحماية والتحذيرات</button><button class="gc-act" data-act="docs"><b>📖</b> أوامر المجموعة</button></div></div></article>';
    }).join('')+'</div>';
  }
  html += '</div>';
  v.innerHTML = html;

  const refreshButtons = v.querySelectorAll('[data-refresh-groups]');
  refreshButtons.forEach(btn => btn.addEventListener('click', ()=>refreshGroups(btn)));
  // ── [v8.98.7] 👥➕ «إضافة برابط» ─────────────────────────────────────────
  v.querySelector('[data-add-group-invite]')?.addEventListener('click', ()=>openGroupInviteBox());
  v.querySelector('[data-open-guard]')?.addEventListener('click', ()=>window.GroupGuardUI&&window.GroupGuardUI.open());
  v.querySelector('[data-open-docs]')?.addEventListener('click', ()=>window.openCommands?window.openCommands():(window.GroupGuardUI&&window.GroupGuardUI.docs()));
  v.querySelectorAll('[data-gfilter]').forEach(btn=>btn.addEventListener('click',()=>{GROUP_FILTER=btn.dataset.gfilter;render();}));
  v.querySelectorAll('.gc-card').forEach(card=>{
    const head=card.querySelector('[data-toggle]');
    const toggle=()=>{const wasOpen=card.classList.contains('open');v.querySelectorAll(".gc-card.open").forEach(x=>{if(x!==card){x.classList.remove('open');x.querySelector('[data-toggle]')?.setAttribute('aria-expanded','false');x.querySelector('.gc-body').hidden=true;}});card.classList.toggle("open", !wasOpen);head.setAttribute('aria-expanded',String(!wasOpen));card.querySelector('.gc-body').hidden=wasOpen;};
    head.addEventListener('click',toggle);
    card.querySelector('[data-pin]')?.addEventListener('click',async e=>{e.stopPropagation();const btn=e.currentTarget;btn.disabled=true;try{const out=await api('/api/fw/groups/pin',{groupId:card.dataset.card});ST.groupsPinned=out.pinned||[];toast('⭐ تم تحديث التثبيت');render();}catch(err){toast('❌ '+err.message);btn.disabled=false;}});
    card.querySelectorAll('[data-act]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const id=card.dataset.card;if(btn.dataset.act==='guard'&&window.GroupGuardUI)window.GroupGuardUI.openFor(id);else if(btn.dataset.act==='docs'){if(window.openCommands)window.openCommands();else if(window.GroupGuardUI)window.GroupGuardUI.docs();}else if(btn.dataset.act==='chat')openGroupChat(id);else if(btn.dataset.act==='details')openGroupDetails(id);}));
  });
  lazyPics();
}
function openGroupChat(groupId){
  const group = (ST.groups || []).find(item => item.id === groupId);
  // [GROUP-CHAT-CONTRACT] واجهة group-chat-web.js تستقبل كائناً واحداً
  // ({jid,name,phoneNumber}). النداء الموضعي القديم كان يمرّر نصاً فيفشل
  // التفكيك ويخرج open() صامتاً ⇒ زر «فتح الدردشة» لا يفعل شيئاً.
  if (window.ChatUI) window.ChatUI.open({ jid: groupId, name: group?.name || "", phoneNumber: group?.phoneNumber || "" });
  else toast("❌ واجهة المحادثة لم تُحمَّل — حدّث الصفحة");
}

// ═══ [v8.98.7] 👥 إضافة مجموعة برابط الدعوة ═══
function openGroupInviteBox(){
  const box = document.getElementById("grInviteBox");
  if (!box) return;
  if (box.style.display !== "none") { box.style.display = "none"; box.innerHTML = ""; return; }
  box.style.display = "block";
  const nums = (ST.numbers || []).map(n => String(n).replace(/[^0-9]/g, ""));
  box.innerHTML =
    '<div class="card addbox">' +
      '<div class="nm" style="margin-bottom:4px">🔗 إضافة مجموعة برابط الدعوة</div>' +
      '<div class="meta" style="margin-bottom:10px">الصق رابط دعوة واتساب — رابط واحد في كل سطر لإضافة عدة مجموعات</div>' +
      '<textarea id="grInviteIn" rows="3" placeholder="https://chat.whatsapp.com/XXXXXXXXXXXX&#10;https://chat.whatsapp.com/YYYYYYYYYYYY" ' +
        'style="width:100%;font-family:monospace;font-size:12px;direction:ltr;padding:8px;border-radius:8px;border:1px solid #ddd"></textarea>' +
      '<label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:13px">' +
        '<input type="checkbox" id="grJoinChk" checked> انضم للمجموعة تلقائياً إن لم أكن عضواً' +
      '</label>' +
      (nums.length > 1
        ? '<div class="meta" style="margin-top:8px">الرقم: <select id="grPhoneSel" style="padding:4px;border-radius:6px">' +
          nums.map(n => '<option value="' + n + '">+' + n + '</option>').join("") + '</select></div>'
        : '') +
      '<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">' +
        '<button class="btn btn-p" id="grInviteBtn" onclick="grAddByInvite()">➕ إضافة</button>' +
        '<button class="btn" onclick="document.getElementById(&quot;grInviteBox&quot;).style.display=&quot;none&quot;">إلغاء</button>' +
      '</div>' +
      '<div id="grInviteOut" style="margin-top:10px"></div>' +
    '</div>';
}

async function grAddByInvite(){
  const ta = document.getElementById("grInviteIn");
  const out = document.getElementById("grInviteOut");
  const btn = document.getElementById("grInviteBtn");
  const join = !!document.getElementById("grJoinChk")?.checked;
  const phoneNumber = document.getElementById("grPhoneSel")?.value || null;
  const text = (ta?.value || "").trim();
  if (!text) return toast("⚠️ الصق رابطاً واحداً على الأقل");

  const links = (text.match(new RegExp("chat[.]whatsapp[.]com/(?:invite/)?[A-Za-z0-9]{10,40}", "gi")) || []);
  const jids = (text.match(/[\d-]{8,}@g\.us/gi) || []);
  const total = links.length + jids.length;
  if (!total) return toast("⚠️ لم أجد رابط دعوة صالحاً (chat.whatsapp.com/…)");

  if (btn) { btn.disabled = true; btn.textContent = "⏳ جارٍ الإضافة…"; }
  if (out) out.innerHTML = '<div class="row"><span class="spin"></span><span class="meta">أقرأ ' + total + ' رابطاً…</span></div>';

  try {
    if (total === 1) {
      const r = await apiT("/api/fw/groups/add-by-invite", { input: text, join, phoneNumber }, 60000);
      if (out) out.innerHTML = '<div class="card prev"><div class="nm">' +
        (r.joined ? "✅ انضممت وأُضيفت: " : "✅ أُضيفت: ") + esc(r.name || r.id) + '</div>' +
        '<div class="meta">' + (r.members ? "👥 " + r.members + " عضو · " : "") + '🆔 <span style="direction:ltr;display:inline-block">' + esc(r.id) + '</span></div>' +
        (r.already ? '<div class="meta">ℹ️ كانت محفوظة مسبقاً</div>' : '') +
        '</div>';
      toast(r.already ? "ℹ️ محفوظة مسبقاً" : "✅ أُضيفت المجموعة");
    } else {
      const r = await apiT("/api/fw/groups/add-bulk", { input: text, join, phoneNumber }, Math.max(90000, total * 25000));
      const rows = (r.results || []).map(x => x.ok
        ? '<div style="padding:5px 0;border-bottom:1px solid #eee">✅ <b>' + esc(x.name || x.id) + '</b> ' +
          (x.joined ? '<span class="badge on">انضممت</span>' : '') +
          (x.already ? '<span class="badge">مضافة مسبقاً</span>' : '') + '</div>'
        : '<div style="padding:5px 0;border-bottom:1px solid #eee">❌ <span class="meta" style="direction:ltr;display:inline-block">' +
          esc(String(x.input).slice(0, 40)) + '</span><div class="meta" style="color:#c00">' + esc(x.error || '') + '</div></div>'
      ).join("");
      if (out) out.innerHTML = '<div class="card prev"><div class="nm" style="margin-bottom:6px">✅ ' +
        (r.added || 0) + ' جديدة · ' + (r.joined || 0) + ' انضمام · ' + (r.failed || 0) + ' فشلت</div>' + rows + '</div>';
      toast("✅ " + (r.ok || 0) + "/" + (r.total || 0));
    }
    if (ta) ta.value = "";
    await load();
  } catch(e) {
    if (out) out.innerHTML = '<div class="card prev"><div class="meta" style="color:#c00">❌ ' + esc(e.message) + '</div></div>';
    toast("❌ " + (e.message || "تعذّرت الإضافة"));
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "➕ إضافة"; }
  }
}

async function refreshGroups(btn){
  if (GROUPS_LOADING) return;
  GROUPS_LOADING = true; GROUPS_ERROR = "";
  if (TAB === "groups") render();
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> جارٍ جلب المجموعات…'; }
  try { await api("/api/fw/groups/refresh", {}); toast("✅ تم تحديث المجموعات"); await load(); }
  catch(e){ GROUPS_ERROR = e.message || "تعذّر التحديث"; toast("❌ "+GROUPS_ERROR); }
  finally { GROUPS_LOADING = false; if (TAB === "groups") render(); }
}

let GROUP_DETAIL = null;
let AUTO_POST_EDIT_ID = null;
let GROUP_REMINDER_EDIT_ID = null;
async function openGroupDetails(groupId){
  const group = ST.groups.find(item=>item.id===groupId);
  if (!group) return toast("❌ المجموعة غير موجودة في قائمتك");
  AUTO_POST_EDIT_ID = null;
  GROUP_REMINDER_EDIT_ID = null;
  GROUP_DETAIL = { ...group };
  const sh = document.getElementById("sheet");
  sh.innerHTML = '<div class="grip"></div><div class="empty"><span class="spin"></span><br>جارٍ جلب تفاصيل المجموعة…</div>';
  document.getElementById("sheetBg").classList.add("open");
  sh.classList.add("open");
  try {
    const detail = await api("/api/fw/groups/detail", {
      id: group.id,
      phoneNumber: group.phoneNumber || ""
    });
    GROUP_DETAIL = { ...group, ...detail };
    renderGroupDetails();
  } catch(e) {
    sh.innerHTML = '<div class="grip"></div><h2>⚠️ تعذّر فتح المجموعة</h2><div class="meta" style="white-space:normal">'+esc(e.message)+'</div><button class="btn btn-s" style="margin-top:16px" onclick="closeSheet()">إغلاق</button>';
  }
}

function renderGroupDetails(){
  if (!GROUP_DETAIL) return;
  const detail = GROUP_DETAIL;
  const sh = document.getElementById("sheet");
  const canManage = detail.isAdmin === true;
  // [GROUP-GUARD] زر الحماية داخل ورقة خيارات المجموعة (لا يفعّل الحماية، فقط يفتح الإعدادات)
  setTimeout(()=>{
    if (!sh.querySelector("[data-guard-sheet]")) {
      const bar = document.createElement("div");
      bar.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px";
      bar.innerHTML = '<button class="gg-pill" data-chat-sheet="1"><b>💬</b> فتح المحادثة</button>' +
        '<button class="gg-pill" data-guard-sheet="1"><b>🛡️</b> الحماية والتحذيرات</button>' +
        '<button class="gg-pill" data-guard-docs="1"><b>📖</b> أوامر المجموعات</button>';
      bar.querySelector("[data-chat-sheet]").onclick = ()=>{ closeSheet(); openGroupChat(detail.id); };
      bar.querySelector("[data-guard-sheet]").onclick = ()=>{ if(window.GroupGuardUI) window.GroupGuardUI.openFor(detail.id); };
      bar.querySelector("[data-guard-docs]").onclick = ()=>{ if(window.openCommands) window.openCommands(); else if(window.GroupGuardUI) window.GroupGuardUI.docs(); };
      sh.insertBefore(bar, sh.children[1] || null);
    }
  }, 0);
  const created = detail.createdAt ? new Date(detail.createdAt).toLocaleDateString("ar") : "غير متاح";
  const members = Array.isArray(detail.members) ? detail.members : [];
  const autoPosts = Array.isArray(detail.autoPosts) ? detail.autoPosts : [];
  // [AUTO-POST-AI-ALL v8.92.6] أوضاع الذكاء صارت صريحة بدل خيار واحد مضلِّل
  const AI_MODES = ["ai","ai-meta","ai-nvidia"];
  const editingAutoPost = autoPosts.find(item=>item.id===AUTO_POST_EDIT_ID) || null;
  const reminders = Array.isArray(detail.reminders) ? detail.reminders : [];
  const editingReminder = reminders.find(item=>item.id===GROUP_REMINDER_EDIT_ID) || null;
  const reminderDayNames = ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
  const memberRows = members.length
    ? members.map(member =>
        '<div class="group-member"><span>'+esc(member.label)+'</span><span class="meta">'+esc(member.role)+'</span></div>'
      ).join("")
    : '<div class="meta" style="white-space:normal">لا تتوفر بيانات الأعضاء حالياً.</div>';
  const settingRow = (key, label, enabled) =>
    '<div class="group-option"><div><div class="nm">'+label+'</div><div class="meta">'+(enabled?"مفعّل":"متوقف")+'</div></div>' +
    '<button class="btn '+(enabled?"btn-p":"btn-s")+'" data-group-setting="'+key+'">'+(enabled?"إيقاف":"تفعيل")+'</button></div>';
  const autoPostRows = autoPosts.length
    ? autoPosts.map(item =>
        '<div class="auto-post-item"><div class="row" style="align-items:flex-start">' +
        '<div class="grow"><div class="nm">'+esc(item.topic)+'</div>' +
        '<div class="meta">🕒 '+esc((item.times||[]).join("، "))+' · توقيت الخرطوم</div></div>' +
        '<span class="badge '+(item.enabled?"on":"off")+'">'+(item.enabled?"مفعّل":"متوقف")+'</span></div>' +
        (item.lastError?'<div class="auto-post-error">آخر خطأ: '+esc(item.lastError)+'</div>':
          item.lastSentAt?'<div class="meta" style="white-space:normal;margin-top:5px">آخر نشر: '+esc(new Date(item.lastSentAt).toLocaleString("ar"))+'</div>':
          '<div class="meta" style="margin-top:5px">لم يُنشر شيء بعد</div>') +
        '<div class="auto-post-actions">' +
        '<button class="btn btn-s btn-sm" data-auto-edit="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>تعديل</button>' +
        '<button class="btn btn-s btn-sm" data-auto-test="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>' +
        '<span>اختبار الجلب</span></button>' +
        '<button class="btn btn-p btn-sm" data-auto-publish="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>' +
        '<span>نشر الآن</span></button>' +
        '<button class="btn btn-s btn-sm" data-auto-toggle="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>' +
        (item.enabled?"إيقاف":"تفعيل")+'</button>' +
        '<button class="btn btn-d btn-sm" data-auto-delete="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>حذف</button>' +
        '</div><div class="auto-post-preview" data-auto-preview="'+esc(item.id)+'"></div></div>'
      ).join("")
    : '<div class="meta" style="white-space:normal">لا توجد جداول نشر لهذه المجموعة بعد.</div>';
  const reminderRows = reminders.length
    ? reminders.map(item => {
        const dayLabels = (item.days||[]).map(Number)
          .filter(day=>Number.isInteger(day)&&day>=0&&day<reminderDayNames.length)
          .map(day=>reminderDayNames[day]);
        return '<div class="auto-post-item"><div class="row" style="align-items:flex-start">' +
          '<div class="grow"><div class="nm">'+esc(String(item.message||"").slice(0,90))+
          (String(item.message||"").length>90?"…":"")+'</div>' +
          '<div class="meta">🕒 '+esc(item.time)+' · '+esc(dayLabels.join("، "))+' · توقيت الخرطوم</div></div>' +
          '<span class="badge '+(item.enabled?"on":"off")+'">'+(item.enabled?"مفعّل":"متوقف")+'</span></div>' +
          (item.lastError?'<div class="auto-post-error">آخر خطأ: '+esc(item.lastError)+'</div>':
            item.lastSentAt?'<div class="meta" style="white-space:normal;margin-top:5px">آخر إرسال: '+esc(new Date(item.lastSentAt).toLocaleString("ar"))+'</div>':
            '<div class="meta" style="margin-top:5px">لم يُرسل بعد</div>') +
          '<div class="auto-post-actions">' +
          '<button class="btn btn-s btn-sm" data-reminder-edit="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>تعديل</button>' +
          '<button class="btn btn-s btn-sm" data-reminder-toggle="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>'+
          (item.enabled?"إيقاف":"استئناف")+'</button>' +
          '<button class="btn btn-d btn-sm" data-reminder-delete="'+esc(item.id)+'" '+(canManage?"":"disabled")+'>حذف</button>' +
          '</div></div>';
      }).join("")
    : '<div class="meta" style="white-space:normal">لا توجد تذكيرات لهذه المجموعة بعد.</div>';
  const reminderDayInputs = reminderDayNames.map((day,index) =>
    '<label style="display:flex;align-items:center;gap:4px"><input type="checkbox" name="groupReminderDay" value="'+index+'" style="width:16px;height:16px;margin:0" '+
    ((editingReminder?.days||[]).includes(index)?"checked":"")+' '+(canManage?"":"disabled")+'><span>'+day+'</span></label>'
  ).join("");

  sh.innerHTML =
    '<div class="grip"></div>' +
    '<h2>👥 '+esc(detail.name||detail.id)+'</h2>' +
    '<div class="group-detail-block"><div class="group-detail-title">تفاصيل المجموعة</div>' +
    '<div class="group-detail-line">الأعضاء: '+Number(detail.memberCount||0).toLocaleString("ar")+
    ' · المشرفون: '+Number(detail.adminCount||0).toLocaleString("ar")+'</div>' +
    '<div class="group-detail-line">تاريخ الإنشاء: '+created+'</div>' +
    '<div class="group-detail-line">إرسال الأعضاء: '+(detail.locked?"للمشرفين فقط":"مفتوح للأعضاء")+'</div>' +
    '<div class="group-detail-line group-description">الوصف: '+esc(detail.description||"لا يوجد وصف")+'</div>' +
    '<div class="group-detail-actions"><button class="btn btn-s btn-sm" type="button" data-copy-description '+(detail.description?"":"disabled")+'>📋 نسخ الوصف</button></div></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">الأعضاء ('+members.length+(detail.membersTruncated?"+":"")+')</div>' +
    '<div class="group-member-list">'+memberRows+'</div>' +
    (detail.membersTruncated?'<div class="meta" style="white-space:normal">تُعرض أول 500 عضوية فقط.</div>':"")+'</div>' +
    '<div class="group-detail-block"><div class="group-detail-title">إعدادات الروابط</div>' +
    settingRow("antiLink","منع الروابط وحذفها عند توفر الصلاحية",detail.antiLinkEnabled) +
    settingRow("inspectInvite","فحص روابط دعوة واتساب",detail.inspectInviteEnabled) +
    '<div class="meta" style="white-space:normal;margin-top:8px">فحص روابط الدعوة يعمل دون صلاحية أدمن ما دام البوت عضواً في المجموعة. حذف رسالة شخص آخر يتطلب أن يكون البوت مشرفاً؛ إذا لم يكن مشرفاً، يحاول إرسال رسالة تنبيه مخصصة مع الإشارة إلى صاحب الرابط، بشرط أن تسمح المجموعة للأعضاء بالكتابة.</div>' +
    '<div class="fld" style="margin-top:12px"><label for="antiLinkWarningMessage">رسالة التنبيه عند تعذّر الحذف</label>' +
    '<textarea id="antiLinkWarningMessage" maxlength="1000" placeholder="مثال: الرجاء عدم إرسال الروابط هنا">'+
    esc(detail.groupMessages?.antiLinkWarningMessage||"")+'</textarea>' +
    '<div class="meta">إذا كان البوت مشرفاً وحذف الرابط بنجاح، لن يرسل تنبيهاً إضافياً.</div></div>' +
    '<button class="btn btn-s btn-sm" data-link-warning-save>حفظ رسالة التنبيه</button></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">فلتر الكلمات الممنوعة</div>' +
    '<label class="group-message-toggle"><input id="bannedWordsEnabled" type="checkbox" style="width:18px;height:18px;margin:0" '+
    (detail.groupMessages?.bannedWordsEnabled?"checked":"")+'><span>تفعيل فلتر الكلمات السيئة العربية والإنجليزية</span></label>' +
    '<div class="fld"><label for="bannedWords">كلمات إضافية للمجموعة (اختياري)</label><textarea id="bannedWords" maxlength="2000" placeholder="كلمة أو عبارة في كل سطر">'+
    esc((detail.groupMessages?.bannedWords||[]).join("\\n"))+'</textarea><div class="meta">القاعدة العربية والإنجليزية المدمجة تعمل تلقائياً عند التفعيل. أضف حتى 50 كلمة أو عبارة اختيارية، سطراً لكل بند. الفلتر يعتمد على الكلمات لا السياق، وقد يخطئ أو يفوّت بعض الصيغ.</div></div>' +
    '<div class="fld"><label for="bannedWordWarningMessage">رسالة التنبيه عند تعذّر الحذف</label><textarea id="bannedWordWarningMessage" maxlength="1000" placeholder="مثال: الرجاء الالتزام بقواعد المجموعة">'+
    esc(detail.groupMessages?.bannedWordWarningMessage||"")+'</textarea></div>' +
    '<div class="meta" style="white-space:normal">إعداد الفلتر لا يتطلب أدمن. حذف رسالة عضو آخر يتطلب أن يكون البوت مشرفاً؛ وإلا يرسل التنبيه إذا سمحت المجموعة للأعضاء بالكتابة.</div>' +
    '<button class="btn btn-s btn-sm" data-word-filter-save>حفظ فلتر الكلمات</button></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">رسائل الترحيب والوداع</div>' +
    '<label class="group-message-toggle"><input id="welcomeEnabled" type="checkbox" style="width:18px;height:18px;margin:0" '+
    (detail.groupMessages?.welcomeEnabled?"checked":"")+'><span>تفعيل رسالة الترحيب عند انضمام عضو</span></label>' +
    '<div class="fld"><label for="welcomeMessage">نص الترحيب</label><textarea id="welcomeMessage" maxlength="1000">'+
    esc(detail.groupMessages?.welcomeMessage||"")+'</textarea></div>' +
    '<label class="group-message-toggle"><input id="goodbyeEnabled" type="checkbox" style="width:18px;height:18px;margin:0" '+
    (detail.groupMessages?.goodbyeEnabled?"checked":"")+'><span>تفعيل رسالة الوداع عند مغادرة عضو</span></label>' +
    '<div class="fld"><label for="goodbyeMessage">نص الوداع</label><textarea id="goodbyeMessage" maxlength="1000">'+
    esc(detail.groupMessages?.goodbyeMessage||"")+'</textarea></div>' +
    '<div class="meta" style="white-space:normal">المتغيرات: <code>_nem</code> اسم العضو، <code>_time</code> الوقت بتوقيت الخرطوم، <code>_nemgrob</code> اسم المجموعة. اكتب المتغير كما هو مع الشرطة السفلية.</div>' +
    '<button class="btn btn-p btn-sm" data-group-messages-save>حفظ رسائل الترحيب والوداع</button></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">🗓️ النشر التلقائي</div>' +
    '<div class="meta" style="white-space:normal">ينشر مقالاً من موضوع كاملاً أو مقتطفاً بالطول المحدد أو بالذكاء الاصطناعي، بدون رابط أو اسم الكاتب. القصص تُنشر كاملة عند اختيار الذكاء. الأوقات بتوقيت الخرطوم وسجل منع التكرار محفوظ للمجموعة.</div>' +
    autoPostRows +
    '<div class="auto-post-form"><div class="fld"><label for="autoPostTopic">نوع المحتوى أو موضوع البحث</label>' +
    '<input type="text" id="autoPostTopic" list="autoPostTopics" maxlength="60" '+
    'placeholder="مثال: قصص حب، قصص، نكات أو موضوع آخر" value="'+esc(editingAutoPost?.topic||"")+'" '+(canManage?"":"disabled")+'>' +
    '<datalist id="autoPostTopics"><option value="قصص حب"><option value="قصص"><option value="نكات"></datalist></div>' +
    '<div class="fld"><label for="autoPostTimes">مواعيد النشر اليومية</label>' +
    '<input type="text" id="autoPostTimes" maxlength="63" placeholder="08:30, 20:15" '+
    'value="'+esc((editingAutoPost?.times||[]).join(", "))+'" '+(canManage?"":"disabled")+'>' +
    '<div class="meta">أدخل حتى 8 أوقات بصيغة 24 ساعة، مفصولة بفواصل. الإعداد الجديد يبدأ متوقفاً.</div></div>' +
    '<div class="fld"><label for="autoPostMode">طريقة اختيار المقتطف</label>' +
    '<select id="autoPostMode" '+(canManage?"":"disabled")+'>' +
    '<option value="length" '+(!AI_MODES.includes(editingAutoPost?.excerptMode)?"selected":"")+'>عدد أحرف محدد (بلا ذكاء)</option>' +
    '<option value="ai-meta" '+(editingAutoPost?.excerptMode==="ai-meta"?"selected":"")+'>ذكاء ميتا دائماً — كل المواضيع بما فيها القصص</option>' +
    '<option value="ai-nvidia" '+(editingAutoPost?.excerptMode==="ai-nvidia"?"selected":"")+'>NVIDIA مع الرجوع لميتا عند الفشل</option>' +
    '<option value="ai" '+(editingAutoPost?.excerptMode==="ai"?"selected":"")+'>تلقائي (ميتا بلا مفتاح · NVIDIA إن وُجد مفتاح)</option>' +
    '<option value="full" '+(editingAutoPost?.excerptMode==="full"?"selected":"")+'>المقال كاملاً بدون اختصار</option></select></div>' +
    '<div class="fld" id="autoPostAiFields" style="display:'+(AI_MODES.includes(editingAutoPost?.excerptMode)?"block":"none")+'"><label for="autoPostAiPrompt">تعليمات الذكاء للنشر (اختياري)</label>' +
    '<textarea id="autoPostAiPrompt" maxlength="2000" placeholder="مثال: اختر أهم المعلومات ورتبها في نقاط" '+(canManage?"":"disabled")+'>'+esc(editingAutoPost?.aiPrompt||"")+'</textarea>' +
    '<div class="meta">يُرسل المقال كاملاً (حتى 12000 حرف) إلى ميتا مهما كان الموضوع أو الطول. اختر «ذكاء ميتا دائماً» ليمرّ كل منشور — قصص وغيرها — على الذكاء.</div></div>' +
    '<div class="fld" id="autoPostLengthFields" style="display:'+((editingAutoPost?.excerptMode && editingAutoPost?.excerptMode!=="length")?"none":"block")+'"><label for="autoPostLength">الحد الأقصى لأحرف المقتطف</label>' +
    '<input type="number" id="autoPostLength" min="50" max="12000" step="1" value="'+esc(editingAutoPost?.excerptLength||500)+'" '+(canManage?"":"disabled")+'>' +
    '<div class="meta">من 50 إلى 12000 حرف، الافتراضي 500 حرف.</div></div>' +
    '<button class="btn btn-p btn-sm" data-auto-save '+(canManage?"":"disabled")+'>' +
    (editingAutoPost?"حفظ التعديل":"إضافة جدول نشر")+'</button> '+
    (editingAutoPost?'<button class="btn btn-s btn-sm" data-auto-cancel-edit>إلغاء التعديل</button>':"")+
    (!canManage?'<div class="meta" style="white-space:normal;margin-top:8px">تتطلب إدارة النشر التلقائي أن يكون رقم واتساب المرتبط مشرفاً.</div>':"")+
    '</div></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">⏰ تذكيرات المجموعة</div>' +
    '<div class="meta" style="white-space:normal">ترسل رسالة في الأيام والأوقات المحددة بتوقيت الخرطوم. يمكنك إيقافها أو استئنافها أو حذفها. يتطلب الإعداد أن يكون البوت مشرفاً.</div>' +
    reminderRows +
    '<div class="auto-post-form"><div class="fld"><label for="groupReminderMessage">رسالة التذكير</label>' +
    '<textarea id="groupReminderMessage" maxlength="1000" '+(canManage?"":"disabled")+'>'+
    esc(editingReminder?.message||"")+'</textarea><div class="meta">حتى 1000 حرف.</div></div>' +
    '<div class="fld"><label for="groupReminderTime">وقت الإرسال</label><input id="groupReminderTime" type="time" value="'+
    esc(editingReminder?.time||"09:00")+'" '+(canManage?"":"disabled")+'></div>' +
    '<div class="fld"><div class="meta">أيام الإرسال</div><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">'+reminderDayInputs+'</div></div>' +
    '<button class="btn btn-p btn-sm" data-reminder-save '+(canManage?"":"disabled")+'>'+
    (editingReminder?"حفظ التذكير":"إضافة وتفعيل التذكير")+'</button> '+
    (editingReminder?'<button class="btn btn-s btn-sm" data-reminder-cancel>إلغاء التعديل</button>':"")+
    (!canManage?'<div class="meta" style="white-space:normal;margin-top:8px">إدارة التذكيرات متاحة عندما يكون رقم واتساب المرتبط مشرفاً في المجموعة.</div>':"")+
    '</div></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">جدولة فتح وإغلاق الكتابة</div>' +
    '<label class="group-message-toggle"><input id="groupLockScheduleEnabled" type="checkbox" style="width:18px;height:18px;margin:0" '+
    (detail.lockSchedule?.enabled?"checked":"")+'><span>تفعيل الجدولة اليومية</span></label>' +
    '<div class="fld"><label for="groupLockCloseTime">وقت قفل الكتابة</label><input id="groupLockCloseTime" type="time" value="'+
    esc(detail.lockSchedule?.closeTime||"22:00")+'"></div>' +
    '<div class="fld"><label for="groupLockOpenTime">وقت فتح الكتابة</label><input id="groupLockOpenTime" type="time" value="'+
    esc(detail.lockSchedule?.openTime||"07:00")+'"></div>' +
    '<div class="meta" style="white-space:normal">الأوقات بتوقيت الخرطوم. يتطلب تفعيل الجدولة أن يكون البوت مشرفاً. يراجع البوت حالة المجموعة كل 30 ثانية، ويعيد ضبطها حسب الجدول حتى لو تغيرت يدوياً.</div>' +
    (detail.lockSchedule?.lastError?'<div class="meta" style="white-space:normal;color:var(--danger);margin-top:8px">تعذّر تطبيق الجدولة: '+esc(detail.lockSchedule.lastError)+'</div>':"")+
    '<button class="btn btn-p btn-sm" data-group-lock-schedule-save>حفظ جدول الفتح والإغلاق</button></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">إدارة المجموعة</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
    '<button class="btn btn-s btn-sm" data-group-action="rename" '+(canManage?"":"disabled")+'>تغيير الاسم</button>' +
    '<button class="btn btn-s btn-sm" data-group-action="description" '+(canManage?"":"disabled")+'>تغيير الوصف</button>' +
    '<button class="btn btn-s btn-sm" data-group-action="'+(detail.locked?"unlock":"lock")+'" '+(canManage?"":"disabled")+'>'+
    (detail.locked?"فتح الإرسال للأعضاء":"قصر الإرسال على المشرفين")+'</button></div>' +
    '<div class="meta" style="white-space:normal;margin-top:8px">تتطلب هذه التعديلات صلاحية المشرف وتأكيداً قبل التنفيذ.</div></div>' +
    '<div class="group-detail-block"><div class="group-detail-title">رابط الدعوة</div>' +
    '<button class="btn btn-s btn-sm" data-group-invite '+(canManage?"":"disabled")+'>عرض رابط الدعوة</button>' +
    '<button class="btn btn-s btn-sm" data-copy-group-invite '+(detail.inviteLink?"":"disabled")+'>نسخ</button>' +
    '<div class="group-invite-value" id="groupInviteValue">'+esc(detail.inviteLink||"لا يظهر الرابط إلا بعد طلبه.")+'</div></div>' +
    '<div style="display:flex;gap:8px;margin-top:6px">' +
    '<button class="btn btn-p" style="flex:1" data-group-message>📨 إرسال رسالة واحدة</button>' +
    '<button class="btn btn-s" onclick="closeSheet()">إغلاق</button></div>';

  sh.querySelectorAll("[data-group-setting]").forEach(button=>{
    button.addEventListener("click", ()=>toggleGroupSetting(button.dataset.groupSetting));
  });
  sh.querySelector("[data-link-warning-save]")?.addEventListener("click", saveGroupLinkWarningMessage);
  sh.querySelector("[data-word-filter-save]")?.addEventListener("click", saveGroupWordFilterSettings);
  sh.querySelector("[data-group-messages-save]")?.addEventListener("click", saveGroupMessageTemplates);
  sh.querySelector("[data-group-lock-schedule-save]")?.addEventListener("click", saveGroupLockSchedule);
  sh.querySelector("[data-reminder-save]")?.addEventListener("click", saveGroupReminder);
  sh.querySelector("[data-reminder-cancel]")?.addEventListener("click", ()=>{
    GROUP_REMINDER_EDIT_ID = null;
    renderGroupDetails();
  });
  sh.querySelectorAll("[data-reminder-edit]").forEach(button=>
    button.addEventListener("click", ()=>editGroupReminder(button.dataset.reminderEdit))
  );
  sh.querySelectorAll("[data-reminder-toggle]").forEach(button=>
    button.addEventListener("click", ()=>toggleGroupReminder(button.dataset.reminderToggle))
  );
  sh.querySelectorAll("[data-reminder-delete]").forEach(button=>
    button.addEventListener("click", ()=>deleteGroupReminder(button.dataset.reminderDelete))
  );
  const blocks = Array.from(sh.querySelectorAll('.group-detail-block'));
  const shortcuts = document.createElement('nav');
  shortcuts.className = 'group-shortcuts';
  shortcuts.setAttribute('aria-label', 'الانتقال إلى إعدادات المجموعة');
  blocks.forEach(block => {
    const title = block.querySelector('.group-detail-title')?.textContent;
    if (!title) return;
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = title;
    button.addEventListener('click', () => block.scrollIntoView({behavior:'smooth',block:'start'}));
    shortcuts.appendChild(button);
  });
  if (blocks[0]) blocks[0].before(shortcuts);
  sh.querySelector('[data-copy-description]')?.addEventListener('click', copyGroupDescription);
  sh.querySelectorAll("[data-group-action]").forEach(button=>{
    button.addEventListener("click", ()=>runGroupAdminAction(button.dataset.groupAction));
  });
  sh.querySelector("[data-group-invite]")?.addEventListener("click", showGroupInvite);
  sh.querySelector("[data-copy-group-invite]")?.addEventListener("click", copyGroupInvite);
  sh.querySelector("[data-group-message]")?.addEventListener("click", ()=>openGroupMessageSheet(detail.id));
  sh.querySelector("[data-auto-save]")?.addEventListener("click", saveGroupAutoPost);
  sh.querySelector("[data-auto-cancel-edit]")?.addEventListener("click", ()=>{
    AUTO_POST_EDIT_ID = null;
    renderGroupDetails();
  });
  sh.querySelectorAll("[data-auto-edit]").forEach(button=>
    button.addEventListener("click", ()=>editGroupAutoPost(button.dataset.autoEdit))
  );
  sh.querySelectorAll("[data-auto-test]").forEach(button=>
    button.addEventListener("click", ()=>testGroupAutoPost(button.dataset.autoTest, button))
  );
  sh.querySelector("#autoPostMode")?.addEventListener("change", (event) => {
    const ai = AI_MODES.includes(event.target.value);
    sh.querySelector("#autoPostAiFields").style.display = ai ? "block" : "none";
    sh.querySelector("#autoPostLengthFields").style.display = event.target.value === "length" ? "block" : "none";
  });
  sh.querySelectorAll("[data-auto-publish]").forEach(button=>
    button.addEventListener("click", ()=>publishGroupAutoPost(button.dataset.autoPublish, button))
  );
  sh.querySelectorAll("[data-auto-toggle]").forEach(button=>
    button.addEventListener("click", ()=>toggleGroupAutoPost(button.dataset.autoToggle))
  );
  sh.querySelectorAll("[data-auto-delete]").forEach(button=>
    button.addEventListener("click", ()=>deleteGroupAutoPost(button.dataset.autoDelete))
  );
}

function editGroupAutoPost(autoPostId){
  if (!GROUP_DETAIL) return;
  AUTO_POST_EDIT_ID = autoPostId;
  renderGroupDetails();
  document.getElementById("autoPostTopic")?.focus();
}

async function saveGroupAutoPost(){
  if (!GROUP_DETAIL) return;
  const topic = String(document.getElementById("autoPostTopic")?.value||"").trim();
  const times = String(document.getElementById("autoPostTimes")?.value||"").trim();
  const excerptMode = String(document.getElementById("autoPostMode")?.value || "length");
  const aiPrompt = String(document.getElementById("autoPostAiPrompt")?.value || "").trim();
  const excerptLength = Number(document.getElementById("autoPostLength")?.value) || 500;
  if (excerptMode === "length" && (!Number.isInteger(excerptLength) || excerptLength < 50 || excerptLength > 12000)) return toast("⚠️ حدد طول المقتطف بين 50 و12000 حرف");
  if (!topic || !times) return toast("⚠️ أدخل نوع المحتوى ومواعيد النشر");
  const button = document.querySelector("[data-auto-save]");
  const editing = !!AUTO_POST_EDIT_ID;
  if (button) { button.disabled = true; button.textContent = "جارٍ الحفظ…"; }
  try {
    await api("/api/fw/groups/autopost/save", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      autoPostId: AUTO_POST_EDIT_ID,
      topic,
      times,
      excerptLength,
      excerptMode,
      aiPrompt
    });
    AUTO_POST_EDIT_ID = null;
    toast(editing?"✅ تم تحديث الجدول":"✅ تمت إضافة الجدول وهو متوقف");
    await openGroupDetails(GROUP_DETAIL.id);
  } catch(e) {
    toast("❌ "+e.message);
    if (button) { button.disabled = false; button.textContent = editing?"حفظ التعديل":"إضافة جدول نشر"; }
  }
}

async function toggleGroupAutoPost(autoPostId){
  if (!GROUP_DETAIL) return;
  const item = (GROUP_DETAIL.autoPosts||[]).find(entry=>entry.id===autoPostId);
  if (!item) return toast("❌ إعداد النشر غير موجود");
  const enabled = !item.enabled;
  if (!confirm(enabled
    ? "سينشر البوت عنوان المقال ومقتطفه بدون رابط أو اسم الكاتب من موضوع في الأوقات المحددة. هل تريد التفعيل؟"
    : "إيقاف النشر التلقائي لهذا الجدول؟")) return;
  try {
    await api("/api/fw/groups/autopost/toggle", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      autoPostId,
      enabled
    });
    toast(enabled?"✅ تم تفعيل الجدول":"⏸️ تم إيقاف الجدول");
    await openGroupDetails(GROUP_DETAIL.id);
  } catch(e) { toast("❌ "+e.message); }
}

async function testGroupAutoPost(autoPostId, button){
  if (!GROUP_DETAIL) return;
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "جارٍ اختبار المصدر…";
  const preview = Array.from(document.querySelectorAll("[data-auto-preview]"))
    .find(element=>element.dataset.autoPreview===autoPostId);
  if (preview) preview.textContent = "جارٍ جلب المقال ونصه من موضوع…";
  try {
    const item = await api("/api/fw/groups/autopost/test", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      autoPostId
    });
    if (preview) preview.innerHTML = '<div><strong>'+esc(item.title)+'</strong></div><div style="white-space:pre-wrap;margin:7px 0">'+esc(String(item.content||""))+'</div><a href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">فتح المصدر في موضوع</a>';
    toast("✅ نجح اختبار الجلب؛ لم تُرسل رسالة للمجموعة");
  } catch(e) {
    if (preview) preview.innerHTML = '<div class="auto-post-error">'+esc(e.message)+'</div>';
    toast("❌ "+e.message);
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

async function publishGroupAutoPost(autoPostId, button){
  if (!GROUP_DETAIL) return;
  if (!confirm("سيتم نشر عنوان المقال ومقتطفه بدون رابط أو اسم الكاتب في المجموعة الآن. هل تريد المتابعة؟")) return;
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "جارٍ النشر…";
  try {
    const result = await api("/api/fw/groups/autopost/publish", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      autoPostId
    });
    toast("✅ تم نشر عنوان المقال ومقتطفه");
    await openGroupDetails(GROUP_DETAIL.id);
  } catch(e) {
    toast("❌ "+e.message);
    button.disabled = false;
    button.textContent = original;
  }
}

async function deleteGroupAutoPost(autoPostId){
  if (!GROUP_DETAIL || !confirm("حذف هذا الجدول؟ سيبقى سجل الروابط محفوظاً لمنع تكرارها.")) return;
  try {
    await api("/api/fw/groups/autopost/delete", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      autoPostId
    });
    if (AUTO_POST_EDIT_ID === autoPostId) AUTO_POST_EDIT_ID = null;
    toast("🗑 تم حذف الجدول");
    await openGroupDetails(GROUP_DETAIL.id);
  } catch(e) { toast("❌ "+e.message); }
}

async function toggleGroupSetting(setting){
  if (!GROUP_DETAIL) return;
  const current = setting === "antiLink" ? GROUP_DETAIL.antiLinkEnabled : GROUP_DETAIL.inspectInviteEnabled;
  try {
    const result = await api("/api/fw/groups/settings", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      setting,
      enabled: !current
    });
    GROUP_DETAIL = { ...GROUP_DETAIL, ...result };
    renderGroupDetails();
    toast("✅ تم تحديث إعداد المجموعة");
  } catch(e) {
    toast("❌ " + e.message);
  }
}

async function saveGroupLinkWarningMessage(){
  if (!GROUP_DETAIL) return;
  try {
    const result = await api("/api/fw/groups/link-warning", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      message: document.getElementById("antiLinkWarningMessage")?.value || ""
    });
    GROUP_DETAIL = {
      ...GROUP_DETAIL,
      groupMessages: { ...(GROUP_DETAIL.groupMessages||{}), ...result }
    };
    renderGroupDetails();
    toast("✅ تم حفظ رسالة تنبيه الروابط");
  } catch(e) {
    toast("❌ "+e.message);
  }
}

async function saveGroupWordFilterSettings(){
  if (!GROUP_DETAIL) return;
  try {
    const result = await api("/api/fw/groups/word-filter", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      enabled: !!document.getElementById("bannedWordsEnabled")?.checked,
      words: document.getElementById("bannedWords")?.value || "",
      warningMessage: document.getElementById("bannedWordWarningMessage")?.value || ""
    });
    GROUP_DETAIL = {
      ...GROUP_DETAIL,
      groupMessages: { ...(GROUP_DETAIL.groupMessages||{}), ...result }
    };
    renderGroupDetails();
    toast(result.bannedWordsEnabled ? "✅ تم تفعيل فلتر الكلمات" : "✅ تم إيقاف فلتر الكلمات");
  } catch(e) {
    toast("❌ "+e.message);
  }
}

async function saveGroupMessageTemplates(){
  if (!GROUP_DETAIL) return;
  try {
    const result = await api("/api/fw/groups/messages", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      welcomeEnabled: !!document.getElementById("welcomeEnabled")?.checked,
      welcomeMessage: document.getElementById("welcomeMessage")?.value || "",
      goodbyeEnabled: !!document.getElementById("goodbyeEnabled")?.checked,
      goodbyeMessage: document.getElementById("goodbyeMessage")?.value || ""
    });
    GROUP_DETAIL = {
      ...GROUP_DETAIL,
      groupMessages: { ...(GROUP_DETAIL.groupMessages||{}), ...result }
    };
    renderGroupDetails();
    toast("✅ تم حفظ رسائل الترحيب والوداع");
  } catch(e) {
    toast("❌ "+e.message);
  }
}

async function saveGroupLockSchedule(){
  if (!GROUP_DETAIL) return;
  try {
    const result = await api("/api/fw/groups/lock-schedule", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      enabled: !!document.getElementById("groupLockScheduleEnabled")?.checked,
      closeTime: document.getElementById("groupLockCloseTime")?.value || "",
      openTime: document.getElementById("groupLockOpenTime")?.value || ""
    });
    GROUP_DETAIL = { ...GROUP_DETAIL, lockSchedule: result };
    renderGroupDetails();
    toast(result.enabled ? "✅ تم تفعيل جدول فتح وإغلاق القروب" : "✅ تم إيقاف جدول المجموعة");
  } catch(e) {
    toast("❌ "+e.message);
  }
}

function editGroupReminder(reminderId){
  if (!GROUP_DETAIL) return;
  GROUP_REMINDER_EDIT_ID = reminderId;
  renderGroupDetails();
  document.getElementById("groupReminderMessage")?.focus();
}

async function saveGroupReminder(){
  if (!GROUP_DETAIL) return;
  const message = String(document.getElementById("groupReminderMessage")?.value||"").trim();
  const time = String(document.getElementById("groupReminderTime")?.value||"").trim();
  const days = Array.from(document.querySelectorAll('input[name="groupReminderDay"]:checked'))
    .map(input=>Number(input.value));
  if (!message) return toast("⚠️ اكتب رسالة التذكير");
  if (!days.length) return toast("⚠️ اختر يوماً واحداً على الأقل");
  const button = document.querySelector("[data-reminder-save]");
  const editing = !!GROUP_REMINDER_EDIT_ID;
  if (button) { button.disabled = true; button.textContent = "جارٍ الحفظ…"; }
  const groupId = GROUP_DETAIL.id;
  try {
    await api("/api/fw/groups/reminders/save", {
      id: groupId,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      reminderId: GROUP_REMINDER_EDIT_ID,
      message,
      time,
      days
    });
    GROUP_REMINDER_EDIT_ID = null;
    toast(editing?"✅ تم تحديث التذكير":"✅ تمت إضافة التذكير وتفعيله");
    await openGroupDetails(groupId);
  } catch(e) {
    toast("❌ "+e.message);
    if (button) { button.disabled = false; button.textContent = editing?"حفظ التذكير":"إضافة وتفعيل التذكير"; }
  }
}

async function toggleGroupReminder(reminderId){
  if (!GROUP_DETAIL) return;
  const item = (GROUP_DETAIL.reminders||[]).find(entry=>entry.id===reminderId);
  if (!item) return toast("❌ التذكير غير موجود");
  const enabled = !item.enabled;
  if (!confirm(enabled?"استئناف إرسال هذا التذكير؟":"إيقاف هذا التذكير؟")) return;
  const groupId = GROUP_DETAIL.id;
  try {
    await api("/api/fw/groups/reminders/toggle", {
      id: groupId,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      reminderId,
      enabled
    });
    toast(enabled?"✅ تم استئناف التذكير":"⏸️ تم إيقاف التذكير");
    await openGroupDetails(groupId);
  } catch(e) { toast("❌ "+e.message); }
}

async function deleteGroupReminder(reminderId){
  if (!GROUP_DETAIL || !confirm("حذف هذا التذكير نهائياً؟")) return;
  const groupId = GROUP_DETAIL.id;
  try {
    await api("/api/fw/groups/reminders/delete", {
      id: groupId,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      reminderId
    });
    if (GROUP_REMINDER_EDIT_ID === reminderId) GROUP_REMINDER_EDIT_ID = null;
    toast("🗑 تم حذف التذكير");
    await openGroupDetails(groupId);
  } catch(e) { toast("❌ "+e.message); }
}

async function runGroupAdminAction(action){
  if (!GROUP_DETAIL) return;
  let value = "";
  if (action === "rename") {
    value = window.prompt("اكتب الاسم الجديد (حتى 25 حرفاً):", GROUP_DETAIL.name||"");
    if (value === null) return;
  } else if (action === "description") {
    value = window.prompt("اكتب وصف المجموعة الجديد:", GROUP_DETAIL.description||"");
    if (value === null) return;
  } else {
    const promptText = action === "lock"
      ? "سيتم قصر إرسال الرسائل على المشرفين. هل تريد المتابعة؟"
      : "سيُسمح لجميع الأعضاء بإرسال الرسائل. هل تريد المتابعة؟";
    if (!confirm(promptText)) return;
  }
  try {
    await api("/api/fw/groups/action", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || "",
      action,
      value
    });
    toast("✅ تم تحديث إعداد المجموعة");
    await openGroupDetails(GROUP_DETAIL.id);
  } catch(e) {
    toast("❌ " + e.message);
  }
}

async function showGroupInvite(){
  if (!GROUP_DETAIL) return;
  const button = document.querySelector("[data-group-invite]");
  if (button) { button.disabled = true; button.textContent = "جارٍ جلب الرابط…"; }
  try {
    const result = await api("/api/fw/groups/invite", {
      id: GROUP_DETAIL.id,
      phoneNumber: GROUP_DETAIL.phoneNumber || ""
    });
    GROUP_DETAIL.inviteLink = result.link;
    const value = document.getElementById("groupInviteValue");
    if (value) value.textContent = result.link;
    const copyButton = document.querySelector("[data-copy-group-invite]");
    if (copyButton) copyButton.disabled = false;
  } catch(e) {
    toast("❌ " + e.message);
  } finally {
    if (button) { button.disabled = false; button.textContent = "عرض رابط الدعوة"; }
  }
}

async function copyGroupDescription(){
  const text = GROUP_DETAIL?.description;
  if (!text) return toast('لا يوجد وصف لنسخه');
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const input = document.createElement('textarea'); input.value = text;
      input.style.position = 'fixed'; input.style.opacity = '0'; document.body.appendChild(input);
      input.select(); const ok = document.execCommand('copy'); input.remove();
      if (!ok) throw new Error('copy failed');
    }
    toast('✅ تم نسخ وصف المجموعة');
  } catch { toast('تعذّر النسخ من هذا المتصفح'); }
}

async function copyGroupInvite(){
  if (!GROUP_DETAIL?.inviteLink || !navigator.clipboard?.writeText) return toast("تعذّر نسخ الرابط من هذا المتصفح");
  try {
    await navigator.clipboard.writeText(GROUP_DETAIL.inviteLink);
    toast("✅ تم نسخ رابط الدعوة");
  } catch(e) {
    toast("تعذّر نسخ الرابط من هذا المتصفح");
  }
}

let GROUP_MESSAGE = null;
function openGroupMessageSheet(groupId){
  const group = ST.groups.find(item=>item.id===groupId);
  if (!group) return toast("❌ المجموعة غير موجودة في قائمتك");
  GROUP_MESSAGE = { id:group.id, name:group.name||group.id, phoneNumber:group.phoneNumber||"" };
  const sh = document.getElementById("sheet");
  sh.innerHTML =
    '<div class="grip"></div>' +
    '<h2>📨 رسالة واحدة إلى المجموعة</h2>' +
    '<div class="meta" style="margin:-8px 0 16px">' + esc(GROUP_MESSAGE.name) + '</div>' +
    '<div class="fld"><label for="groupMessageText">نص الرسالة</label>' +
    '<textarea id="groupMessageText" maxlength="3500" placeholder="اكتب رسالتك للمجموعة"></textarea>' +
    '<div class="meta">إرسال يدوي واحد فقط. لا يوجد تكرار أو بث.</div></div>' +
    '<div style="display:flex;gap:8px;margin-top:6px">' +
    '<button class="btn btn-p" id="sendGroupMessageBtn" style="flex:1" onclick="sendGroupMessage()">إرسال</button>' +
    '<button class="btn btn-s" onclick="closeSheet()">إلغاء</button></div>';
  document.getElementById("sheetBg").classList.add("open");
  sh.classList.add("open");
  document.getElementById("groupMessageText").focus();
}

async function sendGroupMessage(){
  const text = String(document.getElementById("groupMessageText")?.value||"").trim();
  if (!GROUP_MESSAGE) return toast("❌ اختر مجموعة أولاً");
  if (!text || text.length > 3500) return toast("⚠️ اكتب رسالة من 1 إلى 3500 حرف");
  if (!confirm("إرسال رسالة واحدة إلى مجموعة " + GROUP_MESSAGE.name + "؟")) return;
  const button = document.getElementById("sendGroupMessageBtn");
  button.disabled = true;
  button.textContent = "جارٍ الإرسال…";
  try {
    await api("/api/fw/groups/send", {
      id: GROUP_MESSAGE.id,
      phoneNumber: GROUP_MESSAGE.phoneNumber,
      text
    });
    toast("✅ تم إرسال رسالة واحدة إلى المجموعة");
    closeSheet();
  } catch(e) {
    toast("❌ " + e.message);
    button.disabled = false;
    button.textContent = "إرسال";
  }
}

// صور الدردشات — كسولة ومخزّنة
function lazyPics(){
  document.querySelectorAll(".avatar[data-jid]").forEach(async el=>{
    const jid = el.dataset.jid;
    if (picCache[jid] === null) return;
    if (picCache[jid]) { el.innerHTML = '<img src="'+picCache[jid]+'">'; return; }
    try {
      const r = await api("/api/fw/pic?jid=" + encodeURIComponent(jid) + "&token=" + TOKEN);
      picCache[jid] = r.url || null;
      if (r.url) el.innerHTML = '<img src="'+r.url+'" onerror="this.remove()">';
    } catch(e){ picCache[jid] = null; }
  });
}

// ─── شاشة إنشاء/تعديل قاعدة ─────────────────────────────────────
let SHEET = { srcSel:[], dstSel:[], dst:null, flags:{}, editing:null, num:null };

function openRuleSheet(ruleId){
  const r = ruleId ? ST.rules.find(x=>x.id===ruleId) : null;
  SHEET = {
    editing: r ? r.id : null,
    srcSel: r ? [...(r.sources || [])] : [],
    // [FIX-SHEET v8.88.0] 🐞 نقطة واحدة: كانت هذه لا تُهيّئ dstSel إطلاقاً
    // ⇒ كل مسار يقرأ SHEET.dstSel.length يرمي «undefined.length» فيموت
    // الزر بلا أي رسالة. القاعدات القديمة لها destination واحد فقط.
    dstSel: r ? (Array.isArray(r.destinations) && r.destinations.length
      ? [...r.destinations]
      : (r.destination ? [r.destination] : [])) : [],
    dst: r ? r.destination : null,
    num: r ? r.sourceNumber : (ST.numbers[0] || null),
    flags: {
      blockLinks: !!r?.blockLinks, blockImages: !!r?.blockImages,
      blockVideos: !!r?.blockVideos, blockAudios: !!r?.blockAudios, noForward: !!r?.noForward,
    },
    name: r?.name || "",
  };
  drawSheet();
  document.getElementById("sheetBg").classList.add("open");
  document.getElementById("sheet").classList.add("open");
}
function closeSheet(){
  document.getElementById("sheetBg").classList.remove("open");
  document.getElementById("sheet").classList.remove("open");
}

function drawSheet(){
  const sh = document.getElementById("sheet");
  const all = [...ST.channels.map(c=>({...c,_t:"ch"})), ...ST.groups.map(g=>({...g,_t:"gr"}))];
  const dstAll = [...ST.groups.map(g=>({...g,_t:"gr"})), ...ST.channels.map(c=>({...c,_t:"ch"}))];
  const f = SHEET.flags;
  sh.innerHTML =
    '<div class="grip"></div>' +
    '<h2>' + (SHEET.editing ? "✏️ تعديل القاعدة" : "➕ قاعدة تحويل جديدة") + '</h2>' +

    (ST.numbers.length > 1 ?
      '<div class="fld"><label>📱 رقم الواتساب</label><div class="pick" style="max-height:130px">' +
      ST.numbers.map(n =>
        '<div class="it '+(SHEET.num===n?"sel":"")+'" onclick="SHEET.num=&quot;'+n+'&quot;;drawSheet()"><span class="chk">✓</span>'+esc(n)+'</div>'
      ).join("") + '</div></div>'
    : "") +

    '<div class="fld"><label>📥 المصادر — اختر واحداً أو أكثر ' +
      '<span class="chip" style="margin-inline-start:6px">' + SHEET.srcSel.length + ' محدد</span></label>' +
    '<div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">' +
      '<button class="btn btn-sm" onclick="pickAll(&quot;src&quot;,true)">✓ الكل</button>' +
      '<button class="btn btn-sm" onclick="pickAll(&quot;src&quot;,false)">✕ لا شيء</button>' +
      '<button class="btn btn-sm" onclick="pickInvert(&quot;src&quot;)">⇄ عكس</button>' +
    '</div>' +
    '<input type="text" id="srcFilter" placeholder="🔍 ابحث بالاسم…" oninput="filterPick(this,&quot;srcPick&quot;)" style="margin-bottom:8px">' +
    '<div class="pick" id="srcPick">' +
    (all.length ? all.map(x =>
      '<div class="it '+(SHEET.srcSel.includes(x.id)?"sel":"")+'" data-nm="'+esc((x.name||"").toLowerCase())+'" onclick="togSrc(&quot;'+esc(x.id)+'&quot;)">' +
      '<span class="chk">✓</span>' + (x._t==="ch"?"📺 ":"👥 ") + esc(x.name) + '</div>'
    ).join("") : '<div class="it" style="color:var(--mut)">لا توجد عناصر — أضف قنوات أو حدّث المجموعات أولاً</div>') +
    '</div></div>' +

    '<div class="fld"><label>📤 الوجهات — اختر واحدة أو أكثر <span class="chip" style="margin-inline-start:6px">' + SHEET.dstSel.length + ' محدد</span></label>' +
    '<div style="display:flex;gap:6px;margin-bottom:8px">' +
      '<button type="button" class="btn btn-sm" onclick="pickAll(&quot;dst&quot;,true)">✓ الكل</button>' +
      '<button type="button" class="btn btn-sm" onclick="pickAll(&quot;dst&quot;,false)">✕ لا شيء</button>' +
      '<button type="button" class="btn btn-sm" onclick="pickInvert(&quot;dst&quot;)">⇄ عكس</button>' +
    '</div>' +
    '<input type="text" placeholder="🔍 فلترة سريعة…" oninput="filterPick(this,&quot;dstPick&quot;)" style="margin-bottom:8px">' +
    '<div class="pick" id="dstPick">' +
    (dstAll.length ? dstAll.map(x =>
      '<div class="it '+(SHEET.dstSel.includes(x.id)?"sel":"")+'" data-nm="'+esc((x.name||"").toLowerCase())+'" onclick="togDst(&quot;'+esc(x.id)+'&quot;)">' +
      '<span class="chk">✓</span>' + (x._t==="ch"?"📺 ":"👥 ") + esc(x.name) + '</div>'
    ).join("") : '<div class="it" style="color:var(--mut)">لا توجد عناصر</div>') +
    '</div>' +
    '<div style="margin-top:8px"><input type="text" id="dstPhone" placeholder="👤 أضف رقماً مباشرة: 9665XXXXXXXX (Enter)" onkeydown="if(event.key===&quot;Enter&quot;){event.preventDefault();addDstPhone(this.value);}"></div>' +
    (SHEET.dstSel.filter(x=>x.endsWith("@s.whatsapp.net")).length
      ? '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' + SHEET.dstSel.filter(x=>x.endsWith("@s.whatsapp.net")).map(x=>
          '<span class="chip">👤 '+esc(x.split("@")[0])+' <b onclick="rmDst(&quot;'+esc(x)+'&quot;)" style="cursor:pointer">✕</b></span>').join("") + '</div>'
      : '') +
    '</div>' +

    '<div class="fld"><label>⚙️ خيارات التحويل</label><div class="flags">' +
    flagBtn("blockLinks","🚫 منع الرسائل التي تحتوي روابط") + flagBtn("noForward","↩️ بدون علامة توجيه") +
    flagBtn("blockImages","🚫 حذف الصور") + flagBtn("blockVideos","🚫 حذف الفيديو") +
    flagBtn("blockAudios","🚫 حذف الصوت") +
    '</div></div>' +

    '<div class="fld"><label>🏷️ اسم القاعدة (اختياري)</label>' +
    '<input type="text" id="ruleName" placeholder="يُولَّد تلقائياً إن تُرك فارغاً" value="'+esc(SHEET.name||"")+'"></div>' +

    '<div style="display:flex;gap:8px;margin-top:6px">' +
    '<button class="btn btn-p" style="flex:1" onclick="saveRule()">💾 ' + (SHEET.editing?"حفظ التعديلات":"إنشاء القاعدة") + '</button>' +
    (SHEET.editing ? '<button class="btn btn-d" onclick="delRule()">🗑 حذف</button>' : "") +
    '</div>';
}
function flagBtn(k, label){
  return '<div class="flag '+(SHEET.flags[k]?"on":"")+'" onclick="SHEET.flags.'+k+'=!SHEET.flags.'+k+';drawSheet()">' +
    '<span>'+(SHEET.flags[k]?"✅":"⬜")+'</span> '+label+'</div>';
}
// [FORWARD-V2 v8.81.0] اختيار جماعي للمصادر
function pickAll(kind, on){
  const all = [...ST.channels.map(c=>c.id), ...ST.groups.map(g=>g.id)];
  // [MULTI-DEST v8.85.0] اختيار جماعي للمصادر والوجهات
  if (kind === "src") { SHEET.srcSel = on ? [...all] : []; drawSheet(); }
  else if (kind === "dst") {
    // نُبقي الأرقام الشخصية المضافة يدوياً — «لا شيء» يمسح المعروض فقط
    const manual = SHEET.dstSel.filter(x => x.endsWith("@s.whatsapp.net"));
    SHEET.dstSel = on ? [...all] : [];
    if (!on) SHEET.dstSel = []; else SHEET.dstSel = [...new Set([...SHEET.dstSel, ...manual])];
    SHEET.dst = SHEET.dstSel[0] || null;
    drawSheet();
  }
}
function pickInvert(kind){
  const all = [...ST.channels.map(c=>c.id), ...ST.groups.map(g=>g.id)];
  if (kind === "src") {
    SHEET.srcSel = all.filter(id => !SHEET.srcSel.includes(id));
    drawSheet();
  } else if (kind === "dst") {
    SHEET.dstSel = all.filter(id => !SHEET.dstSel.includes(id));
    SHEET.dst = SHEET.dstSel[0] || null;
    drawSheet();
  }
}
// [MULTI-DEST v8.85.0] تبديل وجهة واحدة داخل قائمة متعددة
function togDst(id){
  const i = SHEET.dstSel.indexOf(id);
  if (i >= 0) SHEET.dstSel.splice(i, 1); else SHEET.dstSel.push(id);
  SHEET.dst = SHEET.dstSel[0] || null;
  drawSheet();
}
function rmDst(id){
  SHEET.dstSel = SHEET.dstSel.filter(x => x !== id);
  SHEET.dst = SHEET.dstSel[0] || null;
  drawSheet();
}
// إضافة رقم شخص يدوياً — «غير لازم تكون مالكه»
function addDstPhone(raw){
  const d = String(raw||"").replace(/\D/g,"");
  if (d.length < 7) return toast("⚠️ رقم غير صالح");
  const jid = d + "@s.whatsapp.net";
  if (!SHEET.dstSel.includes(jid)) SHEET.dstSel.push(jid);
  SHEET.dst = SHEET.dstSel[0] || null;
  drawSheet();
}

function togSrc(id){
  const i = SHEET.srcSel.indexOf(id);
  if (i>=0) SHEET.srcSel.splice(i,1); else SHEET.srcSel.push(id);
  drawSheet();
}
function dstFromPhone(v){
  const d = v.replace(/\\D/g,"");
  // [MULTI-DEST v8.85.0] الرقم يُضاف للوجهات لا يستبدلها
  if (d.length >= 7) {
    const jid = d + "@s.whatsapp.net";
    if (!SHEET.dstSel.includes(jid)) SHEET.dstSel.push(jid);
    SHEET.dst = SHEET.dstSel[0] || null;
  }
}
function filterPick(inp, pickId){
  const q = inp.value.trim().toLowerCase();
  document.querySelectorAll("#"+pickId+" .it").forEach(el=>{
    el.style.display = (!q || (el.dataset.nm||"").includes(q)) ? "" : "none";
  });
}

async function saveRule(){
  const name = document.getElementById("ruleName")?.value?.trim() || "";
  // [FORWARD-V2 v8.81.0] تحقق محلي قبل أي طلب — رسائل واضحة بلا أخطاء غامضة
  // [MULTI-DEST v8.85.0] 🎯 عدد حرّ من المصادر والوجهات — بلا شرط ملكية
  if (!SHEET.srcSel.length) return toast("⚠️ اختر مصدراً واحداً على الأقل (مجموعة أو قناة أو رقم)");
  if (!SHEET.dstSel.length) return toast("⚠️ اختر وجهة واحدة على الأقل");
  const _clash = SHEET.srcSel.filter(x => SHEET.dstSel.includes(x));
  if (_clash.length) return toast("⚠️ هذه العناصر مصدر ووجهة معاً: " + _clash[0].split("@")[0]);
  if (!SHEET.num && ST.numbers.length > 1) return toast("⚠️ اختر رقم الواتساب الناقل");
  // منع التكرار: نفس المصادر ونفس الوجهات تماماً
  const _dstKey = [...SHEET.dstSel].sort().join(",");
  const dup = ST.rules.find(r => {
    if (r.id === SHEET.editing) return false;
    const rd = (Array.isArray(r.destinations) && r.destinations.length ? r.destinations : (r.destination ? [r.destination] : []));
    if ([...rd].sort().join(",") !== _dstKey) return false;
    return Array.isArray(r.sources) && r.sources.length === SHEET.srcSel.length &&
      SHEET.srcSel.every(x => r.sources.includes(x));
  });
  if (dup) return toast("⚠️ توجد قاعدة مطابقة: " + (dup.name || ""));
  const btn = event?.target; if (btn) { btn.disabled = true; btn.textContent = "⏳ جارٍ الحفظ…"; }
  try {
    if (SHEET.editing) {
      await api("/api/fw/rule/update", { id: SHEET.editing, patch: {
        sources: SHEET.srcSel, destinations: SHEET.dstSel, destination: SHEET.dstSel[0], sourceNumber: SHEET.num,
        ...SHEET.flags, ...(name ? {name} : {}),
      }});
      toast("✅ تم حفظ التعديلات");
    } else {
      await api("/api/fw/rule/create", {
        sources: SHEET.srcSel, destinations: SHEET.dstSel, destination: SHEET.dstSel[0], sourceNumber: SHEET.num,
        ...SHEET.flags, ...(name ? {name} : {}),
      });
      toast("✅ تم إنشاء القاعدة");
    }
    closeSheet(); await load();
  } catch(e){ toast("❌ " + e.message); }
}

async function delRule(){
  if (!confirm("حذف هذه القاعدة نهائياً؟")) return;
  try { await api("/api/fw/rule/delete", { id: SHEET.editing }); toast("🗑 تم حذف القاعدة"); closeSheet(); await load(); }
  catch(e){ toast("❌ " + e.message); }
}

load();
setInterval(()=>{if(!document.hidden)load()}, 50000);
</script>
<script defer src="/nav-shell.js?v=1"></script>
<script defer src="/chats-web.js?v=nav1" onload="if (typeof TAB !== 'undefined' && TAB === 'chats') render()"></script>
<script defer src="/group-chat-web.js?v=chat-ai1"></script>
</body>
</html>`;
