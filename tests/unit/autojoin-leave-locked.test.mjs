import * as AJ from "../../services/wa-auto-join.mjs";
let pass=0, fail=0;
const t=(n,f)=>{try{const r=f();if(r&&r.then)return r.then(()=>{console.log("  ✅",n);pass++}).catch(e=>{console.log("  ❌",n,"—",e.message);fail++});console.log("  ✅",n);pass++}catch(e){console.log("  ❌",n,"—",e.message);fail++}};
const assert=(c,m)=>{if(!c)throw new Error(m||"assertion")};

// ① shouldLeaveLocked
await t("① announcement mode: يقفل ⇒ نخرج", ()=>{
  assert(AJ.shouldLeaveLocked({leaveLockedEnabled:true,leaveLockedMode:"announcement"},{announce:true,size:50}));
});
await t("② announcement mode: مفتوح ⇒ لا نخرج", ()=>{
  assert(!AJ.shouldLeaveLocked({leaveLockedEnabled:true,leaveLockedMode:"announcement"},{announce:false,size:50}));
});
await t("③ معطّلة ⇒ لا نخرج", ()=>{
  assert(!AJ.shouldLeaveLocked({leaveLockedEnabled:false},{announce:true,size:50}));
});
await t("④ مجموعة صغيرة (<3) ⇒ لا نخرج", ()=>{
  assert(!AJ.shouldLeaveLocked({leaveLockedEnabled:true,leaveLockedMode:"announcement"},{announce:true,size:2}));
});
await t("⑤ mode=locked: restrict يكفي", ()=>{
  assert(AJ.shouldLeaveLocked({leaveLockedEnabled:true,leaveLockedMode:"locked"},{restrict:true,size:50}));
});

// ② maybeLeaveLocked
await t("⑥ maybeLeaveLocked: يخرج فعلياً", async ()=>{
  const uid="t6-"+Math.random();
  AJ.saveAutoJoinSettings(uid,{leaveLockedEnabled:true,leaveLockedMode:"announcement"});
  let leftCalled=false;
  const sock={
    groupMetadata:async()=>({announce:true,size:50,subject:"مجموعة مقفلة"}),
    groupLeave:async(j)=>{leftCalled=true;assert(j==="120@g.us")}
  };
  const r=await AJ.maybeLeaveLocked({uid,sock,groupId:"120@g.us",groupName:"مجموعة مقفلة"});
  assert(r.left,"لم يخرج"); assert(leftCalled,"groupLeave لم يُستدعَ");
  assert(r.reason.includes("مقفل"),"السبب: "+r.reason);
  assert(AJ.isLeftGroup(uid,"120@g.us"),"لم يُضف للقائمة");
});
await t("⑦ isLeftGroup يعمل", async ()=>{
  const uid="t6b-"+Math.random();
  AJ.recordLeftGroup(uid,{jid:"999@g.us",name:"مقفلة",reason:"test"});
  assert(AJ.isLeftGroup(uid,"999@g.us"));
  assert(!AJ.isLeftGroup(uid,"888@g.us"));
});
await t("⑧ clearLeftGroup", async ()=>{
  const uid="t6c-"+Math.random();
  AJ.recordLeftGroup(uid,{jid:"777@g.us"});
  AJ.clearLeftGroup(uid,"777@g.us");
  assert(!AJ.isLeftGroup(uid,"777@g.us"));
});
await t("⑨ المقفل لا يُنضم ثانية", async ()=>{
  const uid="t6d-"+Math.random();
  AJ.saveAutoJoinSettings(uid,{enabled:true,dailyLimit:10,leaveLockedEnabled:true});
  AJ.recordLeftGroup(uid,{jid:"555@g.us"});
  let inspectCalled=false;
  const sock={groupMetadata:async()=>({announce:true,size:50}),groupLeave:async()=>{},groupAcceptInvite:async()=>"555@g.us"};
  // inspected يحتوي jid=555 ⇒ يجب التخطي
  const out=await AJ.autoJoinFromMessage({uid,sock,text:"https://chat.whatsapp.com/AB123456789012345678",settings:AJ.getAutoJoinSettings(uid),save:(n)=>AJ.saveAutoJoinSettings(uid,n),inspect:async()=>{inspectCalled=true;return{ok:true,metadata:{jid:"555@g.us",name:"مقفلة",members:50}}}});
  assert(out.skipped.some(s=>s.reasonCode==="leftLockedGroup"),"لم يُتخطَّ: "+JSON.stringify(out.skipped));
});
console.log(`\n${fail===0?"✅":"❌"} ${pass} ناجح · ${fail} فاشل`);
process.exit(fail?1:0);
