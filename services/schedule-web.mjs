import {randomUUID} from 'node:crypto';
import {parseScheduleTime} from '../dist/schedule.mjs';
const ascii=v=>String(v||'').replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-0x6f0));
const digits=v=>ascii(v).replace(/\D/g,'');
const jid=v=>{const x=ascii(v).trim();if(/^[0-9]{6,20}@(s\.whatsapp\.net|g\.us)$/.test(x))return x;const d=digits(x);if(!/^\d{6,20}$/.test(d)||/[^\d+\s()-]/.test(x))throw Error('أدخل رقم المستلم بصيغة دولية أو معرّف مجموعة صالح');return d+'@'+(d.startsWith('120')&&d.length>=15?'g.us':'s.whatsapp.net')};
const timeParts=ts=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Khartoum',hour:'2-digit',minute:'2-digit',day:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ts)).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
export function createScheduleWebService({getUser,saveUser,getUserNumbers,getUserReplies,getLoopHealth,now=Date.now}={}){
 const rows=uid=>{const u=getUser(String(uid));if(!u)throw Error('المستخدم غير موجود');return Array.isArray(u.scheduledMessages)?u.scheduledMessages:[]};
 const write=(uid,list)=>saveUser(String(uid),{scheduledMessages:list});
 return {
  overview(uid){return {health:typeof getLoopHealth==='function'?getLoopHealth():null,schedules:rows(uid),replies:(getUserReplies(String(uid))||[]).map(r=>({id:String(r.id),name:String(r.name||r.trigger||r.id),type:String(r.replyType||'text')})),numbers:(getUserNumbers(String(uid))||[]).map(n=>({id:n.id,number:n.number,label:n.label||n.number}))}},
  save(uid,data={}){
   uid=String(uid);const list=rows(uid).slice(),id=String(data.id||'');const index=id?list.findIndex(x=>String(x.id)===id):-1;
   if(id&&index<0)throw Error('الموعد غير موجود');
   if(index>=0&&list[index].status==='sending')throw Error('لا يمكن تعديل موعد قيد الإرسال');
   if(index>=0&&!list[index].sourceNumberId)throw Error('حدد رقم الإرسال للمهمة القديمة من زر ربط الرقم أولاً');
   const previous=index>=0?list[index]:null;
   if(Array.isArray(previous?.recipients) && previous.recipients.length>1) throw Error('هذا الموعد له عدة مستلمين؛ عدّله من قسم الجدولة في البوت حتى لا تضيع بقية المستلمين');
   const source=digits(data.sourceNumber),owned=(getUserNumbers(uid)||[]).filter(n=>digits(n.number)===source);
   if(!source||owned.length!==1)throw Error('اختر رقماً فريداً يخص حسابك');
   const sourceNumberId=owned[0].id;
   if(typeof sourceNumberId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sourceNumberId))throw Error('معرّف الرقم غير متاح؛ أعد ربط الرقم أو راجع إعداده');
   if(data.sourceNumberId!=null&&String(data.sourceNumberId)!==sourceNumberId)throw Error('معرّف الرقم لا يطابق رقم الإرسال');
   if(owned[0].userId!=null&&String(owned[0].userId)!==uid)throw Error('اختر رقماً يخص حسابك');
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
   const label=String(data.label||'').trim();if(label.length>100)throw Error('اسم الموعد أطول من 100 حرف');
   const limit=data.recurrenceLimit==null||data.recurrenceLimit===''?0:Number(ascii(data.recurrenceLimit));
   if(!Number.isInteger(limit)||limit<0||limit>100)throw Error('عدد مرات التكرار يجب أن يكون من 0 إلى 100');
   const sentCount=recurringType && previous?.recurringType ? Math.max(0,Number(previous.sentCount)||0) : 0;
   if(recurringType && limit>0 && sentCount>=limit)throw Error('الحد المحدد لا يتجاوز عدد مرات الإرسال المنفذة؛ زِد الحد أو انسخ الموعد');
   const retained={...(previous||{})};for(const key of ['recipients','deliveredRecipients','recurring','recurringType','recurrenceLimit','sentCount','localHour','localMinute','localDay','message','replyId','targetMessageId','targetParticipant','targetFromMe','label','error','lastError','_retries','failedAt','lastAttemptAt','scheduledFor','sentAt','completedAt','startedAt','restoreNotice'])delete retained[key];
   const lp=timeParts(at),item={...retained,id:id||randomUUID(),jid:target,sourceNumber:source,sourceNumberId,kind,...(label?{label}:{}),...(kind==='reply'?{replyId,...(selected.replyType==='reaction'?{targetMessageId,targetFromMe:!!data.targetFromMe,...(targetParticipant?{targetParticipant}:{})}:{})}:{message}),sendAt:at,timeZone:'Africa/Khartoum',...(recurringType?{recurringType,localHour:lp.hour,localMinute:lp.minute,localDay:lp.day,recurrenceLimit:limit,...(sentCount?{sentCount}:{})}:{}),status:data.activate===true?'pending':data.activate===false?'paused':previous?(previous.status==='pending'?'pending':'paused'):'pending',createdAt:previous?.createdAt||now()};
   if(index>=0)list[index]=item;else list.push(item);write(uid,list);return item;
  },
  bindLegacy(uid,id,numberId){
   uid=String(uid);const list=rows(uid).slice(),i=list.findIndex(x=>String(x.id)===String(id));
   if(i<0)throw Error('الموعد غير موجود');const previous=list[i];
   if(previous.sourceNumberId)throw Error('المهمة مرتبطة برقم بالفعل');
   if(!['pending','paused','failed'].includes(previous.status))throw Error('لا يمكن ربط هذا الموعد في حالته الحالية');
   const numbers=getUserNumbers(uid)||[],matches=numbers.filter(n=>n?.id===numberId);
   if(matches.length!==1||typeof numberId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(numberId))throw Error('اختر رقماً يخص حسابك');
   const n=matches[0],rawPhone=typeof n.number==='string'?n.number.trim():'',phone=digits(rawPhone);
   if(!/^\+?\d{6,20}$/.test(rawPhone)||(n.userId!=null&&String(n.userId)!==uid)||!/^\d{6,20}$/.test(phone)||numbers.filter(x=>digits(x?.number)===phone).length!==1)throw Error('تعذر التحقق من ملكية الرقم');
   const item={...previous,sourceNumberId:numberId,sourceNumber:phone,status:'paused',senderBindingReview:{reviewedAt:now(),previousSourceNumber:previous.sourceNumber??null,previousStatus:previous.status}};
   item.lastError='تم تحديد رقم الإرسال؛ راجع الموعد قبل تفعيله';list[i]=item;write(uid,list);return item;
  },
  remove(uid,id){const list=rows(uid),item=list.find(x=>String(x.id)===String(id));if(!item)throw Error('الموعد غير موجود');if(item.status==='sending')throw Error('الموعد قيد الإرسال');write(uid,list.filter(x=>String(x.id)!==String(id)));return {ok:true}},
  pause(uid,id){const list=rows(uid).slice(),i=list.findIndex(x=>String(x.id)===String(id));if(i<0)throw Error('الموعد غير موجود');if(list[i].status!=='pending')throw Error('لا يمكن إيقاف هذا الموعد');list[i]={...list[i],status:'paused'};write(uid,list);return {ok:true}},
 };
}
