import {fastBurst} from './fast-burst.mjs';

// Use the existing auto-reply sender instead of flattening its content to text.
// Observe actual send/relay calls: a swallowed error or an empty reply is not a
// successful delivery. Complex replies can emit multiple messages, so do not
// retry an uncertain/partial send automatically.
export async function repeatNamedReply({sock,jid,reply,count,sendReply,pacingMs=0}) {
  if(!sock || !jid || !reply || typeof sendReply!=='function') throw new TypeError('Invalid named reply request');
  if(reply.replyType==='reaction' && Number(count)>1) throw new Error('لا يمكن تكرار نفس التفاعل على الرسالة نفسها؛ واتساب يستبدل التفاعل السابق.');
  let firstError=null;
  const result=await fastBurst({jid,count,concurrency:1,maxAttempts:1,pacingMs,adaptive:false,
    sendOne:async()=>{
      let delivered=0;
      const tracked=new Proxy(sock,{
        get(target,key){
          const value=Reflect.get(target,key,target);
          if((key==='sendMessage'||key==='relayMessage') && typeof value==='function') {
            return async (...args)=>{const result=await value.apply(target,args);delivered++;return result;};
          }
          return typeof value==='function' ? value.bind(target) : value;
        },
      });
      try {
        await sendReply(tracked,reply);
        if(!delivered) throw new Error('لم تُرسل حمولة الرد.');
      } catch(error) {firstError ||= error;throw error;}
    },
  });
  return {...result,firstError};
}
