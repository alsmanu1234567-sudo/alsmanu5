/**
 * services/reply-media.mjs
 * ─────────────────────────
 * المسؤولية: قراءة الصور المحفوظة محلياً لردود واتساب (صورة مع أي رد / صورة بطاقة من المعرض)
 *            مع منع الخروج عن مجلد المستخدم.
 * تعتمد على: لا شيء (fs فقط)
 * Exports: REPLY_MEDIA_ROOT, userMediaDir, normalizeImageRef, readImageRef, imageMime, isLocalRef
 */
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import {lstatSync,mkdirSync} from 'node:fs';

/** جذر مجلد وسائط الردود — يُحسب عند الطلب حتى لا يتأثر بتغيّر مجلد العمل. */
export function replyMediaRoot() {
  return path.resolve('data/auto-reply-media');
}
/** متوافق مع الاستخدامات القديمة. */
export const REPLY_MEDIA_ROOT = 'data/auto-reply-media';
export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
};

export function safeUserKey(uid) {
  return String(uid ?? '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function userMediaDir(uid, sourceNumberId = null) {
  const root=path.resolve(replyMediaRoot(), safeUserKey(uid));
  if(sourceNumberId == null)return root;
  if(typeof sourceNumberId!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sourceNumberId))throw Error('معرّف رقم الوسائط غير صالح');
  return path.join(root,'numbers',sourceNumberId);
}

