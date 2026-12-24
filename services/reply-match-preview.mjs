import {matchesReplyTrigger, matchesReplyTarget, isBlockedConversation} from './auto-reply-routing.mjs';
import {matchesReplySchedule, matchesReplyLanguage} from './auto-reply-policy.mjs';

// Read-only simulation: never sends or increments counters. A regex or missing
// sender can make the first eligible rule indeterminate rather than guessing.
export function previewReplyMatch({replies=[], db={}, uid, text, kind='private', chat='', sender='', fromMe=false, known=false, paused=false, globalLimit=0, now=new Date()}) {
  text=String(text??'');
  if(text.length>4000)throw Error('الرسالة أطول من 4000 حرف');
  if(!['private','group'].includes(kind))throw Error('نوع المحادثة غير صالح');
  const jid=String(chat||'').trim(), person=String(sender||'').trim();
  if(jid&&!/^[\w.-]+@(g\.us|s\.whatsapp\.net|lid)$/.test(jid))throw Error('معرّف المحادثة غير صالح');
  if(person&&!/^[\w.-]+@(s\.whatsapp\.net|lid)$/.test(person))throw Error('معرّف المرسل غير صالح');
  if(jid && (kind==='group')!==jid.endsWith('@g.us'))throw Error('نوع المحادثة لا يطابق معرّفها');
  const msg={key:{remoteJid:jid||(kind==='group'?'preview@g.us':'preview@s.whatsapp.net'),participant:kind==='group'?(person||undefined):undefined,fromMe:Boolean(fromMe)},isKnownPerson:Boolean(known)};
  const rows=[];let result=null, uncertain=false;
  const day=now.toDateString();
  const globalBlocked=paused?'الإرسال التلقائي موقوف مؤقتاً':(globalLimit>0&&(Number(db[`greply_${uid}_${day}`])||0)>=globalLimit?'بلوغ الحد اليومي العام':'');
  for(const rule of replies){
    const row={id:String(rule.id),name:String(rule.name||rule.trigger||'رد'),type:String(rule.triggerType||'exact'),status:'skipped',reason:''};rows.push(row);
    if(globalBlocked){row.reason=globalBlocked;continue}
    if(!rule.isActive){row.reason='الرد متوقف';continue}
    const scope=String(rule.scope||'both');
    if((scope==='private'&&kind==='group')||(['groups','group'].includes(scope)&&kind==='private')){row.reason='النطاق لا يطابق المحادثة';continue}
    if(jid && kind==='group' && Array.isArray(rule.excludeGroups)&&rule.excludeGroups.includes(jid)){row.reason='المجموعة مستثناة';continue}
    if(jid && isBlockedConversation(rule,msg)){row.reason='المحادثة أو المرسل مستثنى';continue}
    const target=String(rule.target||'all');
    if(!fromMe&&['specific','multiple'].includes(target)&&((kind==='group'&&!person)||(kind==='private'&&!jid))){row.status='unknown';row.reason='يلزم معرّف المرسل للتحقق من الهدف';uncertain=true;continue}
    if((!jid&&((rule.blockedChats||[]).length||(kind==='group'&&(rule.excludeGroups||[]).length)))||(kind==='group'&&!person&&(rule.blockedChats||[]).length)){row.status='unknown';row.reason='يلزم معرّف المحادثة للتحقق من الاستثناءات';uncertain=true;continue}
    if(!matchesReplyTarget(rule,msg)){row.reason='الهدف لا يطابق';continue}
    // Do not execute a user-provided potentially catastrophic regex on the server.
    if(rule.triggerType==='regex'){row.status='unknown';row.reason='التعبير المنتظم يحتاج تحققاً منفصلاً';uncertain=true;continue}
    if(!matchesReplyTrigger(rule,text)){row.reason='الكلمة لا تطابق';continue}
    if(!matchesReplySchedule(rule,now)){row.reason='خارج الجدول';continue}
    if(!matchesReplyLanguage(rule.langFilter,text)){row.reason='فلتر اللغة لا يطابق';continue}
    if(Number(rule.dailyLimit)>0&&(Number(db[`reply_daily_${rule.id}_${day}`])||0)>=Number(rule.dailyLimit)){row.reason='بلوغ الحد اليومي لهذا الرد';continue}
    if(Number(rule.perUserLimit)>0){
      if(!fromMe&&((kind==='group'&&!person)||(kind==='private'&&!jid))){row.status='unknown';row.reason='يلزم معرّف المرسل والمحادثة للتحقق من حد الشخص';uncertain=true;continue}
      if(fromMe){row.status='unknown';row.reason='يلزم رقم واتساب المرتبط للتحقق من حد رسائلك';uncertain=true;continue}
      const senderJid=kind==='group'?(person||jid):jid;
      const data=db[`reply_pu_${rule.id}_${senderJid}`];
      if(data&&now.getTime()<=Number(data.resetAt)&&Number(data.count)>=Number(rule.perUserLimit)){row.reason='بلوغ حد هذا الشخص';continue}
    }
    row.status=uncertain?'candidate':'match';row.reason=uncertain?'مرشح، لكن هناك رد سابق غير محسوم':'يطابق الفحوص المدخلة';result={id:row.id,name:row.name,certain:!uncertain};break;
  }
  return {result,rows,uncertain,notice:'محاكاة داخلية لا ترسل رسائل. النتيجة تعتمد على المعلومات المدخلة والحالة الحالية، وقد تغيّر إعدادات أخرى أو وصول رسالة جديدة النتيجة.'};
}
