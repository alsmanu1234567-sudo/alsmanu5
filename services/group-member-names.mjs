// Names belong to a socket. We only link PN/LID aliases supplied by WhatsApp.
const caches = new WeakMap();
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
  let best=name?{name,rank}:null;
  for(const id of ids){const entry=cache.get(id);if(entry && (!best || entry.rank>best.rank))best=entry;}
  if(!best)return;
  for(const id of ids){cache.delete(id);cache.set(id,best)}
  while(cache.size>5000)cache.delete(cache.keys().next().value);
}
export function rememberContactNames(sock, contacts) {
  for(const contact of Array.isArray(contacts) ? contacts : []) {
    // Address-book names are preferable to notification / push names.
    const saved=display(contact?.name),other=display(contact?.notify)||display(contact?.pushName)||display(contact?.verifiedName);
    remember(sock,addresses(contact),saved||other,saved?3:1);
  }
}
export function rememberGroupMessageName(sock, message) {
  if(message?.key?.fromMe || !String(message?.key?.remoteJid||'').endsWith('@g.us')) return;
  const name=display(message?.pushName),ids=[message?.key?.participant,message?.key?.participantAlt].map(canonical).filter(Boolean);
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
