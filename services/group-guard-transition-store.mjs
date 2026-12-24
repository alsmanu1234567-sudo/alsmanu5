import fs from 'node:fs';import path from 'node:path';

// Preparation records only: nothing here disables or changes the legacy guard.
// A future cutover controller must prove the new listener and persist activation
// separately before this can affect production message handling.
export function createGuardTransitionStore({root}={}) {
  if(typeof root!=='string' || !root.trim())throw new TypeError('transition storage root required');
  const base=path.resolve(root);
  const identity=(uid,numberId,groupJid)=>{
    uid=String(uid ?? '');numberId=String(numberId ?? '');groupJid=String(groupJid ?? '');
    if(!/^\d{1,20}$/.test(uid) || !/^[A-Za-z0-9_-]{1,128}$/.test(numberId) || !/^[A-Za-z0-9_.:-]{1,180}@g\.us$/.test(groupJid))throw Error('هوية نطاق الحماية غير صالحة');
    const key=Buffer.from(groupJid).toString('base64url');
    return {uid,numberId,groupJid,file:path.join(base,uid,numberId,key+'.json')};
  };
  function folders(scope,create=false) {
    if(create)fs.mkdirSync(base,{recursive:true,mode:0o700});
    for(const dir of [base,path.join(base,scope.uid),path.join(base,scope.uid,scope.numberId)]) {
      if(create && dir!==base){try{fs.mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}}
      let st;try{st=fs.lstatSync(dir);}catch(e){if(!create && e.code==='ENOENT')return false;throw e;}
      if(st.isSymbolicLink() || !st.isDirectory())throw Error('مسار سجل الانتقال غير آمن');
    }
    return true;
  }
  function read(uid,numberId,groupJid) {
    const scope=identity(uid,numberId,groupJid);let raw;
    if(!folders(scope))return null;
    let fd;
    try{fd=fs.openSync(scope.file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));raw=fs.readFileSync(fd,'utf8');}
    catch(e){if(e.code==='ENOENT')return null;throw e;}
    finally{if(fd!==undefined)fs.closeSync(fd);}
    let data;try{data=JSON.parse(raw);}catch{throw Error('سجل الانتقال تالف؛ لم تُفعّل الحماية');}
    if(data?.version!==1 || data?.status!=='prepared' || data?.uid!==scope.uid || data?.numberId!==scope.numberId || data?.groupJid!==scope.groupJid || data?.strategy!=='fresh')throw Error('سجل الانتقال غير متطابق؛ لم تُفعّل الحماية');
    return Object.freeze({version:1,status:'prepared',uid:scope.uid,numberId:scope.numberId,groupJid:scope.groupJid,strategy:'fresh',createdAt:data.createdAt});
  }
  function prepare({uid,numberId,groupJid,confirmed}={}) {
    if(confirmed!==true)throw Error('يلزم تأكيد صريح لاختيار حماية جديدة');
    const scope=identity(uid,numberId,groupJid),existing=read(scope.uid,scope.numberId,scope.groupJid);
    if(existing)return existing;
    const data={version:1,status:'prepared',uid:scope.uid,numberId:scope.numberId,groupJid:scope.groupJid,strategy:'fresh',createdAt:new Date().toISOString()};
    folders(scope,true);
    // Write a complete private staging file, then link it atomically without
    // replacing a competing record. A crash never publishes half-written JSON.
    const staging=fs.mkdtempSync(path.join(path.dirname(scope.file),'.preparing-'));
    try {
      const tmp=path.join(staging,'record');fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'});
      try{fs.linkSync(tmp,scope.file);}catch(e){if(e.code==='EEXIST')return read(scope.uid,scope.numberId,scope.groupJid);throw e;}
      return Object.freeze(data);
    } finally {try{fs.rmSync(staging,{recursive:true,force:true});}catch{}}
  }
  return Object.freeze({read,prepare});
}
