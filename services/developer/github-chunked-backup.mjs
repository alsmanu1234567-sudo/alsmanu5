// Large snapshots: create blobs, tree and commit first, then advance the branch
// once. A failed upload never publishes a partially written backup manifest.
import {createHash,randomBytes} from 'node:crypto';
import {MAX_COMPLETE_BACKUP_BYTES} from './settings-backup.mjs';

const CHUNK=512*1024;
const SHA=/^[a-f0-9]{40}$/;
const digest=b=>createHash('sha256').update(b).digest('hex');
const enc=s=>s.split('/').map(encodeURIComponent).join('/');
const body=o=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)});
const cleanSha=s=>{if(!SHA.test(String(s||'')))throw Error('استجابة GitHub غير صالحة');return s};

export async function pushChunked({github,repo,target,branch,content,message,metadata,overwrite=true}){
 const ref=String(branch||metadata?.default_branch||'');
 if(!ref)throw Error('تعذر تحديد فرع المستودع');
 const raw=Buffer.from(content,'utf8');
 if(raw.length>MAX_COMPLETE_BACKUP_BYTES)throw Error('النسخة تتجاوز الحد 128MB');
 const root=`/repos/${repo}`;
 const head=cleanSha((await github.fetch(`${root}/git/ref/heads/${enc(ref)}`))?.object?.sha);
 if(!overwrite){
  let existing=null;
  try { existing=await github.fetch(`${root}/contents/${enc(target)}?ref=${head}`); }
  catch(e){ if(!/not found|404/i.test(String(e?.message||'')))throw e; }
  if(existing)throw Error('يوجد ملف بهذا الاسم؛ اختر اسماً جديداً حفاظاً على النسخة الموجودة');
 }
 const base=await github.fetch(`${root}/git/commits/${head}`);const baseTree=cleanSha(base?.tree?.sha);
 const dir=target.split('/').slice(0,-1).join('/'),run=randomBytes(12).toString('hex');
 const prefix=(dir?dir+'/':'')+'.fw-backup-parts/'+run;
 const chunks=[], tree=[];
 for(let at=0,i=0;at<raw.length;at+=CHUNK,i++){
  const part=raw.subarray(at,at+CHUNK);
  const blob=await github.fetch(`${root}/git/blobs`,body({content:part.toString('base64'),encoding:'base64'}));
  const sha=cleanSha(blob?.sha),p=`${prefix}/${String(i).padStart(4,'0')}.bin`;
  chunks.push({sha,bytes:part.length,path:p});tree.push({path:p,mode:'100644',type:'blob',sha});
 }
 const manifest={format:'fw-settings-chunked',version:1,bytes:raw.length,digest:digest(raw),chunks};
 const manifestBlob=await github.fetch(`${root}/git/blobs`,body({content:Buffer.from(JSON.stringify(manifest)).toString('base64'),encoding:'base64'}));
 tree.push({path:target,mode:'100644',type:'blob',sha:cleanSha(manifestBlob?.sha)});
 const newTree=cleanSha((await github.fetch(`${root}/git/trees`,body({base_tree:baseTree,tree})))?.sha);
 const commit=cleanSha((await github.fetch(`${root}/git/commits`,body({message:String(message||'Backup user settings').slice(0,200),tree:newTree,parents:[head]})))?.sha);
 await github.fetch(`${root}/git/refs/heads/${enc(ref)}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({sha:commit,force:false})});
 return {repo,path:target,branch:ref,sha:manifestBlob.sha,bytes:raw.length,chunks:chunks.length,url:`https://github.com/${repo}/blob/${ref.split('/').map(encodeURIComponent).join('/')}/${target.split('/').map(encodeURIComponent).join('/')}`};
}

export async function pullChunked({github,repo,target,manifest}) {
 if(!manifest||manifest.format!=='fw-settings-chunked'||manifest.version!==1||!Number.isSafeInteger(manifest.bytes)||manifest.bytes<1||manifest.bytes>MAX_COMPLETE_BACKUP_BYTES||!/^[a-f0-9]{64}$/.test(String(manifest.digest||''))||!Array.isArray(manifest.chunks)||!manifest.chunks.length||manifest.chunks.length>256)throw Error('فهرس أجزاء النسخة غير صالح');
 const dir=target.split('/').slice(0,-1).join('/');
 const prefix=(dir?dir+'/':'')+'.fw-backup-parts/';
 const chunks=[];let sum=0,basePath='';
 for(let i=0;i<manifest.chunks.length;i++){
  const c=manifest.chunks[i];cleanSha(c?.sha);
  if(!Number.isInteger(c?.bytes)||c.bytes<1||c.bytes>CHUNK||typeof c.path!=='string'||!c.path.startsWith(prefix)||!new RegExp('^[a-f0-9]{24}/'+String(i).padStart(4,'0')+'\\.bin$').test(c.path.slice(prefix.length)))throw Error('مسار جزء النسخة غير صالح');
  const thisBase=c.path.slice(0,c.path.lastIndexOf('/'));if(basePath&&thisBase!==basePath)throw Error('أجزاء النسخة غير متطابقة');basePath=thisBase;
  sum+=c.bytes;if(sum>manifest.bytes)throw Error('حجم أجزاء النسخة غير مطابق');
  const data=await github.fetch(`/repos/${repo}/git/blobs/${c.sha}`);
  if(data?.encoding!=='base64'||typeof data.content!=='string')throw Error('تعذر قراءة جزء من GitHub');
  const bytes=Buffer.from(data.content.replace(/\s+/g,''),'base64');if(bytes.length!==c.bytes)throw Error('حجم جزء من النسخة غير مطابق');chunks.push(bytes);
 }
 if(sum!==manifest.bytes)throw Error('أجزاء النسخة ناقصة');
 const joined=Buffer.concat(chunks);if(digest(joined)!==manifest.digest)throw Error('بصمة النسخة غير مطابقة');
 return joined.toString('utf8');
}
