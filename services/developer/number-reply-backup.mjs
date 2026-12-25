// Backup and merge only by verified owner + unique phone, never by list position.
import {mergeReplies} from './settings-backup.mjs';
export function createNumberReplyBackup({getUserNumbers,store}={}) {
  if(typeof getUserNumbers!=='function' || !store)throw TypeError('number store required');
  const clean=v=>String(v||'').replace(/\D/g,'');
  const records=uid=>{const rows=getUserNumbers(String(uid));if(!Array.isArray(rows))throw Error('تعذر قراءة أرقام الحساب');return rows;};
  function collect(uid) {
    const numbers=records(uid),out=[];
    for(const n of numbers) {
      const phone=clean(n.number);
      if(!/^\d{7,20}$/.test(phone) || !n.id)throw Error('هوية رقم غير صالحة؛ لم تنشأ نسخة ردود الأرقام');
      if(numbers.filter(r=>clean(r?.number)===phone).length!==1)throw Error('رقم مكرر؛ لم تنشأ النسخة حتى لا تختلط الردود');
      const replies=store.read(String(uid),n.id),settings=store.readSettings(String(uid),n.id);
      if(replies.length || Object.keys(settings).length)out.push({phone,numberId:n.id,replies,settings});
    }
    return out;
  }
  function resolveId(uid,phone) {
    if(!/^\d{7,20}$/.test(String(phone||''))) return null;
    const matches=records(uid).filter(n=>clean(n?.number)===phone);
    return matches.length===1 && typeof matches[0].id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(matches[0].id) ? matches[0].id : null;
  }
  function restore(uid,profiles) {
    if(!Array.isArray(profiles) || profiles.length>1000)throw Error('ردود الأرقام في النسخة غير صالحة');
    const numbers=records(uid),seen=new Set(),skipped=[];let total=0;
    // Validate all entries and ownership before any write.
    const work=profiles.map(profile=>{
      const phone=String(profile?.phone||'');
      if(!/^\d{7,20}$/.test(phone)||seen.has(phone)||!Array.isArray(profile.replies)||profile.replies.some(r=>!r||typeof r!=='object'||Array.isArray(r)) || (profile.settings!==undefined&&(!profile.settings||typeof profile.settings!=='object'||Array.isArray(profile.settings))))throw Error('ردود رقم في النسخة غير صالحة أو مكررة');
      seen.add(phone);const matches=numbers.filter(n=>clean(n?.number)===phone);
      if(matches.length!==1 || !matches[0].id){skipped.push(phone);return null;}
      const id=matches[0].id,existing=store.read(String(uid),id),settings=store.readSettings(String(uid),id);
      const merged=mergeReplies(existing,profile.replies);
      const safeSettings={};for(const [k,v] of Object.entries(profile.settings||{}))if(!['__proto__','constructor','prototype'].includes(k))safeSettings[k]=v;
      return {id,merged,settings:{...safeSettings,...settings},added:merged.length-existing.length};
    }).filter(Boolean);
    for(const item of work){store.replace(String(uid),item.id,item.merged);store.replaceSettings(String(uid),item.id,item.settings);total+=item.added;}
    return {replies:total,skipped};
  }
  return {collect,restore,resolveId};
}
