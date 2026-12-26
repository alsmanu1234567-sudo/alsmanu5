const norm=value=>String(value||'').toLowerCase().replace(/:\d+@/,'@').replace(/@c\.us$/,'@s.whatsapp.net');
const valid=value=>/^\d{1,30}@(lid|s\.whatsapp\.net)$/.test(value);
export async function validateGroupMentions(sock,jid,requested,text){
  if(requested==null)return [];
  if(!Array.isArray(requested)||requested.length>25)throw Error('قائمة الذكر غير صالحة');
  const ids=[...new Set(requested.map(norm))];if(ids.some(id=>!valid(id)))throw Error('معرّف عضو الذكر غير صالح');
  if(!ids.length)return [];
  if(typeof sock?.groupMetadata!=='function')throw Error('تعذّر التحقق من أعضاء المجموعة');
  const meta=await sock.groupMetadata(jid);if(!Array.isArray(meta?.participants))throw Error('تعذّر التحقق من أعضاء المجموعة');
  const members=new Set(meta.participants.flatMap(p=>[p?.id,p?.jid,p?.pn,p?.lid].map(norm)).filter(valid));
  const locals=new Set();
  for(const id of ids){const local=id.split('@')[0];if(!members.has(id))throw Error('العضو لم يعد في هذه المجموعة');if(locals.has(local))throw Error('تعارض في معرّفات الذكر');locals.add(local);if(!new RegExp('(?:^|[^0-9])@'+local+'(?![0-9])').test(text))throw Error('نص الذكر غير موجود في الرسالة');}
  return ids;
}
