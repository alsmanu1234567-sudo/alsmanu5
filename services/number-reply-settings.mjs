import {DEFAULTS,normalizeSettings,pauseState,describePause} from './general-settings.mjs';

// Uses the same durable, owner-verified envelope as scoped replies; no account
// general settings are inherited. Counters deliberately remain in RAM like the
// legacy service and reset on process restart.
export function createNumberReplySettings({store,now=Date.now}={}) {
  if(typeof store?.readSettings!=='function' || typeof store?.replaceSettings!=='function' || typeof now!=='function')throw new TypeError('scoped settings store required');
  const counters=new Map();
  const get=(uid,id)=>({...DEFAULTS,...store.readSettings(uid,id)});
  const save=(uid,id,patch={})=>{
    const next=normalizeSettings(patch,get(uid,id),{uid,sourceNumberId:id});
    return store.replaceSettings(uid,id,next);
  };
  const day=(uid,id)=>JSON.stringify([uid,id,new Date(now()).toISOString().slice(0,10)]);
  return Object.freeze({
    get,save,
    pause(uid,id,minutes,reason='') {const m=Number(minutes);if(!Number.isFinite(m)||m<=0||m>60*24*30)throw Error('مدة الإيقاف غير صالحة');return save(uid,id,{pausedUntil:now()+Math.round(m)*60000,pauseReason:String(reason||'').slice(0,60)});},
    resume:(uid,id)=>save(uid,id,{pausedUntil:0,pauseReason:''}),
    isPaused:(uid,id)=>pauseState(get(uid,id),now()).paused,
    describe:(uid,id)=>describePause(get(uid,id),now()),
    noteReply(uid,id){get(uid,id);const key=day(uid,id),value=(Number(counters.get(key))||0)+1;counters.set(key,value);return value;},
    replyCount(uid,id){get(uid,id);return Number(counters.get(day(uid,id)))||0;},
  });
}
