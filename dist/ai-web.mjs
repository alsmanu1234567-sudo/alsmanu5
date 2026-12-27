import {listFreeNvidiaModels, discoverNvidiaModels, keyFingerprint} from '../services/ai/nvidia-discovery.mjs';
import {createWhatsAppNumberResolver} from '../services/whatsapp-number-context.mjs';
const split=v=>Array.isArray(v)?v:String(v||'').split(/[\n,،]+/);
const clean=(v,max,label)=>{const s=String(v||'').trim();if(s.length>max)throw Error(`${label} طويل جداً`);return s};
export function createAiWebService({getUser,saveUser,getUserNumbers,updateNumber,ai,clearMemory,listFree=listFreeNvidiaModels,discover=discoverNvidiaModels,inMemoryDB=null}) {
 // Resolve only owned, verified live numbers. Never take the first stale alias.
 const numberResolver=inMemoryDB?.sessions ? createWhatsAppNumberResolver({getUserNumbers,sessions:inMemoryDB.sessions}) : null;
 function pickTestSocket(uid,id,{optional=false}={}) {
   if(!numberResolver){if(optional)return null;throw Error('تعذّر التحقق من رقم واتساب المتصل');}
   if(id)return numberResolver.resolve(String(uid),String(id),{requireConnected:true}).socket;
   if(!numberResolver.autoSelectionSafe(String(uid)))throw Error('تعذّر تحديد الرقم بأمان؛ اختر رقماً متصلاً');
   const live=numberResolver.list(String(uid)).filter(n=>n.connected);
   if(live.length>1)throw Error('اختر رقم واتساب المتصل للاختبار');
   if(!live.length){if(optional)return null;throw Error('لا يوجد رقم واتساب متصل يمكن التحقق منه');}
   return numberResolver.resolve(String(uid),live[0].id,{requireConnected:true}).socket;
 }
 const cache=new Map(),jobs=new Map();
 const getKey=uid=>ai.getNvidiaKey(String(uid))||'';
 function number(uid,id){const n=getUserNumbers(String(uid)).find(x=>String(x.id)===String(id));if(!n)throw Error('الرقم غير موجود');return n}
 function overview(uid){uid=String(uid);const u=getUser(uid),key=getKey(uid),saved=u.aiDiscoveredModels;return {hasKey:!!key,personalKey:!!u.nvidiaKey,model:ai.getUserSelectedModel(uid),systemPrompt:u.aiSystemPrompt||'',temperature:typeof u.aiTemperature==='number'?u.aiTemperature:0.7,maxTokens:typeof u.aiMaxTokens==='number'?u.aiMaxTokens:300,blacklist:u.aiBlacklist||[],stats:u.aiStats||{requests:0,tokens:0},scan:saved?.keyFingerprint===keyFingerprint(key)&&saved.checkedAt?{checkedAt:saved.checkedAt,tested:saved.tested,count:saved.models?.length||0}:null,numbers:getUserNumbers(uid).filter(n=>n.hiddenFromNumberUi!==true).map(n=>({id:n.id,number:n.number,label:n.label,connected:!!numberResolver?.list(uid).find(x=>x.id===n.id)?.connected,aiEnabled:!!n.aiEnabled,aiPrompt:n.aiPrompt||'',aiSchedule:n.aiSchedule||null,aiTargets:n.aiTargets||[],aiGroups:n.aiGroups||[]})),metaAi:{enabled:u.metaAiEnabled!==false,ok:Number(u.aiStats?.metaAi||0)}}}
 async function models(uid,{refresh=false}={}){uid=String(uid);const key=getKey(uid);if(!key)throw Error('أضف مفتاح NVIDIA أولاً لجلب النماذج');const fp=keyFingerprint(key),saved=getUser(uid).aiDiscoveredModels;
   if(!refresh&&saved?.keyFingerprint===fp&&Array.isArray(saved.models)&&saved.checkedAt)return {models:saved.models,verified:true,checkedAt:saved.checkedAt,tested:saved.tested};
   const c=cache.get(uid);if(!refresh&&c?.fp===fp&&Date.now()-c.at<15*60*1000)return {models:c.models,verified:false};
   const result=await listFree(key);if(keyFingerprint(getKey(uid))!==fp)throw Error('تغيّر المفتاح؛ أعد جلب النماذج');cache.set(uid,{fp,at:Date.now(),models:result});return {models:result,verified:false};
 }
 function scan(uid){uid=String(uid);const key=getKey(uid);if(!key)throw Error('أضف مفتاح NVIDIA أولاً');const active=jobs.get(uid);if(active?.state==='running')return {...active};const fp=keyFingerprint(key),job={state:'running',done:0,total:0};jobs.set(uid,job);
  Promise.resolve().then(()=>discover(key,{onProgress:(done,total)=>{job.done=done;job.total=total}})).then(result=>{if(keyFingerprint(getKey(uid))!==fp)throw Error('تغيّر المفتاح أثناء الفحص، لم تُحفظ النتائج');saveUser(uid,{aiDiscoveredModels:{keyFingerprint:fp,models:result.models,tested:result.tested,checkedAt:Date.now()}});job.state='done';job.count=result.models.length;job.total=result.tested;cache.delete(uid)}).catch(err=>{job.state='error';job.error=String(err?.message||'فشل الفحص')});return {...job};
 }
 return {overview,models,scan,scanStatus:uid=>({...jobs.get(String(uid))||{state:'idle'}}),
  saveKey(uid,value){uid=String(uid);const key=clean(value,500,'المفتاح');if(!/^nvapi-\S{14,}$/.test(key))throw Error('مفتاح NVIDIA غير صالح');ai.setUserNvidiaKey(uid,key);cache.delete(uid);return overview(uid)},
  deleteKey(uid){uid=String(uid);ai.setUserNvidiaKey(uid,null);cache.delete(uid);return overview(uid)},
  async select(uid,id){uid=String(uid);const m=await models(uid);const c=cache.get(uid);const cached=c?.fp===keyFingerprint(getKey(uid))&&Date.now()-c.at<15*60*1000?c.models:[];if(!m.models.some(x=>x.id===id)&&!cached.some(x=>x.id===id))throw Error('النموذج غير موجود في القائمة الحالية؛ حدّث القائمة');ai.setUserModel(uid,id);return {ok:true}},
  settings(uid,input){uid=String(uid);const temp=Number(input.temperature),max=Number(input.maxTokens);if(!Number.isFinite(temp)||temp<0||temp>2||!Number.isInteger(max)||max<50||max>4000)throw Error('الإبداع بين 0 و2 وطول الرد بين 50 و4000');const words=split(input.blacklist).map(x=>clean(x,100,'الكلمة')).filter(Boolean);if(words.length>50)throw Error('الحد الأقصى 50 كلمة');saveUser(uid,{aiSystemPrompt:clean(input.systemPrompt,2000,'البرومبت'),aiTemperature:temp,aiMaxTokens:max,aiBlacklist:words});return {ok:true}},
  hideOfflineNumber(uid,id){
    uid=String(uid);const n=number(uid,id);
    if(!numberResolver)throw Error('تعذّر التحقق من حالة الرقم');
    const ctx=numberResolver.resolve(uid,String(id));
    if(ctx.connected)throw Error('لا يمكن إخفاء رقم متصل؛ افصله صراحةً أولاً');
    // Hide only this explicitly selected number; keep its stored configuration.
    // Recheck duplicate account entries before touching the account list.
    const account=getUser(uid)||{}, stored=account.whatsappNumbers;
    const digits=ctx.phone.replace(/\D/g,''), same=x=>String(x?.number||'').replace(/\D/g,'')===digits;
    if(Array.isArray(stored) && stored.filter(same).length>1)throw Error('سجل الرقم مكرر؛ تعذر إخفاؤه بأمان');
    if(!updateNumber(uid,n.id,{hiddenFromNumberUi:true}))throw Error('تعذر إخفاء الرقم');
    if(Array.isArray(stored) && stored.some(same))saveUser(uid,{whatsappNumbers:stored.filter(x=>!same(x))});
    return {ok:true};
  },
  saveNumber(uid,id,input){uid=String(uid);number(uid,id);if(typeof input.aiEnabled!=='boolean')throw Error('حالة الرقم غير صالحة');/* Native Meta يعمل فقط بعد اكتشاف JID @bot؛ لا يوجد HTTP fallback. */const targets=split(input.aiTargets).map(x=>String(x).trim()).filter(Boolean).map(x=>x.replace(/\D/g,''));if(targets.length>100||targets.some(x=>x.length<7||x.length>15))throw Error('أدخل أرقاماً دولية صحيحة');const groups=split(input.aiGroups).map(x=>String(x).trim()).filter(Boolean);if(groups.length>100||groups.some(x=>!/^[A-Za-z0-9._:-]{3,128}@g\.us$/.test(x)))throw Error('أدخل معرفات مجموعات صحيحة');let schedule=null;if(input.scheduleFrom||input.scheduleTo){const t=/^(?:[01]\d|2[0-3]):[0-5]\d$/;if(!t.test(input.scheduleFrom)||!t.test(input.scheduleTo))throw Error('أدخل بداية ونهاية الجدول');schedule={from:input.scheduleFrom,to:input.scheduleTo}}const patch={aiEnabled:input.aiEnabled,aiPrompt:clean(input.aiPrompt,2000,'برومبت الرقم'),aiTargets:targets,aiGroups:groups,aiSchedule:schedule};if(!updateNumber(uid,id,patch))throw Error('تعذّر حفظ إعداد الرقم');return {ok:true}},
  // A per-owner, per-number and per-chat conversation; the selected live socket
  // is injected by the already authenticated chat route, never guessed here.
  async chatReply(uid,{text,contextText='',conversationKey,sock}){
    uid=String(uid);const msg=clean(text,4000,'السؤال');if(!msg)throw Error('اكتب سؤالك أولاً');
    const context=clean(contextText,4000,'نص الرسالة');
    if(!conversationKey || !sock)throw Error('تعذّر التحقق من جلسة الشات');
    const body=context ? `الرسالة المراد الرد عليها:\n${context}\n\nطلب المستخدم: ${msg}` : msg;
    const result=await ai.getAiReply(uid,getUser(uid)?.aiSystemPrompt||null,'مستخدم',body,conversationKey,{sock,historyLimit:30});
    if(!result)throw Error('لم يصل رد من الذكاء. تحقق من مفتاح NVIDIA أو اتصال وتوفر Meta AI للرقم المحدد.');
    return {reply:String(result).slice(0,12000)};
  },
  async test(uid,text,numberId){uid=String(uid);const msg=clean(text,2000,'رسالة الاختبار');if(!msg)throw Error('أدخل رسالة الاختبار');const sock=pickTestSocket(uid,numberId,{optional:!!getKey(uid)});const result=await ai.getAiReply(uid,getUser(uid).aiSystemPrompt||null,'مستخدم',msg,`webtest_${uid}_${numberId||'unique'}`,{sock});if(!result)throw Error('لم يرد Native Meta Bot أو NVIDIA. تحقق من JID @bot واتصال الرقم.');return {reply:result,via:getKey(uid)?'nvidia':'native-bot'}},
  clear(uid){return {count:clearMemory(String(uid))}},
  // [META-AI-WEB v8.21.0] تفعيل/إيقاف ذكاء ميتا (بلا مفتاح) من لوحة الويب

  metaAi(uid,enabled){uid=String(uid);if(typeof enabled!=='boolean')throw Error('حالة غير صالحة');saveUser(uid,{metaAiEnabled:enabled});return {ok:true,enabled}},
  async metaAiTest(uid,numberId){uid=String(uid);const sock=pickTestSocket(uid,numberId);const asst=await import('./lib/meta-assistant.mjs');const target=asst.confirmedAssistant(uid)||null;const jids=target?[target]:asst.trustedAssistantCandidates(uid).map(c=>c.jid).slice(0,2);const mod=await import('../services/ai/meta-ai-provider.mjs');const client=mod.createMetaAiClient({sock,jids,userId:uid,timeoutMs:25000,onHit:(jid)=>{try{asst.confirmAssistant(uid,jid)}catch{}}});let reply=target?await client.ask('اكتب جملة قصيرة بالعربية تقول: تم اختبار الاتصال بنجاح.',{only:target}):null;let usedJid=target;if(!reply&&!target){const hit=await client.probe({perChatTimeoutMs:25000});if(hit){asst.confirmAssistant(uid,hit.jid);usedJid=hit.jid;reply=hit.reply}}if(!jids.length)throw Error('لم تُكتشف محادثة Meta AI موثوقة؛ افتحها على الهاتف المرتبط ثم أعد الاختبار. لا تُستخدم محادثات @bot المجهولة تلقائياً.');if(!reply) throw Error('لم يصل رد فعلي من Meta AI. قد لا يدعم اتصال المكتبة الحالي إرسال رسائل البوت أو قد لا تكون الميزة متاحة للحساب.');const u=getUser(uid)||{},st=u.aiStats||{};saveUser(uid,{aiStats:{...st,metaAi:(st.metaAi||0)+1,lastAt:Date.now()}});return {ok:true,reply,jid:usedJid,via:'native-bot'}}
 };
}
