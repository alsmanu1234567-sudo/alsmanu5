import {randomUUID} from 'node:crypto';
import {searchImageCandidates,safeImageDownload} from './image-tools.mjs';
const sessions=new Map(),TTL=10*60*1000,MAX=100,MAX_RESULTS=200;
function owner(uid,source,jid){return JSON.stringify([String(uid),String(source),String(jid)])}
function sweep(){const now=Date.now();for(const [id,s] of sessions)if(now-s.at>TTL)sessions.delete(id);while(sessions.size>=MAX)sessions.delete(sessions.keys().next().value)}
export async function newImageSearch(uid,source,jid,query,{search=searchImageCandidates}={}){
 query=String(query||'').trim();if(!query||query.length>150)throw Error('أدخل موضوع بحث لا يتجاوز 150 حرفاً');
 const urls=await search(query,{target:MAX_RESULTS});sweep();const id=randomUUID();sessions.set(id,{at:Date.now(),owner:owner(uid,source,jid),urls:urls.slice(0,MAX_RESULTS)});return imageSearchPage(uid,source,jid,id,0);
}
function get(uid,source,jid,id){const s=sessions.get(String(id));if(!s||Date.now()-s.at>TTL||s.owner!==owner(uid,source,jid))throw Error('انتهت نتائج البحث؛ ابحث مجدداً');return s}
export function imageSearchPage(uid,source,jid,id,offset=0){const s=get(uid,source,jid,id);offset=Number(offset);if(!Number.isInteger(offset)||offset<0||offset>MAX_RESULTS)throw Error('صفحة غير صالحة');return {searchId:id,items:s.urls.slice(offset,offset+20).map((url,i)=>({index:offset+i,url})),next:offset+20<s.urls.length?offset+20:null};}
export async function imageSearchDownload(uid,source,jid,id,index,{download=safeImageDownload}={}){const s=get(uid,source,jid,id);index=Number(index);if(!Number.isInteger(index)||index<0||index>=s.urls.length)throw Error('الصورة غير موجودة');return download(s.urls[index]);}
