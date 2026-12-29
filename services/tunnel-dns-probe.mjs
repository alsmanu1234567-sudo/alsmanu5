// DNS-over-HTTPS fallback for the public tunnel health check only. No tokens
// or chat data are sent. HTTPS is still checked against the original hostname.
import https from 'node:https';
import {isIP} from 'node:net';

function publicIPv4(value){
 if(isIP(value)!==4)return false;
 const [a,b]=value.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127));
}

export async function lookupTunnelViaDoh(host,{fetchImpl=globalThis.fetch,timeoutMs=4000}={}){
 if(!/^[a-z0-9-]+\.trycloudflare\.com$/i.test(host)||host.toLowerCase()==='api.trycloudflare.com')return null;
 try{
  const url=new URL('https://cloudflare-dns.com/dns-query');url.searchParams.set('name',host);url.searchParams.set('type','A');
  const response=await fetchImpl(url,{headers:{accept:'application/dns-json'},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok)return null;
  const raw=await response.text();if(raw.length>65536)return null;
  const data=JSON.parse(raw);if(data.Status!==0||!Array.isArray(data.Answer))return null;
  return data.Answer.find(row=>row.type===1&&publicIPv4(row.data))?.data||null;
 }catch{return null}
}

export function requestTunnelWithAddress(base,address,{timeoutMs=4000,requestImpl=https.request}={}){
 if(!publicIPv4(address))return Promise.resolve(false);
 return new Promise(resolve=>{
  let req,done=false,bytes=0,chunks=[];
  const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value)};
  const timer=setTimeout(()=>{req?.destroy();finish(false)},timeoutMs);timer.unref?.();
  try{
   const url=new URL('/healthz',base);
   if(url.protocol!=='https:'||!/^[a-z0-9-]+\.trycloudflare\.com$/i.test(url.hostname)||url.hostname.toLowerCase()==='api.trycloudflare.com'||url.port||url.username||url.password){finish(false);return}
   req=requestImpl(url,{method:'GET',headers:{'user-agent':'whatsapp-bot-pro/public-link-check'},servername:url.hostname,rejectUnauthorized:true,family:4,lookup:(_host,options,cb)=>options?.all?cb(null,[{address,family:4}]):cb(null,address,4)},res=>{
    if(res.statusCode!==200){res.resume();finish(false);return}
    res.on('data',chunk=>{bytes+=chunk.length;if(bytes>16384){res.destroy();finish(false)}else chunks.push(chunk)});
    res.on('end',()=>{try{finish(JSON.parse(Buffer.concat(chunks).toString('utf8'))?.ok===true)}catch{finish(false)}});
    res.on('error',()=>finish(false));
   });
   req.on('error',()=>finish(false));req.end();
  }catch{finish(false)}
 });
}

export async function probeTunnelViaDoh(base,{lookup=lookupTunnelViaDoh,request=requestTunnelWithAddress,timeoutMs=4000}={}){
 try{
  const parsed=new URL(base);
  if(parsed.protocol!=='https:'||parsed.port||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)return false;
  const address=await lookup(parsed.hostname,{timeoutMs});
  return address?await request(parsed.origin,address,{timeoutMs}):false;
 }catch{return false}
}
