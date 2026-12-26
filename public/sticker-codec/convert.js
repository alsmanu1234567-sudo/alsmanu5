/* Runs only in the browser; input media never leaves the device for conversion. */
export async function convertSticker({file,audioFile,isImage,start=0,audioStart=0,duration=5,onProgress=()=>{},signal}){
  if(!globalThis.Worker||!globalThis.WebAssembly)throw Error('متصفحك لا يدعم تحويل الملصقات على الجهاز');
  const root=new URL('./sticker-codec/',document.baseURI);
  const {FFmpeg}=await import(new URL('client/index.js',root).href);
  const ff=new FFmpeg();let latestTime=0;const abort=()=>ff.terminate();if(signal?.aborted)throw Error('أُلغي التحويل');signal?.addEventListener('abort',abort,{once:true});
  const logger=({message})=>{const m=message.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);if(m)latestTime=Number(m[1])*3600+Number(m[2])*60+Number(m[3]);};
  ff.on('log',logger);
  try{
    onProgress('تحميل محرّك التحويل على جهازك للمرة الأولى (نحو 31 ميجابايت)…');
    const core='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/';
    await ff.load({coreURL:core+'ffmpeg-core.js',wasmURL:core+'ffmpeg-core.wasm'});
    onProgress('تحويل الملصق على جهازك…');
    await ff.writeFile('visual',new Uint8Array(await file.arrayBuffer()));
    if(audioFile)await ff.writeFile('audio',new Uint8Array(await audioFile.arrayBuffer()));
    const filter='scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';
    let sticker;
    for(const quality of [65,45,30]){
      const args=['-y',...(!isImage?['-ss',String(start)]:[]),'-i','visual',...(!isImage?['-t',String(duration)]:[]),'-vf',filter+(!isImage?',fps=12':''),'-c:v','libwebp','-lossless','0','-q:v',String(quality),'-loop','0','-an',...(isImage?['-frames:v','1']:[]),'out.webp'];
      if(await ff.exec(args)!==0)throw Error('تعذّر تحويل الصورة أو الفيديو على جهازك');
      sticker=await ff.readFile('out.webp');if(sticker.length<=900*1024)break;
    }
    if(!sticker?.length||sticker.length>900*1024)throw Error('الملصق الناتج كبير جداً؛ جرّب مقطعاً أقصر');
    onProgress('تجهيز الصوت على جهازك…');latestTime=0;
    const code=await ff.exec(['-y','-ss',String(audioFile?audioStart:start),'-i',audioFile?'audio':'visual','-t',String(duration),'-map','0:a:0','-vn','-ac','1','-ar','48000','-c:a','libopus','-b:a','64k','-f','ogg','out.ogg']);
    if(code!==0)throw Error('تعذّر قراءة الصوت؛ اختر ملف صوت آخر');
    const audio=await ff.readFile('out.ogg');if(!audio?.length)throw Error('لا يوجد صوت في الملف');
    return {sticker,audio,audioSeconds:Math.max(0.1,Math.min(duration,latestTime||duration)),animated:!isImage};
  }finally{signal?.removeEventListener('abort',abort);ff.terminate();}
}
