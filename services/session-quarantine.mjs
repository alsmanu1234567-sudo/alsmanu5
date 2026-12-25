// Move one authenticated owner's selected session out of the live tree.
// No other session is modified; quarantine is not permanent deletion.
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {ownedSessionDirectories,selectOwnedSessionDirectory} from './owned-session-directories.mjs';
export async function quarantineOwnedSession({root,uid,key,stop}={}) {
  if(typeof stop!=='function') throw Error('إيقاف الجلسة غير متاح');
  const owner=String(uid||''),chosen=String(key||'');
  if(!chosen || !/^\d{1,20}$/.test(owner))throw Error('اختر الجلسة المطلوبة');
  selectOwnedSessionDirectory(ownedSessionDirectories(root,owner),chosen);
  const base=fs.realpathSync(root),source=path.join(base,chosen),dir=path.join(path.dirname(base),'_deleted_sessions');
  try {fs.mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
  const stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink()||fs.realpathSync(dir)!==dir)throw Error('مجلد الحجر غير آمن');
  await stop(owner,chosen);
  selectOwnedSessionDirectory(ownedSessionDirectories(base,owner),chosen);
  const target=path.join(dir,`${chosen}-${Date.now()}-${randomBytes(6).toString('hex')}`);
  fs.renameSync(source,target);
  return {ok:true,removed:chosen,quarantined:true};
}
