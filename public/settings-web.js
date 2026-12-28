// Settings screen uses the authenticated owner API; no GitHub token is sent to the browser.
(()=>{'use strict';
let view=null, section='home', generation=0;
const active = n => section==='backup' && generation===n && (typeof TAB==='undefined' || TAB==='settings');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el=id=>document.getElementById(id),v=id=>el(id)?.value||'';
const api=async(path,body)=>{const suffix=path.startsWith('backup/')?path.slice(7):path;const r=await fetch('/api/settings/backup/'+suffix,{method:body?'POST':'GET',headers:{'x-webapp-token':sessionStorage.getItem('fw_token')||localStorage.getItem('fw_token')||'',...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'فشل الطلب');return d};
async function action(button,fn){if(button)button.disabled=true;try{await fn()}catch(e){alert(e.message)}finally{if(button)button.disabled=false}}
function style(){if(el('settings-style'))return;const s=document.createElement('style');s.id='settings-style';s.textContent=`.settings-page{display:grid;gap:14px;line-height:1.7}.settings-page .card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}.settings-page .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:9px 0}.settings-page .grow{flex:1;min-width:180px}.settings-page .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}.settings-page label{display:block}.settings-page input:not([type=checkbox]),.settings-page select{width:100%;padding:9px;border:1px solid var(--line);border-radius:8px;background:var(--card2);color:var(--txt)}.settings-page button{border:0;border-radius:9px;background:#375d9b;color:#fff;padding:10px;cursor:pointer}.settings-page button.primary{background:#34d399;color:#052719}.settings-page .note{font-size:13px;color:var(--mut)}.settings-page .hide{display:none}.settings-page .metric{font-size:20px;font-weight:bold}.settings-page .item{padding:10px;border-bottom:1px solid #344865}.settings-page pre{white-space:pre-wrap;word-break:break-word}
.settings-home{max-width:820px;margin:0 auto;display:grid;gap:16px;padding:6px 0 32px;line-height:1.65}
.settings-home .settings-intro{padding:4px 2px}.settings-home .eyebrow{font-size:11px;font-weight:800;letter-spacing:.08em;color:var(--acc)}
.settings-home h2{font-size:24px;margin:4px 0}.settings-home p{font-size:13px;color:var(--mut);margin:4px 0 0}
.settings-home .settings-section{border:1px solid var(--line);border-radius:20px;background:var(--card);padding:18px;box-shadow:0 8px 28px #190d1a0a}
.settings-section h3{margin:0;font-size:16px}.settings-section .section-head{display:flex;gap:12px;align-items:flex-start;margin-bottom:15px}
.settings-section .section-icon,.settings-link-icon{width:43px;height:43px;flex:none;border-radius:14px;display:grid;place-items:center;background:var(--card2);font-size:19px}
.theme-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.theme-option{min-width:0;border:1.5px solid var(--line);border-radius:16px;background:var(--card);padding:10px;color:var(--txt);text-align:right;cursor:pointer;font:inherit;transition:border-color .16s,box-shadow .16s}
.theme-option[aria-pressed=true]{border-color:var(--acc);box-shadow:0 0 0 2px color-mix(in srgb,var(--acc) 16%,transparent)}
.theme-preview{height:68px;border-radius:11px;padding:9px;display:flex;align-items:flex-end;gap:6px;overflow:hidden}
.theme-preview:before{content:'';width:35%;height:24px;border-radius:7px}.theme-preview:after{content:'';width:48%;height:38px;border-radius:7px}
.theme-preview.dynamic{background:var(--preview-bg);border:1px solid var(--preview-panel)}.theme-preview.dynamic:before{background:var(--preview-accent)}.theme-preview.dynamic:after{background:var(--preview-panel)}
.theme-preview.dark{background:#18142e;border:1px solid #45375e}.theme-preview.dark:before{background:#b8a1ff}.theme-preview.dark:after{background:#433659}
.theme-preview.light{background:#fbf7f6;border:1px solid #e8d9d7}.theme-preview.light:before{background:#762c3c}.theme-preview.light:after{background:#e9d6d6}
.theme-preview.ocean{background:#132b3a;border:1px solid #3d7087}.theme-preview.ocean:before{background:#80c9df}.theme-preview.ocean:after{background:#2b5368}
.theme-preview.forest{background:#142b22;border:1px solid #426d55}.theme-preview.forest:before{background:#9fd7ad}.theme-preview.forest:after{background:#315a41}
.theme-label{display:flex;justify-content:space-between;gap:6px;margin-top:9px;font-size:13px;font-weight:800}.theme-state{font-size:11px;color:var(--mut);font-weight:500}
.settings-link{display:flex;align-items:center;gap:13px;width:100%;padding:15px;border:1px solid var(--line);border-radius:20px;background:var(--card);color:var(--txt);text-align:right;font:inherit;cursor:pointer;box-shadow:0 8px 28px #190d1a0a}
.settings-link:focus-visible,.theme-option:focus-visible,.settings-back:focus-visible{outline:3px solid var(--acc);outline-offset:3px}
.settings-link .settings-link-copy{flex:1;min-width:0}.settings-link strong{display:block;font-size:14px}.settings-link small{display:block;color:var(--mut);font-size:12px;margin-top:4px}.settings-link .arrow{font-size:24px;color:var(--mut)}
.font-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:9px}.font-option{min-height:72px;padding:10px;border:1px solid var(--line);border-radius:14px;background:var(--card2);color:var(--txt);cursor:pointer;text-align:right}.font-option[aria-pressed=true]{border-color:var(--acc);box-shadow:0 0 0 2px color-mix(in srgb,var(--acc) 16%,transparent)}.font-option strong{display:block;font-size:15px}.font-option small{display:block;font-size:11px;color:var(--mut);margin-top:4px}
.settings-push{display:grid;gap:10px}.settings-push .push-head{display:flex;align-items:center;gap:12px}.settings-push .push-icon{width:43px;height:43px;display:grid;place-items:center;flex:none;border:1px solid var(--line);border-radius:14px;background:var(--card2);color:var(--acc)}.settings-push .push-icon svg{width:21px;height:21px}.settings-push h3{margin:0}.settings-push p{margin:0;color:var(--mut);font-size:12px}.settings-push-actions{display:flex;gap:8px;flex-wrap:wrap}.settings-push-actions button{min-height:42px;border:1px solid var(--line);border-radius:12px;background:var(--card2);color:var(--txt);font:inherit;font-size:12px;font-weight:800;padding:9px 13px;cursor:pointer}.settings-push-actions button:first-child{background:var(--acc);color:var(--accD);border-color:var(--acc)}.settings-push-actions button:disabled{opacity:.5;cursor:not-allowed}.settings-push-actions button[hidden]{display:none}.settings-push-status{font-size:12px;color:var(--mut)}.settings-push-status[data-kind=error]{color:var(--del)}.settings-push-status[data-kind=ok]{color:var(--ok)}
.settings-page .settings-back{justify-self:start;display:inline-flex;align-items:center;gap:7px;font:inherit;font-weight:700;font-size:13px;cursor:pointer;padding:9px 13px;border:1px solid var(--line);border-radius:12px;background:var(--card2);color:var(--txt)}
`;document.head.appendChild(s)}
 const notificationApi=async(path,body)=>{
  const r=await fetch('/api/settings/notifications/'+path,{method:body?'POST':'GET',headers:{'x-webapp-token':sessionStorage.getItem('fw_token')||localStorage.getItem('fw_token')||'',...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'تعذّر الاتصال بالبوت');return data;
 };
 const notificationSupported=()=>Boolean(window.isSecureContext && window.Notification && 'serviceWorker' in navigator && 'PushManager' in window);
 const pushKey=encoded=>{const pad='='.repeat((4-encoded.length%4)%4),raw=atob((encoded+pad).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));};
 function wireNotificationSettings(current){
  const active=()=>section==='home'&&generation===current&&el('settings-notification-toggle');
  let registration=null,subscription=null,enabled=false,busy=false;
  const status=(text,kind='')=>{if(!active())return;const n=el('settings-notification-status');n.textContent=text;n.dataset.kind=kind;};
  const paint=()=>{if(!active())return;const toggle=el('settings-notification-toggle'),test=el('settings-notification-test');toggle.disabled=busy||!notificationSupported();toggle.textContent=enabled?'إيقاف على هذا الجهاز':'تفعيل على هذا الجهاز';toggle.setAttribute('aria-pressed',String(enabled));test.hidden=!enabled;test.disabled=busy;};
  const refresh=async()=>{
   if(!active())return;
   if(!notificationSupported()){status('الإشعارات غير مدعومة هنا. افتح الموقع الثابت عبر HTTPS وثبّته إذا طلب جهازك ذلك.','error');paint();return;}
   busy=true;paint();status('جارٍ التحقق من حالة هذا الجهاز…');
   try{
    registration=await navigator.serviceWorker.getRegistration('./');
    subscription=registration ? await registration.pushManager.getSubscription() : null;
    enabled=Boolean(subscription && (await notificationApi('status',{endpoint:subscription.endpoint})).enabled);
    if(Notification.permission==='denied')status(enabled?'الإذن محظور من الجهاز؛ يمكنك إيقاف الاشتراك هنا.':'الإذن مرفوض؛ فعّله من إعدادات المتصفح والجهاز أولاً.','error');
    else status(enabled?'الإشعارات مفعلة لهذا الجهاز.':'الإشعارات متوقفة على هذا الجهاز.',enabled?'ok':'');
   }catch(e){enabled=false;status('تعذّر التحقق: '+e.message,'error');}
   finally{busy=false;paint()}
  };
  el('settings-notification-toggle').onclick=async()=>{
   if(busy || !notificationSupported())return;
   // The permission request must begin directly in the click gesture (not after a network await).
   let permissionPromise=null;
   if(!enabled && Notification.permission!=='granted') permissionPromise=Notification.requestPermission();
   busy=true;paint();
   let created=false;
   try{
    if(enabled){
     if(!subscription)throw Error('اشتراك الجهاز غير موجود؛ أعد تحميل الصفحة');
     await notificationApi('unsubscribe',{endpoint:subscription.endpoint});
     await subscription.unsubscribe(); subscription=null; enabled=false;status('أُوقفت الإشعارات لهذا الجهاز.');
    }else{
     const permission=permissionPromise?await permissionPromise:Notification.permission;
     if(permission!=='granted')throw Error('لم يُسمح بالإشعارات؛ راجع إعدادات المتصفح والجهاز');
     status('جارٍ تجهيز الإشعارات…');
     const key=await notificationApi('key');
     registration=await navigator.serviceWorker.register('./service-worker.js',{scope:'./',updateViaCache:'none'});
     try{await registration.update()}catch{}
     await navigator.serviceWorker.ready;
     subscription=await registration.pushManager.getSubscription();
     const applicationKey=pushKey(key.publicKey);
     const oldKey=subscription?.options?.applicationServerKey;
     if(oldKey && (new Uint8Array(oldKey).length!==applicationKey.length || new Uint8Array(oldKey).some((v,i)=>v!==applicationKey[i]))){await subscription.unsubscribe();subscription=null;}
     if(!subscription){subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationKey});created=true;}
     await notificationApi('subscribe',{subscription:subscription.toJSON()});
     enabled=true;status('تم التفعيل. جرّب زر إشعار الاختبار.','ok');
    }
   }catch(e){
    if(created && subscription){try{await subscription.unsubscribe()}catch{}subscription=null;}
    status(e.message || 'تعذّر إعداد الإشعارات','error');
   }finally{busy=false;paint()}
  };
  el('settings-notification-test').onclick=async()=>{
   if(busy || !enabled || !subscription)return;busy=true;paint();status('جارٍ إرسال إشعار الاختبار…');
   try{await notificationApi('test',{endpoint:subscription.endpoint});status('أُرسل الاختبار إلى خدمة الإشعارات؛ انتظر ظهوره على جهازك.','ok');}
   catch(e){status(e.message||'تعذّر الاختبار','error');}finally{busy=false;paint()}
  };
  void refresh();
 }

 const backButton = '<button type="button" class="settings-back" id="settings-back">→ رجوع للإعدادات</button>';
 function renderHome(){
  section='home';generation++;const current=generation;
  view.innerHTML=`<div class="settings-home"><div class="settings-intro"><span class="eyebrow">مساحتك الشخصية</span><h2>⚙️ الإعدادات</h2><p>اختَر المظهر المناسب، وأدر النسخ الاحتياطية من مكان واحد.</p></div>
   <button type="button" class="settings-link" id="settings-open-account"><span class="settings-link-icon">👤</span><span class="settings-link-copy"><strong>الحساب والسيرفرات</strong><small>اسم المستخدم، كلمة المرور والتبديل بين السيرفرات</small></span><span class="arrow" aria-hidden="true">‹</span></button>
   <section class="settings-section"><div class="section-head"><span class="section-icon">◐</span><div><h3>مظهر الموقع</h3><p>يُحفظ اختيارك على هذا الجهاز والمتصفح. في الثيم الفاتح تبقى بعض الأقسام داكنة لحماية وضوح النصوص.</p></div></div>
    <div class="theme-options">${(window.AppTheme?.list?.()||[{id:'dark',label:'الداكن',preview:['#18142e','#433659','#b8a1ff']}]).map(t=>`<button type="button" class="theme-option" data-theme-choice="${esc(t.id)}"><span class="theme-preview dynamic" style="--preview-bg:${esc(t.preview[0])};--preview-panel:${esc(t.preview[1])};--preview-accent:${esc(t.preview[2])}"></span><span class="theme-label">${esc(t.label)} <span class="theme-state"></span></span></button>`).join('')}</div>
   </section><section class="settings-section" aria-labelledby="settings-chat-design-title"><div class="section-head"><span class="section-icon">💬</span><div><h3 id="settings-chat-design-title">شكل الشات</h3><p>اختر شكل المحادثات والرسائل؛ يمكنك الرجوع للشكل القديم في أي وقت. الاختيار محفوظ على هذا الجهاز ولا يغيّر مظهر بقية الموقع.</p></div></div><div class="theme-options">${(window.ChatDesign?.list?.()||[]).map(t=>`<button type="button" class="theme-option" data-chat-design-choice="${esc(t.id)}"><span class="theme-preview dynamic" style="--preview-bg:${esc(t.preview[0])};--preview-panel:${esc(t.preview[1])};--preview-accent:${esc(t.preview[2])}"></span><span class="theme-label">${esc(t.label)} <span class="theme-state"></span></span></button>`).join('')}</div>
   </section><section class="settings-section"><div class="section-head"><span class="section-icon">أ</span><div><h3>خط الموقع</h3><p>اختر من خمسة خطوط عربية؛ تُحفظ على جهازك عند فتح التطبيق، وقد يحذفها المتصفح إذا فرغت المساحة.</p></div></div><div class="font-options">${(window.AppFonts?.list?.()||[]).map(f=>`<button type="button" class="font-option" data-font-choice="${esc(f.id)}" style="font-family:${esc(f.family ? "'"+f.family+"',sans-serif" : 'system-ui')}!important"><strong>${esc(f.label)}</strong><small>مرحباً بك في مساحتك</small></button>`).join('')}</div></section><section class="settings-section settings-push" aria-labelledby="settings-notification-title"><div class="push-head"><span class="push-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9M10 20a2 2 0 0 0 4 0"/></svg></span><div><h3 id="settings-notification-title">إشعارات الشات الخاص</h3><p>اسم المرسل ومعاينة رسالته، حتى لو التطبيق مقفول.</p></div></div><p>تُفعَّل لهذا الجهاز فقط. يحتاج البوت واتصال الإنترنت للعمل، ويعتمد التسليم على خدمة إشعارات جهازك. قد تظهر المعاينة على شاشة القفل. على iPhone وiPad ثبّت التطبيق على الشاشة الرئيسية وافتحه منها قبل التفعيل.</p><div class="settings-push-actions"><button type="button" id="settings-notification-toggle" aria-pressed="false" disabled>جارٍ التحقق…</button><button type="button" id="settings-notification-test" hidden>إشعار تجريبي</button></div><div class="settings-push-status" id="settings-notification-status" role="status" aria-live="polite"></div></section><button type="button" class="settings-link" id="settings-open-backup"><span class="settings-link-icon">☁️</span><span class="settings-link-copy"><strong>النسخ الاحتياطي و GitHub</strong><small>الرفع، الاستعادة، والنسخ المجدول</small></span><span class="arrow" aria-hidden="true">‹</span></button><button type="button" class="settings-link" id="settings-open-chat-archive"><span class="settings-link-icon">💬</span><span class="settings-link-copy"><strong>أرشيف المحادثات الخاصة</strong><small>حفظ معلومات الرسائل في مستودع خاص، والتحكم بالتنظيف</small></span><span class="arrow" aria-hidden="true">‹</span></button></div>`;
  const update=()=>{const selected=window.AppTheme?.get?.()||'dark';view.querySelectorAll('[data-theme-choice]').forEach(button=>{const on=button.dataset.themeChoice===selected;button.setAttribute('aria-pressed',String(on));button.querySelector('.theme-state').textContent=on?'المحدد':''})};
  view.querySelectorAll('[data-theme-choice]').forEach(button=>button.onclick=()=>{window.AppTheme?.set?.(button.dataset.themeChoice);update()});
  const updateChat=()=>{const selected=window.ChatDesign?.get?.()||'original';view.querySelectorAll('[data-chat-design-choice]').forEach(button=>{const on=button.dataset.chatDesignChoice===selected;button.setAttribute('aria-pressed',String(on));button.querySelector('.theme-state').textContent=on?'المحدد':''})};
  view.querySelectorAll('[data-chat-design-choice]').forEach(button=>button.onclick=()=>{window.ChatDesign?.set?.(button.dataset.chatDesignChoice);updateChat()});updateChat();
  const updateFont=()=>view.querySelectorAll('[data-font-choice]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.fontChoice===(window.AppFonts?.get?.()||'system'))));
  view.querySelectorAll('[data-font-choice]').forEach(button=>button.onclick=()=>{window.AppFonts?.set?.(button.dataset.fontChoice);updateFont()});updateFont();
  update();el('settings-open-account').onclick=()=>accountPage();el('settings-open-backup').onclick=()=>backupPage();el('settings-open-chat-archive').onclick=()=>archivePage();wireNotificationSettings(current);
 }
 const accountApi=async(path='',body)=>{
  const headers={'x-webapp-token':sessionStorage.getItem('fw_token')||localStorage.getItem('fw_token')||window.TOKEN||'',...(body?{'content-type':'application/json'}:{})};
  const r=await fetch('/api/webapp/account'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,cache:'no-store'});
  let data={};try{data=await r.json()}catch{}if(!r.ok||data.ok!==true)throw Error(data.error||'لم يؤكد السيرفر العملية؛ حدّث البوت وأعد تشغيله');return data;
 };
 async function accountPage(){
  section='account';const current=++generation;
  const alive=()=>section==='account'&&generation===current&&view?.isConnected;
  view.innerHTML=`<div class="settings-page">${backButton}<section class="card"><h2>👤 الحساب والسيرفرات</h2><p class="note" id="account-status" role="status" aria-live="polite">جارٍ تحميل بيانات الحساب…</p>
   <p class="note" id="account-storage-paths">جارٍ قراءة مسارات ملفات السيرفر…</p><form id="account-name-form"><label for="account-name">اسم المستخدم الظاهر في قائمة السيرفرات</label><input id="account-name" maxlength="80" required autocomplete="off"><button type="submit" class="primary">حفظ الاسم</button></form>
   <hr><h3>🔒 تغيير كلمة المرور</h3><p class="note">ستحتاج إلى تسجيل الدخول بكلمة المرور الجديدة، وتنتهي جلسات الأجهزة المسجلة بكلمة المرور القديمة.</p>
   <form id="account-password-form"><label for="account-current">كلمة المرور الحالية</label><input id="account-current" type="password" autocomplete="current-password" required><label for="account-new">كلمة المرور الجديدة (12 حرفاً على الأقل)</label><input id="account-new" type="password" minlength="12" maxlength="1024" autocomplete="new-password" required><label for="account-confirm">تأكيد كلمة المرور الجديدة</label><input id="account-confirm" type="password" minlength="12" maxlength="1024" autocomplete="new-password" required><button type="submit" class="primary">تغيير كلمة المرور</button></form>
   <hr><h3>🔄 السيرفرات والحسابات</h3><p class="note">اختر السيرفر أولاً ثم أدخل كلمة مروره. لا يتم التبديل تلقائياً عند توقف السيرفر الحالي.</p><div id="account-servers" class="note">جارٍ تحميل السيرفرات…</div><p class="note">تنبيه: إشعارات الشات المفعّلة سابقاً قد تستمر من الحساب الآخر؛ أوقفها قبل التبديل إن لم ترغب باستلامها.</p><button id="account-switch" type="button">عرض السيرفرات / تبديل الحساب</button></section></div>`;
  el('settings-back').onclick=renderHome;
  const status=(msg)=>{if(alive())el('account-status').textContent=msg};
  const switchButton=el('account-switch');
  let nameSaveGeneration=0;
  const refreshServers=async()=>{
   if(!window.MultiServers)return;
   try{const rows=await window.MultiServers.list();if(!alive())return;const host=el('account-servers');host.textContent='';if(!rows.length){host.textContent='لا توجد سيرفرات منشورة بعد؛ حدّث البوت وشغّله على كل سيرفر.';return}for(const row of rows){const line=document.createElement('div');line.textContent=row.name+(row.id===window.MultiServers.selected?' — الحساب الحالي':'')+(row.namePending?' — الاسم ينتظر النشر':'')+(row.available?' — عنوان منشور، الاتصال غير مفحوص':' — العنوان غير متاح');host.appendChild(line)}}catch{if(alive())el('account-servers').textContent='تعذر تحميل قائمة السيرفرات.';}
  };
  if(window.MultiServers){
   switchButton.onclick=()=>window.MultiServers.open({message:'اختر الحساب الذي تريد فتحه، ثم أدخل كلمة مروره.'});
   void refreshServers();
  }else{switchButton.disabled=true;el('account-servers').textContent='للتبديل بين السيرفرات افتح موقع Pages.';}
  try{const info=await accountApi();if(!alive())return;el('account-name').value=info.name||'';el('account-storage-paths').textContent=info.nameFile&&info.passwordFile?'ملف الاسم: '+info.nameFile+' | ملف كلمة المرور: '+info.passwordFile:'مسارات الملفات غير متاحة؛ حدّث البوت لمعرفة المسار.';status('اسم المستخدم الحالي: '+(info.name||'غير محدد'));}catch(e){el('account-storage-paths').textContent='لم يتم التحقق من مسارات الملفات.';status(e.message+' — قد تحتاج لتحديث البوت وإعادة تشغيله.');}
  if(!alive())return;
  el('account-name-form').onsubmit=async e=>{
   e.preventDefault();const button=e.currentTarget.querySelector('button'),saveVersion=++nameSaveGeneration;button.disabled=true;
   try{
    const requestedName=el('account-name').value.trim();
    const d=await accountApi('/name',{name:requestedName});if(!alive())return;
    if(!/^[a-f0-9]{32}$/.test(String(d.id||''))||typeof d.name!=='string'||d.name!==requestedName)throw Error('السيرفر لم يؤكد حفظ الاسم الصحيح');
    el('account-name').value=d.name;
    if(!window.MultiServers?.listPublished){status('✅ حُفظ الاسم في ملف السيرفر. قد يتأخر ظهوره في القائمة.');return;}
    window.MultiServers.noteSavedName?.(d.id,d.name);
    status('✅ حُفظ الاسم في ملف السيرفر. جارٍ التحقق من نشره في قائمة السيرفرات…');
    void refreshServers();
    const verify=async(attempt=0)=>{
     if(!alive()||saveVersion!==nameSaveGeneration)return;
     try{const rows=await window.MultiServers.listPublished();if(!alive()||saveVersion!==nameSaveGeneration)return;
      if(rows.some(row=>row.id===d.id&&row.name===d.name)){status('✅ حُفظ الاسم في ملف السيرفر ونُشر في قائمة السيرفرات.');void refreshServers();return;}
     }catch{}
     if(attempt<3)setTimeout(()=>verify(attempt+1),5000);
     else status('✅ حُفظ الاسم في ملف السيرفر، لكن لم يتأكد نشره بعد. راجع اتصال البوت وصلاحيات توكن GitHub.');
    };
    void verify();
   }catch(err){status('❌ '+err.message)}finally{button.disabled=false}
  };
  el('account-password-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');const currentPassword=el('account-current').value,newPassword=el('account-new').value;
   if(newPassword!==el('account-confirm').value){status('❌ تأكيد كلمة المرور غير مطابق');return}button.disabled=true;
   try{await accountApi('/password',{currentPassword,newPassword});form.reset();status('✅ تغيرت كلمة المرور. افتح الحساب بكلمة المرور الجديدة.');
    if(window.MultiServers){window.MultiServers.forgetCurrentToken();setTimeout(()=>location.reload(),1200)}
   }catch(err){status('❌ '+err.message)}finally{button.disabled=false}
  };
 }
 const archiveApi=async(path='',body)=>{const r=await fetch('/api/settings/chat-archive'+path,{method:body?'POST':'GET',headers:{'x-webapp-token':sessionStorage.getItem('fw_token')||localStorage.getItem('fw_token')||'',...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||'تعذر تنفيذ الطلب');return d};
 async function archivePage(){
  section='chatArchive';const current=++generation;
  const activeArchive=()=>section==='chatArchive'&&generation===current&&(typeof TAB==='undefined'||TAB==='settings');
  view.innerHTML=`<div class="settings-page">${backButton}<section class="card">جارٍ تحميل حالة أرشيف الشات…</section></div>`;el('settings-back').onclick=renderHome;
  let state;try{state=await archiveApi()}catch(e){if(activeArchive())view.querySelector('.card').textContent=e.message;return}if(!activeArchive())return;
  view.innerHTML=`<div class="settings-page">${backButton}<section class="card"><h2>💬 أرشيف المحادثات الخاصة</h2>
   <p class="note">اختياري وللمالك فقط. يحفظ رسائل الخاص بحسب الرقم، ولا يحفظ سجل المجموعات تلقائياً؛ قد تُحفظ رسالة صوتية من مجموعة عند اختيار تفريغها. تُحفظ نصوص الرسائل ومعلومات الوسائط ومراجع تنزيلها، <b>ولا تُرفع ملفات الصور والفيديو أو مصغراتها</b>.</p>
   <p class="note">المستودع خاص لكنه غير مشفّر بواسطة البوت: يمكن لمن لديه صلاحية المستودع قراءة الرسائل ومراجع الوسائط الحساسة. قد يتعذر تنزيل الوسيط إذا انتهت صلاحيته أو انقطع الرقم.</p>
   <p class="note">عند الإيقاف تتوقف إضافة ورفع الرسائل الجديدة دون حذف الموجود، ويمكن قراءة المحفوظ. أثناء توقف البوت لا تُسجّل رسائل؛ عند إعادة التفعيل تُستعاد الرسائل المتاحة فقط في ذاكرة البوت المؤقتة، ثم يُتابع الجديد. قد تضيع بعض الرسائل عند إعادة التشغيل.</p>
   <p class="note">تُحفظ البيانات محلياً أولاً، ثم تبدأ المزامنة تلقائياً بعد وقت قصير. عند الفشل تبقى معلّقة وتُعاد المحاولة بتدرّج؛ لا يُعد الحفظ مؤكداً في GitHub حتى تنجح المزامنة. حد ملف المحادثة في GitHub نحو 900 كيلوبايت؛ إن تجاوزه تبقى البيانات محلياً ويظهر خطأ.</p>
   <div class="row"><b>الحالة: ${state.enabled?'🟢 مفعّل':'⏸ متوقف'}</b><span class="note">${esc(state.repo||'المستودع لم يُربط بعد')}</span></div>
   <div class="note">محادثات تنتظر المزامنة: <b>${esc(state.pending||0)}</b> · آخر نجاح سابق: ${esc(state.lastSuccess||'لم تحدث بعد')}<br>آخر محاولة: ${esc(state.lastAttempt||'لم تحدث بعد')} ${state.nextRetryAt?'· إعادة المحاولة تلقائياً بعد تعذّر المزامنة':''}</div>
   ${state.lastError?`<p class="note" role="alert">⚠️ ${esc(state.lastError)}</p>`:''}
   <div class="row"><button class="primary" id="archive-toggle">${state.enabled?'إيقاف الأرشفة':'تفعيل الأرشفة'}</button><button id="archive-sync" ${state.enabled?'':'disabled'}>مزامنة الآن</button><button id="archive-refresh">تحديث الحالة</button></div>
   </section><section class="card"><h3>🗑 تنظيف السجل</h3>
   <p class="note">التنظيف المحلي يحذف الأرشيف المحلي وذاكرة الخاص وكاش وسائطه، دون المساس بالمجموعات أو نسخة GitHub؛ قد تظهر نسخة GitHub عند فتح المحادثة مجدداً. تنظيف GitHub يوقف الأرشفة ويحذف ملفاتها الحالية فقط، ويبقي المحلي. إعادة التفعيل قد ترفع المتاح محلياً مجدداً.</p>
   <p class="note"><b>تنبيه:</b> حذف الملفات الحالية من GitHub لا يمحو بالضرورة النسخ السابقة من سجل commits أو نسخ الآخرين.</p>
   <div class="row"><button id="archive-clear-local">تنظيف المحلي</button><button id="archive-clear-github">تنظيف GitHub</button><button id="archive-clear-both">تنظيف الاثنين</button></div><div class="note" id="archive-result" role="status"></div></section></div>`;
  el('settings-back').onclick=renderHome;el('archive-refresh').onclick=archivePage;
  el('archive-toggle').onclick=e=>action(e.currentTarget,async()=>{
   if(!state.enabled&&!confirm('تفعيل رفع نصوص ورسائل الخاص ومراجع الوسائط إلى مستودع GitHub الخاص؟ البيانات غير مشفرة بواسطة البوت.'))return;
   await archiveApi('/enabled',{enabled:!state.enabled});if(activeArchive())await archivePage();
  });
  el('archive-sync').onclick=e=>action(e.currentTarget,async()=>{await archiveApi('/sync',{});if(activeArchive())await archivePage()});
  for(const [id,target,label] of [['archive-clear-local','local','السجل المحلي وذاكرة الخاص'],['archive-clear-github','github','النسخة الحالية في GitHub وإيقاف الأرشفة'],['archive-clear-both','both','المحلي والنسخة الحالية في GitHub وإيقاف الأرشفة']])el(id).onclick=e=>action(e.currentTarget,async()=>{
   if(!confirm('تأكيد حذف '+label+'؟ قد تبقى بيانات GitHub في سجل commits.'))return;
   const result=await archiveApi('/clear',{target});if(activeArchive()){await archivePage();if(el('archive-result'))el('archive-result').textContent='تم تنفيذ التنظيف. قد تبقى نسخ GitHub في السجل السابق.';}
  });
 }
 function backupShell(message){view.innerHTML=`<div class="settings-page">${backButton}<section class="card">${esc(message)}</section></div>`;el('settings-back').onclick=renderHome;}
 let backupState={loaded:false,areas:['replies','messages','ai','myMsgs','groupGuard','forwarding','autoJoin','persons'],repos:[],result:''};
 const AREA_LABELS={replies:'الردود التلقائية',messages:'قسم الرسائل',ai:'الذكاء الاصطناعي',myMsgs:'قسم رسائلي',groupGuard:'حماية وإعدادات المجموعات',forwarding:'قواعد ومصادر التحويل بين واتساب',autoJoin:'الانضمام التلقائي للمجموعات',persons:'الأشخاص المعروفون وسياسة الأشخاص والتشغيلية',scheduled:'الرسائل المجدولة',prices:'الأسعار وقوائم الأسعار',contacts:'قوائم جهات الاتصال المخصّصة',autopost:'المنشورات التلقائية في المجموعات',imageTools:'أدوات الصور والفلاتر',search:'البحث العام وإعداداته',profanity:'كلمات الحماية والفلترة',guardLists:'قوائم المجموعات المحمية والمحظورة'};
 async function backupPage(){
  section='backup';const current=++generation;
  if(!backupState.loaded){
   backupShell('جارٍ تحميل بيانات النسخ…');
   try{const o=await api('backup/overview');if(!active(current))return;const schedule=await api('backup/schedule');if(!active(current))return;backupState.overview=o;backupState.schedule=schedule;backupState.loaded=true}catch(e){if(active(current))backupShell(e.message);return}
  }
  if(!active(current))return;
  const o=backupState.overview||{},c=o.counts||{},S=backupState.schedule||{};
  view.innerHTML=`<div class="settings-page">${backButton}<section class="card"><h2>☁️ النسخ الاحتياطي و GitHub</h2>
   <p class="note">تُرفع إعدادات المستخدمين بما فيها ردود كل رقم بصورة منفصلة، ومصادر التحويل والبيانات التشغيلية القابلة للاستعادة فقط: الردود، الأشخاص، القواعد، القنوات، وتفضيلات الجسر.
   <b>لا تُرفع أبداً</b>: جلسات وربط واتساب ومفاتيح API المعروفة وقوائم أعضاء الحماية وسجل التحذيرات. نصوص الردود والمرفقات ومعرّفات القروبات والقنوات بيانات حساسة؛ النسخة غير مشفّرة بالتطبيق، فاحمِ الملف والمستودع.</p>
   <div style="padding:12px;border-radius:12px;background:var(--settings-info,#29416466);line-height:1.8">📎 تشمل مرفقات الردود المحلية وصور القنوات المشار إليها. الحد: 40MB للملف، 80MB للمرفقات إجمالاً، و128MB للنسخة. صور القنوات المفقودة تُتخطّى مع تحذير؛ مرفقات الردود المفقودة توقف الرفع. القواعد المرتبطة بأرقام تُستعاد معطلة لحين ربطها يدوياً. صور بطاقات حماية القروبات المخصصة تحتاج إعادة رفع يدوية. اختيار الجدولة يشمل الردود وأرقام المرسِل والمستلم تلقائياً، وتُستعاد المواعيد المعلقة متوقفة حتى تراجع المستلم والرقم والوقت.</div>
   <div class="grid" style="margin:12px 0">
    <div class="card"><div class="label">المستخدمون</div><div class="metric">${esc(o.users??'—')}</div></div>
    <div class="card"><div class="label">الردود</div><div class="metric">${esc(c.replies??'—')}</div></div>
    <div class="card"><div class="label">مجموعات محمية</div><div class="metric">${esc(c.groups??'—')}</div></div>
    <div class="card"><div class="label">GitHub</div><div class="metric">${o.githubConfigured?'متصل':'غير مضبوط'}</div></div>
   </div>
   <label>الأقسام المضمّنة</label>
   <div class="row" id="bk-areas" style="flex-wrap:wrap;gap:10px">${Object.entries(AREA_LABELS).map(([id,label])=>`<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-area="${id}" ${backupState.areas.includes(id)?'checked':''}> ${esc(label)}</label>`).join('')}</div>
   <div class="row" style="margin-top:14px"><button class="primary" id="bk-download">⬇ إنشاء نسخة وتنزيلها</button><button class="secondary" id="bk-upload">⬆ استعادة من ملف</button><input type="file" id="bk-file" accept="application/json,.json" class="hide"></div>
   <div class="note">استعادة الردود تدمجها دون حذف الحالي، وقد تحدّث الأقسام الأخرى إعداداتها الموجودة. رفع الملف المحلي محدود بـ 1MB؛ استخدم GitHub للنسخ الأكبر. تُستعاد ردود كل رقم إلى الرقم المطابق فقط؛ الأرقام غير المسجلة تُتخطى ويظهر تقرير بها.</div>
  </section>
  <section class="card"><h3>⌘ عبر GitHub</h3>
   <div class="note">اختر مستودعاً خاصاً ثم ارفع النسخة أو استعدها. النسخ الكبيرة تُقسّم آلياً؛ قد تبقى الأجزاء القديمة وسجل Git بعد الحذف أو الاستبدال، ولا يضمن الحذف محو البيانات نهائياً.</div>
   <div class="row"><div class="grow"><label>المستودع</label><select id="bk-repo"><option value="">جارٍ تحميل المستودعات…</option></select></div><div class="grow"><label>الفرع</label><input id="bk-branch" placeholder="الافتراضي" dir="ltr"></div><div style="display:flex;align-items:end"><button class="secondary" id="bk-refresh">🔄 تحديث القائمة</button></div></div>
   <p class="note" id="bk-hint"></p>
   <div class="row"><div class="grow"><label>مسار ملف النسخة</label><input id="bk-path" dir="ltr" value="backups/${esc(o.suggestedName||'settings.json')}"></div><div class="grow"><label>النمط عند الجلب</label><select id="bk-mode"><option value="merge">دمج مع الحالي (آمن)</option></select></div></div>
   <div class="row"><button class="primary" id="bk-push">⬆ رفع إلى GitHub</button><button class="secondary" id="bk-preview">👁 عرض الردود في النسخة</button><button class="secondary" id="bk-pull">⬇ جلب من GitHub واستعادة</button><button class="secondary" id="bk-list">📁 عرض النسخ المحفوظة</button></div>
   <div class="list" id="bk-files"></div>
  </section>
  <section class="card"><h3>⏱ النسخ التلقائي المجدول <small style="opacity:.7">(المستوى 2)</small></h3>
   <div class="note">يعمل داخل البوت بلا حاجة لفتح هذه الصفحة. يحتفظ بآخر عدد تحدده من النسخ المجدولة ويحذف الأقدم منها فقط.</div>
   <div class="row" style="margin:8px 0"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sc-enabled" ${S.enabled?'checked':''}> <b>تفعيل النسخ التلقائي</b></label>
    <span class="note">الحالة: <b>${esc(S.description||'متوقف')}</b>${S.nextRunAt?' · القادم: '+esc(new Date(S.nextRunAt).toLocaleString('ar')):''}${S.lastStatus?' · آخر نتيجة: '+esc(S.lastStatus):''}${S.lastError?' · <span style="color:#ff8a94">'+esc(S.lastError)+'</span>':''}</span></div>
   <div class="row"><div class="grow"><label>المستودع</label><select id="sc-repo"><option value="">اختر المستودع</option>${(backupState.repos||[]).map(r=>`<option value="${esc(r.name)}" data-branch="${esc(r.defaultBranch||'')}" ${S.repo===r.name?'selected':''}>${esc(r.name)} ${r.private?'🔒':''}</option>`).join('')}</select></div>
    <div class="grow"><label>الفرع</label><input id="sc-branch" value="${esc(S.branch||'')}" dir="ltr" placeholder="الافتراضي"></div></div>
   <div class="row"><div class="grow"><label>التكرار</label><select id="sc-kind">${(S.kinds||[]).map(k=>`<option value="${esc(k.kind)}" ${S.kind===k.kind?'selected':''}>${esc(k.label)}</option>`).join('')}</select></div>
    <div class="grow"><label>الساعة</label><select id="sc-hour">${Array.from({length:24},(_,h)=>`<option value="${h}" ${Number(S.hour)===h?'selected':''}>${String(h).padStart(2,'0')}:00</option>`).join('')}</select></div>
    <div class="grow"><label>اليوم (للأسبوعي)</label><select id="sc-weekday">${['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'].map((d,i)=>`<option value="${i}" ${Number(S.weekday)===i?'selected':''}>${d}</option>`).join('')}</select></div>
    <div class="grow"><label>عدد النسخ المحفوظة</label><input id="sc-keep" type="number" min="1" max="60" value="${esc(S.keep??7)}" dir="ltr"></div></div>
   <div class="row"><div class="grow"><label>مجلد النسخ في المستودع</label><input id="sc-dir" value="${esc(S.dir||'backups')}" dir="ltr"></div></div>
   <div class="row"><div class="grow"><label>الأقسام المضمّنة في التلقائي</label><div class="row" id="sc-areas" style="gap:10px">${Object.entries(AREA_LABELS).map(([id,label])=>`<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-scarea="${id}" ${(S.areas||[]).includes(id)?'checked':''}> ${esc(label)}</label>`).join('')}</div></div></div>
   <div class="row"><button class="primary" id="sc-save">💾 حفظ الجدولة</button><button class="secondary" id="sc-run">▶ تشغيل نسخة الآن</button></div>
   <div class="note">إذا فشل الرفع (شبكة/توكن) يُسجَّل السبب هنا ويُعاد في الموعد التالي تلقائياً.</div>
  </section>
  <section class="card hide" id="bk-result-card"><h3>النتيجة</h3><pre class="result" id="bk-result"></pre></section></div>`;
  el('settings-back').onclick=renderHome;
  const selectedAreas=()=>[...document.querySelectorAll('#bk-areas input[data-area]')].filter(x=>x.checked).map(x=>x.dataset.area);
  const showResult=t=>{if(!active(current))return;const card=el('bk-result-card'),result=el('bk-result');if(!card||!result)return;card.classList.remove('hide');result.textContent=typeof t==='string'?t:JSON.stringify(t,null,1)};
  el('bk-download').onclick=e=>action(e.currentTarget,async()=>{const areas=selectedAreas();if(!areas.length)throw Error('اختر قسماً واحداً على الأقل');const r=await api('backup/snapshot',{areas});const blob=new Blob([JSON.stringify(r.snapshot,null,1)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=r.fileName||'settings-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);showResult({جاهز:true,الملف:r.fileName,الحجم:((JSON.stringify(r.snapshot).length/1024).toFixed(1))+'KB',الأقسام:r.areas,العدادات:r.counts,المرفقات:r.snapshot.mediaSummary})});
  el('bk-upload').onclick=()=>el('bk-file').click();
  el('bk-file').onchange=e=>action(null,async()=>{const f=e.target.files?.[0];if(!f)return;if(f.size>900*1024)throw Error('الملف أكبر من حد الاستعادة المحلية؛ استعد النسخة من GitHub');const text=await f.text();if(!confirm('استعادة الإعدادات من الملف المحدد؟ لن تُحذف إعدادات حالية عند الدمج.'))return;const r=await api('backup/restore',{snapshot:text,mode:'merge'});showResult(r);e.target.value=''});
  // [GH-REPOS-UI] تعبئة قائمتَي المستودعات (النسخ + المجدول) مع زر تحديث ورسالة واضحة
  const repoOpts=(list,selected,label)=>`<option value="">${esc(label||'اختر المستودع')}</option>`+list.map(r=>`<option value="${esc(r.name)}" data-branch="${esc(r.defaultBranch||'')}" ${selected&&selected===r.name?'selected':''}>${esc(r.name)} ${r.private?'🔒':''}</option>`).join('');
  const fillRepos=async(force)=>{
    const bk=el('bk-repo'), sc=el('sc-repo'), hint=el('bk-hint');
    const fail=(msg)=>{ if(bk)bk.innerHTML=`<option value="">${esc(msg)}</option>`; if(sc)sc.innerHTML=`<option value="">${esc(msg)}</option>`; if(hint)hint.textContent='⚠️ '+msg; };
    if(!o.githubConfigured){ fail('ضع توكن GitHub في bol/github-token.txt مع صلاحية المستودع الخاص'); return; }
    if(force) backupState.repos=[];
    if(!backupState.repos.length){
      if(hint)hint.textContent='جارٍ تحميل المستودعات…';
      // [BACKUP-REPOS v8.28.0] نفس مسار قسم GitHub العامل أولاً، ثم مسار النسخ الاحتياطي
      let firstError=null;
      for(const path of ['repos'+(force?'?refresh=1':'')]){
        try{ const list=await api(path); const arr=Array.isArray(list)?list:[]; if(arr.length){ backupState.repos=arr; break; } backupState.repos=arr; }
        catch(err){ firstError=firstError||err; }
      }
      if(!backupState.repos.length && firstError){ fail(firstError.message); return; }
    }
    if(!active(current))return;
    const list=backupState.repos;
    if(!list.length){ fail('لا توجد مستودعات ظاهرة لهذا التوكن'); return; }
    if(bk){const preferred=list.find(r=>/\/data$/i.test(r.name));bk.innerHTML=repoOpts(list,preferred?.name||'',`اختر المستودع (${list.length})`);if(preferred)el('bk-branch').value=preferred.defaultBranch||'';}
    if(sc)sc.innerHTML=repoOpts(list,S.repo);
    if(hint)hint.textContent='✅ '+list.length+' مستودع متاح'+(list.filter(r=>r.private).length?' · منها '+list.filter(r=>r.private).length+' خاص':'');
  };
  fillRepos();
  const _bkRefresh=el('bk-refresh'); if(_bkRefresh)_bkRefresh.onclick=e=>action(e.currentTarget,()=>fillRepos(true));
  el('bk-repo').onchange=()=>{const b=el('bk-repo').selectedOptions[0]?.dataset.branch||'';el('bk-branch').value=b};
  const needRepo=()=>{const r=v('bk-repo');if(!r)throw Error('اختر المستودع أولاً');return r};
  el('bk-push').onclick=e=>action(e.currentTarget,async()=>{const areas=selectedAreas();if(!areas.length)throw Error('اختر قسماً واحداً على الأقل');if(!confirm('رفع نسخة إلى المستودع الخاص؟ لن نكتب فوق ملف موجود.'))return;showResult('جارٍ الرفع…');const r=await api('backup/github/push',{repo:needRepo(),path:v('bk-path'),branch:v('bk-branch'),areas});showResult(r)});
  el('bk-preview').onclick=e=>action(e.currentTarget,async()=>{showResult('جارٍ قراءة الردود…');const data=await api('backup/github/preview',{repo:needRepo(),path:v('bk-path'),branch:v('bk-branch')});const lines=(data.replies||[]).map((r,i)=>`${i+1}. ${r.phone?'+'+r.phone:'رد عام'} · ${r.type||'رد'} · ${r.trigger||'بلا مفتاح'}${r.text?' ← '+r.text:''}`);showResult('عدد الردود: '+data.total+'\n'+(lines.join('\n')||'لا توجد ردود في هذه النسخة')+(data.truncated?'\nعُرض أول 1000 رد فقط.':''));});
  el('bk-pull').onclick=e=>action(e.currentTarget,async()=>{if(!confirm('جلب النسخة ودمج الردود؟ قد تُحدّث إعدادات الأقسام الأخرى المستعادة.'))return;showResult('جارٍ الجلب…');const r=await api('backup/github/pull',{repo:needRepo(),path:v('bk-path'),branch:v('bk-branch'),mode:v('bk-mode')});showResult(r)});
  const scAreas=()=>[...document.querySelectorAll('#sc-areas input[data-scarea]')].filter(x=>x.checked).map(x=>x.dataset.scarea);
  el('sc-save').onclick=e=>action(e.currentTarget,async()=>{
   const payload={enabled:el('sc-enabled').checked,repo:v('sc-repo'),branch:v('sc-branch'),kind:v('sc-kind'),hour:Number(v('sc-hour')),weekday:Number(v('sc-weekday')),keep:Number(v('sc-keep')),dir:v('sc-dir'),areas:scAreas()};
   const saved=await api('backup/schedule',payload);backupState.schedule=saved;backupState.loaded=false;showResult({محفوظ:true,الحالة:saved.description,القادم:saved.nextRunAt?new Date(saved.nextRunAt).toLocaleString('ar'):'—'});if(active(current))await backupPage()});
  el('sc-run').onclick=e=>action(e.currentTarget,async()=>{if(!v('sc-repo'))throw Error('اختر المستودع واحفظ الجدولة أولاً');if(!confirm('تشغيل نسخة احتياطية الآن ورفعها إلى GitHub؟'))return;showResult('جارٍ الرفع…');const r=await api('backup/schedule/run',{});backupState.loaded=false;showResult(r);if(active(current))await backupPage()});
  el('bk-list').onclick=e=>action(e.currentTarget,async()=>{const r=await api('backup/github/list?repo='+encodeURIComponent(needRepo())+'&branch='+encodeURIComponent(v('bk-branch'))+'&dir='+encodeURIComponent('backups'));const box=el('bk-files');box.innerHTML=(r.files&&r.files.length)?r.files.map(f=>`<div class="item"><div>${esc(f.name)}</div><div class="note">${(f.size/1024).toFixed(1)}KB</div><button class="secondary" data-pick="${esc(f.path)}">اختيار</button><button class="secondary" data-del="${esc(f.path)}" data-sha="${esc(f.sha||'')}" title="حذف هذه النسخة من GitHub">🗑 حذف</button></div>`).join(''):'<div class="note">لا توجد نسخ محفوظة بعد.</div>';box.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{el('bk-path').value=b.dataset.pick;showResult('تم اختيار: '+b.dataset.pick)});
  // [v8.90.0] 🗑️ حذف نسخة مرفوعة — بلا رجعة، لذلك تأكيد صريح
  box.querySelectorAll('[data-del]').forEach(btn=>btn.onclick=()=>action(btn,async()=>{
    // [BACKUP-DELETE v8.95.0] 🐛 كان `b` غير معرّف داخل callback (اسم مختلف عن
    // معامل forEach) ⇒ استثناء قبل الطلب، فيبدو زر الحذف «لا يعمل». صار btn.
    const p=btn.dataset.del;
    if(!p) throw Error('مسار الملف غير معروف — أعد تحميل القائمة');
    if(!confirm('⚠️ حذف النسخة نهائياً من GitHub؟\n\n'+p+'\n\nلا يمكن التراجع.'))return;
    // sha قد يكون فارغاً — السيرفر يجلبه بنفسه الآن
    const r=await api('backup/github/delete',{repo:needRepo(),path:p,branch:v('bk-branch'),sha:btn.dataset.sha||''});
    showResult({محذوف:true,المسار:p,المستودع:r&&r.repo});
    btn.closest('.item')?.remove();
  }));});
 }
window.addEventListener('app-theme-change',()=>{if(section!=='home'||!view||!view.isConnected)return;const selected=window.AppTheme?.get?.()||'dark';view.querySelectorAll('[data-theme-choice]').forEach(button=>{const on=button.dataset.themeChoice===selected;button.setAttribute('aria-pressed',String(on));button.querySelector('.theme-state').textContent=on?'المحدد':''})});
window.addEventListener('chat-design-change',()=>{if(section!=='home'||!view||!view.isConnected)return;const selected=window.ChatDesign?.get?.()||'original';view.querySelectorAll('[data-chat-design-choice]').forEach(button=>{const on=button.dataset.chatDesignChoice===selected;button.setAttribute('aria-pressed',String(on));button.querySelector('.theme-state').textContent=on?'المحدد':''})});
window.SettingsUI={render(container){view=container;style();backupState.loaded=false;renderHome();}};
})();
