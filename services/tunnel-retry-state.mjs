// Persist a bounded Quick Tunnel 429 cooldown across process restarts.
// This stores only a deadline and count, never URLs or credentials.
import {closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';

export function createTunnelRetryState({dir,now=Date.now,random=Math.random,onError=()=>{}}={}){
 if(!dir)throw Error('external directory required');
 const path=join(dir,'tunnel-retry.json');let memory={until:0,failures:0};
 function load(){
  let fd;
  try{
   fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
   const stat=fstatSync(fd);if(!stat.isFile()||stat.size>2048)throw Error('unsafe cooldown state');
   const data=JSON.parse(readFileSync(fd,'utf8'));
   if(!Number.isFinite(data.until)||data.until<0||!Number.isInteger(data.failures)||data.failures<0||data.failures>100)throw Error('invalid cooldown state');
   memory={until:Math.min(data.until,now()+20*60_000),failures:data.failures};
  }catch(error){if(error.code!=='ENOENT')try{onError(error)}catch{}}
  finally{if(fd!==undefined)try{closeSync(fd)}catch{}}
  return {...memory};
 }
 function save(value){
  memory=value;let tmp,created=false;
  try{
   mkdirSync(dir,{recursive:true,mode:0o700});tmp=`${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
   writeFileSync(tmp,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600});created=true;renameSync(tmp,path);created=false;return true;
  }catch(error){try{onError(error)}catch{}return false}
  finally{if(created)try{unlinkSync(tmp)}catch{}}
 }
 load();
 return {
  remaining(){return Math.max(0,memory.until-now())},
  snapshot(){return {...memory}},
  limited(){
   const failures=Math.min(100,memory.failures+1),base=Math.min(15*60_000,120_000*2**Math.min(failures-1,3));
   const jitter=Math.floor(Math.max(0,Math.min(1,Number(random())||0))*Math.min(base*.1,30_000));
   const value={until:now()+base+jitter,failures};return {value,persisted:save(value),delay:base+jitter};
  },
  clear(){return save({until:0,failures:0})},
 };
}
