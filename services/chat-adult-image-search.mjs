import {randomUUID} from 'node:crypto';
import * as cheerio from 'cheerio';
import {safeImageDownload} from './image-tools.mjs';
import {createArabicProvider,forbidden} from './chat-adult-providers.mjs';

// Only index the selected provider, never arbitrary URLs supplied by a client.
const sessions=new Map(),TTL=10*60*1000,MAX_SESSIONS=30,PAGE=20,MAX_IMAGES=400;
const BASE='https://www.pornpics.com/';
const HEADERS={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'};
const owner=(uid,source,jid)=>JSON.stringify([String(uid),String(source),String(jid)]);
function gc(){const now=Date.now();for(const [id,s] of sessions)if(now-s.at>TTL)sessions.delete(id);while(sessions.size>=MAX_SESSIONS)sessions.delete(sessions.keys().next().value)}
function allowedURL(value,base,hosts){try{const u=new URL(value,base);if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.includes(u.hostname.toLowerCase()))return null;return u.href}catch{return null}}
async function html(url,fetchImpl){const r=await fetchImpl(url,{headers:HEADERS,redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('تعذر الاتصال بمصدر الصور');if(Number(r.headers?.get?.('content-length'))>3*1024*1024)throw Error('رد المصدر كبير جداً');const body=await r.text();if(body.length>3*1024*1024)throw Error('رد المصدر كبير جداً');return body}
function get(uid,source,jid,id){const s=sessions.get(String(id));if(!s||Date.now()-s.at>TTL||s.owner!==owner(uid,source,jid))throw Error('انتهت جلسة الصور؛ ابحث مرة ثانية');s.at=Date.now();return s}
export async function newAdultSearch(uid,sourceNumber,jid,query,{fetchImpl=fetch,confirmed=false,source='pornpics'}={}){
 if(confirmed!==true)throw Error('أكد أنك بالغ قبل فتح هذه الصور');query=String(query||'').trim();if(query.length>100)throw Error('موضوع البحث طويل جداً');if(forbidden.test(query))throw Error('موضوع البحث غير مسموح');
 if(source!=='pornpics'){const provider=await createArabicProvider(source,query,fetchImpl);gc();const id=randomUUID();sessions.set(id,{owner:owner(uid,sourceNumber,jid),at:Date.now(),provider,finished:false,items:[],seen:new Set(),lock:Promise.resolve()});try{return await adultSearchPage(uid,sourceNumber,jid,id,0)}catch(e){sessions.delete(id);throw e}}
 query=query||'romantic';
 const index=new URL(BASE);index.searchParams.set('q',query);const $=cheerio.load(await html(index.href,fetchImpl)),galleries=[],seen=new Set();
 $('a.rel-link[href*="/galleries/"]').each((_,el)=>{const a=$(el),url=allowedURL(a.attr('href'),BASE,['www.pornpics.com','pornpics.com']);if(!url||forbidden.test(String(a.attr('title')||''))||seen.has(url))return;seen.add(url);galleries.push(url)});
 gc();const id=randomUUID();sessions.set(id,{owner:owner(uid,sourceNumber,jid),at:Date.now(),galleries:galleries.slice(0,80),nextGallery:0,items:[],seen:new Set(),lock:Promise.resolve(),fetchImpl});try{return await adultSearchPage(uid,sourceNumber,jid,id,0)}catch(e){sessions.delete(id);throw e}
}
export async function adultSearchPage(uid,source,jid,id,offset=0){const s=get(uid,source,jid,id);offset=Number(offset);if(!Number.isInteger(offset)||offset<0||offset>s.items.length||offset>MAX_IMAGES)throw Error('صفحة غير صالحة');
 const job=s.lock.then(async()=>{
  if(s.provider){let steps=0;while(s.items.length<offset+PAGE&&!s.finished&&s.items.length<MAX_IMAGES&&steps++<80){const batch=await s.provider.next();if(batch===null){s.finished=true;break}for(const item of batch){if(s.items.length>=MAX_IMAGES)break;if(!s.seen.has(item.full)){s.seen.add(item.full);s.items.push(item)}}}return {searchId:id,items:s.items.slice(offset,offset+PAGE).map((item,i)=>({index:offset+i,animated:/\.gif(?:\?|$)/i.test(item.full)})),next:offset+PAGE<s.items.length||(!s.finished&&s.items.length>=offset+PAGE&&s.items.length<MAX_IMAGES)?offset+PAGE:null,source:s.provider.name};}
  while(s.items.length<offset+PAGE&&s.nextGallery<s.galleries.length&&s.items.length<MAX_IMAGES){const url=s.galleries[s.nextGallery];const $=cheerio.load(await html(url,s.fetchImpl));if(!forbidden.test(String($('title').first().text()||''))){$('a.rel-link[href]').each((_,el)=>{if(s.items.length>=MAX_IMAGES)return;const a=$(el),full=allowedURL(a.attr('href'),url,['cdni.pornpics.com']),img=a.find('img').first(),thumb=allowedURL(img.attr('data-src')||img.attr('src'),url,['cdni.pornpics.com']);if(!full||!thumb||forbidden.test(String(img.attr('alt')||''))||s.seen.has(full))return;s.seen.add(full);s.items.push({full,thumb})})}s.nextGallery++;}
  return {searchId:id,items:s.items.slice(offset,offset+PAGE).map((_,i)=>({index:offset+i})),next:offset+PAGE<s.items.length||s.nextGallery<s.galleries.length?offset+PAGE:null,source:'PornPics'};
 });s.lock=job.catch(()=>{});return job;
}
export async function adultSearchImage(uid,source,jid,id,index,{preview=false,download=safeImageDownload}={}){const s=get(uid,source,jid,id);index=Number(index);if(!Number.isInteger(index)||index<0||index>=s.items.length)throw Error('الصورة غير موجودة');return download(preview?s.items[index].thumb:s.items[index].full,{limit:preview?6*1024*1024:10*1024*1024,timeout:8000});}
