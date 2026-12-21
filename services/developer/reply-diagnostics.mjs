import { randomBytes } from 'node:crypto';
import { observeRelayAck } from '../relay-ack.mjs';

// Bounded, volatile diagnostics: no message bodies or session material.
const traces = new Map();
const MAX_USERS = 128, MAX_ROWS = 240;
const active = new WeakSet();
const clip = (value,n=200) => String(value ?? '').slice(0,n);
export function recordReplyTrace(uid, event = {}) {
  const id = clip(uid,80);
  if (!id) return;
  let rows = traces.get(id) || [];
  traces.delete(id); traces.set(id,rows);
  rows.push({at:Date.now(),phase:clip(event.phase,40),jid:clip(event.jid,120),messageId:clip(event.messageId,120),
    fromMe:!!event.fromMe,ruleId:clip(event.ruleId,120),replyType:clip(event.replyType,40),detail:clip(event.detail,220)});
  if (rows.length > MAX_ROWS) rows.splice(0,rows.length-MAX_ROWS);
  while (traces.size > MAX_USERS) traces.delete(traces.keys().next().value);
}
export function listReplyTrace(uid, {jid='', limit=150} = {}) {
  const rows = traces.get(String(uid)) || [];
  const target = String(jid || '');
  return rows.filter(x=>!target || x.jid===target).slice(-Math.max(1,Math.min(240,Number(limit)||150))).reverse().map(x=>({...x}));
}

/** One explicitly confirmed test to one private number; invoke is the real reply dispatcher.
 * Server ACK only confirms server status, not rendering or a human seeing it. */
export async function testSavedReply({sock,to,reply,invoke,confirm,timeoutMs=5000}) {
  const raw=String(to || '').trim();
  if (!/^\+?\d{7,15}$/.test(raw)) throw Error('أدخل رقماً دولياً صحيحاً من 7 إلى 15 رقماً');
  if (confirm !== true) throw Error('يلزم تأكيد الإرسال الفعلي');
  if (!sock || typeof invoke !== 'function') throw Error('جلسة واتساب أو مسار الرد غير متاح');
  if (!reply?.id) throw Error('الرد المطلوب غير موجود');
  if (['reaction','ai','xo','xo_ultra','xo_multi','ludo','morphing','rotating'].includes(reply.replyType)) throw Error('هذا النوع يحتاج رسالة حقيقية أو يغيّر حالة خارج الإرسال؛ الاختبار الآمن غير مدعوم');
  if (active.has(sock)) throw Error('هناك اختبار آخر قيد التنفيذ');
  active.add(sock);
  const jid=raw.replace(/^\+/,'')+'@s.whatsapp.net';
  const attempts=[], waiting=[];
  const tracked = new Proxy(sock, {
    get(target, prop) {
      const fn=Reflect.get(target,prop,target);
      if ((prop==='sendMessage'||prop==='relayMessage') && typeof fn==='function') return async (destination,content,options={}) => {
        if (String(destination)!==jid) throw Error('الاختبار يسمح بالإرسال للرقم المحدد فقط');
        if (attempts.length>=10) throw Error('تجاوز الرد الحد الأقصى لرسائل الاختبار');
        const id=String(options?.messageId || randomBytes(10).toString('hex').toUpperCase());
        const row={method:String(prop),id,status:'pending'};attempts.push(row);
        const watch=observeRelayAck(target,id,timeoutMs);
        waiting.push(watch.result.then(result=>{row.status=result.status;row.code=result.code || '';return result}));
        try {
          const safeOptions={...options,messageId:id};
          if (prop==='sendMessage') delete safeOptions.quoted; // no fictitious incoming quote
          const sent=await fn.call(target,destination,content,safeOptions);
          if (prop==='sendMessage' && sent?.key?.id && sent.key.id!==id) row.idMismatch=true;
          return sent;
        }
        catch(error){watch.cancel();row.error=clip(error?.message || error,200);throw error;}
      };
      return typeof fn==='function'?fn.bind(target):fn;
    },
  });
  let error='';
  try { await invoke(tracked,jid,reply); }
  catch(e) { error=clip(e?.message||e,300); }
  try { await Promise.all(waiting); }
  finally { active.delete(sock); }
  const outcome = error || !attempts.length || attempts.some(a=>a.error) ? 'error'
    : attempts.some(a=>a.status==='rejected') ? 'rejected'
    : attempts.some(a=>a.status!=='accepted' || a.idMismatch) ? 'unknown' : 'accepted';
  return {ok:outcome==='accepted',outcome,error,reply:{id:clip(reply.id,120),type:clip(reply.replyType||'text',40)},
    target:jid,attempts,note:'اختبار الإرسال المباشر يتجاوز مطابقة القاعدة، ولا يقتبس رسالة وهمية. بعض الردود تتضمن أكثر من رسالة. التأكيد لا يثبت ظهور المحتوى؛ وغيابه لا يعني الرفض.'};
}
