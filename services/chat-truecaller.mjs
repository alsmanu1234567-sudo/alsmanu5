import {resolveKnownLidPhones} from './chat-identity.mjs';
// Phone numbers must come from a PN JID or the selected socket's verified LID map.
export async function chatTruecallerLookup({uid,jid,message,socket,client}={}){
  if(!message||message.fromMe)throw Error('تعذّر تحديد رسالة مستلمة لهذا الشخص');
  const group=/@g\.us$/i.test(String(jid||''));
  const person=String(group?(message.participant||message.senderKey||''):jid).toLowerCase().replace(/:\d+@/,'@').replace(/@c\.us$/,'@s.whatsapp.net');
  let phone=/^\d{7,15}@s\.whatsapp\.net$/.test(person)?person.split('@')[0]:'';
  if(!phone&&/^\d{1,30}@lid$/.test(person))phone=(await resolveKnownLidPhones(socket,[{jid:person}])).get(person)||'';
  if(!phone)throw Error('رقم الشخص غير متاح من واتساب؛ لا يمكن البحث بمعرّف LID');
  const service=client||await import('../dist/lib/truecaller-client.mjs');
  const session=service.resolveTruecallerSession(String(uid));
  if(!session?.state?.token||session.fallback||String(session.resolvedFrom)!==String(uid))throw Error('اربط حساب تروكولر لهذا المستخدم في قسم رسائلي');
  const result=await service.truecallerSearch(String(uid),phone,{strictSession:true});
  if(!result?.ok)throw Error(result?.message||'تعذّر البحث في تروكولر');
  return {found:Boolean(result.found&&result.name),name:result.found?String(result.name||'').slice(0,120):null};
}
