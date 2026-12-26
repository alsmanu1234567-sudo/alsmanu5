// Only trust the selected socket's WhatsApp-provided PN↔LID mapping.
// Never derive a phone number from the numeric part of an LID.
const lid=x=>/^[0-9]{1,30}@lid$/.test(String(x||''));
const pn=x=>{const m=String(x||'').match(/^([0-9]{7,15})(?::[0-9]+)?@s\.whatsapp\.net$/);return m?m[1]:null};
async function readKnownLidPhones(sock,rows){
 const mapping=sock?.signalRepository?.lidMapping,ids=[...new Set(rows.map(x=>x.jid).filter(lid))];const out=new Map();
 if(!mapping||!ids.length)return out;
 const remember=(id,value)=>{const n=pn(value);if(lid(id)&&n&&ids.includes(id))out.set(id,n)};
 try{
  if(typeof mapping.getPNsForLIDs==='function'){
   for(let i=0;i<ids.length;i+=100){const pairs=await mapping.getPNsForLIDs(ids.slice(i,i+100));if(Array.isArray(pairs))for(const pair of pairs)remember(pair?.lid,pair?.pn)}
  }else if(typeof mapping.getPNForLID==='function'){
   let i=0;await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{while(i<ids.length){const id=ids[i++];try{remember(id,await mapping.getPNForLID(id))}catch{}}}));
  }
 }catch{/* Missing mapping is not evidence that people are identical. */}
 return out;
}
// The UI must remain responsive even if the socket's local mapping store stalls.
export async function resolveKnownLidPhones(sock,rows){
 let timer;try{return await Promise.race([readKnownLidPhones(sock,rows),new Promise(resolve=>{timer=setTimeout(()=>resolve(new Map()),1800)})]);}finally{clearTimeout(timer)}
}
// Coalesce only placeholder/empty cards. If both aliases contain messages,
// keep them separate so no message history or interaction becomes inaccessible.
export function coalesceEmptyAliases(rows,phones){
 const grouped=new Map(),out=[];
 for(const row of rows){const number=row.isLid?phones.get(row.jid):row.number;if(!number){if(!row._hidden)out.push(row);continue;}const list=grouped.get(number)||[];list.push({...row,number});grouped.set(number,list)}
 for(const [number,list] of grouped){
  const hasHistory=row=>Number(row.count)>0||!!row.preview;const populated=list.filter(hasHistory);
  if(populated.length>1){out.push(...list.filter(x=>!x._hidden));continue;}
  const primary=populated[0]||list.find(x=>!x.isLid)||list[0];const recent=[...list].sort((a,b)=>(Number(b._contactAt)||0)-(Number(a._contactAt)||0))[0];if(recent?._hidden)continue;const named=list.filter(x=>x.customName).sort((a,b)=>(Number(b._contactAt)||0)-(Number(a._contactAt)||0))[0];
  out.push({...primary,number,name:named?.customName||primary.name||'+'+number,customName:named?.customName||primary.customName,manual:list.some(x=>x.manual),isLid:primary.isLid});
 }
 return out.sort((a,b)=>(Number(b.lastTs)||0)-(Number(a.lastTs)||0));
}
