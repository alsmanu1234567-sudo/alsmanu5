// Public Instagram pages only. No credentials, proxies, or private API tokens.
// Instagram may gate, truncate or change the logged-out page at any time.
import * as cheerio from 'cheerio';

const MAX_HTML=4*1024*1024,MAX_PAGE=2*1024*1024,MAX_VIDEO=40*1024*1024;
const MAX_COMMENTS=5000,MAX_PAGES=100;
const UA='curl/8.0';
const COMMENT_QUERY='29066632289630283'; // observed public web client; may expire
const busy=new Set();

export function instagramPublicUrl(input){
  let u;try{u=new URL(String(input||'').trim())}catch{throw Error('أرسل رابط فيديو إنستغرام عاماً صالحاً')}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!['instagram.com','www.instagram.com'].includes(u.hostname.toLowerCase()))throw Error('الرابط يجب أن يكون من instagram.com فقط');
  // Share links contain an opaque token, not the post shortcode. Keep the
  // path but drop tracking query parameters and resolve them on Instagram.
  const share=u.pathname.match(/^\/share\/(?:(reel|p)\/)?([A-Za-z0-9_-]{5,100})\/?$/i);
  if(share)return {url:`https://www.instagram.com/share/${share[1]?share[1].toLowerCase()+'/':''}${share[2]}/`,code:null};
  const match=u.pathname.match(/^\/(?:[A-Za-z0-9._]{1,30}\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,30})\/?$/i);
  if(!match)throw Error('أرسل رابط فيديو أو ريل أو مشاركة إنستغرام صالحاً');
  return {url:`https://www.instagram.com/${match[1].toLowerCase()==='reels'?'reel':match[1].toLowerCase()}/${match[2]}/`,code:match[2]};
}

export async function resolveInstagramPublicUrl(input,{fetchImpl=fetch}={}){
  let item=instagramPublicUrl(input);if(item.code)return item;
  const seen=new Set();
  for(let hops=0;hops<5;hops++){
    if(seen.has(item.url))break;seen.add(item.url);
    let response;
    try{response=await fetchImpl(item.url,{headers:{'user-agent':UA,accept:'text/html'},redirect:'manual',signal:AbortSignal.timeout(12000)})}
    catch{const e=Error('تعذّر فتح رابط المشاركة من إنستغرام');e.code='IG_SHARE_UNRESOLVED';throw e}
    const location=response.headers.get('location');
    try{await response.body?.cancel()}catch{}
    if(![301,302,303,307,308].includes(response.status)||!location||location.length>2048)break;
    try{item=instagramPublicUrl(new URL(location,item.url).href)}catch{break}
    if(item.code)return item;
  }
  const e=Error('تعذّر تحديد الفيديو من رابط المشاركة؛ قد يحتاج تسجيل دخول. افتح الفيديو وانسخ رابط الريل المباشر.');e.code='IG_SHARE_UNRESOLVED';throw e;
}
function safeVideoUrl(value){
  let u;try{u=new URL(value)}catch{return null}
  const h=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||u.port||!(/(?:^|\.)cdninstagram\.com$/.test(h)||/(?:^|\.)fbcdn\.net$/.test(h)))return null;
  return u.href;
}
async function readBounded(response,limit){
  const size=Number(response.headers.get('content-length'));
  if(Number.isFinite(size)&&size>limit){await response.body?.cancel().catch(()=>{});throw Error('حجم الملف أكبر من الحد المسموح')}
  if(!response.body)throw Error('الاستجابة فارغة');const reader=response.body.getReader(),parts=[];let count=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>limit)throw Error('حجم الملف أكبر من الحد المسموح');parts.push(Buffer.from(value));}return Buffer.concat(parts,count)}finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
