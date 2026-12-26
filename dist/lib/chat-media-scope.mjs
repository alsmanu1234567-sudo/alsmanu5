// Volatile per-owner/per-number media cache. Never reads the unassigned legacy
// vo-ram cache: identical JID/message IDs can occur in different sessions.
const entries=new Map();
const TTL=20*60*1000, MAX_ENTRY=16*1024*1024, MAX_TOTAL=64*1024*1024;
let bytes=0;
function key(uid,sourceNumberId,jid,id) {
  if(!/^\d{1,20}$/.test(String(uid)) || typeof sourceNumberId!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sourceNumberId) || !jid || !id) throw Error('نطاق الوسائط غير صالح');
  return JSON.stringify([String(uid),sourceNumberId,String(jid),String(id)]);
}
function drop(k) { const v=entries.get(k);if(v){bytes-=v.buffer.length;entries.delete(k);} }
function prune(now=Date.now()) {for(const [k,v] of entries)if(now-v.at>TTL)drop(k);}
export function putChatMedia(uid,sourceNumberId,jid,id,buffer) {
  const k=key(uid,sourceNumberId,jid,id);if(!Buffer.isBuffer(buffer)||!buffer.length||buffer.length>MAX_ENTRY)return false;
  prune();drop(k);while(bytes+buffer.length>MAX_TOTAL && entries.size)drop(entries.keys().next().value);
  const copy=Buffer.from(buffer);entries.set(k,{at:Date.now(),buffer:copy});bytes+=copy.length;return true;
}
export function getChatMedia(uid,sourceNumberId,jid,id) {
  const k=key(uid,sourceNumberId,jid,id);prune();const entry=entries.get(k);return entry?Buffer.from(entry.buffer):null;
}
export function _resetChatMediaForTest(){entries.clear();bytes=0;}

// Remove volatile cached media only for the owner's direct chats.
export function clearDirectMedia(uid){let count=0;for(const k of [...entries.keys()]){let scope;try{scope=JSON.parse(k)}catch{continue}if(scope[0]===String(uid)&&/^[A-Za-z0-9_.-]+@(s\.whatsapp\.net|lid)$/.test(scope[2])){drop(k);count++}}return count;}
