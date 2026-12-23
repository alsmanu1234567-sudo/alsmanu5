// Telegram-only DNS fallback. All traffic remains HTTPS to api.telegram.org;
// no alternate host, proxy, certificate bypass, or credential logging.
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import {getErrorCodes,proxyState} from './telegram-network-diagnostics.mjs';
const HOST='api.telegram.org';
const NETWORK_ERRORS=new Set(['ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ETIMEDOUT','ESOCKETTIMEDOUT','ECONNRESET','EAI_AGAIN','ENOTFOUND','EPIPE']);
const DOH=[
 {hostname:'cloudflare-dns.com',path:'/dns-query?name=api.telegram.org&type=A'},
 {hostname:'dns.google',path:'/resolve?name=api.telegram.org&type=A'},
];

export function isPublicIPv4(ip){
 if(net.isIP(ip)!==4)return false;const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===192&&b===0&&(c===0||c===2)||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}

export function boundedGet(options,{request=https.request,timeoutMs=4000,maxBytes=65536}={}){
 return new Promise((resolve,reject)=>{
  let done=false,timer=null,req;
  const finish=(error,value)=>{if(done)return;done=true;if(timer)clearTimeout(timer);error?reject(error):resolve(value)};
  try{
   req=request(options,res=>{
    const chunks=[];let count=0;
    res.on('data',buf=>{count+=buf.length;if(count>maxBytes){finish(Error('RESPONSE_TOO_LARGE'));req.destroy();return}chunks.push(buf)});
    res.on('error',()=>finish(Error('RESPONSE_ERROR')));
    res.on('end',()=>finish(null,{status:Number(res.statusCode)||0,body:Buffer.concat(chunks).toString('utf8')}));
   });
   req.on('error',()=>finish(Error('NETWORK_ERROR')));
   timer=setTimeout(()=>{finish(Error('TIMEOUT'));req.destroy()},timeoutMs);timer.unref?.();req.end();
  }catch{finish(Error('REQUEST_ERROR'))}
 });
}

export async function resolveAlternateIPv4({get=boundedGet}={}){
 const results=await Promise.allSettled(DOH.map(async endpoint=>{
  const r=await get({hostname:endpoint.hostname,path:endpoint.path,method:'GET',headers:{accept:'application/dns-json'}});
  if(r.status!==200)throw Error('DNS_HTTP');const json=JSON.parse(r.body);
  if(json.Status!==0||!Array.isArray(json.Answer))return [];
  return json.Answer.filter(a=>a?.type===1&&typeof a.data==='string'&&isPublicIPv4(a.data)).map(a=>a.data);
 }));
 return [...new Set(results.flatMap(r=>r.status==='fulfilled'?r.value:[]))].slice(0,6);
}

export async function probeTelegramIPv4(ip,{get=boundedGet,lookup=dns.lookup}={}){
 // With no alternate IP, this tests the ordinary system DNS path.
 if(ip&&!isPublicIPv4(ip))return false;
 const pinnedLookup=ip?((_host,opts,cb)=>{if(typeof opts==='function'){cb=opts;opts={}};process.nextTick(()=>opts?.all?cb(null,[{address:ip,family:4}]):cb(null,ip,4))}):lookup;
 try{const r=await get({hostname:HOST,servername:HOST,port:443,path:'/',method:'GET',family:4,lookup:pinnedLookup});return r.status>=200&&r.status<500}catch{return false}
}

export function createTelegramNetworkFallback({env=process.env,log=line=>process.stderr.write(line+'\n'),clock=Date.now,
 resolve=resolveAlternateIPv4,probe=probeTelegramIPv4,systemLookup=dns.lookup,cooldownMs=30000,recheckMs=5*60*1000,enabled=true}={}){
 const proxy=proxyState(env);let active=null,busy=false,lastAttempt=-Infinity,stopped=false,recheckTimer=null;
 // Never alter the operator's configured proxy or send credentials through DoH.
 const allowed=enabled&&!proxy.used;
 const emit=(message,data={})=>{try{log('[TG-FALLBACK] '+message+' '+JSON.stringify(data))}catch{}};
 const lookup=(hostname,options,callback)=>{
  if(typeof options==='function'){callback=options;options={}}
  if(!active||String(hostname).toLowerCase()!==HOST)return systemLookup(hostname,options,callback);
  const ip=active;
  if(options?.family===6){const error=Object.assign(Error('No IPv6 fallback'),{code:'ENOTFOUND'});return process.nextTick(()=>callback(error))}
  return process.nextTick(()=>options?.all?callback(null,[{address:ip,family:4}]):callback(null,ip,4));
 };
 const agent=allowed?new https.Agent({lookup,keepAlive:false}):null;
 // Never abort in-flight sends or replay non-idempotent operations on a route change.
 function change(ip){if(active===ip)return;active=ip}
 function scheduleRecheck(){if(recheckTimer)clearTimeout(recheckTimer);if(!active||stopped)return;recheckTimer=setTimeout(async()=>{
  recheckTimer=null;if(stopped||!active)return;const observed=active;
  try{const healthy=await probe(null);if(stopped||active!==observed)return;if(healthy){change(null);emit('عاد الاتصال عبر DNS النظام')}else emit('ما زال الاتصال الاحتياطي نشطاً')}
  catch{if(stopped||active!==observed)return;emit('تعذر فحص مسار DNS النظام')}
  scheduleRecheck();
 },recheckMs);recheckTimer.unref?.()}
 async function attempt(){
  if(stopped||!allowed||busy||clock()-lastAttempt<cooldownMs)return false;
  busy=true;lastAttempt=clock();emit('بدء فحص DNS بديل وIPv4 مع التحقق من شهادة تيليجرام');
  try{
   const resolved=await resolve();if(stopped)return false;
   const addresses=[...new Set(Array.isArray(resolved)?resolved.filter(isPublicIPv4):[])].slice(0,6);
   if(!addresses.length){emit('تعذر العثور على عناوين عامة بديلة؛ المحاولة الطبيعية مستمرة');return false}
   const checks=await Promise.all(addresses.map(ip=>Promise.resolve().then(()=>probe(ip)).catch(()=>false)));
   if(stopped)return false;const index=checks.findIndex(Boolean);
   if(index<0){emit('كل عناوين IPv4 البديلة فشلت؛ يلزم فحص شبكة الاستضافة',{count:addresses.length});return false}
   change(addresses[index]);emit('تم تفعيل مسار IPv4 البديل؛ سيُعاد الاتصال تلقائياً',{count:addresses.length});scheduleRecheck();return true;
  }catch{emit('تعذر فحص الاتصال البديل؛ المحاولة الطبيعية مستمرة');return false}finally{busy=false}
 }
 function onPollingError(err){
  if(!allowed||stopped)return;const codes=getErrorCodes(err);
  if(codes.some(code=>code.startsWith('HTTP_')))return; // 401/409 are not network-route failures.
  if(!codes.some(code=>NETWORK_ERRORS.has(code)))return;
  if(active){change(null);emit('فشل المسار البديل؛ العودة إلى DNS النظام وإعادة الفحص');if(recheckTimer){clearTimeout(recheckTimer);recheckTimer=null}}
  void attempt();
 }
 function stop(){stopped=true;if(recheckTimer)clearTimeout(recheckTimer);agent?.destroy()}
 return {agent,onPollingError,stop,attempt,lookup,state:()=>({active:!!active,busy,enabled:allowed})};
}
