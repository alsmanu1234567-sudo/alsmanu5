import {spawn} from 'node:child_process';
import {ffmpegPathForCli} from '../dist/lib/audio-sticker.mjs';
let running=0;
// WhatsApp renders animated GIFs as silent looping MP4s, not image payloads.
export async function gifToWhatsappVideo(input,{ffmpegPath=ffmpegPathForCli(),timeout=25000}={}){
 if(!Buffer.isBuffer(input)||input.subarray(0,4).toString()!=='GIF8'||input.length>10*1024*1024)throw Error('ملف GIF غير صالح');
 if(running>=2)throw Error('تحويل الصور المتحركة مشغول؛ جرّب لاحقاً');running++;
 try{return await new Promise((resolve,reject)=>{let child,done=false,size=0,parts=[];const finish=(e,value)=>{if(done)return;done=true;clearTimeout(timer);if(e){child?.kill('SIGKILL');reject(e)}else resolve(value)};const timer=setTimeout(()=>finish(Error('انتهت مهلة تحويل الصورة المتحركة')),timeout);
  try{child=spawn(ffmpegPath,['-hide_banner','-loglevel','error','-threads','1','-filter_threads','1','-i','pipe:0','-t','15','-an','-vf',"scale=w='min(720,iw)':h=-2,pad=ceil(iw/2)*2:ceil(ih/2)*2",'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{stdio:['pipe','pipe','ignore']})}catch{finish(Error('تحويل GIF غير متاح على السيرفر'));return}
  child.on('error',()=>finish(Error('تحويل GIF غير متاح على السيرفر')));child.stdin.on('error',()=>{});child.stdout.on('data',chunk=>{size+=chunk.length;if(size>12*1024*1024)finish(Error('الصورة المتحركة كبيرة جداً'));else parts.push(chunk)});child.stdout.on('error',()=>finish(Error('تعذر تحويل الصورة المتحركة')));child.on('close',code=>{if(code!==0||!size)finish(Error('تعذر تحويل الصورة المتحركة'));else finish(null,Buffer.concat(parts))});child.stdin.end(input);
 })}finally{running--}
}
