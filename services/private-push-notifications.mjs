import { mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const PUSH_HOSTS = ['fcm.googleapis.com','android.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
function validEndpoint(endpoint) {
  try {
    const u = new URL(endpoint), host = u.hostname.toLowerCase();
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.hash && endpoint.length <= 2048 &&
      (PUSH_HOSTS.includes(host) || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com'));
  } catch { return false; }
}
function validSubscription(value) {
  if (!value || typeof value.endpoint !== 'string' || !validEndpoint(value.endpoint)) return false;
  const p = value.keys?.p256dh, a = value.keys?.auth;
  return typeof p === 'string' && /^[A-Za-z0-9_-]{80,100}$/.test(p) && typeof a === 'string' && /^[A-Za-z0-9_-]{20,40}$/.test(a);
}
const clean = (value, max) => Array.from(String(value || '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('');
const preview = entry => {
  if (entry.viewOnce) return 'رسالة خاصة جديدة';
  const text = clean(entry.text, 150);
  if (text) return text;
  return ({image:'صورة',video:'فيديو',audio:'رسالة صوتية',ptt:'رسالة صوتية',document:'ملف',sticker:'ملصق',location:'موقع',contact:'جهة اتصال'})[entry.type] || 'رسالة خاصة جديدة';
};

// The persistent store contains no message bodies or bearer tokens. The sender
// uses the established web-push package; message payloads are not stored here.
export function createPrivatePushNotifications({root, numberResolver, tokenHashValid, pushAdapter, now = Date.now} = {}) {
  if (!root || !numberResolver?.resolve || typeof tokenHashValid !== 'function') throw Error('إعداد خدمة الإشعارات غير مكتمل');
  mkdirSync(root, {recursive:true,mode:0o700});
  const keysFile = join(root, 'vapid.json'), subsFile = join(root, 'devices.json');
  const read = (file, fallback) => {
    if (!existsSync(file)) return fallback;
    try { return JSON.parse(readFileSync(file, 'utf8')); } catch { throw Error('ملف إعدادات الإشعارات تالف؛ لم يُستبدل'); }
  };
  function atomic(file, obj) {
    const tmp = file + '.' + randomBytes(6).toString('hex') + '.tmp';
    try { writeFileSync(tmp, JSON.stringify(obj), {encoding:'utf8',mode:0o600,flag:'wx'}); renameSync(tmp,file); }
    finally { try { unlinkSync(tmp); } catch {} }
  }
  let devices = read(subsFile, []);
  if (!Array.isArray(devices) || devices.length > 500) throw Error('ملف أجهزة الإشعارات غير صالح');
  let keys = read(keysFile, null), enginePromise = null;
  if (keys && (!/^[A-Za-z0-9_-]{80,100}$/.test(String(keys.publicKey||'')) || !/^[A-Za-z0-9_-]{40,50}$/.test(String(keys.privateKey||'')))) throw Error('مفاتيح الإشعارات غير صالحة؛ لم تُستبدل');
  const engine = () => pushAdapter ? Promise.resolve(pushAdapter) : (enginePromise ||= import('web-push').then(m => m.default || m));
  async function publicKey() {
    if (!keys) {
      if (devices.length) throw Error('مفاتيح الإشعارات مفقودة؛ أوقف الإشعارات ثم أعد إعدادها');
      const lib = await engine();
      // Generate through the maintained Web Push library, never in application code.
      const fresh = lib.generateVAPIDKeys();
      if (!keys) { atomic(keysFile, fresh); keys = fresh; }
    }
    return keys.publicKey;
  }
  const validUidHash = (uid, tokenHash) => /^\d{1,20}$/.test(String(uid||'')) && /^[a-f0-9]{64}$/.test(String(tokenHash||''));
  function subscribed(uid, tokenHash, endpoint) {
    return validUidHash(uid, tokenHash) && validEndpoint(String(endpoint||'')) && devices.some(d => d.uid === String(uid) && d.tokenHash === tokenHash && d.subscription?.endpoint === endpoint);
  }
  async function subscribe(uid, tokenHash, sub) {
    if (!validUidHash(uid, tokenHash) || !tokenHashValid(tokenHash, uid)) throw Error('جلسة الجهاز غير صالحة؛ سجّل الدخول من جديد');
    if (!validSubscription(sub)) throw Error('اشتراك الإشعارات غير صالح أو غير مدعوم');
    await publicKey();
    const existing=devices.find(d=>d.subscription?.endpoint===sub.endpoint);
    if (existing && existing.uid !== String(uid)) throw Error('هذا الجهاز مسجّل في حساب آخر');
    if (!existing && (devices.length >= 500 || devices.filter(d=>d.uid===String(uid)).length >= 30)) throw Error('وصلت للحد الأقصى من أجهزة الإشعارات');
    const replacement = {uid:String(uid),tokenHash,subscription:{endpoint:sub.endpoint,keys:{p256dh:sub.keys.p256dh,auth:sub.keys.auth}},createdAt:now()};
    const next = devices.filter(d=>d.subscription?.endpoint!==sub.endpoint).concat(replacement);
    atomic(subsFile, next); devices=next; return {enabled:true};
  }
  function unsubscribe(uid, endpoint) {
    if (!/^\d{1,20}$/.test(String(uid||'')) || !validEndpoint(String(endpoint||''))) throw Error('اشتراك الإشعارات غير صالح');
    const next=devices.filter(d=>!(d.uid===String(uid) && d.subscription?.endpoint===endpoint));
    if(next.length!==devices.length){atomic(subsFile,next);devices=next;}
    return {enabled:false};
  }
  const queue=[]; let active=0;
  function drain() {
    while(active<4 && queue.length){
      const task=queue.shift(); active++;
      Promise.resolve().then(task.run).then(task.resolve,task.reject).finally(()=>{active--;drain()});
    }
  }
  function enqueue(device, payload) {
    if(queue.length>=100) return Promise.resolve(false);
    return new Promise((resolve,reject)=>{queue.push({resolve,reject,run:async()=>{
      if (!devices.some(d=>d.uid===device.uid && d.tokenHash===device.tokenHash && d.subscription?.endpoint===device.subscription.endpoint) || !tokenHashValid(device.tokenHash,device.uid)) return false;
      try {
        const lib=await engine();
        await lib.sendNotification(device.subscription, JSON.stringify(payload), {TTL:120,urgency:'high',timeout:10000,vapidDetails:{subject:'https://alsmanu1234567-sudo.github.io/',publicKey:keys.publicKey,privateKey:keys.privateKey}});
        return true;
      } catch(error) {
        if ([404,410].includes(Number(error?.statusCode))) {
          const next=devices.filter(d=>d!==device); if(next.length!==devices.length){try{atomic(subsFile,next);devices=next}catch{}}
        }
        return false;
      }
    }});drain()});
  }
  const seen=new Map(), pendingStubs=new Map();
  async function handleEntry({uid,sourceNumberId,jid,entry}={}) {
    uid=String(uid||''); jid=String(jid||'').toLowerCase();
    if (!/^\d{1,20}$/.test(uid) || !/^[A-Za-z0-9_-]{1,128}$/.test(String(sourceNumberId||'')) || !/^[^@\s]+@(s\.whatsapp\.net|lid)$/.test(jid) || !entry || entry.fromMe !== false || entry.viewOnce || !entry.id) return false;
    const age=now()-Number(entry.ts||0); if (!Number.isFinite(age) || age > 120000 || age < -30000) return false;
    try { numberResolver.resolve(uid,sourceNumberId,{requireConnected:false}); } catch { return false; }
    const id=JSON.stringify([uid,sourceNumberId,jid,String(entry.id)]), t=now();
    for(const map of [seen,pendingStubs])for(const [key,at] of map){if(t-at>600000)map.delete(key);else break;}
    if(seen.has(id))return false;
    if(entry.silent){if(!entry.updated)pendingStubs.set(id,t);while(pendingStubs.size>4000)pendingStubs.delete(pendingStubs.keys().next().value);return false;}
    // Some WhatsApp events arrive as empty stubs and are upgraded later. Only
    // those upgrades count as new; edits and reactions never re-notify.
    if(entry.updated && !pendingStubs.has(id))return false;
    pendingStubs.delete(id);seen.set(id,t);while(seen.size>4000)seen.delete(seen.keys().next().value);
    const targets=devices.filter(d=>d.uid===uid && tokenHashValid(d.tokenHash,uid));
    if(!targets.length || !keys)return false;
    const name=clean(entry.name,60) || 'رسالة خاصة';
    const payload={title:name,body:preview(entry),kind:'private-chat'};
    await Promise.allSettled(targets.map(device=>enqueue(device,payload))); return true;
  }
  async function sendTest(uid,tokenHash,endpoint) {
    if(!subscribed(uid,tokenHash,endpoint) || !tokenHashValid(tokenHash,uid)) throw Error('فعّل الإشعارات على هذا الجهاز أولاً');
    const device=devices.find(d=>d.uid===String(uid) && d.tokenHash===tokenHash && d.subscription?.endpoint===endpoint);
    const delivered=await enqueue(device,{title:'إشعارات الشات',body:'الإشعارات شغالة على جهازك ✨',tag:'notification-test',kind:'private-chat'});
    if(!delivered)throw Error('تعذّر إرسال إشعار الاختبار؛ تحقق من اتصال البوت والخدمة');
    return {sent:true};
  }
  return {publicKey,subscribe,unsubscribe,subscribed,handleEntry,sendTest};
}
