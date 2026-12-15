// Developer-only per-user view and scoped controls. Dependencies are injected from the live bot.
export function createUserActivity({getAllUsers,getReplies,setReplies,getForwardStats,updateForward,isPaused,setPaused,reconnect,numberState}) {
 const userFor=id=>{id=String(id||'');const user=getAllUsers().find(u=>String(u.telegramId)===id);if(!user)throw Error('المستخدم غير موجود');return user};
 const str=(x,n=50000)=>String(x??'').slice(0,n);
 function detail(id){
  const user=userFor(id); id=String(user.telegramId);
  const rows=(getReplies(id)||[]).map(r=>({id:str(r.id,200),name:str(r.name,300),trigger:str(r.trigger,300),type:str(r.replyType,100),content:str(r.replyContent),active:!!r.isActive,scope:str(r.scope,100)}));
  const numbers=(Array.isArray(user.whatsappNumbers)?user.whatsappNumbers:[]).map(n=>({number:str(n.number,40),savedStatus:str(n.status,80),connection:numberState(id,n.number)}));
  return {id, lastSeen:user.lastSeen||null,createdAt:user.createdAt||null,paused:isPaused(id),numbers,replies:rows,forward:getForwardStats(id)};
 }
 async function action(input={}){
  const u=userFor(input.id),id=String(u.telegramId);
  if(input.action==='reply'){
   if(typeof input.enabled!=='boolean')throw Error('حالة الرد غير صالحة');
   const all=getReplies(id)||[];const index=all.findIndex(r=>String(r.id)===String(input.replyId));
   if(index<0)throw Error('الرد غير موجود لهذا المستخدم');
   const next=all.slice();next[index]={...next[index],isActive:input.enabled};setReplies(id,next);return {ok:true};
  }
  if(input.action==='forward'){
   if(typeof input.enabled!=='boolean')throw Error('حالة التحويل غير صالحة');
   const rules=getForwardStats(id).rules||[];if(!rules.some(r=>String(r.id)===String(input.ruleId)))throw Error('القاعدة غير موجودة لهذا المستخدم');
   updateForward(id,input.ruleId,{enabled:input.enabled});return {ok:true};
  }
  if(input.action==='processing'){
   if(typeof input.paused!=='boolean')throw Error('الحالة غير صالحة');setPaused(id,input.paused);return {ok:true,message:'يتوقف هذا الإعداد عند إعادة تشغيل البوت'};
  }
  if(input.action==='reconnect'){await reconnect(id);return {ok:true,message:'انتهى طلب إعادة اتصال الجلسات؛ تحقق من حالة الأرقام'};}
  throw Error('العملية غير معروفة');
 }
 return {detail,action};
}
