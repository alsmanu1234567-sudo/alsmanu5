import {randomUUID} from 'node:crypto';
import {parseBing,safeImageDownload} from './image-tools.mjs';
const sessions=new Map(),TTL=10*60*1000,MAX=40,MAX_RESULTS=5000,PAGE=20;
const UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';
const BING_UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
function owner(uid,source,jid){return JSON.stringify([String(uid),String(source),String(jid)])}
function sweep(){const now=Date.now();for(const [id,s] of sessions)if(now-s.at>TTL)sessions.delete(id);while(sessions.size>=MAX)sessions.delete(sessions.keys().next().value)}
function urlKey(input){try{const u=new URL(String(input));if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key)||/^(fbclid|gclid)$/i.test(key))u.searchParams.delete(key);return u.href}catch{return null}}
// Fetch the next remote page only as the user scrolls. Remote pagination can
// end or fail; this is not a claim of unlimited images or of Google results.
export function createImageStream(query,{fetchImpl=fetch}={}){
 let stage='duck',token=null,offset=0,emptyBing=0;
 return {async next(){
  if(stage==='done')return {urls:[],done:true};
  if(stage==='duck'){
   if(!token){try{const r=await fetchImpl('https://duckduckgo.com/?q='+encodeURIComponent(query)+'&iax=images&ia=images',{headers:{'User-Agent':UA},signal:AbortSignal.timeout(12000)});const html=await r.text();const m=html.match(/vqd=["']([^"']+)/)||html.match(/vqd=([\d-]+)/);if(!r.ok||!m)throw Error('missing');token=m[1]}catch{stage='bing';offset=0;return this.next()}}
   try{const u=`https://duckduckgo.com/i.js?q=${encodeURIComponent(query)}&o=json&vqd=${encodeURIComponent(token)}&f=,,,&p=1&l=us-en&s=${offset}`;const r=await fetchImpl(u,{headers:{'User-Agent':UA,Referer:'https://duckduckgo.com/'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('search failed');const d=await r.json(),urls=(Array.isArray(d.results)?d.results:[]).map(x=>x?.image).filter(Boolean);let next=null;try{const n=Number(new URL(d.next,'https://duckduckgo.com/').searchParams.get('s'));if(Number.isSafeInteger(n)&&n>offset&&n<=10000)next=n}catch{}if(next==null||!urls.length){stage='bing';offset=0}else offset=next;return {urls,done:false};}catch(e){throw Error('تعذر تحميل الصفحة التالية من مصدر الصور؛ حاول مجدداً')}
  }
  const current=offset;offset+=35;
  try{const r=await fetchImpl(`https://www.bing.com/images/async?q=${encodeURIComponent(query)}&first=${current}&count=35&mmasync=1`,{headers:{'User-Agent':BING_UA,Referer:'https://www.bing.com/images/search?q='+encodeURIComponent(query),'Accept-Language':'en-US,en;q=0.9'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();const urls=parseBing(await r.text());if(!urls.length)emptyBing++;else emptyBing=0;if(emptyBing>=2||offset>10000)stage='done';return {urls,done:stage==='done'};}catch{offset=current;throw Error('تعذر تحميل الصفحة التالية من مصدر الصور؛ حاول مجدداً')}
 }};
}
export async function newImageSearch(uid,source,jid,query,{search,streamFactory=createImageStream}={}){
 query=String(query||'').trim();if(!query||query.length>150)throw Error('أدخل موضوع بحث لا يتجاوز 150 حرفاً');
 sweep();const id=randomUUID(),s={at:Date.now(),owner:owner(uid,source,jid),urls:[],seen:new Set(),stream:null,done:false,lock:Promise.resolve(),stalePages:0};
 if(search){const list=await search(query,{target:200});for(const raw of list){const key=urlKey(raw);if(key&&!s.seen.has(key)){s.seen.add(key);s.urls.push(new URL(String(raw)).href)}}s.done=true;}
 else s.stream=streamFactory(query);
 sessions.set(id,s);try{return await imageSearchPage(uid,source,jid,id,0)}catch(e){sessions.delete(id);throw e}
}
function get(uid,source,jid,id){const s=sessions.get(String(id));if(!s||Date.now()-s.at>TTL||s.owner!==owner(uid,source,jid))throw Error('انتهت نتائج البحث؛ ابحث مجدداً');s.at=Date.now();return s}
export async function imageSearchPage(uid,source,jid,id,offset=0){
 const s=get(uid,source,jid,id);offset=Number(offset);if(!Number.isInteger(offset)||offset<0||offset>s.urls.length||offset>MAX_RESULTS)throw Error('صفحة غير صالحة');
 const job=s.lock.then(async()=>{
  while(!s.done&&s.urls.length<offset+PAGE){const out=await s.stream.next();let added=0;for(const raw of out.urls||[]){const key=urlKey(raw);if(key&&!s.seen.has(key)){s.seen.add(key);s.urls.push(new URL(String(raw)).href);added++;if(s.urls.length>=MAX_RESULTS)break}}s.stalePages=added?0:s.stalePages+1;if(out.done||s.stalePages>=3||s.urls.length>=MAX_RESULTS)s.done=true;}
  return {searchId:id,items:s.urls.slice(offset,offset+PAGE).map((url,i)=>({index:offset+i,url})),next:offset+PAGE<s.urls.length||!s.done?offset+PAGE:null};
 });s.lock=job.catch(()=>{});return job;
}
export async function imageSearchDownload(uid,source,jid,id,index,{download=safeImageDownload}={}){const s=get(uid,source,jid,id);index=Number(index);if(!Number.isInteger(index)||index<0||index>=s.urls.length)throw Error('الصورة غير موجودة');return download(s.urls[index]);}
