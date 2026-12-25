import { createHash } from 'node:crypto';
import { ownedSessionDirectories } from './owned-session-directories.mjs';
import { importNewOwnedSession } from './safe-session-import.mjs';

const token = key => createHash('sha256').update(key).digest('hex').slice(0, 24);
export const privateChat = (chatId, uid) => /^\d{1,20}$/.test(String(uid)) && String(chatId) === String(uid);

// Tokens are derived from directory names, not list indices: an old button can
// never silently select a different session after the directory list changes.
export async function sessionExportMenu({bot, chatId, uid, root}) {
  if (!privateChat(chatId, uid)) { await bot.sendMessage(chatId, 'افتح قسم الربط في المحادثة الخاصة مع البوت.'); return; }
  const keys = ownedSessionDirectories(root, uid);
  if (!keys.length) { await bot.sendMessage(chatId, 'لا توجد جلسة محفوظة لهذا الحساب.'); return; }
  const rows = keys.map(key => [{text: key === String(uid) ? 'الجلسة القديمة' : key.slice(String(uid).length + 1), callback_data: 'session_export_pick_' + token(key)}]);
  rows.push([{text:'↩️ قسم الربط',callback_data:'menu_connect'}]);
  await bot.sendMessage(chatId, '📦 اختر الجلسة التي تريد تصديرها. الملف يحتوي مفاتيح حساسة؛ لا تشاركه.', {reply_markup:{inline_keyboard:rows}});
}

export async function sessionExportPick({bot, chatId, uid, root, data, send}) {
  if (!privateChat(chatId, uid)) { await bot.sendMessage(chatId, 'افتح قسم الربط في المحادثة الخاصة مع البوت.'); return; }
  const t = String(data).slice('session_export_pick_'.length);
  const matches = /^[0-9a-f]{24}$/.test(t) ? ownedSessionDirectories(root, uid).filter(k => token(k) === t) : [];
  if (matches.length !== 1) { await bot.sendMessage(chatId, 'الجلسة غير متاحة أو لا تخص حسابك. افتح قائمة التصدير من جديد.'); return; }
  await send(matches[0]);
}

export async function importTelegramSession({bot, chatId, uid, root, buffer}) {
  if (!privateChat(chatId, uid)) { await bot.sendMessage(chatId, 'استيراد الجلسات متاح في المحادثة الخاصة فقط.'); return {ok:false}; }
  try {
    const result = importNewOwnedSession({root, uid, zip:buffer});
    await bot.sendMessage(chatId, `✅ تم استيراد جلسة جديدة للرقم +${result.key.slice(String(uid).length + 1)}.\nلم تُستبدل أي جلسة، ولم يبدأ الاتصال تلقائياً.`);
    return {ok:true, ...result};
  } catch (error) {
    await bot.sendMessage(chatId, '❌ تعذر استيراد الجلسة: ' + String(error?.message || error).slice(0,180));
    return {ok:false};
  }
}
