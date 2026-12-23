// Polling diagnostics: bounded probes and codes only. Never log tokens, proxy
// credentials, request URLs, response bodies, error messages or stack traces.
import https from 'node:https';
const TOKEN_RE=/^\d{8,12}:[\w-]{35,}$/;
const SAFE_CODE=/^[A-Z][A-Z0-9_]{0,31}$/;

export function getErrorCodes(error){
 const found=new Set(), seen=new Set();
 const visit=(v,depth)=>{if(!v||typeof v!=='object'||seen.has(v)||depth>6)return;seen.add(v);
  if(typeof v.code==='string'&&SAFE_CODE.test(v.code))found.add(v.code);
  const status=Number(v.response?.statusCode||v.response?.body?.error_code||0);if(Number.isInteger(status)&&status>=400&&status<=599)found.add('HTTP_'+status);
  if(typeof v.message==='string'){if(/(?:^|\D)401(?:\D|$)|Unauthorized/i.test(v.message))found.add('HTTP_401');if(/(?:^|\D)409(?:\D|$)|Conflict/i.test(v.message))found.add('HTTP_409');}
  for(const key of ['cause','error','originalError'])visit(v[key],depth+1);
  if(Array.isArray(v.errors))for(const x of v.errors.slice(0,8))visit(x,depth+1);
 };visit(error,0);return [...found].slice(0,12);
}
export function proxyState(env=process.env){
 const configured=!!(env.HTTPS_PROXY||env.https_proxy||env.HTTP_PROXY||env.http_proxy);
 const raw=String(env.NO_PROXY||env.no_proxy||'');const zones=raw.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
 const excluded=zones.some(x=>{if(x==='*')return true;let host=x;const i=x.lastIndexOf(':');if(i>=0){if(x.slice(i+1)!=='443')return false;host=x.slice(0,i)}host=host.replace(/^\.+/,'');return host==='api.telegram.org'||'api.telegram.org'.endsWith('.'+host)});
 return {configured,excluded,used:configured&&!excluded};
}
export function directTelegramProbe({token='',family=4,kind='connect',timeoutMs=8000,request=https.request}={}){
 return new Promise(resolve=>{
  let done=false, timer=null, req;
  const finish=result=>{if(done)return;done=true;if(timer)clearTimeout(timer);resolve(result)};
  if(kind==='getMe'&&!TOKEN_RE.test(token))return finish({kind,family,code:'TOKEN_FORMAT_INVALID'});
  try{
   const path=kind==='getMe'?'/bot'+token+'/getMe':'/';
   req=request({hostname:'api.telegram.org',port:443,path,method:'GET',family},res=>{
    let data='',tooLarge=false;
    res.on('data',chunk=>{if(data.length+chunk.length>16384)tooLarge=true;else if(!tooLarge)data+=chunk});
    res.on('error',e=>finish({kind,family,code:SAFE_CODE.test(e?.code||'')?e.code:'RESPONSE_ERROR'}));
    res.on('end',()=>{const status=Number(res.statusCode)||0;if(kind!=='getMe')return finish({kind,family,http:status});
      let p;try{p=!tooLarge&&JSON.parse(data)}catch{}finish({kind,family,http:status,authenticated:p?.ok===true,errorCode:Number.isInteger(p?.error_code)?p.error_code:undefined});});
   });
   req.on('error',err=>finish({kind,family,code:SAFE_CODE.test(err?.code||'')?err.code:'CONNECT_ERROR'}));
   timer=setTimeout(()=>{finish({kind,family,code:'TIMEOUT'});req.destroy()},timeoutMs);timer.unref?.();req.end();
  }catch{finish({kind,family,code:'PROBE_ERROR'})}
 });
}
export function setupTelegramDiagnostics({bot,token,env=process.env,log=line=>process.stderr.write(line+'\n'),clock=Date.now,intervalMs=5*60*1000,probe=directTelegramProbe}){
 let lastAt=-Infinity,running=false;
 const emit=(event,fields={})=>{try{log('[TG-DIAG] '+event+' '+JSON.stringify(fields))}catch{}};
 const listener=err=>{
  const now=clock();if(running||now-lastAt<intervalMs)return;lastAt=now;running=true;
  const codes=getErrorCodes(err),proxy=proxyState(env);
  emit('فشل polling؛ فحص آمن يبدأ',{codes,proxyConfigured:proxy.configured,proxyBypassedForTelegram:proxy.excluded,proxyUsed:proxy.used});
  Promise.all([
   Promise.resolve().then(()=>probe({kind:'connect',family:4})),
   Promise.resolve().then(()=>probe({kind:'connect',family:6})),
   Promise.resolve().then(()=>probe({kind:'getMe',family:4,token}))
  ]).then(([ipv4,ipv6,auth])=>{
   // Copy only explicitly allowed fields even from a faulty/custom probe.
   const safe=x=>({http:Number.isInteger(x?.http)?x.http:undefined,code:SAFE_CODE.test(x?.code||'')?x.code:undefined});
   const detail={ipv4:safe(ipv4),ipv6:safe(ipv6),directGetMe:{...safe(auth),authenticated:auth?.authenticated===true,errorCode:Number.isInteger(auth?.errorCode)?auth.errorCode:undefined}};
   emit('نتيجة الفحص المباشر',detail);
   if(auth?.authenticated===true&&proxy.used)emit('احتمال مشكلة البروكسي: تيليجرام قبل التوكن في الاتصال المباشر بينما polling يستخدم بروكسي');
   else if(auth?.http===401||auth?.errorCode===401)emit('تيليجرام رفض التوكن في الفحص المباشر');
   else if(auth?.authenticated===true)emit('التوكن والاتصال المباشر نجحا؛ افحص إعدادات اتصال عملية polling');
   else emit('الفحص المباشر لم يؤكد اعتماد التوكن؛ راجع رموز الشبكة وقيود الاستضافة');
  }).catch(()=>emit('تعذر إكمال فحص الاتصال')).finally(()=>{running=false});
 };
 bot.on('polling_error',listener);return {stop:()=>bot.removeListener('polling_error',listener)};
}
