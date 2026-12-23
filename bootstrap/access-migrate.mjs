// Preserve legacy access keys without overwriting an existing persistent key.
import {copyFileSync,constants,existsSync,lstatSync,mkdirSync,chmodSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
export function migrateAccessFiles(baseDir,externalDir){
 const dest=join(externalDir,'bot-data');mkdirSync(dest,{recursive:true,mode:0o700});const moved=[],conflicts=[];
 for(const name of ['dev-key.txt','webapp-tokens.json','webapp-tokens.json.bak','webapp-open.json']){
  const source=join(baseDir,'data',name),target=join(dest,name);if(!existsSync(source))continue;
  const info=lstatSync(source);if(!info.isFile()||info.isSymbolicLink())throw Error(`ملف الوصول القديم ${name} ليس ملفاً آمناً`);
  if(existsSync(target)){
   const current=lstatSync(target);if(!current.isFile()||current.isSymbolicLink())throw Error(`ملف الوصول الخارجي ${name} ليس ملفاً آمناً`);
   if(readFileSync(source).equals(readFileSync(target)))continue;
   const archiveDir=join(externalDir,'preserved-originals','access');mkdirSync(archiveDir,{recursive:true,mode:0o700});
   let archive;do{archive=join(archiveDir,`${Date.now()}-${Math.random().toString(36).slice(2,10)}-${name}`)}while(existsSync(archive));
   copyFileSync(source,archive,constants.COPYFILE_EXCL);chmodSync(archive,0o600);conflicts.push(name);continue;
  }
  try{copyFileSync(source,target,constants.COPYFILE_EXCL);chmodSync(target,0o600);moved.push(name)}catch(error){if(error.code==='EEXIST')throw Error(`تغير ملف الوصول ${name} أثناء النقل؛ أعد المحاولة`);throw error}
 }
 return {moved,conflicts};
}
