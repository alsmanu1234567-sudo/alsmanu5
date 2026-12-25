// Portable user-owned reply attachments and cached channel images.
// Only explicit references inside user data are read; session directories and
// arbitrary paths are never traversed. Local paths are re-created on restore.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {userMediaDir,replyMediaRoot,ensureNumberMediaDir} from '../reply-media.mjs';
import {channelMediaRoot} from '../channel-search.mjs';
import {checksum,MAX_COMPLETE_BACKUP_BYTES} from './settings-backup.mjs';

const MAX_FILE = 40 * 1024 * 1024;
const PREFIX = 'backup-asset:';
const ASSET_ID = /^[a-f0-9]{64}\.[a-z0-9]{1,10}$/;
const hash = b => createHash('sha256').update(b).digest('hex');
const inside=(root,file)=>file===root || file.startsWith(root+path.sep);
const extFor=p=>{const e=path.extname(p).slice(1).toLowerCase();return /^[a-z0-9]{1,10}$/.test(e)?e:'bin'};

function readOwned(root, requested, {allowRootSymlink=false} = {}) {
  const resolved=path.resolve(requested);
  const absRoot=path.resolve(root);
  if (!inside(absRoot,resolved) || absRoot===resolved) throw Error('مرجع وسيط خارج مجلد المستخدم؛ لم تنشأ النسخة');
  let actualRoot,actual,st;
  try {
    if (!allowRootSymlink && fs.lstatSync(absRoot).isSymbolicLink()) throw Error('مجلد وسائط المستخدم رابط غير آمن');
    actualRoot=fs.realpathSync(absRoot);
    actual=fs.realpathSync(resolved);
    st=fs.statSync(actual);
  } catch (e) {
    if (e.code === 'ENOENT') {
      const error=Error('ملف وسيط مفقود: '+path.basename(resolved));error.code='BACKUP_MEDIA_MISSING';throw error;
    }
    if (e.code === 'EACCES' || e.code === 'EPERM') throw Error('لا توجد صلاحية لقراءة ملف الوسيط: '+path.basename(resolved));
    throw e;
  }
  if (!inside(actualRoot,actual) || !st.isFile()) throw Error('مرجع الوسيط غير آمن');
  if (st.size>MAX_FILE) throw Error('ملف وسيط أكبر من الحد 40MB: '+path.basename(resolved));
  const bytes=fs.readFileSync(actual);
  if (bytes.length!==st.size) throw Error('تغيّر ملف الوسيط أثناء إنشاء النسخة؛ حاول مجدداً');
  return bytes;
}

// Some deployments persisted channel-images at project root / external root,
// while the running image endpoint used data/channel-images. Read only the
// exact referenced filename from these known roots; never search arbitrary paths.
function readChannelBackupImage(name) {
  const roots=[channelMediaRoot(),path.resolve('channel-images')];
  if (process.env.BOT_EXTERNAL_DEPS_DIR?.trim()) roots.push(path.resolve(process.env.BOT_EXTERNAL_DEPS_DIR.trim(),'channel-images'));
  for (const root of new Set(roots)) {
    try { return readOwned(root,path.join(root,name),{allowRootSymlink:true}); }
    catch(e) { if(e.code!=='BACKUP_MEDIA_MISSING') throw e; }
  }
  const error=Error('تعذر العثور على صورة القناة '+name+' في مجلدات صور القنوات المعروفة على الخادم. قد يعرض المتصفح نسخة مخزّنة؛ أعد تحميل الصورة أو أصلح صورة القناة ثم أعد المحاولة.');
  error.code='BACKUP_MEDIA_MISSING';throw error;
}

