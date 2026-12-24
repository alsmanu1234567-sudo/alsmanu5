// Production chat-log ingress for each socket. No global selected number and
// no unassigned/legacy write when the socket identity cannot be proven.
export function attachChatIngress({on,uid,sock,getSourceNumberId,log,interact,isExcluded}={}) {
  if(typeof on!=='function' || typeof getSourceNumberId!=='function' || !uid || !sock || !log || !interact)throw new TypeError('chat ingress dependencies required');
  const handler=({messages=[]}={})=>{
    for(const msg of messages || []) {
      try {
        const jid=msg?.key?.remoteJid,id=msg?.key?.id;
        if(!jid || !id)continue;
        const sourceNumberId=getSourceNumberId(uid,sock);
        if(!sourceNumberId)continue;
        const scope={sourceNumberId};
        if(interact.applyIncomingMessage(String(uid),jid,msg,scope))continue;
        let excluded=true;
        try {excluded=typeof isExcluded==='function' ? Boolean(isExcluded(msg)) : false;}catch{}
        if(excluded)continue;
        log.recordMessage(uid,jid,msg,{sock,sourceNumberId});
        Promise.resolve(interact.translateIncoming(String(uid),jid,msg,scope)).catch(()=>{});
      } catch { /* an invalid message must not stop other socket events */ }
    }
  };
  on('messages.upsert',handler);
  return handler;
}
