// Render the sender variable as a real WhatsApp mention in groups only.
export async function renderReplyName({template, senderName, senderJid, isGroup, resolveMention}) {
 const source=String(template||'');
 const pattern=/\{(?:name|naem)\}|@nem\b/gi;
 if(!pattern.test(source)) return {text:source,mentions:[]};
 pattern.lastIndex=0;
 if(isGroup && senderJid){
  try {
   const result=await resolveMention(senderJid);
   if(result?.token && result?.jid) return {text:source.replace(pattern,()=>result.token),mentions:[result.jid]};
  } catch {}
 }
 return {text:source.replace(pattern,()=>String(senderName||'')),mentions:[]};
}