function walk(value, visitor, key='', depth=0) {
  if (depth>64) throw Error('تداخل البيانات تجاوز الحد الآمن');
  if (typeof value==='string') {
    const replaced=visitor(value,key);
    if (replaced!==value) return replaced;
    // Rich replies store nested cards/album/steps as a JSON string.
    if (value.includes('local:') || value.includes(PREFIX) || ((value.includes('imageLocal') || value.includes('localImage')) && value.includes('/'))) {
      try {
        const parsed=JSON.parse(value);
        if (parsed && typeof parsed==='object') return JSON.stringify(walk(parsed,visitor,'',depth+1));
      } catch (e) { if (e instanceof SyntaxError) return value; throw e; }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(v=>walk(v,visitor,'',depth+1));
  if (value && typeof value==='object') {
    const out={};for(const [k,v] of Object.entries(value)) { if (['__proto__','constructor','prototype'].includes(k)) continue; out[k]=walk(v,visitor,k,depth+1); }return out;
  }
  return value;
}

export function packBackupMedia(snapshot) {
  if (Number(snapshot?.version)!==2) throw Error('نسخة الوسائط تحتاج الإصدار 2');
  const out=structuredClone(snapshot),assets={},warnings=[];let total=0;
  const store=(root,file,channelImage=false)=>{
    const b=channelImage ? readChannelBackupImage(path.basename(file)) : readOwned(root,file),id=hash(b)+'.'+extFor(file);
    if (!assets[id]) { total+=b.length;if(total>80*1024*1024)throw Error('إجمالي المرفقات أكبر من 80MB؛ قسّم النسخة');assets[id]={size:b.length,data:b.toString('base64')}; }
    return PREFIX+id;
  };
  for(const [uid,row] of Object.entries(out.users||{})) {
    if (!/^[a-zA-Z0-9_-]+$/.test(uid) || ['__proto__','constructor','prototype'].includes(uid)) throw Error('معرّف مستخدم غير صالح للوسائط');
    const root=userMediaDir(uid);
    const visitor=(value,key)=>{
      if (value.startsWith('local:')) return store(root,value.slice(6));
      if (['imageLocal','localImage'].includes(key) && path.isAbsolute(value)) return store(root,value);
      return value;
    };
    if (row.replies) row.replies=walk(row.replies,visitor);
    if (row.numberReplyProfiles) row.numberReplyProfiles=row.numberReplyProfiles.map(profile=>{
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(profile?.numberId||''))) throw Error('معرّف رقم وسائط الردود غير صالح');
      const numberRoot=userMediaDir(uid,profile.numberId);
      const visitNumber=(value,key)=>{
        if (value.startsWith('local:') || (['imageLocal','localImage'].includes(key) && path.isAbsolute(value))) {
          if (!ensureNumberMediaDir(uid,profile.numberId)) throw Error('مجلد وسائط الرقم مفقود');
          return store(numberRoot,value.startsWith('local:')?value.slice(6):value);
        }
        return value;
      };
      return walk(profile,visitNumber);
    });
    if (row.messages) row.messages=walk(row.messages,visitor);
    if (row.groupGuard && Object.keys(row.groupGuard).length) {
      warnings.push('صور بطاقات حماية المجموعات المخصصة لا تدخل النسخة؛ أعد رفعها يدوياً');
      for (const cfg of Object.values(row.groupGuard)) if (cfg && typeof cfg === 'object') delete cfg.cards;
    }
    if (row.forwarding?.channels) row.forwarding.channels=row.forwarding.channels.map(c=>{
      const next={...c};
      if (next.pictureFile) {
        const name=String(next.pictureFile);
        if (!/^[a-zA-Z0-9_-]+\.img$/.test(name)) throw Error('اسم صورة قناة غير صالح');
        try {
          next.pictureFile=store(channelMediaRoot(),path.join(channelMediaRoot(),name),true);
        } catch (error) {
          if (error.code !== 'BACKUP_MEDIA_MISSING') throw error;
          delete next.pictureFile;
          // Do not restore a local URL whose backing file was not included.
          if (typeof next.picture === 'string' && next.picture.startsWith('/api/fw/channel/image/')) delete next.picture;
          warnings.push(`تُخطّيت صورة قناة مفقودة (${String(next.name || next.id || 'قناة').slice(0,120)}): ${name}`);
          if (next.picture) warnings.push('صورة قناة برابط فقط؛ قد لا تبقى متاحة عند الاستعادة');
        }
      } else if (next.picture) warnings.push('صورة قناة برابط فقط؛ قد لا تبقى متاحة عند الاستعادة');
      return next;
    });
  }
  out.assets=assets;out.mediaSummary={files:Object.keys(assets).length,bytes:total,warnings:[...new Set(warnings)]};
  out.checksum=checksum(out);
  if(Buffer.byteLength(JSON.stringify(out))>MAX_COMPLETE_BACKUP_BYTES)throw Error('النسخة أكبر من الحد 128MB');
  return out;
}

