import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// The authenticated caller supplies a verified number resolver. Legacy
// account-wide reply data is never read, moved, or activated by this store.
export function createNumberReplyStore({root, numberResolver} = {}) {
  if(typeof root !== 'string' || !root.trim() || typeof numberResolver?.resolve !== 'function')
    throw new TypeError('reply root and verified number resolver required');
  const base=path.resolve(root);
  function scope(uid,id) {
    if(typeof uid!=='string' || !/^\d{1,20}$/.test(uid) || typeof id!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id))
      throw Error('هوية حساب أو رقم الردود غير صالحة');
    const current=numberResolver.resolve(uid,id,{requireConnected:false});
    if(!current || String(current.uid)!==uid || current.numberId!==id)throw Error('الرقم غير تابع للحساب');
    return {uid,id,dir:path.join(base,uid,id),file:path.join(base,uid,id,'replies.json')};
  }
  function dirs(s,create) {
    if(create)fs.mkdirSync(base,{recursive:true,mode:0o700});
    for(const dir of [base,path.join(base,s.uid),s.dir]) {
      if(create && dir!==base)try{fs.mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
      let st;try{st=fs.lstatSync(dir);}catch(e){if(!create && e.code==='ENOENT')return false;throw e;}
      if(st.isSymbolicLink() || !st.isDirectory())throw Error('مسار بيانات الردود غير آمن');
    }
    return true;
  }
  const empty=()=>({replies:[],settings:{}});
  function load(s) {
    if(!dirs(s,false))return empty();
    let fd,raw;
    try {
      fd=fs.openSync(s.file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0));
      if(!fs.fstatSync(fd).isFile())throw Error('ملف الردود ليس ملفاً عادياً');
      raw=fs.readFileSync(fd,'utf8');
    } catch(e) {if(e.code==='ENOENT')return empty();throw e;}
    finally{if(fd!==undefined)fs.closeSync(fd);}
    let parsed;try{parsed=JSON.parse(raw);}catch{throw Error('ملف الردود تالف؛ لم يتم استبداله');}
    if(parsed?.version!==1 || parsed.uid!==s.uid || parsed.numberId!==s.id || !Array.isArray(parsed.replies) ||
       parsed.replies.some(r=>!r || typeof r!=='object' || Array.isArray(r)) ||
       (parsed.settings!==undefined && (!parsed.settings || typeof parsed.settings!=='object' || Array.isArray(parsed.settings))))
      throw Error('ملف الردود لا يطابق نطاق الرقم');
    return {replies:parsed.replies,settings:parsed.settings||{}};
  }
  function commit(uid,id,mutate) {
    let s=scope(uid,id);const state=load(s),next=mutate(structuredClone(state));
    const serialized=JSON.stringify({version:1,uid:s.uid,numberId:s.id,replies:next.replies,settings:next.settings});
    dirs(s,true);
    const tmp=path.join(s.dir,`.replies-${randomUUID()}.tmp`);let fd;
    try {
      fd=fs.openSync(tmp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0),0o600);
      fs.writeFileSync(fd,serialized,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
      // Re-check ownership and the target; a damaged file is never replaced.
      s=scope(uid,id);load(s);fs.renameSync(tmp,s.file);
    } finally {
      if(fd!==undefined)try{fs.closeSync(fd);}catch{}
      try{fs.unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
  }
  function read(uid,id){return structuredClone(load(scope(uid,id)).replies);}
  function readSettings(uid,id){return structuredClone(load(scope(uid,id)).settings);}
  function replace(uid,id,replies) {
    if(!Array.isArray(replies) || replies.some(r=>!r || typeof r!=='object' || Array.isArray(r)))throw Error('قائمة الردود غير صالحة');
    const cloned=structuredClone(replies);commit(uid,id,state=>({...state,replies:cloned}));return cloned.length;
  }
  function replaceSettings(uid,id,settings) {
    if(!settings || typeof settings!=='object' || Array.isArray(settings))throw Error('إعدادات الردود غير صالحة');
    const cloned=structuredClone(settings);commit(uid,id,state=>({...state,settings:cloned}));return structuredClone(cloned);
  }
  return Object.freeze({read,replace,readSettings,replaceSettings});
}
