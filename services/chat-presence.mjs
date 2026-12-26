// Volatile, bounded, number-scoped presence. Never infer last-seen from messages.
export function createChatPresence({now=Date.now}={}) {
 const rows=new Map(),requests=new Map();
 const key=(uid,source,jid)=>JSON.stringify([String(uid),String(source),String(jid)]);
 function note({uid,sourceNumberId,jid,participant,status,lastSeen}={}){
  uid=String(uid||'');sourceNumberId=String(sourceNumberId||'');jid=String(jid||'').toLowerCase();participant=String(participant||'').toLowerCase();
  if(!/^\d{1,20}$/.test(uid)||!/^[A-Za-z0-9_-]{1,128}$/.test(sourceNumberId)||!/^[^@\s]+@(s\.whatsapp\.net|lid)$/.test(jid)||participant!==jid)return null;
  status=String(status||'');if(!['available','unavailable','composing','recording','paused'].includes(status))return null;
  const numeric=Number(lastSeen),time=Number.isFinite(numeric)&&numeric>0 ? (numeric<1e12?numeric*1000:numeric):null;
  const valid=time && time<=now()+30000?time:null;
  const row={status,lastSeen:valid,at:now()};const k=key(uid,sourceNumberId,jid);rows.delete(k);rows.set(k,row);
  while(rows.size>2000)rows.delete(rows.keys().next().value);
  return {...row};
 }
 function get(uid,source,jid){const row=rows.get(key(uid,source,jid));if(!row)return null;return {...row,status:now()-row.at>60000?'unknown':row.status};}
 function maySubscribe(uid,source,jid){const k=key(uid,source,jid),t=now();if(t-(requests.get(k)||0)<30000)return false;requests.delete(k);requests.set(k,t);while(requests.size>2000)requests.delete(requests.keys().next().value);return true;}
 return {note,get,maySubscribe};
}
