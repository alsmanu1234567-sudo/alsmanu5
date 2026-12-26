import {sendAudioSticker} from '../dist/lib/audio-sticker.mjs';
import {resolveBaileysApi} from '../dist/lib/audio-sticker-command.mjs';
const bound=(n,min,max,fallback)=>{n=Number(n);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback};
// This route accepts preconverted WebP and Opus only; no video conversion on server.
export function createChatAudioSticker({baileys,send=sendAudioSticker}={}) {
 let busy=false;
 return async function create({buffer,audioBuffer=null,duration=5,prepared=false,animated=false,sock,jid,replyToKey,ensureSocket}) {
  if(busy){const e=Error('يوجد ملصق قيد الإرسال؛ انتظر قليلاً');e.status=429;throw e;}
  if(!prepared)throw Error('حدّث الصفحة لاستخدام تحويل الملصقات على جهازك');
  if(!Buffer.isBuffer(buffer)||buffer.length<12||buffer.length>900*1024||buffer.toString('ascii',0,4)!=='RIFF'||buffer.toString('ascii',8,12)!=='WEBP'||buffer.readUInt32LE(4)!==buffer.length-8)throw Error('ملصق WebP غير صالح أو أكبر من المسموح');
  if(!Buffer.isBuffer(audioBuffer)||audioBuffer.length>512*1024||audioBuffer.toString('ascii',0,4)!=='OggS'||audioBuffer.indexOf(Buffer.from('OpusHead'))<0)throw Error('صوت Opus غير صالح أو أكبر من المسموح');
  const api=resolveBaileysApi(baileys);if(!api.proto||!api.prepare)throw Error('مكتبة إرسال الملصقات غير جاهزة');
  busy=true;try{
   await ensureSocket();
   const result=await send({sock,jid,stickerBuffer:buffer,audioBuffer,prepareWAMessageMedia:api.prepare,proto:api.proto,replyToKey,converter:{audioSeconds:bound(duration,0.1,15,5),maxAudioSeconds:15,toWebp:async buffer=>({buffer,animated})}});
   if(!result?.ok||!result.messageId)throw Error('تعذّر إرسال الملصق');
   return {id:result.messageId,sticker:buffer,audio:audioBuffer,animated};
  }finally{busy=false;}
 };
}
