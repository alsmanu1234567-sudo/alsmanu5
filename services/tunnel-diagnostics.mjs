// Private, bounded diagnostic log for the Cloudflare tunnel and its publishers.
// Never write credentials, URLs or chat content intentionally. Filtering is
// defensive and cannot guarantee detection of every possible unknown secret.
import {closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {StringDecoder} from 'node:string_decoder';

const DEFAULT_MAX_BYTES=2*1024*1024, DEFAULT_BACKUPS=2, MAX_INPUT=16384;
export const tunnelLogPath=dir=>join(dir,'tunnel.log');

export function redactTunnelLog(value){
 return String(value??'')
  .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'')
  .replace(/[\x00-\x08\x0b-\x1f\x7f]/g,' ')
  .replace(/https?:\/\/[^\s"'<>]+/gi,'[رابط محجوب]')
  .replace(/\b(Bearer|Basic)\s+[^\s,;"']+/gi,'$1 [محجوب]')
  .replace(/((?:["']?)(?:authorization|proxy-authorization|password|passwd|secret|token|api[-_]?key|access[-_]?key|credential|cookie|session|jwt)(?:["']?)\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;]+)/gi,'$1[محجوب]')
  .replace(/\b(?:eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[a-f0-9]{48,})\b/gi,'[محجوب]');
}
function ordinary(path){
 try {const stat=lstatSync(path);if(!stat.isFile()||stat.isSymbolicLink())throw Error('unsafe log path');return true;}
 catch(error){if(error.code==='ENOENT')return false;throw error;}
}
export function createTunnelDiagnostics({dir,maxBytes=DEFAULT_MAX_BYTES,backups=DEFAULT_BACKUPS,onError=()=>{}}={}){
 if(!dir||!Number.isInteger(maxBytes)||maxBytes<1024||!Number.isInteger(backups)||backups<1||backups>10)throw Error('invalid diagnostic configuration');
 const path=tunnelLogPath(dir);let warned=false;
 function rotate(){
  for(let i=backups;i>=1;i--){const dest=`${path}.${i}`;ordinary(dest);const source=i===1?path:`${path}.${i-1}`;if(ordinary(source))renameSync(source,dest);}
 }
 function write(source,message){
  let fd;
  try{
   mkdirSync(dir,{recursive:true,mode:0o700});
   const category=String(source||'tunnel').replace(/[^a-z0-9_-]/gi,'').slice(0,24)||'tunnel';
   // Do not retain an arbitrary oversize string or reveal a truncated secret.
   const safe=String(message??'').length>MAX_INPUT?'[سطر طويل حُذف للحماية]':redactTunnelLog(message).replace(/[\r\n]+/g,' ');
   let line=`${new Date().toISOString()} [${category}] ${safe}\n`;
   if(Buffer.byteLength(line)>maxBytes)line=`${new Date().toISOString()} [${category}] [سطر طويل حُذف للحماية]\n`;
   const size=Buffer.byteLength(line);
   ordinary(path);
   fd=openSync(path,constants.O_WRONLY|constants.O_APPEND|constants.O_CREAT|(constants.O_NOFOLLOW||0),0o600);
   let stat=fstatSync(fd);if(!stat.isFile())throw Error('unsafe log file');fchmodSync(fd,0o600);
   if(stat.size+size>maxBytes){closeSync(fd);fd=undefined;rotate();fd=openSync(path,constants.O_WRONLY|constants.O_APPEND|constants.O_CREAT|(constants.O_NOFOLLOW||0),0o600);stat=fstatSync(fd);if(!stat.isFile())throw Error('unsafe log file');fchmodSync(fd,0o600);}
   writeFileSync(fd,line,'utf8');warned=false;return true;
  }catch(error){if(!warned){warned=true;try{onError(error)}catch{}}return false;}
  finally{if(fd!==undefined)try{closeSync(fd)}catch{}}
 }
 // Full lines only: secrets split between chunks are redacted as one string.
 function capture(source){
  const decoder=new StringDecoder('utf8');let pending='',discard=false;
  function ingest(text){
   const parts=String(text).split('\n');
   for(let i=0;i<parts.length;i++){
    if(!discard){pending+=parts[i];if(pending.length>MAX_INPUT){pending='';discard=true;}}
    if(i<parts.length-1){if(discard)write(source,'[سطر طويل حُذف للحماية]');else if(pending.trim())write(source,pending.replace(/\r$/,''));pending='';discard=false;}
   }
  }
  return {write(chunk){ingest(typeof chunk==='string'?chunk:decoder.write(Buffer.from(chunk)))},end(){ingest(decoder.end());if(discard)write(source,'[سطر طويل حُذف للحماية]');else if(pending.trim())write(source,pending);pending='';discard=false;}};
 }
 return {path,write,capture};
}
