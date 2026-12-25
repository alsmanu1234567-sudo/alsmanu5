import {createAutoReplyWebService} from '../dist/auto-reply-web.mjs';
import {typingSettings,validateTypingSettings} from './reply-typing.mjs';
import {createNumberReplySettings} from './number-reply-settings.mjs';
import {previewReplyMatch} from './reply-match-preview.mjs';

// Scoped adapter for the existing reply-editor validation, to avoid changing
// validation or message formats for individual reply types. Not yet wired to
// HTTP or the live WhatsApp dispatcher.
export function createNumberReplyWebService({store,numberResolver,settingsStore=null,getNumberReplyStat=()=>0,...deps}={}) {
  if(typeof store?.read!=='function' || typeof store?.replace!=='function' || typeof numberResolver?.resolve!=='function' || !deps.inMemoryDB)
    throw new TypeError('verified scoped reply dependencies required');
  const settings=settingsStore || createNumberReplySettings({store});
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
      bound.getSettings=value=>{ensureOwner(value);return {settings:settings.get(uid,id),pause:settings.describe(uid,id),usedToday:settings.replyCount(uid,id)};};
      bound.saveSettings=(value,input)=>{ensureOwner(value);return {settings:settings.save(uid,id,input),pause:settings.describe(uid,id)};};
      bound.pause=(value,minutes,reason)=>{ensureOwner(value);if(Number(minutes)===0)settings.resume(uid,id);else settings.pause(uid,id,minutes,reason);return {pause:settings.describe(uid,id)};};
      bound.exportJSON=value=>{ensureOwner(value);return {format:'alsmanu-replies-json',version:1,createdAt:new Date().toISOString(),sourceNumberId:id,replies:store.read(uid,id),settings:{general:settings.get(uid,id),typing:bound.typing(uid)},notice:'الوسائط المحلية ليست مرفقة بهذا الملف'};};
      bound.previewMatch=(value,input={})=>{
        ensureOwner(value);const config=settings.get(uid,id),now=new Date(),db={};
        db[`greply_${uid}_${now.toDateString()}`]=settings.replyCount(uid,id);
        const result=previewReplyMatch({replies:store.read(uid,id),db,uid,text:input.text,kind:input.kind,chat:input.chat,sender:input.sender,fromMe:input.fromMe===true,known:input.known===true,paused:settings.isPaused(uid,id),globalLimit:Number(config.dailyGlobalLimit)||0,now});
        return {...result,notice:result.notice+' عدادات الردود الفردية غير متصلة بالمحرك بعد.'};
      };
      return Object.freeze(bound);
    },
  });
}
