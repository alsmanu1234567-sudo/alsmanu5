import {chatTimestamp,compareChatMessages} from './chat-message-order.mjs';
// Optional, owner-only private-chat metadata archive. No token or media file is
// written here. The GitHub adapter remains in the bot process.
import { mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const direct=jid=>/^[A-Za-z0-9_.-]{1,100}@(s\.whatsapp\.net|lid)$/.test(String(jid||''));
const group=jid=>/^[0-9-]{1,100}@g\.us$/.test(String(jid||''));
const supported=jid=>direct(jid)||group(jid);
const num=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const allowedMedia=['imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage'];
const mediaFields=['url','directPath','mediaKey','fileSha256','fileEncSha256','mimetype','fileLength','seconds','mediaKeyTimestamp','fileName','ptt'];
const publicFields=['id','jid','senderKey','ts','timestampSource','messageOrder','fromMe','name','participant','type','viewOnce','text','rich','silent','fileName','mimetype','fileLength','seconds','hasMedia','reactions','revoked','revokedAt','edited','editedAt','originalText','translated','translatedAt','transcript','transcriptAt','replyTo','replyParticipant','replyToMe','mentionedMe','replyPreview','mentions','ack','sourceNumberId'];
const serialBytes=(k,v)=>Buffer.isBuffer(v)||v instanceof Uint8Array?{type:'Buffer',data:Array.from(v)}:v;
const reviveBytes=(k,v)=>v && v.type==='Buffer' && Array.isArray(v.data) && v.data.length<=128 ? Buffer.from(v.data) : v;
const json=value=>JSON.stringify(value,serialBytes);
const parse=value=>JSON.parse(value,reviveBytes);

function safeContact(c){
  if(!c || typeof c!=='object')return null;
  const name=typeof c.name==='string'?c.name.trim().slice(0,60):null;
  const timestamp=k=>Number.isFinite(Number(c[k]))&&Number(c[k])>=0&&Number(c[k])<=Date.now()+300000?Number(c[k]):0;
  return {name:name||null,manual:c.manual===true,hidden:c.hidden===true,addedAt:timestamp('addedAt'),updatedAt:timestamp('updatedAt')};
}
function newerContact(a,b){if(!a)return b||null;if(!b)return a;return (Number(b.updatedAt)||0)>=(Number(a.updatedAt)||0)?b:a;}
function summaryMessage(m){return {id:String(m.id||'').slice(0,256),ts:Number(m.ts)||0,name:typeof m.name==='string'?m.name.slice(0,120):null,text:typeof m.text==='string'?m.text.slice(0,300):'',type:typeof m.type==='string'?m.type.slice(0,40):'',fromMe:m.fromMe===true};}
function publicMessage(entry,jid,sourceNumberId) {
  const m={}; for(const key of publicFields) if(entry[key]!==undefined)m[key]=entry[key];
  m.id=String(entry.id||'').slice(0,256);m.jid=jid;m.sourceNumberId=sourceNumberId;
  // jpegThumbnail is media content, not metadata: deliberately do not persist it.
  return m;
}
// Archive content is untrusted. Only accept normal WhatsApp CDN references;
// never let a modified repository direct the downloader to an internal URL.
export function safeArchiveMedia(ref,jid,id) {
  try{
    const message=ref?.message;if(!message||typeof message!=='object')return null;
    const keys=Object.keys(message);if(keys.length!==1||!allowedMedia.includes(keys[0]))return null;
    const src=message[keys[0]];if(!src||typeof src!=='object')return null;
    const node={};
    for(const field of mediaFields){const value=src[field];if(value==null)continue;
      if(['mediaKey','fileSha256','fileEncSha256'].includes(field)){if(!(Buffer.isBuffer(value)||value instanceof Uint8Array)||value.length!==32)return null;node[field]=Buffer.from(value);continue;}
      if(['url','directPath','mimetype','fileName'].includes(field)){if(typeof value!=='string'||value.length>4096)return null;node[field]=value;continue;}
      if(typeof value==='boolean'){node[field]=value;continue;}
      const n=Number(value);if(!Number.isFinite(n)||n<0||n>Number.MAX_SAFE_INTEGER)return null;node[field]=n;
    }
    if(node.url){const u=new URL(node.url);if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)(whatsapp\.net|fbcdn\.net)$/i.test(u.hostname))return null;}
    if(node.directPath&&(!node.directPath.startsWith('/')||node.directPath.startsWith('//')||/[\\\s]/.test(node.directPath)))return null;
    if(!node.mediaKey||(!node.url&&!node.directPath))return null;
    return {key:{remoteJid:jid,id:String(id),fromMe:ref?.key?.fromMe===true},message:{[keys[0]]:node}};
  }catch{return null}
}
function mediaReference(log,raw,jid,id) {
  try {
    if(!raw?.message)return null;
    const hit=log.classifyMessage(raw.message);
    const key=String(hit?.contentKey||'');
    if(!allowedMedia.includes(key)||!hit.node)return null;
    const node={};for(const field of mediaFields)if(hit.node[field]!=null)node[field]=hit.node[field];
    // Only the download reference, never embedded thumbnails or file bytes.
    if(!node.mediaKey && !node.directPath && !node.url)return null;
    return safeArchiveMedia({key:{fromMe:Boolean(raw.key?.fromMe)},message:{[key]:node}},jid,id);
  }catch{return null}
}
function safeError(e){return String(e?.message||'تعذر الاتصال أو الحفظ').replace(/github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9]+/g,'[محجوب]').slice(0,240)}

