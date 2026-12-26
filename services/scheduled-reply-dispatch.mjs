// Reuse the user's real reply engine. A scheduled message is not a reply to a
// fabricated incoming message, so discard quoted options while preserving all
// other socket methods and the actual message key for reactions.
export async function dispatchScheduledReply({sock,userId,recipient,reply,item,findDispatcher,senderName=null,manualChat=false}) {
  const dispatch=findDispatcher(sock);
  if(typeof dispatch!=='function')throw Error('محرك الردود لهذا الرقم غير جاهز');
  const isReaction=reply.replyType==='reaction';
  if(isReaction&&!item.targetMessageId)throw Error('التفاعل يحتاج معرّف رسالة حقيقية');
  let sent=0;
  const wrapped=new Proxy(sock,{get(target,key){
    const value=Reflect.get(target,key,target);
    if((key==='sendMessage'||key==='relayMessage')&&typeof value==='function')return async (...args)=>{
      if(key==='sendMessage' && args[2]?.quoted) { args[2]={...args[2]}; delete args[2].quoted; }
      const result=await value.apply(target,args);sent++;return result;
    };
    return typeof value==='function'?value.bind(target):value;
  }});
  const key={remoteJid:recipient,fromMe:isReaction && !!item.targetFromMe,id:isReaction?item.targetMessageId:'SCHEDULE_'+Date.now()};
  if(isReaction&&item.targetParticipant)key.participant=item.targetParticipant;
  const message={key,message:{conversation:String(reply.trigger||'')},messageTimestamp:Math.floor(Date.now()/1000),pushName:'جدولة'};
  await dispatch(wrapped,String(userId),message,{reply,scheduled:true,...(senderName?{senderName:String(senderName)}:{}),...(manualChat?{manualChat:true}:{})});
  if(!sent)throw Error('محرك الرد لم يرسل رسالة؛ راجع نوع الرد وإعداداته');
  return {sent};
}
