import * as R from "../../services/reply-rich-types2.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};

// ═══ album ═══
ta("① album: صورتان", ()=>{
  const c=R.validateAlbum({items:[{ref:'https://a.com/1.jpg'},{ref:'https://a.com/2.jpg'}],caption:'ألبوم'});
  A(c.items.length===2); A(c.imageCount===2); A(c.videoCount===0);
});
ta("② album: 1 وسيط ⇒ يرمي", ()=>T(()=>R.validateAlbum({items:[{ref:'https://a.com/1.jpg'}]})));
ta("③ album: 31 وسيطاً ⇒ يرمي", ()=>T(()=>R.validateAlbum({items:Array.from({length:31},(_,i)=>({ref:'https://a.com/'+i+'.jpg'}))})));
ta("④ album: بلا وسائط ⇒ يرمي", ()=>T(()=>R.validateAlbum({})));
ta("⑤ album: مختلط صورة+فيديو", ()=>{
  const c=R.validateAlbum({items:[{ref:'https://a.com/1.jpg',type:'image'},{ref:'https://a.com/2.mp4',type:'video'}]});
  A(c.imageCount===1); A(c.videoCount===1); A(c.items.length===2);
});
ta("⑥ album: عدّاد الجذر صحيح", ()=>{
  const c=R.validateAlbum({items:[{ref:'https://a.com/1.jpg'},{ref:'https://a.com/2.mp4',type:'video'},{ref:'https://a.com/3.jpg'}]});
  const root=R.albumRootContent(c);
  A(root.album.expectedImageCount===2, "صور="+root.album.expectedImageCount);
  A(root.album.expectedVideoCount===1, "فيديو="+root.album.expectedVideoCount);
});
ta("⑦ album: وسيط بصورة محلية", ()=>{
  const c=R.validateAlbum({items:[{ref:'local:media/a.jpg'},{ref:'local:media/b.jpg'}]});
  A(c.items[0].ref==='local:media/a.jpg');
});
ta("⑧ album: مرجع خاطئ ⇒ يرمي", ()=>T(()=>R.validateAlbum({items:[{ref:'ftp://x'},{ref:'https://a/b.jpg'}]})));

// ═══ group_invite ═══
ta("⑨ دعوة: رابط صحيح", ()=>{
  const c=R.validateGroupInvite({link:'https://chat.whatsapp.com/ABC123def456',subject:'مجموعة الدعم'});
  A(c.inviteCode==='ABC123def456', "code="+c.inviteCode);
  A(c.subject==='مجموعة الدعم');
  A(c.inviteExpiration > Math.floor(Date.now()/1000), "الانتهاء في المستقبل");
});
ta("⑩ دعوة: رابط خاطئ ⇒ يرمي", ()=>T(()=>R.validateGroupInvite({link:'https://example.com/abc',subject:'x'})));
ta("⑪ دعوة: بلا اسم ⇒ يرمي", ()=>T(()=>R.validateGroupInvite({link:'https://chat.whatsapp.com/ABC123def456'})));
ta("⑫ دعوة: صلاحية مخصصة", ()=>{
  const c=R.validateGroupInvite({link:'https://chat.whatsapp.com/ABC123def456',subject:'x',expiresInDays:30});
  A(c.expiresInDays===30);
});
ta("⑬ دعوة: صلاحية 999 تُقيَّد إلى 90", ()=>{
  const c=R.validateGroupInvite({link:'https://chat.whatsapp.com/ABC123def456',subject:'x',expiresInDays:999});
  A(c.expiresInDays===90, "="+c.expiresInDays);
});
ta("⑭ دعوة: content صحيح", ()=>{
  const c=R.validateGroupInvite({link:'https://chat.whatsapp.com/ABC123def456',subject:'س'});
  const k=R.groupInviteContent(c);
  A(k.groupInvite.inviteCode==='ABC123def456');
  A(k.groupInvite.subject==='س');
  A(typeof k.groupInvite.inviteExpiration==='number');
});

// ═══ ptv ═══
ta("⑮ ptv: فيديو", ()=>{
  const c=R.validatePtv({ref:'https://a.com/v.mp4'});
  A(c.ref==='https://a.com/v.mp4');
});
ta("⑯ ptv: بلا فيديو ⇒ يرمي", ()=>T(()=>R.validatePtv({})));
ta("⑰ ptv: content صحيح", ()=>{
  const k=R.ptvContent({ref:'x',caption:''}, Buffer.from('v'));
  A(k.ptv===true, "ptv=true");
  A(Buffer.isBuffer(k.video), "video");
});

// ═══ share_phone / request_phone ═══
ta("⑱ share_phone content", ()=>{
  const k=R.sharePhoneContent();
  A(k.sharePhoneNumber===true);
});
ta("⑲ request_phone content", ()=>{
  const k=R.requestPhoneContent();
  A(k.requestPhoneNumber===true);
});
ta("⑳ validateSharePhone يقبل", ()=>{ A(R.validateSharePhone({message:'هذا رقمي'}).message==='هذا رقمي') });
ta("㉑ validateRequestPhone يقبل", ()=>{ A(R.validateRequestPhone({}).message==='') });

// ═══ الواجهة ═══
ta("㉒ RICH_TYPES_2 = 5", ()=>{ A(R.RICH_TYPES_2.length===5) });
ta("㉓ builders كلها موجودة", ()=>{
  for(const t of R.RICH_TYPES_2){const b=R.richType2Builder(t);A(b&&b.validate&&b.content&&b.fallback,t)}
});
ta("㉔ multi + needsMedia محدَّدان", ()=>{
  A(R.richType2Builder('album').multi===true, "album.multi");
  A(R.richType2Builder('ptv').needsMedia===true, "ptv.needsMedia");
});
ta("㉕ describeRich2 يعمل", ()=>{
  const d=R.describeRich2('album',{items:[{ref:'https://a/1.jpg'},{ref:'https://a/2.jpg'}]});
  A(d.ok); A(d.summary.includes('2'),"summary="+d.summary);
});
ta("㉖ نوع مجهول يرمي", ()=>T(()=>R.describeRich2('xx',{})));

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