export function createPrivateChatArchive({root,owner,log,numberResolver,github,contacts,intervalMs=90000,syncDelayMs=20000,retryInitialMs=15000}={}) {
  if(!root||!/^\d{1,20}$/.test(String(owner))||!log||!numberResolver||!github?.fetch)throw TypeError('archive dependencies required');
  owner=String(owner);syncDelayMs=Math.max(5,Number(syncDelayMs)||20000);retryInitialMs=Math.max(5,Number(retryInitialMs)||15000);mkdirSync(root,{recursive:true,mode:0o700});
  const cfgFile=join(root,'config.json'), files=join(root,'chats');mkdirSync(files,{recursive:true,mode:0o700});
  // Clean orphaned atomic-write temporaries after a crash; they may contain chat text.
  for(const dir of [root,files])for(const name of readdirSync(dir))if(/^(?:config|[a-f0-9]{64})\.json\.tmp-[a-f0-9]{12}$/.test(name))try{unlinkSync(join(dir,name))}catch{}
  let state={enabled:false,repo:'',lastError:'',captureError:'',lastSuccess:null,lastAttempt:null,nextRetryAt:null};
  if(existsSync(cfgFile)) {try {const x=parse(readFileSync(cfgFile,'utf8'));if(!x||typeof x!=='object')throw Error();state={...state,...x,enabled:x.enabled===true};}catch{throw Error('ملف إعداد أرشيف الشات تالف؛ لم تُفعّل الأرشفة');}}
  const ownerDir=hash(owner);let running=Promise.resolve(),cacheGeneration=0;const remoteCache=new Map(), discoveryCache=new Map(), remoteSummaries=new Map(), localSummaries=new Map(), contactSnapshots=new Map();let syncTimer=null,retryDelayMs=0,closed=false,syncing=false;
  function invalidateCache(){cacheGeneration++;remoteCache.clear();discoveryCache.clear()}
  function atomic(file,obj){const tmp=file+'.tmp-'+randomBytes(6).toString('hex');try{writeFileSync(tmp,json(obj),{mode:0o600,flag:'wx'});renameSync(tmp,file)}finally{try{unlinkSync(tmp)}catch{}}}
  function saveConfig(){atomic(cfgFile,state)}
  const localPath=(source,jid)=>join(files,hash(source+'\0'+jid)+'.json');
  const cloudPath=(source,jid)=>`owners/${ownerDir}/${hash(source+'\0'+jid)}.json`;
  function load(file){if(!existsSync(file))return null;const x=parse(readFileSync(file,'utf8'));if(x?.version!==1||x.owner!==owner||!num(x.source)||!supported(x.jid)||!Array.isArray(x.records))throw Error('ملف أرشيف محلي غير صالح؛ لم يُستبدل');return x}
  function localFiles(){return readdirSync(files).filter(x=>/^[a-f0-9]{64}\.json$/.test(x)).map(x=>join(files,x))}
  function capture(source,jid,entry) {
    if(!state.enabled||!num(source)||!direct(jid)||!entry?.id)return false;
    const file=localPath(source,jid),data=load(file)||{version:1,owner,source,jid,revision:0,dirty:false,records:[]};
    if(data.source!==source||data.jid!==jid)throw Error('تعارض في نطاق الأرشيف');
    const saved=log.getMessage(owner,jid,entry.id,{sourceNumberId:source});
    const message=publicMessage(entry,jid,source);
    const idx=data.records.findIndex(x=>x.message?.id===message.id);
    const previous=idx>=0?data.records[idx]:null;if(!message.transcript&&previous?.message?.transcript){message.transcript=previous.message.transcript;message.transcriptAt=previous.message.transcriptAt;}if(previous?.message?.messageOrder)message.messageOrder=previous.message.messageOrder;if(previous?.message?.timestampSource==='wa'&&message.timestampSource!=='wa'){message.ts=previous.message.ts;message.timestampSource='wa';}
    const media=mediaReference(log,saved?.raw,jid,message.id)|| previous?.media||null;
    const record={message,media};
    if(idx>=0)data.records[idx]=record;else data.records.push(record);
    data.revision=(Number(data.revision)||0)+1;data.dirty=true;atomic(file,data);localSummaries.delete(file);scheduleSync(syncDelayMs);return true;
  }
  // A manually added contact can have no messages; persist it separately in the same scoped archive file.
  function captureContact(source,jid,contact){
    if(!state.enabled||!num(source)||!direct(jid))return false;
    const clean=safeContact(contact);if(!clean)return false;
    const file=localPath(source,jid),signature=JSON.stringify(clean);if(contactSnapshots.get(file)===signature&&existsSync(file))return false;
    const data=load(file)||{version:1,owner,source,jid,revision:0,dirty:false,records:[]};
    if(data.source!==source||data.jid!==jid)throw Error('تعارض في نطاق الأرشيف');
    if(data.contact && JSON.stringify(safeContact(data.contact))===signature){contactSnapshots.set(file,signature);return false;}
    // Never let an older local snapshot replace a newer archived contact.
    if(data.contact && (Number(data.contact.updatedAt)||0)>(Number(clean.updatedAt)||0))return false;
    data.contact=clean;data.revision=(Number(data.revision)||0)+1;data.dirty=true;atomic(file,data);localSummaries.delete(file);contactSnapshots.set(file,signature);scheduleSync(syncDelayMs);return true;
  }
  const onEntry=payload=>{if(String(payload?.uid)!==owner)return;try{capture(payload.sourceNumberId,String(payload.jid||''),payload.entry)}catch(e){state.captureError='فشل تسجيل رسالة محلياً: '+safeError(e);try{saveConfig()}catch{}}};
  log.chatEvents.on('entry',onEntry);
  function serialized(fn){const next=running.then(fn,fn);running=next.catch(()=>{});return next}
  async function privateRepo(create=false) {
    let repo=state.repo;
    if(!repo){const user=await github.fetch('/user');const login=String(user?.login||'');if(!/^[A-Za-z0-9-]{1,39}$/.test(login))throw Error('تعذر معرفة حساب GitHub');repo=login+'/shat';}
    if(!/^[A-Za-z0-9-]{1,39}\/shat$/.test(repo))throw Error('مستودع الأرشيف غير صالح');
    let meta;
    try{meta=await github.fetch('/repos/'+repo)}catch(e){
      if(!create||!/not found|404/i.test(String(e?.message||'')))throw e;
      // A 404 can also mean inaccessible: GitHub refuses duplicate creation.
      meta=await github.fetch('/user/repos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'shat',private:true,auto_init:true})});
    }
    if(meta?.private!==true||String(meta?.full_name||'').toLowerCase()!==repo.toLowerCase())throw Error('المستودع غير خاص أو لا يطابق حساب التوكن؛ أُوقف الرفع');
    if(state.repo!==repo){state.repo=repo;saveConfig()}
    return repo;
  }
  async function remoteRead(repo,source,jid){
    const path=cloudPath(source,jid);let f;
    try{f=await github.fetch(`/repos/${repo}/contents/${path}`)}catch(e){if(/not found|404/i.test(String(e?.message||'')))return {sha:'',records:[]};throw e}
    if(f?.type!=='file'||f.encoding!=='base64'||typeof f.content!=='string'||f.content.length>1300000||Number(f.size)>950000)throw Error('ملف الأرشيف في GitHub غير صالح أو كبير');
    let data;try{data=parse(Buffer.from(f.content.replace(/\s+/g,''),'base64').toString('utf8'))}catch{throw Error('تعذر قراءة ملف الأرشيف في GitHub')}
    if(data?.version!==1||data.owner!==owner||data.source!==source||data.jid!==jid||!Array.isArray(data.records))throw Error('نطاق الأرشيف في GitHub لا يطابق المحادثة');
    const records=[];for(const row of data.records){
      const m=row?.message;if(!m||typeof m.id!=='string'||!m.id||m.id.length>256||m.jid!==jid||m.sourceNumberId!==source)throw Error('رسالة في الأرشيف لا تطابق نطاق المحادثة');
      records.push({message:publicMessage(m,jid,source),media:safeArchiveMedia(row.media,jid,m.id)});
    }
    return {sha:String(f.sha||''),records,contact:safeContact(data.contact)};
  }
  const merge=(remote,local)=>{const map=new Map();for(const r of [...remote,...local])if(r?.message?.id){const id=String(r.message.id),old=map.get(id),message={...r.message},previous=old?.message;if(previous){if(!message.transcript&&previous.transcript){message.transcript=previous.transcript;message.transcriptAt=previous.transcriptAt}if(previous.messageOrder)message.messageOrder=previous.messageOrder;if((previous.timestampSource==='wa'&&message.timestampSource!=='wa')||(!chatTimestamp(message.ts)&&chatTimestamp(previous.ts))){message.ts=previous.ts;message.timestampSource=previous.timestampSource;}}map.set(id,{...r,message,media:r.media||old?.media||null})}return [...map.values()].sort((a,b)=>compareChatMessages(a.message,b.message))};
  async function syncNow(){
    if(!state.enabled||closed)return {pending:pending(),disabled:true};
    const repo=await privateRepo(false);let count=0;const failures=[];
    for(const file of localFiles()){
      if(!state.enabled||closed)break;
      try {
        const data=load(file);if(!data.dirty)continue;
        const remote=await remoteRead(repo,data.source,data.jid), records=merge(remote.records,data.records);
        const contact=newerContact(remote.contact,safeContact(data.contact));
        const bodyText=json({version:1,owner,source:data.source,jid:data.jid,records,...(contact?{contact}:{})});
        if(Buffer.byteLength(bodyText)>900000)throw Error('ملف محادثة أكبر من حد GitHub؛ البيانات المحلية باقية ولم تُرفع');
        const body={message:'Update private chat metadata',content:Buffer.from(bodyText).toString('base64')};if(remote.sha)body.sha=remote.sha;
        // Re-check before each upload; a repository may have been made public.
        await privateRepo(false);
        if(!state.enabled||closed)break;
        await github.fetch(`/repos/${repo}/contents/${cloudPath(data.source,data.jid)}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        const current=load(file);if(current&&current.revision===data.revision){current.dirty=false;atomic(file,current)}
        count++;invalidateCache();
      }catch(e){failures.push(safeError(e));}
    }
    if(failures.length)throw Error(`تعذرت مزامنة ${failures.length} محادثة؛ بقيت البيانات محلياً. ${failures[0]}`);
    if(closed||!state.enabled)return {synced:count,pending:pending(),disabled:true};
    state.lastError='';state.lastSuccess=new Date().toISOString();saveConfig();return {synced:count,pending:pending()};
  }
  function pending(){let n=0;for(const file of localFiles())try{if(load(file)?.dirty)n++}catch{n++}return n}
  function captureKnownContacts(){
    if(!state.enabled||!contacts?.listContacts)return 0;
    let count=0;for(const n of numberResolver.list(owner)){if(!num(n?.id))continue;for(const c of contacts.listContacts(owner,{sourceNumberId:n.id}))if(captureContact(n.id,String(c.jid||''),c))count++;}return count;
  }
  function scheduleSync(delay=syncDelayMs){
    if(!state.enabled||closed||syncTimer||syncing)return;
    // A failure's backoff takes precedence over newly arriving messages.
    const wait=Math.max(delay,Math.max(0,Number(state.nextRetryAt||0)-Date.now()));
    syncTimer=setTimeout(()=>{syncTimer=null;runSync().catch(()=>{})},wait);syncTimer.unref?.();
  }
  async function runSync(){return serialized(async()=>{
    if(syncTimer){clearTimeout(syncTimer);syncTimer=null;}
    if(!state.enabled||closed)return {pending:pending(),disabled:true};
    syncing=true;
    try{
      state.lastAttempt=new Date().toISOString();state.nextRetryAt=null;saveConfig();
      try{captureKnownContacts();if(String(state.captureError||'').startsWith('تعذر أرشفة بعض الجهات:')){state.captureError='';saveConfig()}}catch(e){state.captureError='تعذر أرشفة بعض الجهات: '+safeError(e);try{saveConfig()}catch{}}
      try{const result=await syncNow();retryDelayMs=0;state.nextRetryAt=null;saveConfig();return result;}
      catch(e){retryDelayMs=Math.min(300000,retryDelayMs?retryDelayMs*2:retryInitialMs);state.nextRetryAt=Date.now()+retryDelayMs;state.lastError=safeError(e);saveConfig();throw e}
    } finally{syncing=false;if(state.enabled&&!closed&&pending())scheduleSync(retryDelayMs||syncDelayMs);}
  })}
  async function setEnabled(enabled){return serialized(async()=>{
    if(!enabled){state.enabled=false;state.nextRetryAt=null;retryDelayMs=0;if(syncTimer){clearTimeout(syncTimer);syncTimer=null;}saveConfig();return status()}
    await privateRepo(true);
    const numbers=numberResolver.list(owner); // Fail before enabling if ownership cannot be verified.
    state.enabled=true;state.lastError='';saveConfig();let restored=0,failed=0;
    for(const n of numbers){
      const source=n.id;for(const jid of log.chatsOf(owner,{sourceNumberId:source}))if(direct(jid))for(const msg of log.listMessages(owner,jid,60,{sourceNumberId:source}))try{if(capture(source,jid,msg))restored++}catch(e){failed++;state.captureError='تعذر استرجاع بعض السجل المحلي: '+safeError(e)}
    }
    if(failed)saveConfig();if(pending())scheduleSync(syncDelayMs);return {...status(),restored,failed};
  })}
  function status(){return {enabled:state.enabled,repo:state.repo,pending:pending(),lastError:[state.captureError,state.lastError].filter(Boolean).join(' · '),lastSuccess:state.lastSuccess,lastAttempt:state.lastAttempt||null,nextRetryAt:state.enabled?state.nextRetryAt||null:null}}
  async function read(source,jid){
    if(!num(source)||!supported(jid))return {records:[],warning:''};
    const local=load(localPath(source,jid))?.records||[];if(!state.repo)return {records:local,warning:''};
    try{
      const key=source+'\0'+jid,now=Date.now();let cache=remoteCache.get(key);
      if(!cache||cache.expires<=now){
        const generation=cacheGeneration;
        const promise=(async()=>{const repo=await privateRepo(false);return remoteRead(repo,source,jid)})();
        cache={promise,expires:now+15000};remoteCache.set(key,cache);
        promise.catch(()=>{if(remoteCache.get(key)===cache)remoteCache.delete(key)});
        promise.then(()=>{if(generation!==cacheGeneration&&remoteCache.get(key)===cache)remoteCache.delete(key)},()=>{});
        while(remoteCache.size>100)remoteCache.delete(remoteCache.keys().next().value);
      }
      const remote=await cache.promise;return {records:merge(remote.records,local),warning:''};
    } catch(e){return {records:local,warning:'تعذر جلب سجل GitHub: '+safeError(e)}}
  }
  // Save only an explicitly transcribed group message; normal group traffic is not archived.
  async function setTranscript(source,jid,id,text){return serialized(async()=>{
    if(!state.enabled)throw Error('فعّل أرشفة الشات أولاً لحفظ النص واسترجاعه');
    if(!num(source)||!supported(jid)||!id||String(id).length>256)throw Error('نطاق الرسالة غير صالح');
    text=String(text||'').trim();if(!text||text.length>40000)throw Error('النص فارغ أو طويل جداً');
    const existing=await read(source,jid);if(existing.warning)throw Error('تعذر قراءة الأرشيف؛ لم يُستبدل السجل');
    const raw=log.getMessage(owner,jid,id,{sourceNumberId:source});
    const record=existing.records.find(r=>String(r?.message?.id)===String(id));
    const entry=raw||record?.message;if(!entry||!['audio','ptt'].includes(entry.type)||entry.revoked||entry.viewOnce)throw Error('الرسالة الصوتية غير متاحة للأرشفة');
    const file=localPath(source,jid),data=load(file)||{version:1,owner,source,jid,revision:0,dirty:false,records:[]};
    if(data.source!==source||data.jid!==jid)throw Error('تعارض في نطاق الأرشيف');
    let index=data.records.findIndex(x=>String(x?.message?.id)===String(id));
    const previous=index>=0?data.records[index]:record;
    const message={...publicMessage(entry,jid,source),transcript:text,transcriptAt:Date.now()};
    const item={message,media:mediaReference(log,raw?.raw,jid,id)||previous?.media||null};
    if(index>=0)data.records[index]=item;else data.records.push(item);
    data.revision=(Number(data.revision)||0)+1;data.dirty=true;atomic(file,data);localSummaries.delete(file);invalidateCache();scheduleSync(syncDelayMs);
    return {text,transcriptAt:message.transcriptAt};
  })}
  // Legacy GitHub archives have opaque file names and no index. Discover each
  // file once, validate its owner/scope/hash and keep only summaries in memory.
  async function list(source){
    if(!num(source))return {chats:[],warning:'معرّف الرقم غير صالح'};
    let localErrors=0;const gatherLocal=()=>{const map=new Map(),files=localFiles(),present=new Set(files);for(const key of localSummaries.keys())if(!present.has(key))localSummaries.delete(key);for(const file of files)try{
      const stat=statSync(file),signature=String(stat.mtimeMs)+':'+stat.size;let entry=localSummaries.get(file);
      if(!entry||entry.signature!==signature){const d=load(file);let last=null;for(const row of d.records){const m=row?.message;if(m&&m.jid===d.jid&&m.sourceNumberId===d.source&&(!last||(Number(m.ts)||0)>(Number(last.ts)||0)))last=summaryMessage(m)}entry={signature,source:d.source,jid:d.jid,last,count:d.records.length,contact:safeContact(d.contact)};localSummaries.set(file,entry);}
      if(entry.source===source&&direct(entry.jid))map.set(entry.jid,entry);
    }catch{localErrors++}return map};
    const local=gatherLocal();let warning='',cloud=[];
    if(state.repo){
      try{
        let cached=discoveryCache.get(source),now=Date.now();
        if(!cached||cached.expires<=now){
          const generation=cacheGeneration;
          const promise=(async()=>{
            const repo=await privateRepo(false),meta=await github.fetch('/repos/'+repo),branch=encodeURIComponent(String(meta.default_branch||'main'));
            const tree=await github.fetch(`/repos/${repo}/git/trees/${branch}?recursive=1`);
            if(tree?.truncated||!Array.isArray(tree?.tree))throw Error('قائمة ملفات GitHub ناقصة');
            const prefix=`owners/${ownerDir}/`,items=tree.tree.filter(x=>x.type==='blob'&&typeof x.path==='string'&&x.path.startsWith(prefix)&&/^[a-f0-9]{64}\.json$/.test(x.path.slice(prefix.length)));
            if(items.length>1000)throw Error('الأرشيف أكبر من حد الفحص؛ لم تُعرض جميع المحادثات');
            let cursor=0,failed=0;const results=[];
            await Promise.all(Array.from({length:Math.min(3,items.length)},async()=>{while(cursor<items.length){const item=items[cursor++];try{
              const key=repo+'/'+item.path,revision=String(item.sha||'');let summary=remoteSummaries.get(key);
              if(!revision||!summary||summary.revision!==revision){
                const f=await github.fetch(`/repos/${repo}/contents/${item.path}`);
                if(f?.type!=='file'||f.encoding!=='base64'||typeof f.content!=='string'||f.content.length>1300000||Number(f.size)>950000)throw Error('invalid');
                const data=parse(Buffer.from(f.content.replace(/\s+/g,''),'base64').toString('utf8'));
                if(data?.version!==1||data.owner!==owner||!num(data.source)||!supported(data.jid)||!Array.isArray(data.records)||cloudPath(data.source,data.jid)!==item.path)throw Error('invalid');
                let latest=null,count=0;for(const row of data.records){const m=row?.message;if(!m||typeof m.id!=='string'||!m.id||m.id.length>256||m.jid!==data.jid||m.sourceNumberId!==data.source)throw Error('invalid');count++;if(!latest||(Number(m.ts)||0)>(Number(latest.ts)||0))latest=summaryMessage(m);}
                summary={revision,source:data.source,jid:data.jid,last:latest,count,contact:safeContact(data.contact)};
                if(revision){remoteSummaries.delete(key);remoteSummaries.set(key,summary);while(remoteSummaries.size>1000)remoteSummaries.delete(remoteSummaries.keys().next().value);}
              }
              if(summary.source===source && direct(summary.jid))results.push({jid:summary.jid,last:summary.last,count:summary.count,contact:summary.contact});
            }catch{failed++}}}));
            return {results,failed};
          })();
          cached={promise,expires:now+60000};discoveryCache.set(source,cached);
          promise.catch(()=>{if(discoveryCache.get(source)===cached)discoveryCache.delete(source)});
          promise.then(()=>{if(generation!==cacheGeneration&&discoveryCache.get(source)===cached)discoveryCache.delete(source)},()=>{});
        }
        const result=await cached.promise;cloud=result.results;if(result.failed)warning=`تعذر استعادة ${result.failed} ملف من الأرشيف؛ أعد المحاولة لاحقاً`;
      }catch(e){warning='تعذر جلب قائمة أرشيف GitHub: '+safeError(e)}
    }
    const map=new Map(cloud.map(c=>[c.jid,c]));
    for(const [jid,d] of local){const newest=d.last;
      const old=map.get(jid),last=old?.last&&(!newest||(Number(old.last.ts)||0)>(Number(newest.ts)||0))?old.last:newest;
      map.set(jid,{jid,last,count:Math.max(d.count,old?.count||0),contact:newerContact(old?.contact,d.contact)});
    }
    if(localErrors)warning=[warning,`تعذر قراءة ${localErrors} ملف محلي من الأرشيف`].filter(Boolean).join(' · ');
    return {chats:[...map.values()],warning};
  }
  async function clearLocal(){return serialized(async()=>{invalidateCache();localSummaries.clear();contactSnapshots.clear();let count=0;for(const f of localFiles()){unlinkSync(f);count++}for(const name of readdirSync(files))if(/^[a-f0-9]{64}\.json\.tmp-[a-f0-9]{12}$/.test(name))unlinkSync(join(files,name));return {removed:count}})}
  async function clearRemote(){return serialized(async()=>{
    state.enabled=false;saveConfig();invalidateCache();remoteSummaries.clear();contactSnapshots.clear();const repo=await privateRepo(false);
    const meta=await github.fetch('/repos/'+repo),branch=encodeURIComponent(String(meta.default_branch||'main'));
    const tree=await github.fetch(`/repos/${repo}/git/trees/${branch}?recursive=1`);
    if(tree?.truncated||!Array.isArray(tree?.tree))throw Error('قائمة GitHub ناقصة؛ لم يُحذف شيء');
    const prefix=`owners/${ownerDir}/`;
    const targets=tree.tree.filter(x=>x.type==='blob'&&x.path.startsWith(prefix)&&/^[a-f0-9]{64}\.json$/.test(x.path.slice(prefix.length)));
    let removed=0;try{for(const x of targets){await github.fetch(`/repos/${repo}/contents/${x.path}`,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Remove private chat archive',sha:x.sha})});removed++}}
    catch(e){state.lastError=`توقف تنظيف GitHub بعد حذف ${removed} ملف؛ قد تبقى ملفات. ${safeError(e)}`;saveConfig();throw Error(state.lastError)}
    for(const f of localFiles()){const data=load(f);data.dirty=false;atomic(f,data)}
    state.lastError='';saveConfig();invalidateCache();return {removed,enabled:false};
  })}
  const timer=setInterval(()=>{if(!state.enabled||closed)return;try{captureKnownContacts();if(String(state.captureError||'').startsWith('تعذر أرشفة بعض الجهات:')){state.captureError='';saveConfig()}}catch(e){state.captureError='تعذر أرشفة بعض الجهات: '+safeError(e);try{saveConfig()}catch{}}if(pending()&&Number(state.nextRetryAt||0)<=Date.now())scheduleSync(syncDelayMs)},intervalMs);timer.unref?.();
  if(state.enabled&&pending())scheduleSync(syncDelayMs);
  return {status,setEnabled,read,list,captureContact,setTranscript,runSync,isPending:(source,jid)=>Boolean(load(localPath(source,jid))?.dirty),clearLocal,clearRemote,close(){closed=true;clearInterval(timer);if(syncTimer)clearTimeout(syncTimer);syncTimer=null;log.chatEvents.off('entry',onEntry);invalidateCache();remoteSummaries.clear();localSummaries.clear();contactSnapshots.clear()}};
}
