import fs from 'node:fs';
import path from 'node:path';

// A directory prefix tied to the authenticated Telegram UID is the only
// ownership evidence accepted here. Bare phone directories are not assigned.
export function ownedSessionDirectories(root, uidValue) {
  const uid=String(uidValue ?? '');
  if(!/^\d{1,20}$/.test(uid))return [];
  let base;try{base=fs.realpathSync(root);}catch{return [];}
  let entries;try{entries=fs.readdirSync(base,{withFileTypes:true});}catch{return [];}
  return entries.filter(entry=>entry.isDirectory() && (entry.name===uid || entry.name.startsWith(uid+'_')))
    .filter(entry=>{
      try {
        const target=path.join(base,entry.name);
        if(fs.lstatSync(target).isSymbolicLink())return false;
        const real=fs.realpathSync(target),relative=path.relative(base,real);
        if(!relative || relative.startsWith('..'+path.sep) || relative==='..' || path.isAbsolute(relative))return false;
        const credentials=path.join(real,'creds.json');
        return fs.lstatSync(credentials).isFile();
      } catch {return false;}
    }).map(entry=>entry.name).sort();
}

export function selectOwnedSessionDirectory(dirs, requested) {
  if(!Array.isArray(dirs) || !dirs.length)throw Error('لا توجد جلسة محفوظة لهذا الحساب');
  const key=String(requested || '');
  if(key) {
    if(!dirs.includes(key))throw Error('الجلسة المحددة لا تخص هذا الحساب أو غير متاحة');
    return key;
  }
  if(dirs.length!==1)throw Error('اختر الجلسة المطلوبة صراحةً');
  return dirs[0];
}
