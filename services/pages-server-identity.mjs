// Stable, per-installation discovery identity. These files live outside the repo.
import {mkdirSync, openSync, closeSync, writeFileSync, readFileSync, renameSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';

const nameListeners = new Set();
export function onPagesNameChange(fn) { nameListeners.add(fn); return () => nameListeners.delete(fn); }

function createOnce(path, value) {
  let fd;
  try { fd=openSync(path,'wx',0o600); writeFileSync(fd,value+'\n'); }
  catch (error) { if(error.code!=='EEXIST') throw error; }
  finally { if(fd!==undefined) closeSync(fd); }
}
export function createPagesServerIdentity({dir}={}) {
  if(!dir) throw Error('external directory required');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const idFile=join(dir,'pages-server-id.txt'), nameFile=join(dir,'اسم-المستخدم.txt');
  const idCandidate=randomBytes(16).toString('hex');
  createOnce(idFile,idCandidate);
  const id=readFileSync(idFile,'utf8').trim();
  if(!/^[a-f0-9]{32}$/.test(id)) throw Error('معرّف السيرفر غير صالح في bol/pages-server-id.txt');
  createOnce(nameFile,'سيرفر '+id.slice(0,6));
  return {id,idFile,nameFile, setName(value){
    if(typeof value!=='string'||!value.trim()||value.trim().length>80||/[\u0000-\u001f\u007f]/.test(value))throw Error('اسم المستخدم يجب أن يكون سطراً واحداً بطول 1 إلى 80 حرفاً');
    const tmp=`${nameFile}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try { writeFileSync(tmp,value.trim()+'\n',{mode:0o600,flag:'wx'});renameSync(tmp,nameFile); }
    finally { try { unlinkSync(tmp); } catch {} }
    for (const listener of nameListeners) { try { listener(); } catch {} }
  }, name(){
    const name=readFileSync(nameFile,'utf8').trim();
    if(!name || name.length>80 || /[\u0000-\u001f\u007f]/.test(name)) throw Error('اسم المستخدم يجب أن يكون سطراً واحداً بطول 1 إلى 80 حرفاً');
    return name;
  }};
}