export function hydrateBackupMedia(snapshot, {resolveNumberId} = {}) {
  if (Number(snapshot?.version)!==2) return structuredClone(snapshot);
  const out=structuredClone(snapshot), assets=out.assets||{},decoded=new Map();let total=0;
  if (!assets || typeof assets!=='object' || Array.isArray(assets)) throw Error('مرفقات النسخة غير صالحة');
  for (const [id,entry] of Object.entries(assets)) {
    if (!ASSET_ID.test(id) || typeof entry?.data!=='string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(entry.data)) throw Error('مرفق غير صالح في النسخة');
    const buf=Buffer.from(entry.data,'base64'); total+=buf.length;
    if(buf.length!==entry.size || buf.length>MAX_FILE || total>80*1024*1024 || hash(buf)!==id.slice(0,64)) throw Error('بصمة مرفق أو حجمه غير مطابق');
    decoded.set(id,buf);
  }
  // Validate every reference before writing anything.
  const writes=new Map();
  for(const [uid,row] of Object.entries(out.users||{})) {
    if (!/^[a-zA-Z0-9_-]+$/.test(uid) || ['__proto__','constructor','prototype'].includes(uid)) throw Error('معرّف مستخدم غير صالح للوسائط');
    const replyRoot=userMediaDir(uid);
    const visitor=(value,key)=>{
      if (!value.startsWith(PREFIX)) return value;
      const id=value.slice(PREFIX.length), bytes=decoded.get(id);
      if (!ASSET_ID.test(id)||!bytes) throw Error('مرفق رد مفقود من النسخة');
      const dest=path.join(replyRoot,id);writes.set(dest,{root:replyRoot,bytes});
      return 'local:'+dest;
    };
    if(row.replies) row.replies=walk(row.replies,visitor);
    if(row.numberReplyProfiles) row.numberReplyProfiles=row.numberReplyProfiles.map(profile=>{
      const numberId=typeof resolveNumberId==='function' ? resolveNumberId(uid,String(profile?.phone||'')) : null;
      const numberRoot=numberId ? userMediaDir(uid,numberId) : null;
      const visitNumber=(value,key)=>{
        if(!value.startsWith(PREFIX))return value;
        const id=value.slice(PREFIX.length),bytes=decoded.get(id);
        if(!ASSET_ID.test(id)||!bytes)throw Error('مرفق رد رقم مفقود من النسخة');
        if(!numberRoot)return value; // Missing number will be reported and skipped, never rebound.
        const dest=path.join(numberRoot,id);writes.set(dest,{root:numberRoot,bytes,uid,numberId});
        return 'local:'+dest;
      };
      return walk(profile,visitNumber);
    });
    if(row.messages) row.messages=walk(row.messages,visitor);
    if(row.forwarding?.channels) row.forwarding.channels=row.forwarding.channels.map(c=>{
      const next={...c};if(String(next.pictureFile||'').startsWith(PREFIX)){
        const id=next.pictureFile.slice(PREFIX.length),bytes=decoded.get(id);
        if(!ASSET_ID.test(id)||!bytes)throw Error('صورة قناة مفقودة من النسخة');
        const name=id.slice(0,64)+'.img',root=channelMediaRoot(),dest=path.join(root,name);
        writes.set(dest,{root,bytes});next.pictureFile=name;next.picture='/api/fw/channel/image/'+encodeURIComponent(name);
      }return next;
    });
  }
  for(const [file,{root,bytes,uid,numberId}] of writes){
    if(numberId) ensureNumberMediaDir(uid,numberId,{create:true});
    else fs.mkdirSync(root,{recursive:true,mode:0o700});
    const isChannelRoot=path.resolve(root)===path.resolve(channelMediaRoot());
    if (!isChannelRoot && fs.lstatSync(root).isSymbolicLink()) throw Error('مجلد الوسائط غير آمن');
    if (!isChannelRoot) {
      const parentReal=fs.realpathSync(replyMediaRoot()), rootReal=fs.realpathSync(root);
      if (fs.lstatSync(root).isSymbolicLink() || !inside(parentReal,rootReal)) throw Error('مجلد وسائط المستخدم غير آمن');
    }
    const realRoot=fs.realpathSync(root),parent=fs.realpathSync(path.dirname(file));
    if(!inside(realRoot,parent))throw Error('مسار حفظ المرفق غير آمن');
    try { fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600}); }
    catch(e){
      if(e.code!=='EEXIST')throw e;
      const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||hash(fs.readFileSync(file))!==hash(bytes))throw Error('ملف مرفق موجود بمحتوى مختلف؛ لم تُستبدل البيانات');
    }
  }
  delete out.assets;delete out.mediaSummary;out.checksum=checksum(out);return out;
}
