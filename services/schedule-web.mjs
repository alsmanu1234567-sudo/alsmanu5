import {randomUUID} from 'node:crypto';
import {parseScheduleTime} from '../dist/schedule.mjs';
const digits=v=>String(v||'').replace(/\D/g,'');
const jid=v=>{const x=String(v||'').trim();if(/^[0-9]{6,20}@(s\.whatsapp\.net|g\.us)$/.test(x))return x;const d=digits(x);if(!/^\d{6,20}$/.test(d)||/[^\d+\s()-]/.test(x))throw Error('أدخل رقم المستلم بصيغة دولية أو معرّف مجموعة صالح');return d+'@'+(d.startsWith('120')&&d.length>=15?'g.us':'s.whatsapp.net')};
const timeParts=ts=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Khartoum',hour:'2-digit',minute:'2-digit',day:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ts)).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
export function createScheduleWebService({getUser,saveUser,getUserNumbers,getUserReplies,now=Date.now}={}){
 const rows=uid=>{const u=getUser(String(uid));if(!u)throw Error('المستخدم غير موجود');return Array.isArray(u.scheduledMessages)?u.scheduledMessages:[]};
 const write=(uid,list)=>saveUser(String(uid),{scheduledMessages:list});
 return {
  overview(uid){return {schedules:rows(uid),replies:(getUserReplies(String(uid))||[]).map(r=>({id:String(r.id),name:String(r.name||r.trigger||r.id),type:String(r.replyType||'text')})),numbers:(getUserNumbers(String(uid))||[]).map(n=>({number:n.number,label:n.label||n.number}))}},
  save(uid,data={}){
   uid=String(uid);const list=rows(uid).slice(),id=String(data.id||'');const index=id?list.findIndex(x=>String(x.id)===id):-1;
   if(id&&index<0)throw Error('الموعد غير موجود');
   if(index>=0&&list[index].status==='sending')throw Error('لا يمكن تعديل موعد قيد الإرسال');
   const source=digits(data.sourceNumber);if(!source||!(getUserNumbers(uid)||[]).some(n=>digits(n.number)===source))throw Error('اختر رقماً يخص حسابك');
   const target=jid(data.jid),at=parseScheduleTime(String(data.sendAt||'').replace('T',' '),{now:now(),timeZone:'Africa/Khartoum'});if(!at)throw Error('اختر تاريخاً ووقتاً قادمين بتوقيت الخرطوم');
   const kind=data.kind==='reply'?'reply':'text',replyId=String(data.replyId||'');
   const selected=(getUserReplies(uid)||[]).find(r=>String(r.id)===replyId);
   if(kind==='reply'&&!selected)throw Error('اختر رداً محفوظاً يخص حسابك');
   const targetMessageId=String(data.targetMessageId||'').trim(), targetParticipant=String(data.targetParticipant||'').trim();
   if(kind==='reply' && selected.replyType==='reaction' && !/^[a-zA-Z0-9_-]{4,100}$/.test(targetMessageId)) throw Error('التفاعل يحتاج معرّف الرسالة الحقيقية التي سيتفاعل معها');
   if(targetParticipant && !/^[0-9]{6,20}@(s\.whatsapp\.net|lid)$/.test(targetParticipant)) throw Error('معرّف صاحب الرسالة غير صالح');
   if(kind==='reply' && selected.replyType==='reaction' && target.endsWith('@g.us') && !data.targetFromMe && !targetParticipant) throw Error('للتفاعل على رسالة قروب واردة أدخل معرّف صاحب الرسالة');
   const message=String(data.message||'').trim();if(kind==='text'&&!message)throw Error('أدخل نص الرسالة');if(message.length>10000)throw Error('نص الرسالة أطول من الحد');
   const recurringType=['daily','weekly','monthly'].includes(data.recurringType)?data.recurringType:null;
   const lp=timeParts(at),item={id:id||randomUUID(),jid:target,sourceNumber:source,kind,...(kind==='reply'?{replyId,...(selected.replyType==='reaction'?{targetMessageId,targetFromMe:!!data.targetFromMe,...(targetParticipant?{targetParticipant}:{})}:{})}:{message}),sendAt:at,timeZone:'Africa/Khartoum',...(recurringType?{recurringType,localHour:lp.hour,localMinute:lp.minute,localDay:lp.day}:{}),status:'pending',createdAt:index>=0?list[index].createdAt:now()};
   if(index>=0)list[index]=item;else list.push(item);write(uid,list);return item;
  },
  remove(uid,id){const list=rows(uid),item=list.find(x=>String(x.id)===String(id));if(!item)throw Error('الموعد غير موجود');if(item.status==='sending')throw Error('الموعد قيد الإرسال');write(uid,list.filter(x=>String(x.id)!==String(id)));return {ok:true}},
  pause(uid,id){const list=rows(uid).slice(),i=list.findIndex(x=>String(x.id)===String(id));if(i<0)throw Error('الموعد غير موجود');if(list[i].status!=='pending')throw Error('لا يمكن إيقاف هذا الموعد');list[i]={...list[i],status:'paused'};write(uid,list);return {ok:true}},
 };
}
