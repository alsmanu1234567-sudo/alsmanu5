// Names belong to the verified owner's selected socket/number; only explicit aliases are linked.
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifiedSocketPhone} from './whatsapp-number-context.mjs';
const caches = new WeakMap(),bindings=new WeakMap(),scopes=new Map();
const root=process.env.BOT_DATA_DIR||join(process.env.BOT_BASE_DIR||dirname(dirname(fileURLToPath(import.meta.url))),'bot-data');
const maxEntries=8000;
function scopeFile(uid,id,phone){return join(root,'chat-member-names-v1',`u_${uid}_n_${id}_p_${phone}.json`)}
function loadScope(file){
 const map=new Map();try{const rows=JSON.parse(readFileSync(file,'utf8'));if(Array.isArray(rows))for(const row of rows.slice(-maxEntries)){const id=canonical(row?.id),name=display(row?.name),rank=Number(row?.rank),at=Number(row?.at)||0;if(/^\d{1,30}@(s\.whatsapp\.net|lid)$/.test(id)&&name&&rank>=1&&rank<=3)map.set(id,{name,rank,at})}}catch{}return {file,map,timer:null,dirty:false};
}
function flush(scope){
 if(!scope?.dirty)return;scope.dirty=false;try{mkdirSync(dirname(scope.file),{recursive:true,mode:0o700});const rows=[...scope.map].slice(-maxEntries).map(([id,v])=>({id,...v})),temp=scope.file+'.'+process.pid+'.tmp';writeFileSync(temp,JSON.stringify(rows),{mode:0o600});renameSync(temp,scope.file)}catch{scope.dirty=true}
}
// Call only after the caller proves that this exact live socket belongs to this uid/number.
export function bindGroupNameScope(sock,uid,id){
 const owner=String(uid||''),number=String(id||''),phone=verifiedSocketPhone(sock);
 if(!/^\d{1,20}$/.test(owner)||!/^[A-Za-z0-9_-]{1,128}$/.test(number)||!phone)return false;
 const file=scopeFile(owner,number,phone),oldBinding=bindings.get(sock);if(oldBinding?.file===file)return true;if(oldBinding)return false;
 let scope=scopes.get(file);if(!scope){scope=loadScope(file);scopes.set(file,scope)}
 const prior=caches.get(sock);if(prior)for(const [key,val] of prior){const old=scope.map.get(key);if(!old||val.rank>old.rank||(val.rank===old.rank&&(val.at||0)>(old.at||0))){scope.map.set(key,val);scope.dirty=true}}
 caches.set(sock,scope.map);bindings.set(sock,scope);persistGroupNameScope(sock);return true;
}
export function hasBoundGroupNameScope(sock){return bindings.has(sock)}
export function persistGroupNameScope(sock){const scope=bindings.get(sock);if(!scope?.dirty)return;if(!scope.timer){scope.timer=setTimeout(()=>{scope.timer=null;flush(scope)},1200);scope.timer.unref?.()}}
export function flushGroupNameScope(sock){const scope=bindings.get(sock);if(scope?.timer){clearTimeout(scope.timer);scope.timer=null}flush(scope)}
process.once('exit',()=>{for(const scope of scopes.values())flush(scope)});

function canonical(jid) {
  const s=String(jid || '').trim().toLowerCase();
  return s.includes('@') ? s.replace(/:\d+(?=@)/,'') : '';
}
function display(value) {
  const text=String(value || '').trim();
  if (!text || text === 'عضو' || text === 'عضو جديد' || text.includes('@') || /^[+\d\s().-]+$/.test(text)) return '';
  return text.slice(0,150);
}
function nameOf(obj) { return display(obj?.name) || display(obj?.notify) || display(obj?.pushName) || display(obj?.verifiedName); }
function addresses(p) {
  return (typeof p==='string'?[p]:[p?.id,p?.jid,p?.pn,p?.lid,p?.phoneNumber]).map(canonical).filter(Boolean);
}
function remember(sock, ids, name, rank=1) {
  if (!sock || typeof sock!=='object') return;
  let cache=caches.get(sock); if(!cache){cache=new Map();caches.set(sock,cache)}
  // A later identity-only update can bridge already known aliases; a received
  // push name must not replace an explicit saved contact name.
  let best=name?{name,rank,at:Date.now()}:null;
  for(const id of ids){const entry=cache.get(id);if(entry && (!best || entry.rank>best.rank))best=entry;}
  if(!best)return;
  let changed=false;for(const id of ids){const old=cache.get(id);if(!old||old.name!==best.name||old.rank!==best.rank)changed=true;cache.delete(id);cache.set(id,best)}
  if(changed&&bindings.has(sock))bindings.get(sock).dirty=true;
  while(cache.size>maxEntries)cache.delete(cache.keys().next().value);
}
export function rememberContactNames(sock, contacts) {
  for(const contact of Array.isArray(contacts) ? contacts : []) {
    // Address-book names are preferable to notification / push names.
    const saved=display(contact?.name),other=display(contact?.notify)||display(contact?.pushName)||display(contact?.verifiedName);
    remember(sock,addresses(contact),saved||other,saved?3:1);
  }
}
export function rememberGroupMessageName(sock, message) {
  if(message?.key?.fromMe)return;const key=message?.key||{},remote=canonical(key.remoteJid);
  const group=remote.endsWith('@g.us');if(!group&&!/^\d{1,30}@(s\.whatsapp\.net|lid)$/.test(remote))return;
  const name=display(message?.pushName),raw=group?[key.participant,key.participantAlt,key.participantPn]:[key.remoteJid,key.remoteJidAlt,key.senderPn];
  const ids=raw.map(canonical).filter(id=>/^\d{1,30}@(s\.whatsapp\.net|lid)$/.test(id));
  remember(sock,ids,name,1);
}
export function resolveGroupMemberName(sock, participant, metadata) {
  const ids=addresses(participant); let name=nameOf(participant);
  for(const member of metadata?.participants||[]) {
    const memberIds=addresses(member);
    if(memberIds.some(id=>ids.includes(id))) { name ||= nameOf(member); ids.push(...memberIds); }
  }
  const contacts=sock?.contacts || sock?.store?.contacts || {};
  let saved='';
  for(const id of ids) {
    const contact=contacts instanceof Map ? contacts.get(id) : contacts[id];
    saved ||= display(contact?.name);name ||= nameOf(contact);
  }
  if(saved)remember(sock,ids,saved,3);else remember(sock,ids,name,2);
  const cache=caches.get(sock);let best=null;
  for(const id of ids){const entry=cache?.get(id);if(entry && (!best||entry.rank>best.rank))best=entry;}
  return saved || best?.name || name || 'عضو';
}
