// Enrich group identity aliases only from WhatsApp's own explicit PN/LID pairs.
// LIDs are opaque: they are never converted to phone numbers by arithmetic.
const lastQueries=new WeakMap();
const clean=x=>String(x||'').trim().toLowerCase().replace(/:\d+(?=@)/,'').replace(/@c\.us$/,'@s.whatsapp.net');
const isPN=x=>/^\d{7,15}@s\.whatsapp\.net$/.test(clean(x));
const isLid=x=>/^\d{1,30}@lid$/.test(clean(x));
function pairsFor(rows){
 const map=new Map();
 for(const row of rows){for(const raw of [row.id,...(row.aliases||[])]){const id=clean(raw);if((isPN(id)||isLid(id))&&!map.has(id))map.set(id,row)}}
 return map;
}
async function withTimeout(task,ms){let timer;try{return await Promise.race([Promise.resolve().then(task),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms);timer.unref?.()})])}catch{return null}finally{clearTimeout(timer)}}
/** Bounded read: LID→PN uses known mappings; PN→LID may query WhatsApp.
 * Applies only pairs for requested members and never changes their primary id. */
export async function enrichMemberIdentities(sock,groupJid,members,{timeoutMs=2200,maxPN=100,cooldownMs=10*60*1000,now=Date.now()}={}){
 if(!sock||!Array.isArray(members)||!members.length)return members;
 const mapping=sock.signalRepository?.lidMapping;if(!mapping)return members;
 const index=pairsFor(members),lids=[...index.keys()].filter(isLid),pns=[...index.keys()].filter(isPN);
 const apply=(list,allowed)=>{if(!Array.isArray(list))return;for(const pair of list){const lid=clean(pair?.lid),pn=clean(pair?.pn);if(!isLid(lid)||!isPN(pn)||(!allowed.has(lid)&&!allowed.has(pn)))continue;const byLid=index.get(lid),byPN=index.get(pn);if(byLid&&byPN&&byLid!==byPN)continue;const row=byLid||byPN;if(!row)continue;row.aliases=[...new Set([...(row.aliases||[]),lid,pn])];if(!row.number)row.number=pn.split('@')[0];index.set(lid,row);index.set(pn,row)}};
 const localLids=lids.filter(id=>{const row=index.get(id);return !(row.aliases||[]).some(isPN)}).slice(0,1200);
 if(localLids.length){
  if(typeof mapping.getPNsForLIDs==='function'){const pairs=await withTimeout(()=>mapping.getPNsForLIDs(localLids),timeoutMs);apply(pairs,new Set(localLids));}
  else if(typeof mapping.getPNForLID==='function'){
   const pending=localLids.slice(0,100);let at=0;const pairs=await withTimeout(()=>Promise.all(Array.from({length:Math.min(4,pending.length)},async()=>{const out=[];while(at<pending.length){const lid=pending[at++];try{out.push({lid,pn:await mapping.getPNForLID(lid)})}catch{}}return out})),timeoutMs);
   if(pairs)apply(pairs.flat(),new Set(pending));
  }
 }
 let queries=lastQueries.get(sock);if(!queries){queries=new Map();lastQueries.set(sock,queries)}
 const key=String(groupJid||''),previous=queries.get(key),last=previous?.at||0;
 const candidates=pns.filter(id=>{const row=index.get(id);return !row.name && !(row.aliases||[]).some(isLid)});
 if(candidates.length&&maxPN>0&&typeof mapping.getLIDsForPNs==='function'&&(!last||now-last>=cooldownMs)){
  // Rotate bounded batches so large groups are not permanently stuck on the first 100.
  const start=(previous?.cursor||0)%candidates.length,unresolved=Array.from({length:Math.min(maxPN,candidates.length)},(_,i)=>candidates[(start+i)%candidates.length]);
  queries.set(key,{at:now,cursor:(start+unresolved.length)%candidates.length});if(queries.size>120)queries.delete(queries.keys().next().value);
  const pairs=await withTimeout(()=>mapping.getLIDsForPNs(unresolved),timeoutMs);apply(pairs,new Set(unresolved));
 }
 return members;
}
