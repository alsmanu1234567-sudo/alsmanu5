// Volatile evidence only. A missing group is not, by itself, proof of a kick.
const scopes=new Map(),MAX_SCOPES=100,MAX_EVENTS=500,TTL=12*60*60*1000;
const canonical=x=>String(x||'').toLowerCase().replace(/:\d+(?=@)/,'').replace(/@c\.us$/,'@s.whatsapp.net');
const valid=x=>/^\d{1,30}@(s\.whatsapp\.net|lid)$/.test(x);
const ids=x=>typeof x==='string'?[x]:x&&typeof x==='object'?[x.id,x.jid,x.phoneNumber,x.pn,x.lid]:[];
const scopeKey=(uid,source)=>JSON.stringify([String(uid),String(source)]);
function scope(uid,source,create=false){const k=scopeKey(uid,source);let row=scopes.get(k);if(!row&&create){row={epoch:0,events:new Map()};scopes.set(k,row);while(scopes.size>MAX_SCOPES)scopes.delete(scopes.keys().next().value)}return row}
export function noteGroupMembership({uid,sourceNumberId,socket,event}={}){
 if(!uid||!sourceNumberId||!socket||!['add','remove'].includes(event?.action)||!/^[A-Za-z0-9._-]{1,100}@g\.us$/i.test(String(event.id||'')))return false;
 const self=[socket.user?.id,socket.user?.lid,socket.user?.pn,socket.user?.phoneNumber].flatMap(ids).map(canonical).filter(valid);
 const participants=(Array.isArray(event.participants)?event.participants:[]).flatMap(ids).map(canonical).filter(valid);
 if(!self.length||!participants.some(x=>self.includes(x)))return false;
 const group=String(event.id),row=scope(uid,sourceNumberId,true);row.epoch++;
 if(event.action==='add'){row.events.delete(group);return true}
 const actors=[event.authorPn,event.author].flatMap(ids).map(canonical).filter(valid);
 let reason='unknown';
 if(actors.some(x=>self.includes(x)))reason='left';
 else if(actors.some(actor=>self.some(me=>actor.split('@')[1]===me.split('@')[1])))reason='kicked';
 row.events.delete(group);row.events.set(group,{reason,at:Date.now()});while(row.events.size>MAX_EVENTS)row.events.delete(row.events.keys().next().value);return true;
}
export function groupMembershipEpoch(uid,source){return scope(uid,source)?.epoch||0}
export function groupMembershipChanges(uid,source){const row=scope(uid,source),out={};if(!row)return out;for(const [jid,event] of row.events){if(Date.now()-event.at>TTL)row.events.delete(jid);else out[jid]={...event}}return out}
export function resetGroupMembershipForTest(){scopes.clear()}
// A fresh participating-groups snapshot can correct old removal events if an
// add event was missed. Keep very recent removals briefly to avoid stale snapshots.
export function reconcileGroupMembership(uid,source,groups,{now=Date.now()}={}){
 const row=scope(uid,source);if(!row)return false;let changed=false;
 const active=new Set(Object.values(groups||{}).map(g=>String(g?.id||'')));
 for(const [jid,event] of row.events)if(active.has(jid)&&now-event.at>=30000){row.events.delete(jid);changed=true}
 if(changed)row.epoch++;return changed;
}
