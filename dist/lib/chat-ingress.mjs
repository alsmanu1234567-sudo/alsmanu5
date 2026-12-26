// Production chat-log ingress for each socket. No global selected number and
// no unassigned/legacy write when the socket identity cannot be proven.
export function attachChatIngress({on,uid,sock,getSourceNumberId,log,interact,isExcluded}={}) {
  if(typeof on!=='function' || typeof getSourceNumberId!=='function' || !uid || !sock || !log || !interact)throw new TypeError('chat ingress dependencies required');
  // Relay-only interactive sends do not reliably generate messages.upsert locally.
  // The sender calls this only after relay returns and a known rejection is ruled out.
  try { sock[Symbol.for('alsmanu.chat.richSent')] = (jid, built) => {
    try {
      const sourceNumberId=getSourceNumberId(uid,sock);
      const id=built?.key?.id;
      if(!sourceNumberId||!jid||!id||!built?.message)return;
      const msg={...built,key:{...built.key,remoteJid:jid,fromMe:true},messageTimestamp:Math.floor(Date.now()/1000)};
      if(typeof isExcluded==='function' && isExcluded(msg))return;
      log.recordMessage(uid,jid,msg,{sock,sourceNumberId});
    }catch{}
  }; } catch {}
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
