// Persist the persons menu's in-memory contact map, separately from chat names.
import {mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, existsSync} from 'node:fs';
import {dirname} from 'node:path';

export function createPersonContactsStore({file, contacts, delayMs=500, log=()=>{}}) {
  let timer=null, dirty=false, blocked=false, sequence=0;
  function load(){
    if(!existsSync(file))return 0;
    let obj;
    try {obj=JSON.parse(readFileSync(file,'utf8'));if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.entries(obj).some(([uid,list])=>!uid||['__proto__','constructor','prototype'].includes(uid)||!Array.isArray(list)||list.some(x=>!x||typeof x!=='object'||typeof x.jid!=='string')))throw Error('invalid contact data');}
    catch(error){blocked=true;log('تعذر قراءة ملف جهات الأشخاص؛ أُوقف حفظه لحماية البيانات');return 0;}
    let count=0;
    for(const [uid,list] of Object.entries(obj)){
      if(!uid||['__proto__','constructor','prototype'].includes(uid)||!Array.isArray(list))continue;
      const clean=list.filter(x=>x&&typeof x==='object'&&typeof x.jid==='string');
      contacts.set(String(uid),clean);count+=clean.length;
    }
    return count;
  }
  function flush(){
    if(timer){clearTimeout(timer);timer=null;}
    if(!dirty||blocked)return false;
    const obj=Object.create(null);for(const [uid,list] of contacts)if(Array.isArray(list))obj[String(uid)]=list;
    const temp=`${file}.${process.pid}.${++sequence}.tmp`;let made=false;
    try{mkdirSync(dirname(file),{recursive:true,mode:0o700});writeFileSync(temp,JSON.stringify(obj),{encoding:'utf8',mode:0o600,flag:'wx'});made=true;renameSync(temp,file);dirty=false;return true;}
    catch(error){if(made)try{unlinkSync(temp)}catch{};log('تعذر حفظ جهات الأشخاص؛ راجع صلاحيات ومساحة التخزين');return false;}
  }
  function markDirty(){if(blocked)return;dirty=true;if(!timer){timer=setTimeout(flush,delayMs);timer.unref?.();}}
  return {load,flush,markDirty,isBlocked:()=>blocked};
}
