import {createAutoReplyWebService} from '../dist/auto-reply-web.mjs';
import {typingSettings,validateTypingSettings} from './reply-typing.mjs';

// Scoped adapter for the existing reply-editor validation, to avoid changing
// validation or message formats for individual reply types. Not yet wired to
// HTTP or the live WhatsApp dispatcher.
export function createNumberReplyWebService({store,numberResolver,getNumberReplyStat=()=>0,...deps}={}) {
  if(typeof store?.read!=='function' || typeof store?.replace!=='function' || typeof numberResolver?.resolve!=='function' || !deps.inMemoryDB)
    throw new TypeError('verified scoped reply dependencies required');
  return Object.freeze({
    forNumber(uid,id) {
      if(typeof uid!=='string' || typeof id!=='string')throw Error('اختر رقم الردود');
      const check=()=>{
        const ctx=numberResolver.resolve(uid,id,{requireConnected:false});
        if(!ctx || String(ctx.uid)!==uid || ctx.numberId!==id)throw Error('الرقم غير تابع للحساب');
      };
      check();
      const ensureOwner=value=>{if(String(value)!==uid)throw Error('مالك الردود غير مطابق');check();};
      const scopedDb=Object.create(deps.inMemoryDB);
      scopedDb.autoReplies=Object.freeze({set(value,replies){ensureOwner(value);store.replace(uid,id,replies);return this;}});
      const service=createAutoReplyWebService({
        ...deps,
        inMemoryDB:scopedDb,
        mediaNumberId:id,
        getUserReplies:value=>{ensureOwner(value);return store.read(uid,id);},
        getReplyStat:(value,replyId)=>{ensureOwner(value);return getNumberReplyStat(uid,id,replyId);},
        persistReplies:()=>{}, // store.replace commits before returning
        // Old group cache is account-wide and cannot prove membership in this number.
        getGroupsForExclusion:()=>[],
      });
      const bound={};
      for(const [name,fn] of Object.entries(service)) {
        if(name==='templates' || name==='applyTemplate') {bound[name]=fn;continue;}
        bound[name]=(...args)=>{
          ensureOwner(args[0]);
          if(name==='delay' && args[1]!==id)throw Error('إعداد رقم آخر خارج النطاق المحدد');
          return fn(...args);
        };
      }
      // Typing settings belong to the number, not the account-wide record.
      bound.typing=value=>{
        ensureOwner(value);
        const records=deps.getUserNumbers(uid), matches=records.filter(n=>n?.id===id);
        if(matches.length!==1)throw Error('تعذر قراءة إعدادات الرقم');
        return typingSettings({autoReplyTyping:matches[0].autoReplyTyping});
      };
      bound.saveTyping=(value,input)=>{
        ensureOwner(value);const settings=validateTypingSettings(input);
        if(typeof deps.updateNumber!=='function' || !deps.updateNumber(uid,id,{autoReplyTyping:settings}))throw Error('تعذر حفظ إعدادات الرقم');
        return settings;
      };
      return Object.freeze(bound);
    },
  });
}
