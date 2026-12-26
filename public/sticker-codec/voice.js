/* Browser-only voice processing. Audio is never sent to the engine download host. */
import {FFmpeg} from './client/index.js';
const CACHE='chat-voice-ffmpeg-core-0.12.10-v1';
const BASE='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/';
const FILES=[
  {name:'ffmpeg-core.js',sha:'67a48f11645f85439f3fde4f2119042c16b374b910206b7a7a24f342e28dcae3',type:'text/javascript',max:300000},
  {name:'ffmpeg-core.wasm',sha:'9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7',type:'application/wasm',max:40000000}
];
const EFFECTS=Object.freeze({
  natural:'anull',
  hacker:'asetrate=48000*0.82,aresample=48000,atempo=1.22,highpass=f=100,lowpass=f=3000,acrusher=level_in=1:level_out=0.8:bits=9:mix=0.3',
  scary:'asetrate=48000*0.72,aresample=48000,atempo=1.38,aecho=0.8:0.55:90|180:0.25|0.12',
  robot:'highpass=f=180,lowpass=f=3500,tremolo=f=35:d=0.7,acrusher=bits=8:mix=0.3',
  funny:'asetrate=48000*1.35,aresample=48000,atempo=0.74',
  radio:'highpass=f=450,lowpass=f=2700,acrusher=bits=8:mix=0.45'
});
const aborted=()=>new DOMException('أُلغي التحويل','AbortError');
const check=signal=>{if(signal?.aborted)throw aborted()};
async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function loadFile(cache,file,signal,onProgress){
  const url=BASE+file.name;let response=await cache.match(url);check(signal);
  if(response){
    const bytes=await response.arrayBuffer();check(signal);
    if(bytes.byteLength>0&&bytes.byteLength<=file.max&&await digest(bytes)===file.sha)return new Blob([bytes],{type:file.type});
    await cache.delete(url);
  }
  onProgress(file.name.endsWith('.wasm')?'جارٍ تنزيل محرك الصوت لأول مرة (حوالي 31 ميجابايت)…':'جارٍ تجهيز مكتبة الصوت…');
  try{response=await fetch(url,{mode:'cors',credentials:'omit',signal})}catch(error){if(signal?.aborted)throw aborted();throw Error('تعذّر تنزيل مكتبة الصوت؛ تحقق من الاتصال وحاول مجدداً')}

  if(!response.ok||response.type==='opaque')throw Error('تعذّر تنزيل مكتبة الصوت؛ تحقق من الاتصال وحاول مجدداً');
  const length=Number(response.headers.get('content-length')||0);if(length>file.max)throw Error('ملف مكتبة الصوت غير صالح');
  const bytes=await response.arrayBuffer();check(signal);
  if(!bytes.byteLength||bytes.byteLength>file.max||await digest(bytes)!==file.sha)throw Error('فشل التحقق من مكتبة الصوت؛ حاول مجدداً');
  try{await cache.put(url,new Response(bytes,{headers:{'Content-Type':file.type}}));}
  catch{throw Error('تعذّر حفظ مكتبة الصوت على الجهاز؛ تحقق من مساحة التخزين وإعدادات المتصفح')}
  check(signal);return new Blob([bytes],{type:file.type});
}
export async function convertVoice(blob,{effect='natural',format='wav',signal,onProgress=()=>{}}={}){
  if(!(blob instanceof Blob)||!blob.size||blob.size>10*1024*1024)throw Error('التسجيل فارغ أو أكبر من 10 ميجابايت');
  if(!Object.hasOwn(EFFECTS,effect)||!['wav','opus'].includes(format))throw Error('خيار الصوت غير صالح');
  if(!globalThis.Worker||!globalThis.WebAssembly||!globalThis.caches||!globalThis.crypto?.subtle)throw Error('المتصفح لا يدعم حفظ مكتبة الصوت أو تشغيلها على الجهاز');
  check(signal);onProgress('جارٍ التحقق من مكتبة الصوت المحفوظة…');
  let cache;try{cache=await caches.open(CACHE)}catch{throw Error('تعذّر فتح تخزين المكتبة؛ تحقق من مساحة الجهاز وإعدادات المتصفح')}
  try{navigator.storage?.persist?.().catch(()=>{})}catch{}
  const js=await loadFile(cache,FILES[0],signal,onProgress),wasm=await loadFile(cache,FILES[1],signal,onProgress);check(signal);
  const coreURL=URL.createObjectURL(js),wasmURL=URL.createObjectURL(wasm),ff=new FFmpeg();
  const stop=()=>ff.terminate();signal?.addEventListener('abort',stop,{once:true});
  try{
    check(signal);onProgress('جارٍ تشغيل محرك الصوت على جهازك…');await ff.load({coreURL,wasmURL});check(signal);
    await ff.writeFile('input',new Uint8Array(await blob.arrayBuffer()));check(signal);onProgress('جارٍ تحويل الصوت على جهازك…');
    const output=format==='wav'?['-c:a','pcm_s16le','-f','wav','output.wav']:['-c:a','libopus','-b:a','48k','-vbr','on','-f','ogg','output.ogg'];
    const result=await ff.exec(['-hide_banner','-loglevel','error','-i','input','-vn','-t','120','-ac','1','-ar','24000','-af',`aresample=48000,${EFFECTS[effect]}`,...output],120000);
    check(signal);if(result!==0)throw Error('تعذّرت معالجة التسجيل على جهازك؛ جرّب تسجيله مرة أخرى');
    const data=await ff.readFile(format==='wav'?'output.wav':'output.ogg');check(signal);
    if(!data?.length||data.length>13*1024*1024)throw Error('الصوت الناتج فارغ أو أكبر من الحد المسموح');
    return new Blob([data],{type:format==='opus'?'audio/ogg; codecs=opus':'audio/wav'});
  }catch(error){if(signal?.aborted)throw aborted();throw error}
  finally{signal?.removeEventListener('abort',stop);ff.terminate();URL.revokeObjectURL(coreURL);URL.revokeObjectURL(wasmURL)}
}
