// Experimental per-group routing. Mode must come from an authenticated,
// crash-safe cutover controller; a merely prepared transition is not active.
export function createGroupGuardRouteFilters({getMode,mode}={}) {
  if(typeof getMode!=='function' || !['legacy','fresh'].includes(mode))throw TypeError('group mode resolver required');
  const allows=jid=>{
    if(typeof jid!=='string' || !jid.endsWith('@g.us'))return false;
    try{return getMode(jid)===mode;}catch{return false;}
  };
  const groupMethods=new Set(['sendMessage','relayMessage','groupMetadata','groupParticipantsUpdate','groupRequestParticipantsList','groupRequestParticipantsUpdate','groupSettingUpdate']);
  return Object.freeze({
    filterEvent(event,args) {
      const payload=args[0];
      if(event==='messages.upsert') {
        const messages=(payload?.messages || []).filter(m=>allows(m?.key?.remoteJid));
        return messages.length ? [{...payload,messages},...args.slice(1)] : null;
      }
      if(event==='group-participants.update')return allows(payload?.id)?args:null;
      if(event==='messages.update' || event==='message-receipt.update') {
        const rows=(Array.isArray(payload)?payload:[payload]).filter(r=>allows(r?.key?.remoteJid));
        return rows.length ? [rows,...args.slice(1)] : null;
      }
      return null;
    },
    allowOperation(name,args) {
      if(groupMethods.has(name))return allows(args[0]);
      // Media preparation does not address a group; sending still checks it.
      return name==='waUploadToServer';
    },
  });
}
