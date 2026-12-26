import {convertVideoToStickerWithAudio,sendAudioSticker} from '../dist/lib/audio-sticker.mjs';
import {resolveBaileysApi} from '../dist/lib/audio-sticker-command.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
const safeRunner=(command,args,options={})=>execute(command,['-protocol_whitelist','file,pipe',...args],{...options,maxBuffer:1024*1024});

// A single conversion at a time and a strict upload bound protect small servers.
// Input bytes go to the existing converter's temporary directory; it cleans up.
export function createChatAudioSticker({baileys,convert=convertVideoToStickerWithAudio,send=sendAudioSticker}={}) {
  let busy=false;
  return async function create({buffer,sock,jid,replyToKey,ensureSocket}) {
    if(busy){const e=Error('يوجد تحويل ملصق جارٍ؛ انتظر قليلاً');e.status=429;throw e;}
    if(!Buffer.isBuffer(buffer)||buffer.length<12||buffer.length>16*1024*1024)throw Error('الفيديو فارغ أو أكبر من 16 ميجابايت');
    const mp4=buffer.toString('ascii',4,8)==='ftyp';
    const webm=buffer.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
    if(!mp4&&!webm)throw Error('اختر فيديو MP4 أو MOV أو WebM');
    const api=resolveBaileysApi(baileys);
    if(!api.proto || !api.prepare)throw Error('مكتبة إرسال الملصقات غير جاهزة');
    busy=true;
    try{
      const converted=await convert(buffer,{seconds:5,runner:safeRunner});
      if(!converted?.buffer?.length)throw Error('تعذّر تحويل الفيديو إلى ملصق');
      if(!converted.audioBuffer?.length)throw Error('الفيديو لا يحتوي على مسار صوت قابل للتشغيل');
      if(converted.buffer.length>900*1024)throw Error('الملصق الناتج كبير جداً؛ جرّب فيديو أقصر أو أبسط');
      await ensureSocket();
      const result=await send({sock,jid,stickerBuffer:converted.buffer,audioBuffer:converted.audioBuffer,prepareWAMessageMedia:api.prepare,proto:api.proto,replyToKey,converter:{audioSeconds:converted.audioSeconds,toWebp:async buffer=>({buffer,animated:true})}});
      if(!result?.ok||!result.messageId)throw Error('تعذّر إرسال الملصق');
      return {id:result.messageId,sticker:converted.buffer,audio:converted.audioBuffer};
    } finally {busy=false;}
  };
}