// Scoped uploads use a dedicated flat directory. Reject symbolic-link
// directories instead of allowing one number's path to point at another.
export function ensureNumberMediaDir(uid,sourceNumberId,{create=false}={}) {
  const root=userMediaDir(uid,sourceNumberId);
  const data=path.resolve('data');
  for(const dir of [data,replyMediaRoot(),userMediaDir(uid),path.join(userMediaDir(uid),'numbers'),root]) {
    if(create)try{mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
    let st;try{st=lstatSync(dir);}catch(e){if(!create && e.code==='ENOENT')return null;throw e;}
    if(st.isSymbolicLink() || !st.isDirectory())throw Error('مسار وسائط الرقم غير آمن');
  }
  return root;
}

export function imageMime(filePath) {
  return MIME_BY_EXT[path.extname(String(filePath || '')).toLowerCase()] || '';
}

export function isLocalRef(ref) {
  return String(ref || '').startsWith('local:');
}

/**
 * يتحقق أن المرجع يخص المستخدم ويعيد المسار المطلق.
 * يرجع '' إذا لم يوجد مرجع. يرمي خطأً عربياً إذا كان المرجع خارج مجلد المستخدم.
 */
export function normalizeImageRef(uid, ref, sourceNumberId = null) {
  const raw = String(ref ?? '').trim();
  if (!raw) return '';
  if (!isLocalRef(raw)) throw new Error('اختر الصورة من المعرض (زر «إضافة صورة»)');
  const full = path.resolve(raw.slice(6));
  const root = userMediaDir(uid,sourceNumberId);
  if ((sourceNumberId!==null && path.dirname(full)!==root) || (full !== root && !full.startsWith(root + path.sep))) {
    throw new Error('الصورة لا تخص حسابك؛ أعد اختيارها من المعرض');
  }
  if (!imageMime(full)) throw new Error('صيغة الصورة غير مدعومة؛ استخدم JPG أو PNG أو WebP');
  return 'local:' + full;
}

/** يقرأ الصورة ويعيد {buffer, mimetype, size} أو null إذا لم يوجد مرجع. */
export async function readImageRef(uid, ref, sourceNumberId = null) {
  const normalized = normalizeImageRef(uid, ref,sourceNumberId);
  if (!normalized) return null;
  const full = normalized.slice(6);
  if(sourceNumberId!==null) {
    if(!ensureNumberMediaDir(uid,sourceNumberId))return null;
    const {open}=await import('node:fs/promises');const {constants}=await import('node:fs');let fd;
    try {
      fd=await open(full,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
      const info=await fd.stat();if(!info.isFile())throw Error('الصورة ليست ملفاً صالحاً');
      if(info.size>MAX_IMAGE_BYTES)throw Error('حجم الصورة أكبر من 40 ميغابايت');
      const buffer=await fd.readFile();return {buffer,mimetype:imageMime(full)||'image/jpeg',size:buffer.length,path:full};
    } catch(e){if(e.code==='ENOENT')return null;throw e;}finally{if(fd)await fd.close();}
  }
  const info = await stat(full).catch(() => null);
  if (!info || !info.isFile()) return null;
  if (info.size > MAX_IMAGE_BYTES) throw new Error('حجم الصورة أكبر من 40 ميغابايت');
  const buffer = await readFile(full);
  return { buffer, mimetype: imageMime(full) || 'image/jpeg', size: buffer.length, path: full };
}

/** يقرأ صورة من مسار مطلق تم التحقق منه مسبقاً (استخدام داخلي للبث). */
export async function readAbsoluteImage(fullPath) {
  const info = await stat(fullPath).catch(() => null);
  if (!info || !info.isFile()) return null;
  if (info.size > MAX_IMAGE_BYTES) throw new Error('حجم الصورة أكبر من 40 ميغابايت');
  const buffer = await readFile(fullPath);
  return { buffer, mimetype: imageMime(fullPath) || 'image/jpeg', size: buffer.length, path: fullPath };
}

// Gallery videos are streamed only from the authenticated owner's media directory.
// Keep the extension allowlist narrow so arbitrary uploaded documents are never
// served as active web content under the app's origin.
const VIDEO_MIME_BY_EXT = Object.freeze({'.mp4':'video/mp4','.m4v':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.ogv':'video/ogg'});
const AUDIO_MIME_BY_EXT = Object.freeze({'.mp3':'audio/mpeg','.ogg':'audio/ogg','.opus':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac','.wav':'audio/wav','.webm':'audio/webm'});
export async function openVideoPreview(uid, ref, sourceNumberId = null) {return openPlayablePreview(uid,ref,VIDEO_MIME_BY_EXT,sourceNumberId)}
export async function openAudioPreview(uid, ref, sourceNumberId = null) {return openPlayablePreview(uid,ref,AUDIO_MIME_BY_EXT,sourceNumberId)}
async function openPlayablePreview(uid, ref, allowed, sourceNumberId) {
  const raw=String(ref||'').trim();
  if(!raw.startsWith('local:')) throw new Error('مرجع الفيديو غير صالح');
  const full=path.resolve(raw.slice(6)),root=userMediaDir(uid,sourceNumberId);
  if(!full.startsWith(root+path.sep) || (sourceNumberId!==null && path.dirname(full)!==root)) throw new Error('الفيديو لا يخص حسابك');
  if(sourceNumberId!==null && !ensureNumberMediaDir(uid,sourceNumberId))throw Error('ملف الوسائط غير موجود');
  const mimetype=allowed[path.extname(full).toLowerCase()];
  if(!mimetype) throw new Error('صيغة معاينة الفيديو غير مدعومة');
  const {realpath,open}=await import('node:fs/promises');
  const {constants}=await import('node:fs');
  const realRoot=await realpath(root), realParent=await realpath(path.dirname(full));
  if(realParent!==realRoot&&!realParent.startsWith(realRoot+path.sep))throw new Error('الفيديو لا يخص حسابك');
  const fd=await open(full,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
  try{
    const info=await fd.stat();
    if(!info.isFile()||info.size<=0||info.size>MAX_IMAGE_BYTES)throw new Error('الفيديو غير صالح أو أكبر من 40 ميغابايت');
    return {fd,size:info.size,mimetype};
  }catch(err){await fd.close();throw err}
}
export function videoPreviewRange(header,size){
  if(!header)return {start:0,end:size-1,partial:false};
  const match=/^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if(!match||(!match[1]&&!match[2]))return null;
  let start,end;
  if(!match[1]){const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return null;start=Math.max(0,size-suffix);end=size-1;}
  else {start=Number(match[1]);end=match[2]?Number(match[2]):size-1;if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end))return null;end=Math.min(end,size-1);}
  if(start>=size||start>end)return null;
  return {start,end,partial:true};
}