async function get(fetchImpl,url,{method='GET',body,headers={},limit=MAX_HTML,ms=20000}={}){
  const response=await fetchImpl(url,{method,body,headers,redirect:'manual',signal:AbortSignal.timeout(ms)});
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('تعذّر الوصول إلى إنستغرام (HTTP '+response.status+')')}
  return {response,bytes:await readBounded(response,limit)};
}
function walk(root,fn){
  const stack=[root];let visited=0;
  while(stack.length&&visited++<200000){const item=stack.pop();if(!item||typeof item!=='object')continue;fn(item);if(Array.isArray(item)){for(let i=item.length-1;i>=0;i--)stack.push(item[i])}else for(const value of Object.values(item))if(value&&typeof value==='object')stack.push(value)}
}
function commentFrom(node){
  if(!node||typeof node!=='object'||node.text==null)return null;
  const id=String(node.id||node.pk||'').slice(0,100),text=String(node.text).slice(0,5000);if(!id||!text)return null;
  return {id,text,username:String(node.user?.username||node.owner?.username||'').slice(0,100),timestamp:Number(node.created_at)||0,parentId:node.parent_comment_id?String(node.parent_comment_id).slice(0,100):null};
}
function connectionFrom(value){
  let found=null;walk(value,x=>{if(found||!Array.isArray(x.edges)||!x.page_info||typeof x.page_info.has_next_page!=='boolean')return;
    const nodes=x.edges.map(e=>e?.node).filter(n=>n&&typeof n==='object');
    if(nodes.length&&!nodes.some(n=>n.__typename==='XIGComment'||(n.text!==undefined&&(n.user||n.owner))))return;
    found={comments:nodes.map(commentFrom).filter(Boolean),hasNext:x.page_info.has_next_page,cursor:String(x.page_info.end_cursor||'')};
  });return found;
}
export function parsePublicInstagram(html,code){
  const $=cheerio.load(String(html));let media=null,connection=null,token='';
  $('script').each((_i,el)=>{const text=$(el).html()||'';if(!text.includes('xig_polaris_media')||(!text.includes('comments_connection')&&!text.includes('video_versions')))return;
    let obj;try{obj=JSON.parse(text)}catch{return}walk(obj,x=>{const root=x.xig_polaris_media;if(!root||typeof root!=='object')return;const candidate=root.if_not_gated_logged_out;if(candidate&&candidate.code===code){media=candidate;if(root.comments_connection)connection=connectionFrom(root.comments_connection)}});
  });
  const match=String(html).match(/"LSD",\[\],\{"token":"([^"\\]{1,200})"/);if(match)token=match[1];
  if(!media)throw Error('لم تظهر بيانات الفيديو العام؛ قد يحتاج تسجيل دخول أو يكون محذوفاً');
  const video=(Array.isArray(media.video_versions)?media.video_versions:[]).map(x=>safeVideoUrl(x?.url)).find(Boolean)||null;
  return {mediaId:typeof media.pk==='string'?media.pk:(Number.isSafeInteger(media.pk)?String(media.pk):''),videoUrl:video,isVideo:Number(media.media_type)===2,reportedCount:media.comment_count!=null&&Number.isFinite(Number(media.comment_count))?Number(media.comment_count):null,connection,token};
}
export async function collectPublicInstagram(input,{fetchImpl=fetch,onProgress=()=>{}}={}){
  const {url,code}=await resolveInstagramPublicUrl(input,{fetchImpl});const h={'user-agent':UA,accept:'text/html'};
  const page=await get(fetchImpl,url,{headers:h}),parsed=parsePublicInstagram(page.bytes.toString('utf8'),code);
  if(!parsed.isVideo)throw Error('الرابط لا يشير إلى فيديو واحد متاح للعامة');
  const comments=[],seen=new Set();let next=parsed.connection,partialReason='';
  const add=items=>{for(const item of items){if(!seen.has(item.id)&&comments.length<MAX_COMMENTS){seen.add(item.id);comments.push(item)}}};
  if(!next)partialReason='لم يعرض إنستغرام قائمة التعليقات للزائر.';
  const cursors=new Set(),deadline=Date.now()+120000;let pages=0;
  while(next){add(next.comments);if(!next.hasNext)break;
    if(comments.length>=MAX_COMMENTS||pages>=MAX_PAGES||Date.now()>deadline){partialReason='توقف الجلب عند حد الأمان للتعليقات أو الصفحات.';break}
    if(!next.cursor||cursors.has(next.cursor)||!/^\d{1,30}$/.test(parsed.mediaId)){partialReason='لم يوفّر إنستغرام مؤشراً صالحاً لبقية التعليقات.';break}
    cursors.add(next.cursor);pages++;onProgress(comments.length);
    const params=new URLSearchParams({doc_id:COMMENT_QUERY,fb_api_req_friendly_name:'PolarisLoggedOutDesktopWWWPostCommentsPaginationQuery',variables:JSON.stringify({after:next.cursor,first:24,media_id:parsed.mediaId})});if(parsed.token)params.set('lsd',parsed.token);
    try{
      const headers={'user-agent':UA,accept:'application/json','content-type':'application/x-www-form-urlencoded','x-fb-friendly-name':'PolarisLoggedOutDesktopWWWPostCommentsPaginationQuery',referer:url};if(parsed.token)headers['x-fb-lsd']=parsed.token;
      const r=await get(fetchImpl,'https://www.instagram.com/graphql/query',{method:'POST',body:params,headers,limit:MAX_PAGE});
      let json;try{json=JSON.parse(r.bytes.toString('utf8'))}catch{throw Error('استجابة التعليقات غير صالحة')}
      if(json.errors?.length)throw Error('رفض إنستغرام جلب بقية التعليقات');
      next=connectionFrom(json);if(!next)throw Error('لم يرجع إنستغرام صفحة تعليقات صالحة');
    }catch{partialReason='توقف إنستغرام عن إتاحة بقية صفحات التعليقات.';break}
  }
  if(!partialReason && parsed.reportedCount!=null && parsed.reportedCount>comments.length)partialReason='العدد الذي يعرضه إنستغرام أكبر من التعليقات التي أتاحها.';
  // Even a completed public connection cannot prove nested, hidden or removed
  // replies are available. Do not claim all Instagram comments were fetched.
  return {url,code,videoUrl:parsed.videoUrl,comments,reportedCount:parsed.reportedCount,partialReason,publicOnly:true};
}
export async function downloadPublicInstagramVideo(url,{fetchImpl=fetch}={}){
  const safe=safeVideoUrl(url);if(!safe)throw Error('لم يظهر رابط فيديو آمن في صفحة إنستغرام');
  const r=await get(fetchImpl,safe,{headers:{'user-agent':UA,accept:'video/*'},limit:MAX_VIDEO,ms:45000});
  const type=String(r.response.headers.get('content-type')||'').toLowerCase();if(!type.startsWith('video/')&&!type.startsWith('application/octet-stream'))throw Error('لم يرجع إنستغرام ملف فيديو صالحاً');
  if(r.bytes.length<12||r.bytes.toString('ascii',4,8)!=='ftyp')throw Error('ملف الفيديو ليس MP4 صالحاً أو غير مكتمل');return r.bytes;
}
export function formatInstagramComments(result){
  const heading=['تعليقات إنستغرام العامة المتاحة',`الرابط: ${result.url}`,`التعليقات المسترجعة: ${result.comments.length}`,result.reportedCount==null?'':`العدد الذي تعرضه إنستغرام: ${result.reportedCount}`,result.partialReason?'تنبيه: '+result.partialReason:'', 'قد يحجب إنستغرام بعض التعليقات والردود؛ لا يمكن ضمان اكتمالها.',''];
  return heading.filter((v,i)=>v||i===heading.length-1).join('\n')+result.comments.map((c,i)=>`${i+1}. ${c.username?'@'+c.username:'مستخدم'}${c.parentId?' (رد)':''}\n${c.text}\n`).join('\n');
}
export async function handleInstagramCommentsCommand({text,settings={},sock,jid,number,uid,fetchImpl=fetch}={}){
  const cmd=String(settings.instagramCommentsCmd||'/تعليقات'),trimmed=String(text||'').trim();
  if(settings.instagramCommentsEnabled===false||!(trimmed===cmd||trimmed.startsWith(cmd+' ')))return false;
  if(!number||!sock?.sendMessage){if(sock?.sendMessage)await sock.sendMessage(jid,{text:'تعذّر التحقق من الرقم المرتبط؛ لم يُنفّذ الطلب.'});return true}
  const args=trimmed.slice(cmd.length).trim();let parsed;try{parsed=instagramPublicUrl(args)}catch(e){await sock.sendMessage(jid,{text:`⚠️ ${e.message}\nمثال: ${cmd} https://www.instagram.com/reel/SHORTCODE/`});return true}
  const key=JSON.stringify([String(uid),String(number)]);if(busy.has(key)){await sock.sendMessage(jid,{text:'انتظر انتهاء طلب إنستغرام الحالي لهذا الرقم.'});return true}
  if(busy.size>=3){await sock.sendMessage(jid,{text:'الخدمة مشغولة حالياً، حاول لاحقاً.'});return true}busy.add(key);
  let attemptedDelivery=false;
  try{
    await sock.sendMessage(jid,{text:'⏳ أجلب الفيديو والتعليقات العامة المتاحة من إنستغرام…'});
    const result=await collectPublicInstagram(parsed.url,{fetchImpl});
    try{const buffer=await downloadPublicInstagramVideo(result.videoUrl,{fetchImpl});attemptedDelivery=true;await sock.sendMessage(jid,{video:buffer,mimetype:'video/mp4',caption:'📹 فيديو إنستغرام العام'});}catch{await sock.sendMessage(jid,{text:'⚠️ تعذّر جلب الفيديو أو إرساله؛ سأرسل التعليقات المتاحة إن وُجدت.'})}
    if(result.comments.length){const caption=`📝 ${result.comments.length} تعليق متاح${result.reportedCount==null?'':` · إنستغرام يعرض ${result.reportedCount}`}\n⚠️ قد تكون القائمة ناقصة، والردود المخفية غير مضمونة.`;attemptedDelivery=true;await sock.sendMessage(jid,{document:Buffer.from(formatInstagramComments(result),'utf8'),mimetype:'text/plain',fileName:'instagram-comments.txt',caption});}
    else await sock.sendMessage(jid,{text:'⚠️ لم تظهر تعليقات قابلة للجلب. قد يمنع إنستغرام الوصول أو لا توجد تعليقات عامة.'});
    if(result.partialReason)await sock.sendMessage(jid,{text:'⚠️ '+result.partialReason+' الملف، إن أُرسل، يحتوي فقط على التعليقات التي ظهرت.'});
    return true;
  }catch(e){await sock.sendMessage(jid,{text:attemptedDelivery?'⚠️ لم يكتمل الطلب أو تأكيد الإرسال؛ ربما وصل الفيديو أو الملف. راجع المحادثة قبل إعادة المحاولة.':e?.code==='IG_SHARE_UNRESOLVED'?'⚠️ تعذّر فتح رابط المشاركة أو تحديد الفيديو؛ افتح الفيديو وانسخ رابط الريل المباشر، أو تأكد أنه عام.':'❌ تعذّر جلب الفيديو والتعليقات العامة من إنستغرام. قد يكون الرابط محذوفاً أو خاصاً أو يتطلب تسجيل الدخول.'});return true}finally{busy.delete(key)}
}
