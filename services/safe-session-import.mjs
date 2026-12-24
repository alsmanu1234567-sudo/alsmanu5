import fs from 'node:fs';import path from 'node:path';
import {readZip} from './zip-lite.mjs';
import {verifiedSocketPhone} from './whatsapp-number-context.mjs';
import {verifyBackup} from './developer/session-vault.mjs';

// Import only into a new UID-owned directory. Existing sessions are never
// removed, overwritten or attributed to a different number by this function.
export function importNewOwnedSession({root,uid,zip,requestedPhone=''}) {
  uid=String(uid ?? '');
  if(!/^\d{1,20}$/.test(uid))throw Error('هوية الحساب غير صالحة');
  if(!Buffer.isBuffer(zip) || zip.length===0 || zip.length>24*1024*1024)throw Error('حجم ملف الجلسة غير صالح');
  const entries=readZip(zip,{maxEntries:30000,maxEntryBytes:20*1024*1024,maxTotalBytes:96*1024*1024});
  const names=new Set();
  for(const entry of entries) {
    const name=String(entry.name || '');
    if(!name || name.includes('\\') || name.includes('\0') || name.startsWith('/') ||
       name.split('/').some(x=>!x || x==='.' || x==='..') || names.has(name))throw Error('مسارات أو ملفات مكررة غير صالحة في الأرشيف');
    names.add(name);
  }
  let manifest=null;
  if(names.has('_vault-manifest.json')) {
    const verified=verifyBackup(zip);
    if(!verified.ok)throw Error('فشل التحقق من بيان نسخة الجلسة');
    manifest=verified.manifest;
  }
  const creds=entries.find(entry=>entry.name==='creds.json');
  if(!creds || entries.some(e=>e.name!=='creds.json' && e.name.endsWith('/creds.json')))throw Error('يجب أن يحتوي الأرشيف على creds.json واحد في الجذر');
  let parsed;try{parsed=JSON.parse(creds.data.toString('utf8'));}catch{throw Error('بيانات الجلسة غير صالحة');}
  const phone=verifiedSocketPhone({user:parsed?.me});
  if(!phone)throw Error('تعذر إثبات رقم الهاتف من بيانات الجلسة؛ لم تُستورد');
  if(manifest?.phone && String(manifest.phone).replace(/^\+/,'')!==phone)throw Error('رقم البيان لا يطابق بيانات الجلسة');
  if(requestedPhone) {
    const typed=String(requestedPhone).trim();
    if(!/^\+?\d{6,20}$/.test(typed) || typed.replace(/^\+/,'')!==phone)throw Error('الرقم المدخل لا يطابق رقم الجلسة');
  }
  const key=uid+'_'+phone;
  fs.mkdirSync(root,{recursive:true,mode:0o700});
  const base=fs.realpathSync(root),target=path.join(base,key);
  // Refuse symlinks and all pre-existing files or directories, even empty ones.
  try{fs.lstatSync(target);throw Error('توجد جلسة محفوظة لهذا الرقم؛ لم يُستبدل أي ملف');}catch(e){if(e.code!=='ENOENT')throw e;}
  const stage=fs.mkdtempSync(path.join(base,'.import-staging-'));
  try {
    for(const entry of entries){
      const dest=path.join(stage,...entry.name.split('/'));
      const rel=path.relative(stage,dest);
      if(!rel || rel==='..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel))throw Error('مسار غير صالح');
      fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
      fs.writeFileSync(dest,entry.data,{mode:0o600,flag:'wx'});
    }
    // Reserve the destination exclusively before renaming. If another process
    // owns it, mkdir fails without touching its files.
    try{fs.mkdirSync(target,{mode:0o700});}catch(e){if(e.code==='EEXIST')throw Error('توجد جلسة محفوظة لهذا الرقم؛ لم يُستبدل أي ملف');throw e;}
    try {fs.renameSync(stage,target);}
    catch(error) {
      // Remove only the empty directory reserved by this call. If anything was
      // written there meanwhile, rmdir fails and preserves that data.
      try {fs.rmdirSync(target);} catch {}
      throw error;
    }
    return {key,written:entries.length};
  } finally {
    // Only our own newly created staging path is removed. An existing target is never removed.
    try{fs.rmSync(stage,{recursive:true,force:true});}catch{}
  }
}
