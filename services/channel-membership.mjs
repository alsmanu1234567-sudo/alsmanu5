/** WhatsApp viewer role is the only authoritative status; unknown is never guessed. */
export function channelViewerStatus(meta) {
  const obj = meta?.result && typeof meta.result === 'object' ? meta.result : meta;
  const role = String(obj?.viewer_metadata?.role ?? obj?.viewerMetadata?.role ?? '').toUpperCase();
  if (['OWNER','ADMIN','SUBSCRIBER'].includes(role)) return 'following';
  if (role === 'GUEST') return 'not_following';
  return 'unknown';
}
async function timed(fn,ms=8000) {
  let t;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{t=setTimeout(()=>reject(new Error('انتهت مهلة واتساب')),ms)})]);}finally{clearTimeout(t)}
}
export async function checkChannelMembership(sock,id) {
  if (!sock || typeof sock.newsletterMetadata !== 'function') return {status:'unknown',reason:'رقم واتساب غير متصل أو لا يدعم الفحص'};
  try { const meta=await timed(()=>sock.newsletterMetadata('jid',id));const status=channelViewerStatus(meta);return {status,...(status==='unknown'?{reason:'واتساب لم يُرجع حالة المتابعة'}:{})}; }
  catch { return {status:'unknown',reason:'تعذّر التحقق من واتساب'}; }
}
export async function followSavedChannel(sock,id) {
  if (!sock || typeof sock.newsletterFollow!=='function') throw Error('رقم واتساب غير متصل أو لا يدعم متابعة القنوات');
  await timed(()=>sock.newsletterFollow(id),12000);
  let updatesSubscribed=false, warning='';
  if(typeof sock.subscribeNewsletterUpdates==='function'){
    try { await timed(()=>sock.subscribeNewsletterUpdates(id),8000);updatesSubscribed=true; }
    catch { warning='تعذّر الاشتراك في تحديثات القناة؛ قد لا تصل الرسائل للتحويل'; }
  } else warning='الاشتراك في تحديثات القناة غير متاح من الاتصال الحالي';
  return {...await checkChannelMembership(sock,id),updatesSubscribed,...(warning?{warning}:{})};
}
