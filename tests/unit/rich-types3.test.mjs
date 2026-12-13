import * as R from "../../services/reply-rich-types3.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};

// ═══ gif ═══
ta("① gif: ref صحيح", ()=>{ const c=R.validateGif({ref:'https://a.com/v.mp4'}); A(c.ref) });
ta("② gif: رفع تفريغي gifPlayback:true", ()=>{
  const k=R.gifContent({ref:'x',caption:'متحرك'}, Buffer.from('v'));
  A(k.gifPlayback===true, "gifPlayback");
  A(Buffer.isBuffer(k.video), "video");
  A(k.caption==='متحرك');
});
ta("③ gif: ref خاطئ ⇒ يرمي", ()=>T(()=>R.validateGif({ref:'xyz'})));
ta("④ gif: بلا ref ⇒ يرمي", ()=>T(()=>R.validateGif({})));

// ═══ voice_note ═══
ta("⑤ voice: ref + ptt:true", ()=>{
  const c=R.validateVoiceNote({ref:'local:a.ogg'});
  A(c.ptt===true);
  const k=R.voiceNoteContent(c, Buffer.from('a'));
  A(k.ptt===true, "ptt");
  A(k.audio, "audio");
  A(k.mimetype.includes('opus'), "mimetype="+k.mimetype);
});
ta("⑥ voice: seconds يُقيَّد", ()=>{
  A(R.validateVoiceNote({ref:'https://a/o.ogg',seconds:99999}).seconds===3600);
  A(R.validateVoiceNote({ref:'https://a/o.ogg',seconds:-5}).seconds===0);
});
ta("⑦ voice: لا نحسب waveform يدوياً", ()=>{
  const k=R.voiceNoteContent({ref:'https://a/a.ogg',seconds:0}, Buffer.from('a'));
  A(k.waveform===undefined, "يجب ألا نمرّر waveform (Baileys يحسبه)");
});

// ═══ view_once ═══
ta("⑧ viewOnce: صورة", ()=>{
  const c=R.validateViewOnce({kind:'image',ref:'local:x.jpg'});
  const k=R.viewOnceContent(c, Buffer.from('i'));
  A(k.viewOnce===true, "viewOnce");
  A(k.image, "image");
});
ta("⑨ viewOnce: فيديو", ()=>{
  const c=R.validateViewOnce({kind:'video',ref:'local:x.mp4'});
  const k=R.viewOnceContent(c, Buffer.from('v'));
  A(k.viewOnce===true); A(k.video, "video"); A(k.image===undefined, "لا صورة");
});
ta("⑩ viewOnce: نوع مجهول ⇒ صورة افتراضية", ()=>{
  A(R.validateViewOnce({kind:'audio',ref:'https://a/i.jpg'}).kind==='image');
});
ta("⑪ viewOnce: بلا مرجع ⇒ يرمي", ()=>T(()=>R.validateViewOnce({kind:'image'})));

// ═══ audio_once ═══
ta("⑫ صوتية مرة واحدة: ptt+viewOnce", ()=>{
  const c=R.validateAudioOnce({ref:'local:a.ogg'});
  const k=R.audioOnceContent(c, Buffer.from('a'));
  A(k.ptt===true, "ptt");
  A(k.viewOnce===true, "viewOnce");
  A(k.audio, "audio");
});

// ═══ video_msg ═══
ta("⑬ فيديو: caption + seconds", ()=>{
  const c=R.validateVideoMsg({ref:'local:v.mp4',caption:'فيديو',seconds:30});
  const k=R.videoMsgContent(c, Buffer.from('v'));
  A(k.video, "video"); A(k.caption==='فيديو'); A(k.seconds===30);
  A(k.mimetype==='video/mp4');
});
ta("⑭ فيديو: caption >1024 ⇒ يرمي", ()=>T(()=>R.validateVideoMsg({ref:'x',caption:'a'.repeat(1025)})));

// ═══ الواجهة ═══
ta("⑮ RICH_TYPES_3 = 5", ()=>{ A(R.RICH_TYPES_3.length===5) });
ta("⑯ كل builders موجودة", ()=>{
  for(const t of R.RICH_TYPES_3){const b=R.richType3Builder(t);A(b&&b.validate&&b.content&&b.fallback,t)}
});
ta("⑰ كلها needsMedia", ()=>{
  for(const t of R.RICH_TYPES_3){A(R.richType3Builder(t).needsMedia===true,t)}
});
ta("⑱ describeRich3", ()=>{
  const d=R.describeRich3('gif',{ref:'https://a/b.mp4'});
  A(d.ok); A(d.summary==='GIF متحرك');
});
ta("⑲ نوع مجهول يرمي", ()=>T(()=>R.describeRich3('xx',{})));
ta("⑳ كل content يحمل مفتاحاً صالحاً", ()=>{
  const cases=[
    ['gif',{ref:'https://a/v.mp4'},'video'],
    ['voice_note',{ref:'https://a/a.ogg'},'audio'],
    ['view_once',{kind:'image',ref:'https://a/i.jpg'},'image'],
    ['audio_once',{ref:'https://a/a.ogg'},'audio'],
    ['video_msg',{ref:'https://a/v.mp4'},'video'],
  ];
  for(const [t,raw,key] of cases){
    const b=R.richType3Builder(t);
    const k=b.content(b.validate(raw), Buffer.from('m'));
    A(k[key], `${t} يجب أن يحمل ${key}`);
  }
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
