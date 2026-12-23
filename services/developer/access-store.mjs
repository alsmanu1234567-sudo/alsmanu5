// Long-lived developer-console bearer token: private on disk, explicit revoke.
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomBytes,timingSafeEqual} from 'node:crypto';
export function createDeveloperAccessStore({developerId,baseDir=process.env.BOT_EXTERNAL_DEPS_DIR||process.env.BOT_BASE_DIR||process.cwd()}={}) {
 const uid=String(developerId||'').trim();if(!/^[a-zA-Z0-9_-]{1,100}$/.test(uid)||['__proto__','constructor','prototype'].includes(uid))throw Error('معرّف المطوّر غير صالح');
 const dir=join(resolve(baseDir),'bot-data'),file=join(dir,'developer-console-access.json');
 function load(){if(!existsSync(file))return Object.create(null);let obj;try{obj=JSON.parse(readFileSync(file,'utf8'))}catch{throw Error('ملف وصول المطوّر تالف أو غير قابل للقراءة')};
  if(!obj||Array.isArray(obj)||typeof obj!=='object'||Object.entries(obj).some(([key,val])=>!/^[a-zA-Z0-9_-]{1,100}$/.test(key)||['__proto__','constructor','prototype'].includes(key)||typeof val!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(val)))throw Error('ملف وصول المطوّر غير صالح');return obj;}
 function save(map){mkdirSync(dir,{recursive:true,mode:0o700});const tmp=`${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;let made=false;try{writeFileSync(tmp,JSON.stringify(map),{encoding:'utf8',mode:0o600,flag:'wx'});made=true;renameSync(tmp,file);made=false}catch(error){if(made)try{unlinkSync(tmp)}catch{};throw Error('تعذر حفظ وصول المطوّر في التخزين الدائم')}}
 function issue(){const map=load();if(map[uid])return map[uid];const token=randomBytes(32).toString('base64url');map[uid]=token;save(map);return token;}
 function valid(candidate){if(typeof candidate!=='string')return false;const stored=load()[uid];if(!stored)return false;const a=Buffer.from(candidate),b=Buffer.from(stored);return a.length===b.length&&timingSafeEqual(a,b);}
 function revoke(){const map=load();if(!map[uid])return 0;delete map[uid];save(map);return 1;}
 return {issue,valid,revoke};
}
