(() => {
  const types={text:'نص',ai:'ذكاء اصطناعي',reaction:'تفاعل بإيموجي',rotating:'رسائل متناوبة',morphing:'رسالة تتعدّل',xo:'لعبة X و O بأزرار',xo_ultra:'XO نافذة ضد البوت',xo_multi:'XO نافذة بين شخصين',ludo:'لودو رويال جماعية',button_quick:'🔘 رد بأزرار سريعة',button_list:'📋 قائمة خيارات',button_url:'🔗 أزرار روابط',carousel:'🎠 بطاقات تمرير',image:'صورة',video:'فيديو',audio:'صوت',document:'ملف',sticker:'ملصق WebP',code:'مربّع كود',html:'📄 واجهة HTML حرة',poll:'📊 تصويت',contact:'👤 جهة اتصال',location:'📍 موقع',event:'📅 حدث',product:'🛍️ منتج',album:'🖼️ ألبوم صور',group_invite:'👥 دعوة مجموعة',ptv:'🎥 فيديو دائري',share_phone:'📤 مشاركة رقمي',request_phone:'📥 طلب رقم',gif:'🎞️ صورة متحركة GIF',voice_note:'🎤 رسالة صوتية',view_once:'👁️ عرض مرة واحدة',audio_once:'🔊 صوتية مؤقتة',video_msg:'🎬 رسالة فيديو',poll_result:'📈 نتيجة تصويت'};
  // Group the existing types only for presentation; stored replyType values never change.
  const replyTypeGroups=[
    {id:'text',name:'نصوص وذكاء',icon:'✦',keys:['text','ai','reaction','rotating','morphing','code','html']},
    {id:'buttons',name:'تفاعلية',icon:'◉',keys:['button_quick','button_list','button_url','carousel','poll','poll_result']},
    {id:'media',name:'وسائط',icon:'▧',keys:['image','video','audio','document','sticker','album','ptv','gif','voice_note','view_once','audio_once','video_msg']},
    {id:'games',name:'ألعاب',icon:'✧',keys:['xo','xo_ultra','xo_multi','ludo']},
    {id:'other',name:'المزيد',icon:'⌁',keys:['contact','location','event','product','group_invite','share_phone','request_phone']},
  ];
  const replyTypeIcons={text:'💬',ai:'✦',reaction:'😊',rotating:'🔄',morphing:'✎',code:'⌨',html:'▤',button_quick:'◉',button_list:'☰',button_url:'↗',carousel:'▦',poll:'▥',poll_result:'▤',image:'▧',video:'▶',audio:'♫',document:'▤',sticker:'✿',album:'▦',ptv:'◉',gif:'▶',voice_note:'♫',view_once:'◉',audio_once:'♫',video_msg:'▶',xo:'✕',xo_ultra:'✕',xo_multi:'✕',ludo:'✧',contact:'♙',location:'⌖',event:'▦',product:'◇',group_invite:'♧',share_phone:'↗',request_phone:'↙'};
  const replyTypeGroup=key=>replyTypeGroups.find(g=>g.keys.includes(key));
  const cleanTypeLabel=key=>String(types[key]||key||'نص').replace(/^[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\s]+/u,'').trim();
  const normalizeTypeSearch=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').trim();
  let typePicker=null;
  function closeTypePicker(restore=true){
    if(!typePicker)return;const {overlay,trigger,onKey}=typePicker;typePicker=null;
    document.removeEventListener('keydown',onKey);overlay.remove();if(restore&&trigger?.isConnected)trigger.focus();
  }
  function updateTypeButton(){const select=$('arType'),button=$('arTypeTrigger');if(!select||!button)return;const key=select.value,group=replyTypeGroup(key);button.querySelector('.ar-type-trigger-icon').textContent=replyTypeIcons[key]||'✦';button.querySelector('.ar-type-trigger-name').textContent=cleanTypeLabel(key);button.querySelector('.ar-type-trigger-category').textContent=group?.name||'نوع الرد';}
  function typeControl(value){return `<div class="ar-type-field"><span class="ar-type-label" id="arTypeLabel">نوع الرد</span><select hidden id="arType" tabindex="-1" aria-hidden="true">${Object.entries(types).map(([key,label])=>option(key,label,value)).join('')}</select><button id="arTypeTrigger" type="button" class="ar-type-trigger" aria-haspopup="dialog" aria-labelledby="arTypeLabel arTypeTriggerName"><span class="ar-type-trigger-icon" aria-hidden="true">✦</span><span class="ar-type-trigger-info"><small class="ar-type-trigger-category">نوع الرد</small><strong class="ar-type-trigger-name" id="arTypeTriggerName">${e(cleanTypeLabel(value))}</strong></span><span class="ar-type-trigger-action">تغيير <b aria-hidden="true">⌄</b></span></button></div>`;}
  function openTypePicker(){
    closeTypePicker(false);const select=$('arType'),trigger=$('arTypeTrigger');if(!select||!trigger)return;
    const overlay=document.createElement('div');overlay.className='ar-type-overlay';overlay.innerHTML=`<div class="ar-type-dialog" role="dialog" aria-modal="true" aria-labelledby="arTypeDialogTitle" dir="rtl"><div class="ar-type-grip" aria-hidden="true"></div><header class="ar-type-head"><div><span class="ar-type-eyebrow">مكتبة الردود</span><h2 id="arTypeDialogTitle">اختر نوع الرد</h2><p>اختر الطريقة المناسبة للرد على رسائلك</p></div><button type="button" class="ar-type-close" aria-label="إغلاق اختيار النوع">×</button></header><div class="ar-type-search"><span aria-hidden="true">⌕</span><input type="search" placeholder="ابحث عن نوع الرد…" aria-label="ابحث عن نوع الرد" autocomplete="off"></div><div class="ar-type-tabs" role="group" aria-label="تصنيفات أنواع الردود"></div><div class="ar-type-list" aria-live="polite"></div><div class="ar-type-footer">يمكنك تغيير النوع لاحقاً من المحرر</div></div>`;
    document.body.appendChild(overlay);let active='all';const search=overlay.querySelector('input'),tabs=overlay.querySelector('.ar-type-tabs'),list=overlay.querySelector('.ar-type-list');
    const renderPicker=()=>{
      const query=normalizeTypeSearch(search.value),categories=[{id:'all',name:'الكل'},...replyTypeGroups];
      tabs.innerHTML=categories.map(g=>`<button type="button" data-type-filter="${e(g.id)}" class="${active===g.id?'is-active':''}" aria-pressed="${active===g.id}">${e(g.name)}</button>`).join('');
      const sections=replyTypeGroups.filter(g=>active==='all'||g.id===active).map(g=>{
        const keys=g.keys.filter(k=>types[k]&&(!query||normalizeTypeSearch(types[k]+' '+g.name+' '+k).includes(query)));if(!keys.length)return '';
        return `<section class="ar-type-group"><div class="ar-type-group-head"><span>${e(g.name)}</span><small>${keys.length} أنواع</small></div><div class="ar-type-grid">${keys.map(k=>`<button type="button" class="ar-type-option ${select.value===k?'is-selected':''}" data-reply-type="${e(k)}" aria-pressed="${select.value===k}"><span class="ar-type-option-icon" aria-hidden="true">${e(replyTypeIcons[k]||g.icon)}</span><span class="ar-type-option-copy"><strong>${e(cleanTypeLabel(k))}</strong><small>${e(g.name)}</small></span><span class="ar-type-check" aria-hidden="true">${select.value===k?'✓':'›'}</span></button>`).join('')}</div></section>`;
      }).join('');list.innerHTML=sections||'<div class="ar-type-empty">لا توجد أنواع مطابقة <small>جرّب كلمة أو تصنيفاً آخر</small></div>';
    };
    const onKey=ev=>{if(ev.key==='Escape'){ev.preventDefault();closeTypePicker();return;}if(ev.key==='Tab'){const nodes=[...overlay.querySelectorAll('button,input')].filter(x=>!x.disabled&&x.offsetParent!==null);if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus()}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus()}}};
    typePicker={overlay,trigger,onKey};document.addEventListener('keydown',onKey);
    overlay.addEventListener('click',ev=>{if(ev.target===overlay||ev.target.closest('.ar-type-close')){closeTypePicker();return;}const filter=ev.target.closest('[data-type-filter]');if(filter){active=filter.dataset.typeFilter;renderPicker();overlay.querySelector(`[data-type-filter="${active}"]`)?.focus();return;}const item=ev.target.closest('[data-reply-type]');if(item){const next=item.dataset.replyType;if(next!==select.value){select.value=next;select.dispatchEvent(new Event('change',{bubbles:true}));}closeTypePicker();}});
    search.addEventListener('input',renderPicker);renderPicker();overlay.querySelector('.ar-type-close').focus();
  }
  const media=['image','video','audio','document','sticker'];
  // Static Pages and the bot have different origins; non-fetch media/XHR need an explicit URL.
  const mediaUrl = url => typeof window.BOT_API_URL === 'function' ? window.BOT_API_URL(url) : url;
  const templateCategories=['الكل','ترحيب','قوائم وأزرار','دعم وخدمة','مبيعات','ذكاء وأتمتة','تفاعل','نصوص متقدمة','ألعاب','وسائط','أخرى'];
  const templateCategory=(t)=>t?.category||({text:'نصوص',ai:'ذكاء وأتمتة',reaction:'تفاعل',rotating:'نصوص متقدمة',morphing:'نصوص متقدمة',xo:'ألعاب',xo_ultra:'ألعاب',xo_multi:'ألعاب',ludo:'ألعاب',button_quick:'قوائم وأزرار',button_list:'قوائم وأزرار',button_url:'قوائم وأزرار',carousel:'مبيعات',html:'تفاعل',code:'نصوص متقدمة',image:'وسائط',video:'وسائط',audio:'وسائط',document:'وسائط',sticker:'وسائط'}[t?.replyType]||'أخرى');
  function replyPreview(r){
    const type=r?.replyType||'text', raw=String(r?.replyContent||'');
    if(type==='ai')return raw==='__ai_default__'||!raw?'يرد بالذكاء الافتراضي':raw;
    if(type==='reaction')return raw?`تفاعل: ${raw}`:'تفاعل بإيموجي';
    if(type==='rotating')return (r.rotatingMessages||[]).filter(Boolean).join('  ·  ')||raw;
    if(type==='morphing')return raw||'رسالة تتعدّل على مراحل';
    if(type.startsWith('button_')){try{const c=JSON.parse(raw||'{}');const labels=(c.entries||[]).map(x=>x.label).filter(Boolean).join(' · ');return [c.text,labels?`الأزرار: ${labels}`:''].filter(Boolean).join(' — ')||'رسالة تفاعلية';}catch{return 'رسالة تفاعلية';}}
    if(type==='carousel'){try{const c=JSON.parse(raw||'{}');return `${c.caption||'بطاقات تمرير'} · ${(c.cards||[]).length} بطاقات`;}catch{return 'بطاقات تمرير';}}
    if(type==='album'){try{const c=JSON.parse(raw||'{}');const items=Array.isArray(c.items)?c.items:(Array.isArray(c.media)?c.media:[]);return `${c.caption||'ألبوم صور وفيديو'} · ${items.length} وسائط`;}catch{return 'ألبوم صور وفيديو';}}
    if(media.includes(type))return raw.startsWith('local:')?'ملف محفوظ وجاهز للإرسال':'يحتاج اختيار ملف من جهازك';
    return raw.replace(/\s+/g,' ').trim()||'بدون نص ظاهر';
  }
  function replyImageHtml(r,cls='ar-card-image'){
    if(!String(r?.imageRef||'').startsWith('local:'))return '';
    return `<img class="${cls}" loading="lazy" alt="صورة الرد" src="${e(mediaUrl(`/api/replies/image?ref=${encodeURIComponent(r.imageRef)}&token=${encodeURIComponent(typeof TOKEN==='string'?TOKEN:'')}`))}">`;
  }
  function replyThumbnail(r){
    let ref=String(r?.imageRef||'');
    if(!ref&&r?.replyType==='image')ref=String(r.replyContent||'');
    if(!ref&&r?.replyType==='album'){try{const cfg=JSON.parse(r.replyContent||'{}');const item=(cfg.items||cfg.media||[]).find(x=>x.type==='image'&&String(x.ref||'').startsWith('local:'));ref=String(item?.ref||'')}catch{}}
    if(ref.startsWith('local:'))return replyImageHtml({imageRef:ref},'ar-card-thumb');
    const type=String(r?.replyType||'text');
    return type==='ai'?'✦':type.startsWith('button_')?'🔘':({album:'🖼️',image:'🖼️',video:'🎬',audio:'🔊',document:'📄',sticker:'🏷️',carousel:'🃏',poll:'📊',contact:'👤',location:'📍'})[type]||'💬';
  }
  // Conservative overlap warnings: sample literal triggers only; regex is never executed here.
  function likelyConflicts(current){
    const test=(rule,text)=>{let a=String(rule.trigger||''),b=String(text||'');if(!rule.caseSensitive){a=a.toLowerCase();b=b.toLowerCase()}if(!a||rule.triggerType==='regex')return false;return rule.triggerType==='contains'?b.includes(a):rule.triggerType==='starts'?b.startsWith(a):rule.triggerType==='ends'?b.endsWith(a):a===b};
    if(!current.trigger||current.triggerType==='regex')return [];
    return entries.filter(r=>String(r.id)!==String(current.id||'')&&r.trigger&&r.triggerType!=='regex'&&[current.trigger,r.trigger].some(t=>test(current,t)&&test(r,t))).slice(0,8);
  }
  let entries=[],numbers=[],host=null,loading=false,loaded=false,editing=null;
  let picks=new Set(),filterType='',filterState='',filterFolder='';
  const $=(id)=>document.getElementById(id), e=x=>esc(String(x??''));
  const option=(value,label,current)=>`<option value="${e(value)}" ${value===current?'selected':''}>${e(label)}</option>`;
  const input=(id,label,value='',type='text',extra='')=>`<label class="ar-field"><span>${e(label)}</span><input id="${id}" type="${type}" value="${e(value)}" ${extra}></label>`;
  const select=(id,label,choices,value)=>`<label class="ar-field"><span>${e(label)}</span><select id="${id}">${choices.map(([k,v])=>option(k,v,value)).join('')}</select></label>`;
  const area=(id,label,value='',hint='')=>`<label class="ar-field"><span>${e(label)}</span><textarea id="${id}" rows="4">${e(value)}</textarea>${hint?`<small>${e(hint)}</small>`:''}</label>`;
  function click(id,fn){ $(id)?.addEventListener('click',fn); }
  function fileMime(file){
    const supplied=String(file?.type||'').trim().toLowerCase();
    if(supplied)return supplied;
    const ext=String(file?.name||'').toLowerCase().split('.').pop();
    return ({jpg:'image/jpeg',jpeg:'image/jpeg',jfif:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',bmp:'image/bmp',mp4:'video/mp4',mov:'video/quicktime',m4v:'video/mp4',webm:'video/webm',avi:'video/x-msvideo',mkv:'video/x-matroska'})[ext]||'';
  }
  function bytesToBase64(buffer){
    const bytes=new Uint8Array(buffer);let binary='';
    for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
    return btoa(binary);
  }
  async function readFileBase64(file,label='الملف'){
    if(!file)throw Error('اختر '+label+' أولاً');
    if(typeof file.arrayBuffer==='function'){
      try{
        const buffer=await file.arrayBuffer();
        if(buffer&&buffer.byteLength)return bytesToBase64(buffer);
      }catch(error){
        // Fall back to FileReader for older embedded webviews.
      }
    }
    if(typeof FileReader==='undefined')throw Error('المتصفح لا يدعم قراءة '+label);
    return await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>{
        const raw=String(reader.result||'');
        const encoded=raw.includes(',')?raw.slice(raw.indexOf(',')+1):raw;
        if(encoded)resolve(encoded);else reject(Error('تعذّرت قراءة '+label+' من المتصفح'));
      };
      reader.onerror=()=>reject(Error('تعذّرت قراءة '+label+' من المتصفح: '+String(reader.error?.message||reader.error?.name||'الملف غير قابل للقراءة')));
      reader.onabort=()=>reject(Error('أوقف المتصفح قراءة '+label));
      try{reader.readAsDataURL(file)}catch(error){reject(Error('تعذّرت قراءة '+label+' من المتصفح: '+String(error?.message||error)))}
    });
  }
  async function refresh(){
    loading=true;
    try {const res=await api('/api/replies/list');entries=res.replies||[];numbers=res.numbers||[];loaded=true;}
    catch(err){if(host && TAB==='replies')host.innerHTML=`<div class="empty">❌ ${e(err.message)}<br>تأكد من فتح الرابط من البوت.</div>`;throw err;}
    finally{loading=false;}
  }
  async function render(container,query=''){
    host=container;
    if(!loaded){if(loading)return;host.innerHTML='<div class="empty"><span class="spin"></span><br>جارٍ تحميل الردود…</div>';try{await refresh()}catch{return;}}
    if(TAB!=='replies')return;
    query=Q;
    const q=String(query).trim().toLowerCase();
    const folders=[...new Set(entries.map(r=>String(r.folder||'').trim()).filter(Boolean))];
    const visible=entries.filter(r=>{
      if(filterType && r.replyType!==filterType) return false;
      if(filterState && (filterState==='on')!==Boolean(r.isActive)) return false;
      if(filterFolder && String(r.folder||'')!==filterFolder) return false;
      return !q || `${r.trigger||''} ${r.replyContent||''} ${types[r.replyType]||r.replyType} ${r.folder||''}`.toLowerCase().includes(q);
    });
    const pickedIds=new Set(entries.filter(r=>picks.has(String(r.id))).map(r=>String(r.id)));
    host.innerHTML=`<div class="ar-actions ar-compact-tools"><button class="btn btn-p" id="arNew">＋ رد جديد</button><button class="btn btn-s" id="arMatchPreview">تجربة المطابقة</button><details class="ar-tools-menu"><summary aria-label="أدوات الردود">⋮ أدوات</summary><div class="ar-tools-popup"><button id="arRefresh">↻ تحديث</button><button id="arSettings">⚙ إعدادات الأرقام</button><button id="arGeneral">إعدادات عامة</button><button id="arTyping">مؤشر يكتب</button><button id="arFolders">📁 إدارة المجلدات</button><button id="arOn">تفعيل الكل</button><button id="arOff">إيقاف الكل</button><button id="arExportTelegram">تصدير JSON إلى تيليجرام</button><button id="arExport">تصدير JSON للجهاز</button><button id="arImport">استيراد JSON من الجهاز</button><button id="arGuide">دليل الذكاء</button></div></details><input id="arImportFile" type="file" accept="application/json,.json" hidden></div>
      <div class="ar-filters">
        <select id="arFilterType" aria-label="التصفية حسب النوع"><option value="">كل الأنواع</option>${Object.entries(types).map(([k,v])=>`<option value="${e(k)}" ${filterType===k?'selected':''}>${e(v)}</option>`).join('')}</select>
        <select id="arFilterState" aria-label="التصفية حسب الحالة"><option value="">كل الحالات</option><option value="on" ${filterState==='on'?'selected':''}>مفعّل</option><option value="off" ${filterState==='off'?'selected':''}>متوقف</option></select>
        <select id="arFilterFolder" aria-label="التصفية حسب المجلد"><option value="">كل المجلدات</option>${folders.map(f=>`<option value="${e(f)}" ${filterFolder===f?'selected':''}>📁 ${e(f)}</option>`).join('')}</select>
      </div>
      <div class="ar-bulkbar ${pickedIds.size?'show':''}" id="arBulkBar"><strong>${pickedIds.size} محدد</strong><div><button data-bulk="enable">تفعيل</button><button data-bulk="disable">إيقاف</button><button data-bulk="duplicate">تكرار</button><button data-bulk="folder">📁 مجلد</button><button data-bulk="addButton">＋ زر</button><button class="danger" data-bulk="delete">حذف</button><button data-bulk="clear">إلغاء التحديد</button></div></div>
      <div class="ar-list-header"><strong>ردودك</strong><span>${visible.length} نتيجة</span></div>
      ${visible.length?visible.map(r=>`<article class="ar-card" data-card="${e(r.id)}"><label class="ar-pick-wrap" aria-label="تحديد الرد"><input type="checkbox" class="ar-pick" data-pick="${e(r.id)}" ${picks.has(String(r.id))?'checked':''}></label><div class="ar-icon">${replyThumbnail(r)}</div><div class="ar-card-name"><strong>${e(r.name||r.trigger||'رد')}</strong><small>${e(types[r.replyType]||r.replyType||'نص')}</small></div><span class="ar-status ${r.isActive?'on':''}">${r.isActive?'مفعّل':'متوقف'}</span><details class="ar-card-menu"><summary aria-label="خيارات الرد ${e(r.name||r.trigger)}">⋮</summary><div class="ar-card-menu-popup"><button data-action="edit" data-id="${e(r.id)}">تعديل الرد</button><button data-action="toggle" data-id="${e(r.id)}">${r.isActive?'إيقاف':'تشغيل'}</button><button data-action="preview" data-id="${e(r.id)}">تجربة المطابقة</button><button data-action="duplicate" data-id="${e(r.id)}">نسخ الرد</button><button class="danger" data-action="delete" data-id="${e(r.id)}">حذف الرد</button></div></details></article>`).join(''):'<div class="ar-empty">✦<strong>لا توجد ردود مطابقة</strong><span>أضف ردك الأول أو جرّب كلمة بحث أو فلتر آخر.</span></div>'}`;
    click('arNew',()=>openEditor());click('arRefresh',async()=>{try{await refresh();render(host,Q);toast('✅ تم تحديث الردود')}catch{}});
    click('arMatchPreview',()=>openMatchPreview());click('arFolders',()=>{if(!picks.size)return toast('حدد الردود أولاً ثم اختر مجلداً من شريط التحديد');bulkAction('folder')});
    click('arSettings',openSettings); click('arGeneral',openGeneral); click('arTyping',openTyping); click('arGuide',openGuide);
    click('arExportTelegram',async()=>{const btn=$('arExportTelegram');btn.disabled=true;try{await api('/api/replies/export-telegram',{});toast('✅ أُرسلت نسخة JSON إلى تيليجرام. الوسائط غير مرفقة؛ استعادة الإعدادات غير متاحة بعد.')}catch(err){toast('❌ '+err.message)}finally{btn.disabled=false}});
    click('arOn',()=>bulk(true));click('arOff',()=>bulk(false));click('arExport',exportJson);click('arImport',()=>$('arImportFile').click());
    $('arImportFile').addEventListener('change',importJson);
    const typeSel=$('arFilterType'); if(typeSel)typeSel.onchange=()=>{filterType=typeSel.value;render(host,Q)};
    const stateSel=$('arFilterState'); if(stateSel)stateSel.onchange=()=>{filterState=stateSel.value;render(host,Q)};
    const folderSel=$('arFilterFolder'); if(folderSel)folderSel.onchange=()=>{filterFolder=folderSel.value;render(host,Q)};
    host.querySelectorAll('[data-pick]').forEach(cb=>cb.addEventListener('change',()=>{
      const id=String(cb.dataset.pick);
      if(cb.checked)picks.add(id);else picks.delete(id);
      const bar=$('arBulkBar'); if(bar){bar.classList.toggle('show',picks.size>0);const strong=bar.querySelector('strong');if(strong)strong.textContent=picks.size+' محدد'}
    }));
    host.querySelectorAll('[data-bulk]').forEach(b=>b.addEventListener('click',()=>bulkAction(b.dataset.bulk)));
    host.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>action(b.dataset.action,b.dataset.id)));
    host.querySelectorAll('[data-card]').forEach(card=>card.addEventListener('click',ev=>{if(ev.target.closest('button,summary,details,label,input,a'))return;card.querySelector('details').open=!card.querySelector('details').open}));
  }
  // [BULK] عمليات جماعية على الردود المحددة
  async function bulkAction(kind){
    const ids=[...picks];
    if(kind==='clear'){picks.clear();render(host,Q);return}
    if(!ids.length)return toast('اختر رداً واحداً على الأقل');
    const payload={ids,action:kind};
    if(kind==='delete'&&!confirm(`حذف ${ids.length} رد؟ لا يمكن التراجع.`))return;
    if(kind==='folder'){const name=prompt('اسم المجلد (اتركه فارغاً لإزالة التصنيف):');if(name===null)return;payload.folder=name.trim()}
    if(kind==='addButton'){
      const label=prompt('عنوان الزر الجديد:');if(!label)return;
      const value=prompt('قيمة الزر (اتركها فارغة ليُرسل العنوان):')||'';
      payload.label=label.trim();payload.value=value.trim();
    }
    try{
      const res=await api('/api/replies/bulk',payload);
      picks.clear();await refresh();render(host,Q);
      toast(`✅ ${Number(res.count)||0} رد${res.skipped?` · تم تجاهل ${res.skipped}`:''}`);
    }catch(err){toast('❌ '+err.message)}
  }
  async function action(action,id){
    const r=entries.find(x=>String(x.id)===id);if(!r)return;
    if(action==='edit')return openEditor(r);
    if(action==='preview')return openMatchPreview(r);
    if(action==='delete'&&!confirm(`حذف الرد «${r.trigger}»؟`))return;
    try {await api('/api/replies/'+action,{id,...(action==='toggle'?{enabled:!r.isActive}:{})});await refresh();render(host,Q);toast('✅ تم الحفظ');}catch(err){toast('❌ '+err.message)}
  }
  async function bulk(enabled){if(!entries.length||!confirm(enabled?'تفعيل جميع الردود؟':'إيقاف جميع الردود؟'))return;try{await api('/api/replies/all',{enabled});await refresh();render(host,Q);toast('✅ تم تحديث الردود')}catch(err){toast('❌ '+err.message)}}
  const editorImageUrls=new Set();
  function editorImageUrl(file){const url=URL.createObjectURL(file);editorImageUrls.add(url);return url}
  function releaseEditorImages(){for(const url of editorImageUrls)URL.revokeObjectURL(url);editorImageUrls.clear()}
  function openSheet(html){closeTypePicker(false);closeReplyPreview();releaseAlbumPreviews();releaseSingleMediaPreview();releaseProductPreview();releaseEditorImages();const sh=$('sheet');sh.innerHTML='<div class="grip"></div>'+html;$('sheetBg').classList.add('open');sh.classList.add('open');sh.scrollTop=0;return sh;}
  function close(){closeTypePicker(false);closeReplyPreview();releaseAlbumPreviews();releaseSingleMediaPreview();releaseProductPreview();releaseEditorImages();closeSheet()}
  async function openTyping(){
    try{const cfg=await api('/api/replies/typing');openSheet(`<div class="ar-sheet-top"><h2>⌨️ مؤشر يكتب في واتساب</h2><button class="ar-close" id="arClose">×</button></div><p class="ar-note">يظهر مؤشر واتساب الحقيقي قبل الردود التلقائية لكل أرقام الحساب، وليس رسالة نصية. عند تفعيل التأخير العشوائي يُضاف أيضاً.</p><form id="typingForm"><label class="ar-check"><input type="checkbox" id="typingEnabled" ${cfg.enabled?'checked':''}> تفعيل المؤشر</label>${input('typingPre','الانتظار قبل ظهوره (ثانية)',cfg.preDelaySeconds,'number','min="0" max="30" step="0.1"')}${input('typingDuration','مدة ظهور يكتب (ثانية)',cfg.typingSeconds,'number','min="0.1" max="30" step="0.1"')}<button class="btn btn-p" type="submit">حفظ</button></form>`);click('arClose',close);$('typingForm').onsubmit=async ev=>{ev.preventDefault();try{await api('/api/replies/typing',{enabled:$('typingEnabled').checked,preDelaySeconds:Number($('typingPre').value),typingSeconds:Number($('typingDuration').value)});toast('✅ تم حفظ مؤشر الكتابة');close()}catch(err){toast('❌ '+err.message)}}}catch(err){toast('❌ '+err.message)}
  }
  // ═══ [GENERAL] إعدادات عامة + إيقاف طارئ + بحث شامل + صحة النظام ═══
  function healthHtml(health, replyStats) {
    const h = health || {};
    const rows = [
      ['🔌 جلسات واتساب متصلة', Number(h.connectedSockets) || 0],
      ['📱 الأرقام', `${Number(h.activeNumbers) || 0} نشط من ${Number(h.numbers) || 0}`],
      ['💬 الردود', `${Number(h.activeReplies ?? replyStats?.active) || 0} مفعّل من ${Number(h.replies ?? replyStats?.total) || 0}`],
      ['⏱ مدة التشغيل', `${Number(h.uptimeMinutes) || 0} دقيقة`],
      ['🧠 الذاكرة', `${Number(h.memoryMB) || 0} ميغابايت`],
      ['⚙️ إصدار Node', String(h.node || '—')],
    ];
    return `<div class="ar-health">${rows.map(([label, value]) => `<div class="ar-hrow"><span>${e(label)}</span><b>${e(String(value))}</b></div>`).join('')}</div>${h.error ? `<p class="ar-note">⚠️ ${e(h.error)}</p>` : ''}`;
  }
  function searchResultsHtml(result) {
    if (!result) return '';
    if (result.hint && !result.total) return `<div class="ar-note">${e(result.hint)}</div>`;
    if (!result.total) return `<div class="ar-note">لا نتائج مطابقة.</div>`;
    return (result.groups || []).map((group) => `<div class="ar-sgroup"><div class="ar-slabel">${e(group.label)} <span>${group.items.length}</span></div>${group.items.map((item) => `<div class="ar-result" data-kind="${e(item.kind)}"><b>${e(item.title)}</b><small>${e(item.subtitle || '')}</small></div>`).join('')}</div>`).join('');
  }
  async function openGeneral() {
    let data;
    try { data = await api('/api/fw/general'); } catch (err) { return toast('❌ ' + err.message); }
    const settings = data.settings || {};
    const pause = data.pause || {};
    let generalImageFile = null;
    let generalImageCleared = false;
    const hasImage = Boolean(settings.defaultImageRef);
    openSheet(`<div class="ar-sheet-top"><div><span class="ar-kicker">إعدادات تسري على كل البوت</span><h2>⚙️ عام</h2></div><button class="ar-close" id="arClose">×</button></div>
      <form id="arGeneralForm">
        <section class="ar-form-section"><h3>⏸ إيقاف طارئ للردود</h3>
          <p class="ar-note">يوقف كل الردود التلقائية فوراً (الحماية تبقى تعمل) ويعود تلقائياً عند انتهاء المدة.</p>
          <div class="ar-pause ${pause.paused ? 'on' : ''}">${e(pause.text || 'الردود تعمل الآن')}</div>
          <div class="ar-chips">
            ${(data.presetMinutes || [30, 60, 180, 720, 1440]).map((m) => `<button type="button" class="ar-chip" data-pause="${m}">${m >= 60 ? Math.round(m / 60) + ' ساعة' : m + ' دقيقة'}</button>`).join('')}
            <button type="button" class="ar-chip alt" data-pause="0">▶ استئناف الآن</button>
          </div>
        </section>
        <section class="ar-form-section"><h3>🎨 تذييل وصورة افتراضية</h3>
          <p class="ar-note">تُستخدم تلقائياً في أي رد لا يملك تذييلاً أو صورة.</p>
          ${input('arGFooter', 'التذييل الافتراضي (حتى 60 حرفاً)', settings.defaultFooter || '')}
          <div class="ar-field ar-img-pick"><span>صورة افتراضية للردود بلا صورة</span>
            <div class="ar-img-row"><label class="ar-img-btn">🖼️ اختر من المعرض<input type="file" id="arGImage" accept="image/*"></label><button type="button" class="ar-img-del" id="arGImageClear" ${hasImage ? '' : 'hidden'}>✕ إزالة</button></div>
            <div class="ar-img-preview" id="arGImagePreview" ${hasImage ? '' : 'hidden'}>${hasImage ? `<img alt="الصورة الافتراضية" id="arGImageTag">` : ''}</div>
          </div>
          ${input('arGLimit', 'الحد اليومي العام لكل الردود (0 بلا حد)', settings.dailyGlobalLimit || 0, 'number', 'min="0" max="100000"')}
          <p class="ar-note">استُخدم اليوم: <b>${Number(data.usedToday) || 0}</b> رد</p>
          <div class="ar-form-actions"><button class="btn btn-p" type="submit">💾 حفظ الإعدادات العامة</button></div>
        </section>
      </form>
      <section class="ar-form-section"><h3>🔎 بحث شامل في البوت</h3>
        <input class="ar-gsearch" id="arGSearch" placeholder="اكتب كلمة… (رد، مجموعة، كلمة ممنوعة، قالب جاهز)">
        <div id="arGResults" class="ar-gresults"></div>
      </section>
      <section class="ar-form-section"><h3>🩺 صحة النظام</h3>${healthHtml(data.health, data.replyStats)}</section>`);
    click('arClose', close);
    click('arCancel', close);
    if (hasImage) {
      const tag = $('arGImageTag');
      if (tag) tag.src = mediaUrl('/api/replies/image?ref=' + encodeURIComponent(settings.defaultImageRef) + '&token=' + encodeURIComponent(typeof TOKEN === 'string' ? TOKEN : ''));
    }
    document.querySelectorAll('[data-pause]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          const minutes = Number(btn.dataset.pause);
          await api('/api/fw/general/pause', { minutes, reason: minutes ? 'إيقاف مؤقت من اللوحة' : '' });
          toast(minutes ? '⏸ تم إيقاف الردود مؤقتاً' : '▶ عادت الردود للعمل');
          close();
          void openGeneral();
        } catch (err) { toast('❌ ' + err.message); }
      };
    });
    const fileInput = $('arGImage');
    if (fileInput) fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (!/^image\//.test(file.type)) { toast('❌ اختر صورة فقط'); fileInput.value = ''; return; }
      if (file.size > MAX_REPLY_FILE_BYTES) { toast('❌ الصورة أكبر من 40 ميغابايت'); fileInput.value = ''; return; }
      generalImageFile = file;
      generalImageCleared = false;
      const preview = $('arGImagePreview');
      if (preview) { preview.hidden = false; preview.innerHTML = `<img alt="معاينة" src="${editorImageUrl(file)}">`; }
      const clearBtn = $('arGImageClear');
      if (clearBtn) clearBtn.hidden = false;
    });
    const clearBtn = $('arGImageClear');
    if (clearBtn) clearBtn.onclick = () => {
      generalImageFile = null;
      generalImageCleared = hasImage;
      fileInput.value = '';
      const preview = $('arGImagePreview');
      if (preview) { preview.hidden = true; preview.innerHTML = ''; }
      clearBtn.hidden = true;
    };
    const form = $('arGeneralForm');
    if (form) form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const saveBtn = form.querySelector('button[type="submit"]');
      if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'جارٍ الحفظ…'; }
      try {
        let ref = settings.defaultImageRef || '';
        if (generalImageFile) ref = await uploadPickedImage(generalImageFile);
        else if (generalImageCleared) ref = '';
        await api('/api/fw/general', {
          defaultFooter: $('arGFooter').value,
          dailyGlobalLimit: $('arGLimit').value,
          defaultImageRef: ref,
        });
        toast('✅ تم حفظ الإعدادات العامة');
        close();
        void openGeneral();
      } catch (err) {
        toast('❌ ' + err.message);
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '💾 حفظ الإعدادات العامة'; }
      }
    });
    const searchBox = $('arGSearch');
    if (searchBox) {
      let timer = null;
      searchBox.addEventListener('input', () => {
        const q = searchBox.value.trim();
        const box = $('arGResults');
        clearTimeout(timer);
        if (q.length < 2) { if (box) box.innerHTML = '<div class="ar-note">اكتب حرفين على الأقل.</div>'; return; }
        timer = setTimeout(async () => {
          try {
            const result = await api('/api/fw/search?q=' + encodeURIComponent(q));
            if (box) box.innerHTML = searchResultsHtml(result);
          } catch (err) { if (box) box.innerHTML = `<div class="ar-note">❌ ${e(err.message)}</div>`; }
        }, 250);
      });
    }
  }

  function openMatchPreview(selected=null){
    openSheet(`<div class="ar-sheet-top"><h2>تجربة المطابقة</h2><button class="ar-close" id="arClose">×</button></div><p class="ar-note">محاكاة داخلية فقط، لن تُرسل رسالة واتساب. ${selected?'الرد المختار: '+e(selected.name||selected.trigger):''}</p><form id="arMatchForm">${area('arMatchText','الرسالة الافتراضية',selected?.trigger||'')}${select('arMatchKind','نوع المحادثة',[['private','خاص'],['group','مجموعة']],'private')}${input('arMatchChat','معرّف المحادثة JID (اختياري)','')}${input('arMatchSender','معرّف المرسل JID للمجموعات (اختياري)','')}<label class="ar-check"><input type="checkbox" id="arMatchMe"> رسالة مني</label><label class="ar-check"><input type="checkbox" id="arMatchKnown"> المرسل معروف</label><button type="submit" class="btn btn-p">تحقق دون إرسال</button></form><div id="arMatchResult" aria-live="polite"></div>`);
    click('arClose',close);$('arMatchForm').onsubmit=async ev=>{ev.preventDefault();const box=$('arMatchResult');box.textContent='جارٍ الفحص…';try{const result=await api('/api/replies/match-preview',{text:$('arMatchText').value,kind:$('arMatchKind').value,chat:$('arMatchChat').value,sender:$('arMatchSender').value,fromMe:$('arMatchMe').checked,known:$('arMatchKnown').checked});const head=result.result?(result.result.certain?'الرد المرشح للتنفيذ: ':'قد يعمل، لكن توجد نتيجة سابقة غير محسومة: ')+result.result.name:(result.uncertain?'تعذّر تحديد الرد دون معلومات إضافية':'لا يوجد رد مطابق في الفحوص المدخلة');box.innerHTML=`<p><b>${e(head)}</b></p>${selected?`<p>الرد المختار: ${e(result.rows?.find(x=>x.id===String(selected.id))?.reason||'لم يُفحص بعد الرد السابق')}</p>`:''}${(result.rows||[]).map(x=>`<p>${e(x.name)} · ${e(x.type)}: ${e(x.reason)}</p>`).join('')}<small>${e(result.notice)}</small>`}catch(err){box.textContent='❌ '+err.message}};
  }
  function openSettings(){
    openSheet(`<div class="ar-sheet-top"><div><span class="ar-kicker">إعدادات الأرقام</span><h2>⏱️ تأخير الرد العشوائي</h2></div><button class="ar-close" id="arClose">×</button></div><p class="ar-note">يطبّق تأخيراً عشوائياً قبل الردود لكل رقم تختاره.</p>${numbers.length?numbers.map((n,i)=>`<div class="ar-setting"><span>📱 ${e(n.label||n.number||'رقم')}<small>${e(n.number||'')}</small></span><label class="sw"><input type="checkbox" data-delay="${i}" ${n.randomDelayEnabled?'checked':''}><span class="sl"></span></label></div>`).join(''):'<p class="ar-note">لا توجد أرقام مرتبطة.</p>'}`);
    click('arClose',close);document.querySelectorAll('[data-delay]').forEach(el=>el.addEventListener('change',async()=>{const n=numbers[Number(el.dataset.delay)];try{await api('/api/replies/delay',{id:n.id,enabled:el.checked});n.randomDelayEnabled=el.checked;toast('✅ تم حفظ الإعداد')}catch(err){el.checked=!el.checked;toast('❌ '+err.message)}}));
  }
  function exportJson(){const data=entries.map(({usage,...r})=>r);const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='auto-replies.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('✅ تم تصدير الردود. الوسائط لا تُرفق داخل الملف.');}
  async function importJson(ev){try{const file=ev.target.files?.[0];if(!file)return;if(file.size>1_000_000)throw Error('الملف أكبر من 1 ميغابايت');const json=JSON.parse(await file.text());const backup=json&&json.format==='alsmanu-replies-json';const list=Array.isArray(json)?json:(backup?json.replies:[json]);if(!Array.isArray(list))throw Error('ملف النسخة غير صالح');if(!confirm(`استيراد ${list.length} رد بالدمج؟${backup?' تنبيه: لا تُستعاد الإعدادات أو ملفات الوسائط من هذه النسخة.':''}`))return;const result=await api('/api/replies/import',{replies:list});await refresh();render(host,Q);toast(`✅ تم استيراد ${result.count} رد`)}catch(err){toast('❌ '+err.message)}finally{ev.target.value=''}}
  function openGuide(){
    const example={trigger:'قائمة',triggerType:'exact',caseSensitive:false,replyType:'button_quick',replyContent:JSON.stringify({text:'اختر:',entries:[{label:'الخدمات',value:'هذه خدماتنا'}]}),target:'all',targetNumbers:[],scope:'both',isActive:true,dailyLimit:0,perUserLimit:0};
    const guide=`أنشئ مصفوفة JSON فقط لردود واتساب. حقول كل رد: trigger، triggerType من exact/contains/starts/ends/regex، caseSensitive، replyType من text/ai/reaction/rotating/morphing/xo/xo_ultra/xo_multi/ludo/button_quick/button_list/button_url/carousel/poll/contact/location/event/product/album/group_invite/ptv/share_phone/request_phone/gif/voice_note/view_once/audio_once/video_msg/poll_result، replyContent، target من all/unknown/self/specific/multiple (unknown للخاص من غير المسجلين، والكلمة الفارغة تعني أي رسالة)، targetNumbers كمصفوفة أرقام، scope من both/private/groups، dailyLimit وperUserLimit (0 بلا حد)، scheduleFrom وscheduleTo بصيغة HH:MM، langFilter من arabic/english أو null. الرد المتناوب يستخدم rotatingMessages مصفوفة نصوص. morphing يستخدم replyContent كنص أولي وmorphEdits مصفوفة {text,delaySeconds}. لعبة xo_multi للاعبين في المجموعة دون منشن، وxo_ultra ضد البوت. xoFallbackEnabled يحدد إرسال الرسالة البديلة وxoFallbackText نصها، مع _get مكان الرابط. أزرار replyContent نص JSON مشفر يحتوي text وentries [{label,value}]، والروابط http/https. لنوع carousel اجعل replyContent نص JSON يحوي caption وfooter وcards (2 إلى 10 بطاقات)، ولكل بطاقة title وbody وimageUrl (رابط صورة مباشر) وbuttons (1 إلى 3)، وكل زر type من quick_reply أو cta_url وlabel وvalue؛ value نص الرد أو رابط حسب النوع. لا تنشئ مسارات ملفات محلية؛ الوسائط يجب رفعها في الويب. مثال:\n${JSON.stringify([example],null,2)}`;
    openSheet(`<div class="ar-sheet-top"><div><span class="ar-kicker">الاستيراد والتصدير</span><h2>🤖 برومبت دليل الذكاء</h2></div><button class="ar-close" id="arClose">×</button></div><p class="ar-note">انسخ الدليل إلى أداة الذكاء، ثم استورد JSON الناتج. الوسائط تحتاج إعادة رفع عند النقل لجهاز آخر.</p><textarea class="ar-guide" id="arGuideText" readonly>${e(guide)}</textarea><button class="btn btn-p" id="arCopyGuide">نسخ البرومبت</button>`);
    click('arClose',close);click('arCopyGuide',async()=>{try{await navigator.clipboard.writeText(guide);toast('✅ تم النسخ')}catch{const t=$('arGuideText');t.select();if(document.execCommand('copy'))toast('✅ تم النسخ');else toast('تعذّر النسخ')}});
  }
  // ═══════════════════════════════════════════════════════════════
  // [REPLY-EASE] إنشاء الأزرار بصفوف بلا كتابة «|» + إرفاق صورة من المعرض
  // ═══════════════════════════════════════════════════════════════
  const BTN_KIND={button_quick:'quick',button_url:'url',button_list:'list',card:'card'};
  const BTN_MAX={quick:10,url:10,list:10,card:3};
  const MAX_REPLY_FILE_BYTES=40*1024*1024;
  let previewMediaFile=null,previewMediaObject='';
  function releaseSingleMediaPreview(){if(previewMediaObject)URL.revokeObjectURL(previewMediaObject);previewMediaFile=null;previewMediaObject=''}
  let pendingReplyImage=null;      // ملف جديد اختاره المستخدم
  let clearReplyImage=false;       // طلب إزالة الصورة المحفوظة
  let cardFileMap=new WeakMap();   // صورة كل بطاقة اختارها المستخدم

  const BTN_TYPE_LABELS={quick:'رد',copy:'نسخ نص',call:'اتصال',url:'رابط'};
  let templateCache=null,arTemplates=[];
  let editingSteps={};
  function stepList(){
    const dom=[...document.querySelectorAll('#arSteps .ar-step')];
    if(dom.length)return dom.map(el=>({key:el.dataset.key,title:(el.querySelector('.st-title')?.value||'').trim()}));
    return Object.entries(editingSteps).map(([key,step])=>({key,title:String(step?.title||'')}));
  }
  function btnRow(entry={},kind='quick',steps=[]){
    const type=entry.type||(kind==='url'?'url':'quick');
    const types=kind==='url'?['url']:['quick','copy','call','url'];
    const typeHtml=kind==='url'?'<input type="hidden" class="br-type" value="url">':`<select class="br-type" title="نوع الزر">${types.map(t=>`<option value="${t}" ${t===type?'selected':''}>${BTN_TYPE_LABELS[t]}</option>`).join('')}</select>`;
    const nextHtml=`<select class="br-next" title="ماذا يحدث بعد الضغط"><option value="">يرسل نص الزر</option>${steps.map(s=>`<option value="${e(s.key)}" ${s.key===(entry.next||'')?'selected':''}>يفتح: ${e(s.title||s.key)}</option>`).join('')}</select>`;
    return `<div class="ar-btn-row" data-btn-row>${typeHtml}<input class="br-label" maxlength="24" placeholder="عنوان الزر" value="${e(entry.label||'')}"><textarea class="br-value" rows="2" placeholder="${kind==='url'?'الرابط https://…':'نص الرد بعد الضغط (يمكن أن يكون طويلاً)'}">${e(entry.value??entry.id??'')}</textarea>${nextHtml}<button type="button" class="ar-btn-del" data-del-row title="حذف الزر">✕</button></div>`;
  }
  function btnRows(entries,kind,availableSteps){
    const list=(Array.isArray(entries)&&entries.length?entries:[{}]);
    const steps=availableSteps||stepList();
    return `<div class="ar-btn-rows" data-kind="${kind}">${list.map(x=>btnRow(x,kind,steps)).join('')}</div><button type="button" class="btn btn-s" id="arAddRow">＋ إضافة زر</button><p class="ar-note">اكتب العنوان فقط. «نوع الزر» يحدد وظيفته: رد / نسخ نص / اتصال / رابط — والقيمة اختيارية للرد.</p>`;
  }
  function wireBtnRows(){
    const box=document.querySelector('#arTypeFields .ar-btn-rows:not([data-kind="card"]):not([data-kind="step"])');
    if(!box)return;
    const kind=box.dataset.kind||'quick';
    box.querySelectorAll('[data-del-row]').forEach(b=>b.onclick=()=>{
      if(box.querySelectorAll('[data-btn-row]').length<=1){toast('اترك زراً واحداً على الأقل');return}
      b.closest('[data-btn-row]').remove();refreshPreview();
    });
    box.querySelectorAll('.br-type,.br-next,.br-label,.br-value').forEach(el=>{el.oninput=refreshPreview;el.onchange=refreshPreview});
    $('arAddRow').onclick=()=>{
      const count=box.querySelectorAll('[data-btn-row]').length;const legacy=document.querySelector('input[name="arBtnKind"]:checked')?.value==='template';const max=legacy?3:(BTN_MAX[kind]||10);
      if(count>=max){toast(`الحد ${max} أزرار`);return}
      box.insertAdjacentHTML('beforeend',btnRow({},kind,stepList()));wireBtnRows();refreshPreview();
    };
  }
  function readBtnRows(){
    const box=document.querySelector('#arTypeFields .ar-btn-rows:not([data-kind="card"]):not([data-kind="step"])');
    if(!box)return [];
    return [...box.querySelectorAll('[data-btn-row]')].map(row=>{const type=row.querySelector('.br-type')?.value||'quick';const value=row.querySelector('.br-value').value;return {label:row.querySelector('.br-label').value.trim(),value:type==='quick'?value:value.trim(),type,next:row.querySelector('.br-next')?.value||''}}).filter(x=>x.label||x.value.trim());
  }
  // ═══ [MULTI-STEP] محرر الخطوات: كل زر يقدر يفتح خطوة تالية ═══
  function stepCard(step,index,available){
    const steps=(available||stepList()).filter(s=>s.key!==step.key);
    const list=(Array.isArray(step.entries)&&step.entries.length?step.entries:[{}]);
    return `<div class="ar-step" data-key="${e(step.key)}"><h3>🔁 خطوة ${index+1} <input class="st-title" maxlength="40" placeholder="اسم الخطوة" value="${e(step.title||'')}"></h3>
      <label class="ar-field"><span>نص رسالة الخطوة</span><textarea class="st-text" rows="3">${e(step.text||'')}</textarea></label>
      <div class="ar-field"><span>أزرار الخطوة</span><div class="ar-btn-rows" data-kind="step">${list.map(x=>btnRow(x,'quick',steps)).join('')}</div><button type="button" class="btn btn-s st-add">＋ إضافة زر</button></div>
      <button type="button" class="btn btn-s st-remove">حذف الخطوة</button></div>`;
  }
  function stepsEditor(steps){
    const list=Object.entries(steps||{}).map(([key,step])=>({key,...step}));
    return `<details class="ar-advanced" ${list.length?'open':''}><summary>🔁 خطوات متعددة (اختياري)</summary><p class="ar-note">كل خطوة رسالة بأزرارها. في «ماذا يحدث بعد الضغط» اختر «يفتح: …» لتحويل الزر إلى خطوة.</p><div id="arSteps">${list.map((step,index)=>stepCard(step,index,list)).join('')}</div><button type="button" class="btn btn-s" id="arAddStep">＋ إضافة خطوة</button></details>`;
  }
  function wireSteps(){
    const wrap=$('arSteps');if(!wrap)return;
    const rewire=()=>{wireSteps();reRenderRows();refreshPreview()};
    wrap.querySelectorAll('.st-remove').forEach(b=>b.onclick=()=>{const step=b.closest('.ar-step');delete editingSteps[step.dataset.key];step.remove();rewire()});
    wrap.querySelectorAll('.st-add').forEach(b=>b.onclick=()=>{
      const step=b.closest('.ar-step');const box=step.querySelector('.ar-btn-rows');
      if(box.querySelectorAll('[data-btn-row]').length>=10){toast('الحد 10 أزرار للخطوة');return}
      box.insertAdjacentHTML('beforeend',btnRow({},'quick',stepList()));rewire();
    });
    wrap.querySelectorAll('[data-del-row]').forEach(b=>b.onclick=()=>{
      const box=b.closest('.ar-btn-rows');
      if(box.querySelectorAll('[data-btn-row]').length<=1){toast('اترك زراً واحداً على الأقل');return}
      b.closest('[data-btn-row]').remove();rewire();
    });
    wrap.querySelectorAll('input,textarea,select').forEach(el=>{el.oninput=refreshPreview;el.onchange=refreshPreview});
    wrap.querySelectorAll('.st-title').forEach(el=>el.oninput=()=>{reRenderRows();refreshPreview()});
    $('arAddStep').onclick=()=>{
      if(wrap.querySelectorAll('.ar-step').length>=10){toast('الحد 10 خطوات');return}
      const existing=new Set([...wrap.querySelectorAll('.ar-step')].map(el=>el.dataset.key));
      let n=1;while(existing.has('s'+n))n++;const key='s'+n;
      wrap.insertAdjacentHTML('beforeend',stepCard({key,title:'',text:'',entries:[{}]},wrap.querySelectorAll('.ar-step').length));
      rewire();
    };
  }
  function readSteps(){
    const out={};
    [...document.querySelectorAll('#arSteps .ar-step')].forEach(el=>{
      const key=el.dataset.key;
      out[key]={
        ...(editingSteps[key]||{}),
        title:(el.querySelector('.st-title')?.value||'').trim(),
        text:(el.querySelector('.st-text')?.value||'').trim(),
        entries:[...el.querySelectorAll('[data-btn-row]')].map(row=>{const type=row.querySelector('.br-type')?.value||'quick';const value=row.querySelector('.br-value').value;return {label:row.querySelector('.br-label').value.trim(),value:type==='quick'?value:value.trim(),type,next:row.querySelector('.br-next')?.value||''}}).filter(x=>x.label),
      };
    });
    return out;
  }
  function reRenderRows(){
    const fields=$('arTypeFields');if(!fields)return;
    const steps=stepList();
    fields.querySelectorAll('.br-next').forEach(select=>{
      const selected=select.value,own=select.closest('.ar-step')?.dataset.key;
      select.innerHTML='<option value="">يرسل نص الزر</option>'+steps.filter(step=>step.key!==own).map(step=>`<option value="${e(step.key)}">يفتح: ${e(step.title||step.key)}</option>`).join('');
      if(steps.some(step=>step.key===selected&&step.key!==own))select.value=selected;
    });
  }

  function imagePickerField(currentRef,{id='arReplyImage',title='صورة مع الرد (اختياري)'}={}){
    const has=String(currentRef||'').startsWith('local:');
    pendingReplyImage=null;clearReplyImage=false;
    return `<div class="ar-field ar-img-pick"><span>${e(title)}</span><div class="ar-img-row"><label class="ar-img-btn">🖼️ اختر من المعرض<input type="file" id="${id}" accept="image/*"></label><button type="button" class="ar-img-del" id="${id}Clear" ${has?'':'hidden'}>✕ إزالة</button></div><div class="ar-img-preview" id="${id}Preview" ${has?'':'hidden'}>${has?`<img alt="معاينة الصورة" src="${e(mediaUrl(`/api/replies/image?ref=${encodeURIComponent(currentRef)}&token=${encodeURIComponent(typeof TOKEN==='string'?TOKEN:'')}`))}">`:''}</div></div>`;
  }
  function wireImagePicker(currentRef,{id='arReplyImage'}={}){
    const inputEl=$(id),clear=$(id+'Clear'),preview=$(id+'Preview');
    if(!inputEl)return;
    inputEl.addEventListener('change',()=>{
      const file=inputEl.files?.[0];if(!file)return;
      if(!/^image\//.test(fileMime(file))){toast('❌ تعذّرت معرفة صيغة الصورة؛ اختر JPG أو PNG أو WebP أو GIF');inputEl.value='';return}
      if(file.size>MAX_REPLY_FILE_BYTES){toast('❌ الصورة أكبر من 40 ميغابايت');inputEl.value='';return}
      pendingReplyImage=file;clearReplyImage=false;
      if(preview){preview.hidden=false;preview.innerHTML=`<img alt="معاينة الصورة" src="${editorImageUrl(file)}">`}
      if(clear)clear.hidden=false;
    });
    if(clear)clear.onclick=()=>{pendingReplyImage=null;clearReplyImage=String(currentRef||'').startsWith('local:');inputEl.value='';if(preview){preview.hidden=true;preview.innerHTML=''}clear.hidden=true};
  }
  function replyUploadError(message,retryable=false){const error=Error(message);error.retryable=retryable;error.uploadFailure=true;return error;}
  // Keep an upload identity and a successful result per selected File while the
  // editor stays open. The server can safely coalesce retries with this identity.
  const replyUploads=new WeakMap();
  function uploadRecord(file,type){
    let byType=replyUploads.get(file);if(!byType){byType=new Map();replyUploads.set(file,byType);}
    if(!byType.has(type)){
      let id='';try{if(typeof crypto.randomUUID==='function')id=crypto.randomUUID();else if(crypto.getRandomValues){const bytes=crypto.getRandomValues(new Uint8Array(16));id=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');}}catch{}
      byType.set(type,{id,result:null});
    }
    return byType.get(type);
  }
  function setUploadStatus(message){const node=$('arSaveState');if(node)node.textContent=message;}
  function networkUploadError(){return replyUploadError('تعذّر الوصول للبوت أثناء الرفع؛ قد تكون المشكلة في رابط البوت أو الخادم، وليس بالضرورة الإنترنت',true);}
  function uploadHttpError(status,data){
    const message=data?.error || (status===413?'الملف أكبر من الحد المسموح للخادم':`تعذّر الرفع من الخادم (HTTP ${status})`);
    return replyUploadError(message,status===0||status===408||status===429||status>=500);
  }
  async function sendReplyFileOnce(file,type,mime,onProgress,id){
    const headers={ 'content-type':'application/octet-stream','x-webapp-token':TOKEN,
      'x-reply-media-type':type,'x-reply-media-mime':mime,'x-reply-media-name':encodeURIComponent(file.name||'file') };
    if(id)headers['x-reply-upload-id']=id;
    if(onProgress && typeof XMLHttpRequest!=='undefined'){
      let url;
      try{url=typeof window.BOT_RESOLVE_API_URL==='function'?await window.BOT_RESOLVE_API_URL('/api/replies/upload'):mediaUrl('/api/replies/upload');}
      catch(error){throw replyUploadError(String(error?.message||'تعذّر العثور على رابط البوت'),true)}
      if(!url||url==='#')throw replyUploadError('تعذّر العثور على رابط البوت حالياً؛ الملف ما زال محدداً',true);
      return await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();xhr.open('POST',url);xhr.timeout=300000;
        let stallTimer=null,stalled=false,finished=false;
        const clearStall=()=>{if(stallTimer!==null)clearTimeout(stallTimer);stallTimer=null};
        const finish=(callback,value)=>{if(finished)return;finished=true;clearStall();callback(value)};
        const armStall=()=>{clearStall();stallTimer=setTimeout(()=>{stalled=true;try{xhr.abort()}catch{}finish(reject,replyUploadError('توقف نقل الملف دون تقدم',true))},45000)};
        for(const [key,value] of Object.entries(headers))xhr.setRequestHeader(key,value);
        xhr.upload.onprogress=event=>{armStall();onProgress(event.lengthComputable?event.loaded/event.total:0)};
        xhr.upload.onload=clearStall;
        xhr.onload=()=>{let data={};try{data=JSON.parse(xhr.responseText)}catch{};
          if(xhr.status<200||xhr.status>=300)return finish(reject,uploadHttpError(xhr.status,data));
          if(!data.replyContent)return finish(reject,replyUploadError('لم يرجع الخادم مرجع الملف'));finish(resolve,data)};
        xhr.onerror=()=>finish(reject,networkUploadError());
        xhr.ontimeout=()=>finish(reject,replyUploadError('انتهت مهلة رفع الملف',true));
        xhr.onabort=()=>finish(reject,replyUploadError(stalled?'توقف نقل الملف دون تقدم':'أُلغي رفع الملف',stalled));
        armStall();try{xhr.send(file)}catch(error){finish(reject,replyUploadError('تعذّر بدء رفع الملف: '+String(error?.message||error),true))}
      });
    }
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),300000);
    try {
      const res=await fetch('/api/replies/upload',{method:'POST',headers,body:file,signal:controller.signal});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw uploadHttpError(res.status,data);
      if(!data.replyContent)throw replyUploadError('لم يرجع الخادم مرجع الملف');
      return data;
    } catch(error) {
      if(error.name==='AbortError')throw replyUploadError('انتهت مهلة رفع الملف',true);
      if(error.code==='BOT_ORIGIN_UNAVAILABLE')throw replyUploadError('تعذّر العثور على رابط البوت حالياً؛ حاول مجدداً بعد اتصاله',true);
      if(error instanceof TypeError)throw networkUploadError();
      throw error;
    } finally {clearTimeout(timer)}
  }
  async function uploadReplyFile(file,type='image',onProgress=null){
    if(!file || !file.size)throw Error('اختر ملفاً غير فارغ');
    if(file.size>MAX_REPLY_FILE_BYTES)throw Error('الملف أكبر من 40 ميغابايت');
    const mime=fileMime(file)||'application/octet-stream';
    if(type==='image'&&!/^image\//.test(mime))throw Error('اختر صورة JPG أو PNG أو WebP أو GIF');
    const record=uploadRecord(file,type);if(record.result)return record.result;
    // Albums already retry each failed item individually in saveEditor.
    const limit=onProgress?1:(record.id?3:1);
    for(let attempt=1;attempt<=limit;attempt++){
      try{const result=await sendReplyFileOnce(file,type,mime,onProgress,record.id);record.result=result;return result;}
      catch(error){
        if(!error.retryable||attempt===limit)throw error;
        setUploadStatus(`تعذّر الوصول مؤقتاً؛ إعادة محاولة رفع «${file.name||'الملف'}» (${attempt+1}/${limit})…`);
        await new Promise(resolve=>setTimeout(resolve,attempt===1?500:1500));
      }
    }
  }
  async function uploadPickedImage(file){return (await uploadReplyFile(file,'image')).replyContent;}
  async function resolveImageRefForSave(currentRef){
    if(pendingReplyImage){return await uploadPickedImage(pendingReplyImage)}
    if(clearReplyImage)return '';
    return currentRef||'';
  }

  // ═══ بطاقات: صورة من المعرض بدل الرابط فقط ═══
  const blankCard=()=>({title:'',body:'',imageUrl:'',buttons:[{type:'cta_url',label:'',value:''}]});
  function cardEditor(c,i){
    const has=String(c.imageLocal||'').startsWith('local:');
    const previewSrc=has?mediaUrl('/api/replies/image?ref='+encodeURIComponent(c.imageLocal)+'&token='+encodeURIComponent(typeof TOKEN==='string'?TOKEN:'')):'';
    const rows=(Array.isArray(c.buttons)&&c.buttons.length?c.buttons:[{}]).map(b=>`<div class="ar-btn-row" data-btn-row><input class="cc-b-label" maxlength="24" placeholder="عنوان الزر" value="${e(b.label||'')}"><input class="cc-b-value" placeholder="نص الرد أو رابط https:// (اتركه فارغاً ليُرسل العنوان)" value="${e(b.value||'')}"><select class="cc-b-type"><option value="quick_reply" ${b.type!=='cta_url'?'selected':''}>رد</option><option value="cta_url" ${b.type==='cta_url'?'selected':''}>رابط</option></select><button type="button" class="ar-btn-del" data-del-row title="حذف">✕</button></div>`).join('');
    return `<div class="ar-form-section ar-carousel-card" data-card="${i}"><h3>البطاقة ${i+1}</h3>${input('unused','اسم البطاقة (حتى 60 حرفاً)',c.title||'').replace('id="unused"','class="cc-title"')}${area('unused','الوصف',c.body||'').replace('id="unused"','class="cc-body"')}<div class="ar-field ar-img-pick"><span>صورة البطاقة (من المعرض)</span><div class="ar-img-row"><label class="ar-img-btn">🖼️ اختر صورة<input type="file" class="cc-image-file" accept="image/*"></label><button type="button" class="ar-img-del cc-image-clear" ${has?'':'hidden'}>✕ إزالة</button></div><div class="ar-img-preview cc-image-preview" ${has?'':'hidden'}>${has?`<img alt="معاينة الصورة" src="${e(previewSrc)}">`:''}</div></div><div class="ar-field"><span>أو رابط صورة مباشر (اختياري — تُولَّد صورة تلقائياً إن تركتها فارغة)</span><input class="cc-image" placeholder="https://…" value="${e(c.imageUrl||'')}"></div>
<div class="ar-note" style="margin:2px 0 6px">🖼️ كل بطاقة تحتاج صورة ليعرضها واتساب. إن لم تختر صورة، يولّد البوت صورة ملوّنة تلقائياً بلون مشتق من عنوان البطاقة.</div><div class="ar-field"><span>أزرار البطاقة (حتى 3)</span><div class="ar-btn-rows" data-kind="card">${rows}</div><button type="button" class="btn btn-s cc-add-btn">＋ إضافة زر</button></div><input type="hidden" class="cc-image-local" value="${e(c.imageLocal||'')}"><button type="button" class="btn btn-s cc-remove">حذف البطاقة</button></div>`;
  }
  function readCards(){return [...document.querySelectorAll('.ar-carousel-card')].map(el=>({title:el.querySelector('.cc-title').value.trim(),body:el.querySelector('.cc-body').value.trim(),imageUrl:(el.querySelector('.cc-image')?.value||'').trim(),imageLocal:(el.querySelector('.cc-image-local')?.value||'').trim(),buttons:[...el.querySelectorAll('[data-btn-row]')].map(row=>({type:row.querySelector('.cc-b-type')?.value==='cta_url'?'cta_url':'quick_reply',label:row.querySelector('.cc-b-label').value.trim(),value:row.querySelector('.cc-b-value').value.trim()})).filter(b=>b.label||b.value)}))}
  function wireCard(card){
    const fileEl=card.querySelector('.cc-image-file'),preview=card.querySelector('.cc-image-preview'),clear=card.querySelector('.cc-image-clear'),hidden=card.querySelector('.cc-image-local');
    if(fileEl)fileEl.onchange=()=>{
      const file=fileEl.files?.[0];if(!file)return;
      if(!/^image\//.test(fileMime(file))){toast('❌ تعذّرت معرفة صيغة الصورة؛ اختر JPG أو PNG أو WebP أو GIF');fileEl.value='';return}
      if(file.size>MAX_REPLY_FILE_BYTES){toast('❌ الصورة أكبر من 40 ميغابايت');fileEl.value='';return}
      if(preview){preview.hidden=false;preview.innerHTML='<img alt="معاينة الصورة" src="'+editorImageUrl(file)+'">'}
      if(clear)clear.hidden=false;
      if(hidden)hidden.dataset.pending='1';
    };
    if(clear)clear.onclick=()=>{if(hidden){hidden.value='';delete hidden.dataset.pending}fileEl.value='';if(preview){preview.hidden=true;preview.innerHTML=''}clear.hidden=true};
    const addBtn=card.querySelector('.cc-add-btn');
    if(addBtn)addBtn.onclick=()=>{
      const rowsBox=card.querySelector('.ar-btn-rows');
      if(rowsBox.querySelectorAll('[data-btn-row]').length>=3){toast('الحد 3 أزرار للبطاقة');return}
      rowsBox.insertAdjacentHTML('beforeend','<div class="ar-btn-row" data-btn-row><input class="cc-b-label" maxlength="24" placeholder="عنوان الزر"><input class="cc-b-value" placeholder="نص الرد أو رابط https://"><select class="cc-b-type"><option value="quick_reply">رد</option><option value="cta_url">رابط</option></select><button type="button" class="ar-btn-del" data-del-row title="حذف">✕</button></div>');
      wireCard(card);
    };
    card.querySelectorAll('[data-del-row]').forEach(btn=>btn.onclick=()=>{
      const rowsBox=card.querySelector('.ar-btn-rows');
      if(rowsBox.querySelectorAll('[data-btn-row]').length<=1){toast('اترك زراً واحداً على الأقل للبطاقة');return}
      btn.closest('[data-btn-row]').remove();
    });
  }
  function albumItemEditor(it={},i=0){
    const ref=String(it.ref??it.imageLocal??it.imageUrl??it.video??it.image??'');
    const local=ref.startsWith('local:')?ref:'',url=/^https?:\/\//i.test(ref)?ref:'';
    return `<article class="al-item" data-album-item><div class="al-item-head"><b class="al-number">الوسيط ${i+1}</b><div><button type="button" class="al-up" aria-label="نقل الوسيط للأعلى">↑</button><button type="button" class="al-down" aria-label="نقل الوسيط للأسفل">↓</button><button type="button" class="al-remove" aria-label="حذف الوسيط">✕</button></div></div>
      <div class="al-thumb" aria-label="معاينة الوسيط"></div><small class="al-name"></small>
      <label class="ar-field"><span>النوع</span><select class="al-type"><option value="image" ${it.type!=='video'?'selected':''}>🖼️ صورة</option><option value="video" ${it.type==='video'?'selected':''}>🎬 فيديو</option></select></label>
      <label class="ar-img-btn al-replace">📁 اختيار ملف أو استبداله<input type="file" class="al-file" accept="image/*,video/*"></label>
      <label class="ar-field"><span>رابط مباشر اختياري</span><input class="al-url" placeholder="https://…" value="${e(url)}"></label><input type="hidden" class="al-local" value="${e(local)}">
      <label class="ar-field"><span>تعليق الوسيط (اختياري)</span><input class="al-cap" maxlength="1000" value="${e(it.caption||'')}"></label><small class="al-upload-status" aria-live="polite"></small></article>`;
  }
  function releaseAlbumPreviews(root=$('arAlbumItems')){
    root?.querySelectorAll('[data-album-item]').forEach(row=>{if(row._albumObjectUrl){URL.revokeObjectURL(row._albumObjectUrl);row._albumObjectUrl=''}});
  }
  function updateAlbum(){
    const box=$('arAlbumItems');if(!box)return;
    const rows=[...box.querySelectorAll('[data-album-item]')];
    if($('arAlbumCount'))$('arAlbumCount').textContent=`${rows.length} / 30`;
    rows.forEach((row,i)=>{
      row.querySelector('.al-number').textContent='الوسيط '+(i+1);
      row.querySelector('.al-up').disabled=i===0;row.querySelector('.al-down').disabled=i===rows.length-1;
      const type=row.querySelector('.al-type').value,ref=row.querySelector('.al-local').value,url=row.querySelector('.al-url').value.trim();
      let src=row._albumObjectUrl||(/^https?:\/\//i.test(url)?url:'');
      if(!src&&ref.startsWith('local:'))src=mediaUrl('/api/replies/'+(type==='video'?'video-preview':'image')+'?ref='+encodeURIComponent(ref)+'&token='+encodeURIComponent(typeof TOKEN==='string'?TOKEN:''));
      const thumb=row.querySelector('.al-thumb');
      thumb.innerHTML=src?(type==='video'?`<video src="${e(src)}" muted playsinline preload="metadata"></video><span>▶</span>`:`<img src="${e(src)}" alt="معاينة الوسيط">`):`<span>${type==='video'?'🎬':'🖼️'}</span>`;
      const media=thumb.querySelector('img,video');if(media)media.onerror=()=>{thumb.textContent=type==='video'?'🎬':'🖼️';thumb.title='المعاينة غير متاحة لهذا الملف'};
      row.querySelector('.al-name').textContent=row._albumFile?.name||(ref?'ملف محفوظ':url?'رابط مباشر':'لم يُختر ملف');
    });
  }
  function isAlbumMimeSupported(mime){return /^(image\/(jpeg|jpg|png|webp|gif)|video\/[a-z0-9.+-]+)$/i.test(mime)}
  function setAlbumFile(row,file,update=true){
    const mime=fileMime(file),type=isAlbumMimeSupported(mime)?(mime.startsWith('image/')?'image':'video'):'';
    if(!type)throw Error(`نوع الملف «${file.name||'غير معروف'}» غير مدعوم؛ الصور المدعومة JPG وPNG وWebP وGIF`);
    if(!file.size||file.size>MAX_REPLY_FILE_BYTES)throw Error(`الملف «${file.name||''}» فارغ أو أكبر من 40 ميغابايت`);
    if(row._albumObjectUrl)URL.revokeObjectURL(row._albumObjectUrl);
    row._albumFile=file;row._albumObjectUrl=URL.createObjectURL(file);row.querySelector('.al-type').value=type;
    row.querySelector('.al-url').value='';row.querySelector('.al-upload-status').textContent='بانتظار الرفع';row.classList.remove('al-upload-failed');if(update)updateAlbum();
  }
  function handleAlbumClick(ev){
    const box=$('arAlbumItems');if(!box)return;
    if(ev.target.closest('#arAddAlbumItem')){
      if(box.querySelectorAll('[data-album-item]').length>=30)return toast('❌ الحد 30 وسيطاً');
      box.insertAdjacentHTML('beforeend',albumItemEditor());updateAlbum();refreshPreview();return;
    }
    const row=ev.target.closest('[data-album-item]');if(!row)return;
    if(ev.target.closest('.al-remove')){if(row._albumObjectUrl)URL.revokeObjectURL(row._albumObjectUrl);row.remove()}
    else if(ev.target.closest('.al-up')&&row.previousElementSibling)box.insertBefore(row,row.previousElementSibling);
    else if(ev.target.closest('.al-down')&&row.nextElementSibling)box.insertBefore(row.nextElementSibling,row);
    else return;
    updateAlbum();refreshPreview();
  }
  function handleAlbumChange(ev){
    const box=$('arAlbumItems');if(!box)return;
    if(ev.target.id==='arAlbumFiles'){
      const files=[...ev.target.files],room=30-box.querySelectorAll('[data-album-item]').length;
      if(files.length>room){toast(`❌ يمكنك إضافة ${room} ملفات فقط؛ الحد 30`);ev.target.value='';return}
      let errors=[];
      for(const file of files){
        const mime=fileMime(file);if(!isAlbumMimeSupported(mime)||!file.size||file.size>MAX_REPLY_FILE_BYTES){errors.push(file.name||'ملف');continue}
        box.insertAdjacentHTML('beforeend',albumItemEditor());const row=box.lastElementChild;
        try{setAlbumFile(row,file,false)}catch(err){row.remove();errors.push(file.name||'ملف')}
      }
      ev.target.value='';updateAlbum();refreshPreview();
      if(errors.length)toast('❌ لم تُضف الملفات غير المدعومة أو الأكبر من 40 ميغابايت (الصور: JPG وPNG وWebP وGIF): '+errors.join('، '));
      else if(files.length)toast(`✅ أُضيف ${files.length} ملف إلى الألبوم`);
      return;
    }
    const row=ev.target.closest('[data-album-item]');if(!row)return;
    if(ev.target.matches('.al-file')){const file=ev.target.files?.[0];if(file)try{setAlbumFile(row,file)}catch(err){ev.target.value='';toast('❌ '+err.message)}}
    if(ev.target.matches('.al-url')&&ev.target.value.trim()){
      row.querySelector('.al-local').value='';row._albumFile=null;row.querySelector('.al-upload-status').textContent='';row.classList.remove('al-upload-failed');if(row._albumObjectUrl)URL.revokeObjectURL(row._albumObjectUrl);row._albumObjectUrl='';row.querySelector('.al-file').value='';
    }
    updateAlbum();refreshPreview();
  }
  function wireCards(){
    const list=$('arCards');if(!list)return;
    const update=()=>list.querySelectorAll('.ar-carousel-card').forEach((card,index)=>{
      card.dataset.card=String(index);const heading=card.querySelector('h3');if(heading)heading.textContent='البطاقة '+(index+1);
      wireCard(card);
      const rm=card.querySelector('.cc-remove');
      if(rm)rm.onclick=()=>{if(list.querySelectorAll('.ar-carousel-card').length<=2){toast('أقل عدد بطاقات 2');return}card.remove();update();refreshPreview()};
    });
    update();
    $('arAddCard').onclick=()=>{if(list.querySelectorAll('.ar-carousel-card').length>=10){toast('❌ الحد 10 بطاقات');return}list.insertAdjacentHTML('beforeend',cardEditor(blankCard(),list.querySelectorAll('.ar-carousel-card').length));update();refreshPreview()};
  }
  let productPreviewUrl='';
  function releaseProductPreview(){if(productPreviewUrl){URL.revokeObjectURL(productPreviewUrl);productPreviewUrl=''}}
  function wireRichTypes(){
    const fields=$('arTypeFields');if(!fields)return;
    updateAlbum();
    // ═══ [RICH-TYPES v8.99.13] أحداث نماذج الأنواع الخمسة ═══
    // ① تصويت — إضافة خيار / حذف خيار
    click('arAddPollOpt',()=>{
      const box=$('arPollOpts'); if(!box)return;
      const n=box.querySelectorAll('[data-poll-opt]').length;
      if(n>=12){toast('الحد 12 خياراً');return}
      const row=document.createElement('div');
      row.className='ar-btn-row'; row.setAttribute('data-poll-opt','');
      row.innerHTML=`<input class="pl-opt" maxlength="100" placeholder="الخيار ${n+1}"><button type="button" class="ar-btn-del" data-poll-del title="حذف">✕</button>`;
      box.appendChild(row);
    });
    // ② جهة اتصال — إضافة / حذف
    click('arAddContact',()=>{
      const box=$('arContactRows'); if(!box)return;
      const n=box.querySelectorAll('[data-contact-row]').length;
      if(n>=50){toast('الحد 50 جهة اتصال');return}
      const row=document.createElement('div');
      row.className='ar-form-section'; row.setAttribute('data-contact-row','');
      row.innerHTML=`<h3>جهة الاتصال ${n+1}</h3>`+
        `<label class="ar-field"><span>الاسم الكامل</span><input class="ct-name" maxlength="100" placeholder="الاسم"></label>`+
        `<label class="ar-field"><span>رقم الهاتف (مع رمز الدولة، مثال: +249912345678)</span><input class="ct-phone" maxlength="32" placeholder="+249912345678"></label>`+
        `<label class="ar-field"><span>الشركة (اختياري)</span><input class="ct-org" maxlength="100" placeholder="الشركة"></label>`+
        `<label class="ar-field"><span>المسمى الوظيفي (اختياري)</span><input class="ct-title" maxlength="100" placeholder="المسمى"></label>`+
        `<label class="ar-field"><span>البريد الإلكتروني (اختياري)</span><input class="ct-email" maxlength="120" placeholder="name@example.com"></label>`+
        `<button type="button" class="btn btn-s ct-remove">حذف جهة الاتصال</button>`;
      box.appendChild(row);
    });
    // ③ حذف ديناميكي (تفويض الحدث على مستوى المستند)
    fields.onclick=(ev)=>{
      if(ev.target.closest('[data-poll-del]')){
        const row=ev.target.closest('[data-poll-opt]');
        const box=$('arPollOpts');
        if(row&&box&&box.querySelectorAll('[data-poll-opt]').length>2){row.remove()}
        else toast('يجب أن يبقى خياران على الأقل');
        return;
      }
      if(ev.target.closest('.ct-remove')){
        const row=ev.target.closest('[data-contact-row]');
        const box=$('arContactRows');
        if(row&&box&&box.querySelectorAll('[data-contact-row]').length>1){row.remove()}
        else toast('يجب أن تبقى جهة اتصال واحدة على الأقل');
        return;
      }
      // ④ صورة المنتج — معاينة فورية
      const prClear=ev.target.closest('.pr-image-clear');
      if(prClear){
        const l=$('arProdImageLocal'), u=$('arProdImageUrl'), pv=document.querySelector('.pr-image-preview');
        releaseProductPreview();if(l)l.value=''; if(u)u.value='';
        if(pv){pv.innerHTML='';pv.hidden=true}
        const f=fields.querySelector('.pr-image-file');if(f)f.value='';
        prClear.hidden=true;
      }
      if(ev.target.closest('[data-pr-del]')){
        const row=ev.target.closest('[data-pr-opt]'),box=$('arPrOpts');
        if(row&&box&&box.querySelectorAll('[data-pr-opt]').length>2)row.remove();else toast('يجب أن يبقى خياران على الأقل');
      }
      handleAlbumClick(ev);
    };
    // ⑤ رفع صورة المنتج ⇒ معاينة
    fields.onchange=(ev)=>{
      handleAlbumChange(ev);
      const f=ev.target.closest('.pr-image-file');
      if(!f)return;
      const file=f.files?.[0]; if(!file)return;
      const pv=document.querySelector('.pr-image-preview');
      const clr=document.querySelector('.pr-image-clear');
      if(pv){releaseProductPreview();productPreviewUrl=URL.createObjectURL(file);pv.innerHTML=`<img alt="معاينة" src="${e(productPreviewUrl)}">`;pv.hidden=false}
      if(clr)clr.hidden=false;
    };

    // [POLL-RESULT] إضافة/حذف خيار
    click('arAddPrOpt',()=>{
      const box=$('arPrOpts'); if(!box)return;
      const n=box.querySelectorAll('[data-pr-opt]').length;
      if(n>=12){toast('الحد 12 خياراً');return}
      const row=document.createElement('div');
      row.className='ar-btn-row'; row.setAttribute('data-pr-opt','');
      row.innerHTML=`<input class="pr-opt-name" maxlength="100" placeholder="الخيار ${n+1}" style="flex:2"><input class="pr-opt-votes" type="number" min="0" placeholder="أصوات" value="0" style="flex:1"><button type="button" class="ar-btn-del" data-pr-del title="حذف">✕</button>`;
      box.appendChild(row);
    });

  }
  // Preview is strictly local: no button here sends a WhatsApp request.
  let previewState={step:'',answer:'',album:0,card:0,poll:[],board:Array(9).fill(''),turn:'X',ludo:[0,0,0,0],player:0};
  const previewUrls=new Map();
  function previewFileUrl(file){if(!file)return '';if(!previewUrls.has(file))previewUrls.set(file,URL.createObjectURL(file));return previewUrls.get(file)}
  function releasePreviewMedia(){
    $('arPreview')?.querySelectorAll('video,audio').forEach(media=>{try{media.pause()}catch{};media.removeAttribute('src')});
    for(const url of previewUrls.values())URL.revokeObjectURL(url);previewUrls.clear();releaseSingleMediaPreview();
  }
  function previewSource(file,ref,kind){
    if(file)return previewFileUrl(file);const value=String(ref||'').trim();
    if(/^https?:\/\//i.test(value))return value;
    if(value.startsWith('local:')){
      const route=kind==='video'?'video-preview':kind==='audio'?'audio-preview':'image';
      return mediaUrl('/api/replies/'+route+'?ref='+encodeURIComponent(value)+'&token='+encodeURIComponent(typeof TOKEN==='string'?TOKEN:''));
    }
    return '';
  }
  function previewPlayable(kind,src){
    if(!src)return '<div class="pv-muted">لم يُضف ملف بعد</div>';
    if(kind==='video')return `<video class="pv-img" src="${e(src)}" controls playsinline preload="metadata"></video>`;
    if(kind==='audio')return `<audio class="pv-audio" src="${e(src)}" controls preload="metadata"></audio>`;
    return `<img class="pv-img" src="${e(src)}" alt="معاينة الوسيط">`;
  }
  function closeReplyPreview(){
    const box=$('arPreview');releasePreviewMedia();if(box){box.innerHTML='';box.hidden=true;}
    const toggle=$('arPreviewToggle');if(toggle){toggle.textContent='👁️ معاينة الرد';toggle.setAttribute('aria-expanded','false')}
  }
  function resetPreview(){previewState={step:'',answer:'',album:0,card:0,poll:[],board:Array(9).fill(''),turn:'X',ludo:[0,0,0,0],player:0}}
  function previewGameWinner(board){for(const [a,b,c] of [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]])if(board[a]&&board[a]===board[b]&&board[a]===board[c])return board[a];return board.every(Boolean)?'تعادل':''}
  function handlePreviewClick(ev){
    const btn=ev.target.closest('button[data-pv]');if(!btn)return;
    const action=btn.dataset.pv,index=Number(btn.dataset.index||0),type=$('arType').value;
    if(action==='back'){previewState.step='';previewState.answer=''}
    else if(action==='entry'){
      const step=previewState.step,entries=step?(readSteps()[step]?.entries||[]):readBtnRows(),item=entries[index];
      if(item){if(item.next&&readSteps()[item.next]){previewState.step=item.next;previewState.answer=''}else previewState.answer=item.type==='quick'?(item.value||item.label):`محاكاة ${BTN_TYPE_LABELS[item.type]||'الخيار'}: ${item.value||item.label}`;}
    }else if(action==='card-action'){
      const item=readCards()[previewState.card]?.buttons?.[index];if(item)previewState.answer=item.type==='cta_url'?`محاكاة فتح الرابط: ${item.value}`:(item.value||item.label);
    }else if(action==='album-prev')previewState.album=Math.max(0,previewState.album-1);
    else if(action==='album-next')previewState.album++;
    else if(action==='card-prev'){previewState.card=Math.max(0,previewState.card-1);previewState.answer=''}
    else if(action==='card-next'){previewState.card++;previewState.answer=''}
    else if(action==='poll'){const multi=$('arPollSelectable')?.value==='0';const selected=previewState.poll.includes(index);previewState.poll=multi?(selected?previewState.poll.filter(i=>i!==index):[...previewState.poll,index]):[index];}
    else if(action==='xo'&&!previewState.board[index]&&!previewGameWinner(previewState.board)){
      previewState.board[index]=previewState.turn;
      if(!previewGameWinner(previewState.board)){
        if(type==='xo'||type==='xo_ultra'){const next=previewState.board.indexOf('');if(next>=0)previewState.board[next]='O'}
        else previewState.turn=previewState.turn==='X'?'O':'X';
      }
    }else if(action==='ludo'){const dice=1+Math.floor(Math.random()*6),p=previewState.player;previewState.ludo[p]=Math.min(20,previewState.ludo[p]+dice);previewState.answer=`اللاعب ${p+1}: النرد ${dice}`;previewState.player=(p+1)%4;}
    else if(action==='reset-game'){previewState.board=Array(9).fill('');previewState.turn='X';previewState.ludo=[0,0,0,0];previewState.player=0;previewState.answer=''}
    refreshPreview();
  }
  // Update preview in place so editing a caption does not restart playback.
  function patchPreviewNode(oldNode,newNode){
    if(oldNode.nodeType!==newNode.nodeType||oldNode.nodeName!==newNode.nodeName){oldNode.replaceWith(newNode.cloneNode(true));return}
    if(oldNode.nodeType===3){if(oldNode.nodeValue!==newNode.nodeValue)oldNode.nodeValue=newNode.nodeValue;return}
    if(oldNode.nodeType!==1)return;
    for(const attr of [...oldNode.attributes])if(!newNode.hasAttribute(attr.name))oldNode.removeAttribute(attr.name);
    for(const attr of [...newNode.attributes])if(oldNode.getAttribute(attr.name)!==attr.value)oldNode.setAttribute(attr.name,attr.value);
    if(['VIDEO','AUDIO','IFRAME'].includes(oldNode.tagName))return;
    let i=0;while(i<newNode.childNodes.length){if(!oldNode.childNodes[i])oldNode.appendChild(newNode.childNodes[i].cloneNode(true));else patchPreviewNode(oldNode.childNodes[i],newNode.childNodes[i]);i++}
    while(oldNode.childNodes.length>newNode.childNodes.length)oldNode.lastChild.remove();
  }
  function setPreviewHtml(box,html){
    const template=document.createElement('template');template.innerHTML=html;
    const node=template.content.firstElementChild;
    if(!box.firstElementChild)box.appendChild(node);else patchPreviewNode(box.firstElementChild,node);
  }
  // ═══ [PREVIEW] معاينة تقريبية كما تظهر الرسالة في واتساب ═══
  function refreshPreview(){
    const box=$('arPreview');if(!box||box.hidden)return;
    const type=$('arType')?.value||'text';
    const img=document.querySelector('#arReplyImagePreview img')?.getAttribute('src')||'';
    const mediaFile=$('arFile')?.files?.[0];
    const mediaPreview='';
    let html='';
    // ═══ [RICH-TYPES v8.99.13] معاينات الأنواع الخمسة ═══
    if(type==='poll'){
      const name=$('arPollName')?.value||'';
      const opts=[...document.querySelectorAll('[data-poll-opt] .pl-opt')].map(i=>i.value.trim()).filter(Boolean);
      html=`<div class="pv-bubble"><div class="pv-text"><b>${e(name)||'<span class="pv-muted">سؤال التصويت…</span>'}</b></div><div class="pv-btns">${opts.map((o,i)=>`<button type="button" class="pv-btn" data-pv="poll" data-index="${i}" aria-pressed="${previewState.poll.includes(i)}">${previewState.poll.includes(i)?'☑':'◯'} ${e(o)}</button>`).join('')||'<div class="pv-muted">لا خيارات</div>'}</div><div class="pv-foot">📊 اختيار تجريبي فقط</div></div>`;
    } else if(type==='contact'){
      const rows=[...document.querySelectorAll('[data-contact-row]')].map(el=>({
        name:(el.querySelector('.ct-name')?.value||'').trim(),
        phone:(el.querySelector('.ct-phone')?.value||'').trim(),
        org:(el.querySelector('.ct-org')?.value||'').trim(),
        email:(el.querySelector('.ct-email')?.value||'').trim(),
      })).filter(c=>c.name||c.phone);
      html=`<div class="pv-bubble">${rows.map(c=>`<div class="pv-card" style="margin-bottom:6px"><b>👤 ${e(c.name)||'<span class="pv-muted">اسم…</span>'}</b><span>${e(c.phone)}</span>${c.org?`<span>🏢 ${e(c.org)}</span>`:''}${c.email?`<span>✉️ ${e(c.email)}</span>`:''}</div>`).join('')||'<div class="pv-muted">لا جهات اتصال</div>'}<div class="pv-btn">💾 حفظ جهة الاتصال</div></div>`;
    } else if(type==='location'){
      const lat=$('arLocLat')?.value||'', lng=$('arLocLng')?.value||'', nm=$('arLocName')?.value||'', ad=$('arLocAddress')?.value||'';
      const ok=lat&&lng&&Number(lat)>=-90&&Number(lat)<=90&&Number(lng)>=-180&&Number(lng)<=180;
      html=`<div class="pv-bubble"><div class="pv-text"><b>📍 ${e(nm)||'الموقع'}</b></div><div class="pv-text">${e(ad)||'<span class="pv-muted">لا عنوان</span>'}</div><div class="pv-card" style="text-align:center;padding:14px">🗺️<br><small>${ok?`${e(lat)}, ${e(lng)}`:'<span class="pv-muted">الإحداثيات ناقصة أو غير صالحة</span>'}</small></div><div class="pv-btn">🧭 الاتجاهات</div></div>`;
    } else if(type==='event'){
      const nm=$('arEventName')?.value||'', st=$('arEventStart')?.value||'', en=$('arEventEnd')?.value||'', pl=$('arEventPlace')?.value||'';
      const fmt=(d)=>{if(!d)return '';try{return new Date(d).toLocaleString('ar',{dateStyle:'medium',timeStyle:'short'})}catch{return d}};
      html=`<div class="pv-bubble"><div class="pv-text"><b>📅 ${e(nm)||'<span class="pv-muted">اسم الحدث…</span>'}</b></div>${$('arEventDesc')?.value?`<div class="pv-text">${e($('arEventDesc').value)}</div>`:''}<div class="pv-card">🕐 ${e(fmt(st))||'<span class="pv-muted">لم يُحدد الوقت</span>'}${en?`<br>⏹ ${e(fmt(en))}`:''}${pl?`<br>📍 ${e(pl)}`:''}</div><div class="pv-btns"><div class="pv-btn">✅ سأحضر</div><div class="pv-btn">❌ لن أحضر</div></div></div>`;
    } else if(type==='product'){
      const t=$('arProdTitle')?.value||'', d=$('arProdDesc')?.value||'', pr=$('arProdPrice')?.value||'', cu=$('arProdCurrency')?.value||'SAR';
      const im=document.querySelector('.pr-image-preview img')?.getAttribute('src')||'';
      const priceTxt=pr&&Number.isFinite(Number(pr))?`${Number(pr).toFixed(2)} ${cu}`:'<span class="pv-muted">بدون سعر</span>';
      html=`<div class="pv-bubble">${im?`<img class="pv-img" src="${im}">`:''}<div class="pv-text"><b>🛍️ ${e(t)||'<span class="pv-muted">اسم المنتج…</span>'}</b></div><div class="pv-text">${e(d)}</div><div class="pv-card" style="display:flex;justify-content:space-between"><span>💰 السعر</span><b>${priceTxt}</b></div><div class="pv-btn">👁️ عرض المنتج</div></div>`;
    } else if(type==='album'){
      const items=[...document.querySelectorAll('[data-album-item]')].filter(row=>row._albumFile||row.querySelector('.al-local').value||row.querySelector('.al-url').value.trim());
      previewState.album=Math.max(0,Math.min(previewState.album,items.length-1));const row=items[previewState.album];
      let content='<div class="pv-muted">لا وسائط</div>';
      if(row){const media=row.querySelector('.al-thumb img,.al-thumb video');const src=media?.getAttribute('src')||'';const video=row.querySelector('.al-type').value==='video';
        content=src?(video?`<video class="pv-img" controls playsinline src="${e(src)}"></video>`:`<img class="pv-img" alt="معاينة صورة" src="${e(src)}">`):`<div class="pv-card">${video?'🎬':'🖼️'} لا تتوفر معاينة لهذا الملف</div>`;
        content+=`<div class="pv-text">${e(row.querySelector('.al-cap').value||'')}</div>`;}
      html=`<div class="pv-bubble"><div class="pv-text">${e($('arAlbumCaption')?.value||'')}</div>${content}<div class="pv-nav"><button type="button" data-pv="album-prev" ${previewState.album===0?'disabled':''}>السابق</button><span>${items.length?previewState.album+1:0} / ${items.length}</span><button type="button" data-pv="album-next" ${previewState.album>=items.length-1?'disabled':''}>التالي</button></div><div class="pv-foot">${e($('arAlbumFooter')?.value||'')}</div></div>`;
    } else if(type==='group_invite'){
      const sub=$('arInviteSubject')?.value||'', lnk=$('arInviteLink')?.value||'', txt=$('arInviteText')?.value||'', dys=$('arInviteDays')?.value||'3';
      html=`<div class="pv-bubble"><div class="pv-card" style="padding:14px">👥<br><b>${e(sub)||'<span class="pv-muted">اسم المجموعة…</span>'}</b>${txt?`<br><small>${e(txt)}</small>`:''}<br><small class="pv-muted">${/chat\.whatsapp\.com\//.test(lnk)?'✓ رابط صالح':'⚠ رابط غير صالح'} · ${dys} يوم</small></div><div class="pv-btn">انضمام إلى المجموعة</div></div>`;
    } else if(type==='ptv'){
      const file=$('arPtvFile')?.files?.[0],ref=$('arPtvLocal')?.value||$('arPtvUrl')?.value||'';
      html=`<div class="pv-bubble"><b>🎥 معاينة فيديو دائري</b>${previewPlayable('video',previewSource(file,ref,'video'))}<div class="pv-text">${e($('arPtvCaption')?.value||'')}</div></div>`;
    } else if(type==='share_phone'||type==='request_phone'){
      const isShare=type==='share_phone';
      const msg=$(isShare?'arShareMsg':'arRequestMsg')?.value||'';
      html=`<div class="pv-bubble">${msg?`<div class="pv-text">${e(msg)}</div>`:''}<div class="pv-card" style="text-align:center;padding:14px">${isShare?'📤':'📥'}<br><b>${isShare?'مشاركة رقم الهاتف':'طلب رقم الهاتف'}</b><br><small class="pv-muted">${isShare?'سيظهر زر للمستخدم لمشاركة رقمه':'سيُطلب من المستخدم إرسال رقمه'}</small></div>${isShare?'<div class="pv-btn">📱 مشاركة رقمي</div>':'<div class="pv-btn">📥 إرسال رقمي</div>'}</div>`;
    } else if(['gif','voice_note','view_once','audio_once','video_msg'].includes(type)){
      const meta={gif:{title:'🎞️ صورة متحركة',file:'arGifFile',local:'arGifLocal',url:'arGifUrl',cap:'arGifCaption',kind:'video'},voice_note:{title:'🎤 رسالة صوتية',file:'arVoiceFile',local:'arVoiceLocal',url:'arVoiceUrl',kind:'audio'},view_once:{title:'👁️ عرض مرة واحدة',file:'arVOFile',local:'arVOLocal',url:'arVOUrl',cap:'arVOCaption',kind:$('arVOType')?.value==='video'?'video':'image'},audio_once:{title:'🔊 صوتية مؤقتة',file:'arAOFile',local:'arAOLocal',url:'arAOUrl',kind:'audio'},video_msg:{title:'🎬 رسالة فيديو',file:'arVidFile',local:'arVidLocal',url:'arVidUrl',cap:'arVidCaption',kind:'video'}}[type];
      const file=$(meta.file)?.files?.[0],ref=$(meta.local)?.value||$(meta.url)?.value||'';
      const kind=type==='gif'&&file?.type==='image/gif'?'image':meta.kind;
      html=`<div class="pv-bubble"><b>${meta.title}</b>${previewPlayable(kind,previewSource(file,ref,kind))}<div class="pv-text">${e(meta.cap?($(meta.cap)?.value||''):'')}</div><div class="pv-foot">معاينة محلية؛ العرض لمرة واحدة غير مطبق هنا.</div></div>`;
    } else if(type==='poll_result'){
      const nm=$('arPrName')?.value||'';
      const opts=[...document.querySelectorAll('[data-pr-opt]')].map(el=>({
        option:(el.querySelector('.pr-opt-name')?.value||'').trim(),
        votes:Math.max(0,Math.trunc(Number(el.querySelector('.pr-opt-votes')?.value)||0)),
      })).filter(o=>o.option);
      const tot=opts.reduce((s,o)=>s+o.votes,0);
      html=`<div class="pv-bubble"><div class="pv-text"><b>📊 ${e(nm)||'<span class="pv-muted">سؤال التصويت…</span>'}</b></div>${opts.map(o=>{const pct=(tot?Math.round((o.votes/tot)*100):0);return `<div style="padding:4px 0"><small>${e(o.option)} · ${o.votes} (${pct}%)</small><div style="height:6px;background:#333;border-radius:3px"><div style="height:6px;background:#25d366;border-radius:3px;width:${pct}%"></div></div></div>`}).join('')||'<div class="pv-muted">لا خيارات</div>'}<div class="pv-foot">إجمالي الأصوات: ${tot}</div></div>`;
    } else if(type.startsWith('button_')){
      const steps=readSteps(),block=previewState.step?steps[previewState.step]:null;
      if(previewState.step&&!block)previewState.step='';
      const entries=block?.entries||readBtnRows(),body=block?.text??($('arButtonBody')?.value||'');
      const buttons=entries.map((x,i)=>`<button type="button" class="pv-btn" data-pv="entry" data-index="${i}">${e(x.label||'زر')}<small>${e(BTN_TYPE_LABELS[x.type]||'رد')}${x.next?' ← خطوة':''}</small></button>`).join('');
      html=`<div class="pv-bubble">${img&&!block?`<img class="pv-img" src="${e(img)}" alt="صورة الرد">`:''}<div class="pv-text">${e(body)||'<span class="pv-muted">نص الرسالة…</span>'}</div><div class="pv-btns">${buttons||'<div class="pv-muted">لا أزرار بعد</div>'}</div>${previewState.step?'<button type="button" data-pv="back" class="pv-back">↩ الرسالة الأولى</button>':''}${previewState.answer?`<div class="pv-result">النتيجة التجريبية: ${e(previewState.answer)}</div>`:''}</div>`;
    }else if(type==='carousel'){
      let cards=[];try{cards=readCards()}catch{}previewState.card=Math.max(0,Math.min(previewState.card,cards.length-1));
      const c=cards[previewState.card],im=document.querySelector(`.ar-carousel-card[data-card="${previewState.card}"] .cc-image-preview img`)?.getAttribute('src')||(/^https?:\/\//i.test(c?.imageUrl||'')?c.imageUrl:'');
      html=`<div class="pv-bubble"><div class="pv-text">${e($('arCarouselCaption')?.value||'')}</div>${c?`<div class="pv-card">${im?`<img class="pv-img" src="${e(im)}" alt="صورة البطاقة">`:''}<b>${e(c.title||'بطاقة')}</b><span>${e(c.body||'')}</span><div class="pv-btns">${(c.buttons||[]).map((b,i)=>`<button type="button" class="pv-btn" data-pv="card-action" data-index="${i}">${e(b.label||'زر')}</button>`).join('')}</div></div>`:'<div class="pv-muted">لا بطاقات</div>'}<div class="pv-nav"><button type="button" data-pv="card-prev" ${previewState.card===0?'disabled':''}>السابق</button><span>${cards.length?previewState.card+1:0} / ${cards.length}</span><button type="button" data-pv="card-next" ${previewState.card>=cards.length-1?'disabled':''}>التالي</button></div>${previewState.answer?`<div class="pv-result">النتيجة التجريبية: ${e(previewState.answer)}</div>`:''}</div>`;
    }else if(['xo','xo_ultra','xo_multi'].includes(type)){
      const winner=previewGameWinner(previewState.board);html=`<div class="pv-bubble"><b>🎮 محاكاة XO</b><div class="pv-xo">${previewState.board.map((v,i)=>`<button type="button" data-pv="xo" data-index="${i}" ${v||winner?'disabled':''}>${v||'·'}</button>`).join('')}</div><div class="pv-foot">${winner?(winner==='تعادل'?'تعادل':`الفائز: ${winner}`):`الدور: ${previewState.turn}`}</div><button type="button" class="pv-back" data-pv="reset-game">إعادة اللعب</button></div>`;
    }else if(type==='ludo'){
      html=`<div class="pv-bubble"><b>🎲 محاكاة لودو مبسطة</b><div class="pv-text">${previewState.ludo.map((n,i)=>`${['🔴','🔵','🟢','🟡'][i]} ${n}/20`).join(' · ')}</div><button type="button" class="pv-btn" data-pv="ludo">رمي النرد للاعب ${previewState.player+1}</button><div class="pv-foot">${e(previewState.answer)}</div><button type="button" class="pv-back" data-pv="reset-game">إعادة</button></div>`;
    }else if(type==='rotating'){
      const lines=($('arRotating')?.value||'').split('\n').filter(x=>x.trim());html=`<div class="pv-bubble"><b>🔄 رسائل متناوبة</b>${lines.map((x,i)=>`<div class="pv-card">${i+1}. ${e(x)}</div>`).join('')||'<span class="pv-muted">أضف رسالة</span>'}</div>`;
    }else if(type==='morphing'){
      html=`<div class="pv-bubble"><b>✏️ رسالة تتعدّل</b><div class="pv-text">${e($('arContent')?.value||'')}</div><div class="pv-card">${e($('arMorph')?.value||'لا تعديلات بعد')}</div></div>`;
    }else if(type==='html'){
      const code=$('arContent')?.value||'';const doc=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;">`+code;
      html=`<div class="pv-bubble"><b>📄 معاينة HTML معزولة</b><iframe class="pv-html" sandbox srcdoc="${e(doc)}" title="معاينة HTML"></iframe><div class="pv-foot">البرامج والاتصالات الخارجية معطلة في المعاينة</div></div>`;
    }else if(type==='reaction'){
      html=`<div class="pv-bubble"><b>تفاعل تجريبي</b><div class="pv-card">${e($('arContent')?.value||'🙂')}</div></div>`;
    }else if(type==='code'){
      html=`<div class="pv-bubble"><b>📋 مربع كود</b><pre class="pv-code">${e($('arContent')?.value||'')}</pre></div>`;
    }else if(type==='ai'){
      html=`<div class="pv-bubble"><b>✦ توجيه الذكاء الاصطناعي</b><div class="pv-text">${e($('arContent')?.value||'الإعداد الافتراضي')}</div><div class="pv-foot">الرد الفعلي يُولّد عند وصول رسالة؛ لن يُطلب الذكاء في المعاينة.</div></div>`;
    }else if(media.includes(type)){
      const file=$('arFile')?.files?.[0],ref=editing.replyType===type?editing.replyContent||'':'';
      if(type==='document')html=`<div class="pv-bubble"><b>📎 ملف</b><div class="pv-card">${e(file?.name||editing._fileName||'لم يُختر ملف')}</div></div>`;
      else {const kind=type==='sticker'?'image':type;html=`<div class="pv-bubble"><b>${e(types[type])}</b>${previewPlayable(kind,previewSource(file,ref,kind))}</div>`;}
    }else{
      const text=$('arContent')?.value||'';
      const shownImage=img||mediaPreview;
      html=`<div class="pv-bubble">${shownImage?`<img class="pv-img" src="${shownImage}">`:''}<div class="pv-text">${e(text)|| (media.includes(type)?`<span class="pv-muted">${e(types[type]||'ملف')} — سيُرسل كوسائط فعلية</span>`:'<span class="pv-muted">اكتب نص الرد…</span>')}</div></div>`;
    }
    setPreviewHtml(box,`<div class="pv-wrap"><div class="pv-label">👁️ معاينة تفاعلية فقط — لا إرسال أو تنفيذ حقيقي</div>${html}</div>`);
  }
  // ═══ [TEMPLATES] القوالب خلف زر: بحث وتصنيف ومعاينة واضحة ═══
  async function openTemplatePicker(){
    try{
      if(!templateCache){templateCache=(await api('/api/replies/templates')).templates||[];arTemplates=templateCache;}
    }catch(err){return toast('❌ تعذّر تحميل القوالب: '+err.message)}
    const old=document.getElementById('arTemplateModal');if(old)old.remove();
    const modal=document.createElement('div');modal.id='arTemplateModal';modal.className='ar-template-modal';
    modal.innerHTML=`<div class="ar-template-dialog" role="dialog" aria-modal="true" aria-label="القوالب الجاهزة"><div class="ar-template-dialog-head"><div><span class="ar-kicker">اختصار ذكي</span><h2>⚡ القوالب الجاهزة</h2><p>اختر قالباً، وسيُفتح في المحرر لتعدّله قبل الحفظ.</p></div><button type="button" class="ar-close" data-tpl-close>×</button></div><div class="ar-template-tools"><input id="arTplSearch" placeholder="🔎 ابحث باسم القالب أو نوع الرد…"><div class="ar-template-cats">${templateCategories.map((c,i)=>`<button type="button" class="ar-template-cat ${i===0?'active':''}" data-tpl-cat="${e(c)}">${e(c)}</button>`).join('')}</div></div><div id="arTplList" class="ar-template-list"></div></div>`;
    document.body.appendChild(modal);
    let category='الكل',query='';
    const closeModal=()=>modal.remove();
    modal.querySelector('[data-tpl-close]').onclick=closeModal;
    modal.addEventListener('click',ev=>{if(ev.target===modal)closeModal()});
    const paint=()=>{
      const list=arTemplates.filter(t=>{const cat=templateCategory(t);const hay=`${t.name||''} ${t.description||''} ${types[t.replyType]||t.replyType||''} ${cat}`.toLowerCase();return (!query||hay.includes(query))&&(category==='الكل'||cat===category)});
      const box=modal.querySelector('#arTplList');
      box.innerHTML=list.length?list.map(t=>`<article class="ar-template-item"><div class="ar-template-item-icon">${e(t.icon||'✦')}</div><div class="ar-template-item-body"><div class="ar-template-item-title"><b>${e(t.name)}</b><span>${e(templateCategory(t))}</span></div><p>${e(t.description||'')}</p><small>نوع الرد: ${e(types[t.replyType]||t.replyType||'نص')} · المفتاح المقترح: ${e(t.trigger||'—')}</small></div><button type="button" class="btn btn-p" data-tpl="${e(t.id)}">استخدام</button></article>`).join(''):'<div class="ar-template-empty">لا توجد قوالب مطابقة لهذا البحث أو التصنيف.</div>';
      box.querySelectorAll('[data-tpl]').forEach(b=>b.onclick=async()=>{try{const patch=await api('/api/replies/template',{id:b.dataset.tpl});closeModal();openEditor({...patch,isActive:true,target:'all',scope:'both'});toast('✅ تم تحميل القالب — عدّل ثم احفظ')}catch(err){toast('❌ '+err.message)}});
    };
    modal.querySelector('#arTplSearch').oninput=ev=>{query=ev.target.value.trim().toLowerCase();paint()};
    modal.querySelectorAll('[data-tpl-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.tplCat;modal.querySelectorAll('[data-tpl-cat]').forEach(x=>x.classList.toggle('active',x===b));paint()});
    paint();setTimeout(()=>modal.querySelector('#arTplSearch')?.focus(),0);
  }
  function wireTemplates(){click('arTemplateOpen',openTemplatePicker)}
  // ══ [SITE-PROJECTS v8.94.0] 📦 استوديو المواقع: كود / ملف / رابط + ملفات + معاينة ══
  async function siteApi(pathname, body){
    const res = await api(pathname, body);
    return res;
  }
  function htmlStudio(r){
    const pid = r.siteProjectId || '';
    return `
<div class="ar-site-studio" data-site-studio>
  <div class="ar-note" style="margin-bottom:10px">📦 <b>مشروع موقع</b> — الصق كوداً، أو ارفع <code>index.html</code>، أو ضع رابط موقع ليُحمَّل بمحتوياته (HTML + الصور + CSS + JS). تُحفظ الملفات فعلياً على القرص وقابلة للتعديل والتحميل.</div>
  <div class="ar-field"><span>مشروع محفوظ</span>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <select id="arSiteProject" style="flex:1;min-width:160px"><option value="">— بدون (كود مباشر) —</option></select>
      <button type="button" class="btn btn-s" id="arSiteRefresh">⟳</button>
      <button type="button" class="btn btn-s danger" id="arSiteDelete">حذف</button>
    </div>
  </div>
  <div class="ar-field"><span>اسم المشروع</span><input id="arSiteName" maxlength="60" placeholder="موقعي"></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
    <label class="btn btn-s ar-img-btn">📂 رفع index.html<input type="file" id="arSiteFile" accept=".html,.htm,text/html"></label>
    <button type="button" class="btn btn-s" id="arSiteImport">🌐 تنزيل من رابط</button>
  </div>
  <div class="ar-field" id="arSiteUrlWrap" hidden><span>رابط الموقع</span>
    <div style="display:flex;gap:6px"><input id="arSiteUrl" placeholder="https://example.com"><button type="button" class="btn btn-p" id="arSiteGo">تنزيل الموقع</button></div>
  </div>
  <div id="arSiteStatus" class="ar-note" hidden></div>
  <div id="arSiteFiles" class="ar-site-files"></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
    <button type="button" class="btn btn-s" id="arSitePreview">👁️ معاينة</button>
    <button type="button" class="btn btn-s" id="arSiteSaveFile">💾 حفظ الملف المفتوح</button>
    <button type="button" class="btn btn-s" id="arSiteAddFile">＋ ملف جديد</button>
  </div>
  <div id="arSitePreviewBox" class="ar-site-preview" hidden></div>
  <div class="ar-field" id="arSiteEditorWrap" hidden><span>محرر الملف</span>
    <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px"><code id="arSiteOpenName" style="flex:1;font-size:11px"></code><button type="button" class="btn btn-s" id="arSiteCloseFile">✕</button></div>
    <textarea id="arSiteEditor" rows="12" spellcheck="false" style="font-family:ui-monospace,Consolas,monospace;direction:ltr;text-align:left"></textarea>
  </div>
  <label class="ar-field"><span>كود HTML</span><textarea id="arContent" rows="10" spellcheck="false" style="font-family:ui-monospace,Consolas,monospace;direction:ltr;text-align:left">${e(r.replyContent||'')}</textarea><small>ابدأ الكتابة أو الصق الكود — يُنشأ المشروع ويُحفظ <code>index.html</code> تلقائياً. الصور تُبنى بالكود أو ترفعها كملفات.</small></label>
  <input type="hidden" id="arSiteProjectId" value="${e(pid)}">
  <input type="hidden" id="arFileEdited" value="0">
</div>`;
  }
  function wireHtmlStudio(){
    const root=document.querySelector('[data-site-studio]'); if(!root) return;
    const $s=id=>root.querySelector('#'+id)||document.getElementById(id);
    const status=(msg,err)=>{const b=$s('arSiteStatus');if(!b)return;b.hidden=false;b.textContent=msg;b.style.color=err?'#ff8f9a':''};
    let openFile='';
    const paintFiles=(files)=>{
      const box=$s('arSiteFiles'); if(!box)return;
      box.innerHTML=(files||[]).length
        ? '<div class="ar-note" style="margin:6px 0">📁 الملفات على القرص ('+files.length+')</div>'+files.map(f=>`<div class="ar-site-file" data-file="${e(f.name)}"><code>${e(f.name)}</code><span>${(f.size/1024).toFixed(1)} KB</span><button type="button" class="btn btn-s" data-open="${e(f.name)}">فتح</button><button type="button" class="btn btn-s danger" data-del="${e(f.name)}">✕</button></div>`).join('')
        : '<div class="ar-note">لا توجد ملفات بعد.</div>';
      box.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openProjectFile(b.dataset.open));
      box.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{
        const pid=$s('arSiteProjectId').value; if(!pid)return;
        if(!confirm('حذف الملف '+b.dataset.del+'؟'))return;
        try{await siteApi('/api/sites/file/delete',{projectId:pid,name:b.dataset.del});status('حُذف '+b.dataset.del);await refreshFiles();}catch(err){status(err.message,true)}
      });
    };
    const openProjectFile=async(name)=>{
      const pid=$s('arSiteProjectId').value; if(!pid)return;
      try{
        const url='/api/sites/file?projectId='+encodeURIComponent(pid)+'&name='+encodeURIComponent(name);
        const res=await fetch(url,{headers:{'x-webapp-token':typeof TOKEN==='string'?TOKEN:''}});
        if(!res.ok)throw Error('تعذر فتح الملف');
        const ct=res.headers.get('content-type')||'';
        $s('arSiteEditorWrap').hidden=false; $s('arSiteOpenName').textContent=name; openFile=name;
        if(/image|font|audio|video|octet/.test(ct)){ $s('arSiteEditor').value='— ملف ثنائي لا يُحرَّر كنص —'; $s('arSiteEditor').disabled=true; }
        else { $s('arSiteEditor').disabled=false; $s('arSiteEditor').value=await res.text(); }
        status('فتح '+name);
        if(name==='index.html'&&$s('arContent')){$s('arContent').value=$s('arSiteEditor').value;}
      }catch(err){status(err.message,true)}
    };
    const refreshFiles=async()=>{
      const pid=$s('arSiteProjectId').value; if(!pid){paintFiles([]);return;}
      try{const r=await siteApi('/api/sites/files?projectId='+encodeURIComponent(pid));paintFiles(r.files);}catch(err){status(err.message,true)}
    };
    const refreshProjects=async()=>{
      try{
        const r=await siteApi('/api/sites/list'); const sel=$s('arSiteProject'); if(!sel)return;
        const cur=$s('arSiteProjectId').value;
        sel.innerHTML='<option value="">— بدون (كود مباشر) —</option>'+((r.projects||[]).map(p=>`<option value="${e(p.id)}" ${p.id===cur?'selected':''}>${e(p.name)} · ${p.files} ملف · ${(p.bytes/1024).toFixed(0)}KB${p.source==='url'?' · 🌐':''}</option>`).join(''));
        await refreshFiles();
        if(cur){const p=(r.projects||[]).find(x=>x.id===cur);if(p){const n=$s('arSiteName');if(n&&!n.value)n.value=p.name;}}
      }catch(err){status(err.message,true)}
    };
    const selectProject=(id)=>{$s('arSiteProjectId').value=id;refreshFiles();root.querySelector('#arSitePreviewBox').hidden=true;};
    $s('arSiteRefresh').onclick=refreshProjects;
    $s('arSiteProject').onchange=e=>selectProject(e.target.value);
    $s('arSiteDelete').onclick=async()=>{
      const pid=$s('arSiteProjectId').value; if(!pid)return status('اختر مشروعاً أولاً',true);
      if(!confirm('حذف المشروع وكل ملفاته؟'))return;
      try{await siteApi('/api/sites/delete',{projectId:pid});selectProject('');await refreshProjects();status('حُذف المشروع');}catch(err){status(err.message,true)}
    };
    // [SITE-AUTOCREATE v8.94.2] لا زر «إنشاء»): الكتابة في مربع الكود تُنشئ المشروع
    // تلقائياً وتحفظ index.html — فيصبح تدفّق المستخدم: اسم ← كود ← حفظ الرد.
    let autoTimer=null, autoBusy=false;
    async function autosaveCode(){
      if(autoBusy) return;
      const html=String($s('arContent')?.value||'');
      if(!html.trim()) return;
      autoBusy=true;
      try{
        const pid=$s('arSiteProjectId').value||null;
        const r=await siteApi('/api/sites/from-html',{html,name:$s('arSiteName')?.value||'',projectId:pid});
        const wasNew=!pid;
        $s('arSiteProjectId').value=r.id;
        await refreshProjects();
        $s('arSiteProjectId').value=r.id;
        status((wasNew?'✅ أُنشئ المشروع تلقائياً · ':'💾 حُفظ index.html · ')+r.files.length+' ملف');
      }catch(err){ status('⚠️ '+err.message,true); }
      finally{ autoBusy=false; }
    }
    if($s('arContent')) $s('arContent').addEventListener('input',()=>{
      clearTimeout(autoTimer);
      autoTimer=setTimeout(autosaveCode, 1200);
    });
    $s('arSiteFile').onchange=async(e)=>{
      const file=e.target.files?.[0]; if(!file)return;
      const html=await file.text();
      if($s('arContent'))$s('arContent').value=html;
      try{const r=await siteApi('/api/sites/from-html',{html,name:$s('arSiteName').value||file.name.replace(/\.html?$/i,''),projectId:$s('arSiteProjectId').value||null});
        selectProject(r.id);$s('arSiteProjectId').value=r.id;await refreshProjects();status('رُفع '+file.name+' · '+r.files.length+' ملف');}catch(err){status(err.message,true)}
    };
    $s('arSiteImport').onclick=()=>{const w=$s('arSiteUrlWrap');w.hidden=!w.hidden;};
    $s('arSiteGo').onclick=async()=>{
      const url=$s('arSiteUrl').value.trim(); if(!url)return status('أدخل رابطاً',true);
      status('جارٍ تنزيل الموقع وملفاته… قد يأخذ دقيقة');
      try{const r=await siteApi('/api/sites/import',{url,name:$s('arSiteName').value});
        selectProject(r.id);$s('arSiteProjectId').value=r.id;await refreshProjects();
        status('نُزِّل '+r.downloaded.length+' ملف ('+(r.bytes/1024).toFixed(0)+'KB)'+(r.failed.length?' · فشل '+r.failed.length:''));}catch(err){status(err.message,true)}
    };
    $s('arSitePreview').onclick=async()=>{
      const pid=$s('arSiteProjectId').value; const box=$s('arSitePreviewBox');
      if(!pid){ // معاينة الكود المباشر
        const html=$s('arContent')?.value||''; if(!html.trim())return status('لا يوجد كود للمعاينة',true);
        box.hidden=false; box.innerHTML='<iframe sandbox="allow-scripts" style="width:100%;height:460px;border:0;background:#fff" srcdoc="'+html.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'"></iframe>';
        return;
      }
      const url='/api/sites/preview?projectId='+encodeURIComponent(pid)+(typeof TOKEN==='string'?'&token='+encodeURIComponent(TOKEN):'');
      box.hidden=false; box.innerHTML='<iframe sandbox="allow-scripts" style="width:100%;height:460px;border:0;background:#fff" src="'+url+'"></iframe>';
    };
    $s('arSiteSaveFile').onclick=async()=>{
      let pid=$s('arSiteProjectId').value;
      if(!pid){ await autosaveCode(); pid=$s('arSiteProjectId').value; }
      if(!pid)return status('اكتب كود HTML أولاً',true);
      const name=openFile||'index.html'; const content=$s('arSiteEditor').value;
      try{await siteApi('/api/sites/file',{projectId:pid,name,content});$s('arFileEdited').value='1';
        if(name==='index.html'&&$s('arContent'))$s('arContent').value=content;
        await refreshFiles();status('حُفظ '+name);}catch(err){status(err.message,true)}
    };
    $s('arSiteAddFile').onclick=async()=>{
      let pid=$s('arSiteProjectId').value;
      if(!pid){ await autosaveCode(); pid=$s('arSiteProjectId').value; }
      if(!pid)return status('اكتب كود HTML أولاً',true);
      const name=prompt('اسم الملف (مثل style.css أو assets/logo.svg)'); if(!name)return;
      try{await siteApi('/api/sites/file',{projectId:pid,name,content:''});await refreshFiles();await openProjectFile(name);}catch(err){status(err.message,true)}
    };
    $s('arSiteCloseFile').onclick=()=>{$s('arSiteEditorWrap').hidden=true;openFile='';};
    refreshProjects();
  }
  function makeBody(type,r){
    if(!String(type||'').startsWith('button_'))editingSteps={};
    if(['xo_ultra','xo_multi','ludo'].includes(type))return `<div class="ar-note">${type==='ludo'?'لودو لاثنين إلى أربعة لاعبين. تُرسل اللعبة للمجموعة وتحتاج HTTPS.':type==='xo_multi'?'تُرسل اللعبة في المجموعة؛ أول شخصين يضغطان لعب يتنافسان. تحتاج رابط HTTPS عاماً.':'لعبة XO ضد الجهاز.'}</div><label class="ar-check"><input type="checkbox" id="arXoFallback" ${r.xoFallbackEnabled!==false?'checked':''}> إرسال رسالة الرابط البديل</label>${area('arXoFallbackText','نص رسالة الرابط (اختياري)',r.xoFallbackText||'','اكتب _get في موضع الرابط؛ اترك النص فارغاً للرسالة الافتراضية.')}`;
    if(type==='html')return htmlStudio(r);
    if(type==='carousel'){let cfg={caption:'',footer:'',cards:[blankCard(),blankCard()]};try{const parsed=JSON.parse(r.replyContent||'{}');if(Array.isArray(parsed.cards))cfg=parsed}catch{}return area('arCarouselCaption','نص الرسالة',cfg.caption||'')+input('arCarouselFooter','التذييل (اختياري)',cfg.footer||'')+'<p class="ar-note">املأ العنوان والوصف واختر صورة كل بطاقة من المعرض (أو اتركها بلا صورة). الأزرار تُضاف بصفوف: عنوان فقط يكفي. أضف من 2 إلى 10 بطاقات.</p><div id="arCards">'+(cfg.cards||[]).map(cardEditor).join('')+'</div><button type="button" class="btn btn-s" id="arAddCard">＋ إضافة بطاقة</button>';}
    // ═══ [RICH-TYPES v8.99.13] نماذج الأنواع الخمسة الجديدة ═══
    if(type==='poll'){
      let cfg={name:'',options:['',''],selectableCount:1};
      try{const p=JSON.parse(r.replyContent||'{}');if(p.name)cfg.name=p.name;if(Array.isArray(p.options)&&p.options.length)cfg.options=p.options.map(o=>String(o));if(p.selectableCount!=null)cfg.selectableCount=Number(p.selectableCount)}catch{}
      const opts=cfg.options.map((o,i)=>`<div class="ar-btn-row" data-poll-opt><input class="pl-opt" maxlength="100" placeholder="الخيار ${i+1}" value="${e(o)}"><button type="button" class="ar-btn-del" data-poll-del title="حذف">✕</button></div>`).join('');
      return input('arPollName','سؤال التصويت',cfg.name||'')+
        `<div class="ar-field"><span>الخيارات (2 إلى 12)</span><div id="arPollOpts">${opts}</div><button type="button" class="btn btn-s" id="arAddPollOpt">＋ إضافة خيار</button></div>`+
        `<label class="ar-field"><span>عدد الاختيارات المسموحة</span><select id="arPollSelectable"><option value="1" ${cfg.selectableCount===1?'selected':''}>اختيار واحد (تصويت عادي)</option><option value="0" ${cfg.selectableCount===0?'selected':''}>اختيار متعدد (كل الخيارات)</option></select><small>«اختيار متعدد» يسمح للمستخدم باختيار أكثر من خيار.</small></label>`+
        '<div class="ar-note">📊 تصويت واتساب أصلي: يعرض أسماء المصوّتين وعدّاداً حياً بعد الضغط.</div>';
    }
    if(type==='contact'){
      let cfg={displayName:'',contacts:[{name:'',phone:'',org:'',title:'',email:''}]};
      try{const p=JSON.parse(r.replyContent||'{}');if(Array.isArray(p.contacts)&&p.contacts.length)cfg.contacts=p.contacts;if(p.displayName)cfg.displayName=p.displayName}catch{}
      const rows=cfg.contacts.map((c,i)=>`<div class="ar-form-section" data-contact-row><h3>جهة الاتصال ${i+1}</h3>${input('unused','الاسم الكامل',c.name||'').replace('id="unused"','class="ct-name"')}${input('unused','رقم الهاتف (مع رمز الدولة، مثال: +249912345678)',c.phone||'').replace('id="unused"','class="ct-phone"')}${input('unused','الشركة (اختياري)',c.org||'').replace('id="unused"','class="ct-org"')}${input('unused','المسمى الوظيفي (اختياري)',c.title||'').replace('id="unused"','class="ct-title"')}${input('unused','البريد الإلكتروني (اختياري)',c.email||'').replace('id="unused"','class="ct-email"')}<button type="button" class="btn btn-s ct-remove">حذف جهة الاتصال</button></div>`).join('');
      return `<div class="ar-field"><span>اسم العرض في المحادثة</span><input id="arContactDisplay" maxlength="100" placeholder="مثال: فريق الدعم" value="${e(cfg.displayName||'')}"></div>`+
        `<div id="arContactRows">${rows}</div><button type="button" class="btn btn-s" id="arAddContact">＋ إضافة جهة اتصال</button>`+
        '<div class="ar-note">👤 بطاقة جهة اتصال حقيقية (vCard) — تظهر بزر «حفظ» مباشر في هاتف المستلم.</div>';
    }
    if(type==='location'){
      let cfg={latitude:'',longitude:'',name:'',address:'',url:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{latitude:p.latitude??p.lat??'',longitude:p.longitude??p.lng??'',name:p.name||'',address:p.address||'',url:p.url||''})}catch{}
      return `<div class="ar-field"><span>خط العرض (Latitude)</span><input id="arLocLat" type="number" step="any" min="-90" max="90" placeholder="15.5007" value="${e(cfg.latitude??'')}"><small>بين -90 و 90. مثال الخرطوم: 15.5007</small></div>`+
        `<div class="ar-field"><span>خط الطول (Longitude)</span><input id="arLocLng" type="number" step="any" min="-180" max="180" placeholder="32.5599" value="${e(cfg.longitude??'')}"><small>بين -180 و 180. مثال الخرطوم: 32.5599</small></div>`+
        input('arLocName','اسم الموقع (اختياري)',cfg.name||'')+
        input('arLocAddress','العنوان (اختياري)',cfg.address||'')+
        input('arLocUrl','رابط الموقع (اختياري)',cfg.url||'')+
        '<div class="ar-note">📍 موقع على الخريطة بزر «الاتجاهات» يفتح ملاحة المستلم.<br>💡 احصل على الإحداثيات من خرائط جوجل: اضغط بزر الفأرة الأيمن على المكان ← «ماذا هنا؟» — الرقم الأول = خط العرض.</div>';
    }
    if(type==='event'){
      let cfg={name:'',description:'',startDate:'',endDate:'',locationName:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{name:p.name||'',description:p.description||'',startDate:p.startDate||'',endDate:p.endDate||'',locationName:p.location?.name||''})}catch{}
      const dt=(d)=>d?String(d).replace('Z','').slice(0,16):'';
      return input('arEventName','اسم الحدث',cfg.name||'')+
        area('arEventDesc','الوصف (اختياري)',cfg.description||'')+
        `<div class="ar-field"><span>تاريخ ووقت البداية</span><input id="arEventStart" type="datetime-local" value="${e(dt(cfg.startDate))}"></div>`+
        `<div class="ar-field"><span>تاريخ ووقت النهاية (اختياري)</span><input id="arEventEnd" type="datetime-local" value="${e(dt(cfg.endDate))}"></div>`+
        input('arEventPlace','مكان الحدث (اختياري)',cfg.locationName||'')+
        '<div class="ar-note">📅 حدث حقيقي في تقويم واتساب: يظهر بأزرار «سأحضر» و«لن أحضر»، ويُضاف لتقويم المستلم بنقرة.<br>⏰ الوقت صيغة محلية — يُحوَّل تلقائياً إلى UTC.</div>';
    }
    if(type==='product'){
      let cfg={title:'',description:'',price:'',currencyCode:'SAR',productId:'',retailerId:'',url:'',businessOwnerJid:'',body:'',footer:'',imageUrl:'',imageLocal:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{title:p.title||'',description:p.description||'',price:(p.price!==undefined?p.price:''),currencyCode:p.currencyCode||'SAR',productId:p.productId||'',retailerId:p.retailerId||'',url:p.url||'',businessOwnerJid:p.businessOwnerJid||'',body:p.body||'',footer:p.footer||'',imageUrl:p.imageUrl||'',imageLocal:p.imageLocal||''})}catch{}
      const hasImg=Boolean(cfg.imageLocal||cfg.imageUrl);
      const productSrc=cfg.imageLocal?.startsWith('local:')?mediaUrl('/api/replies/image?ref='+encodeURIComponent(cfg.imageLocal)+'&token='+encodeURIComponent(typeof TOKEN==='string'?TOKEN:'')):(/^https?:\/\//i.test(cfg.imageUrl)?cfg.imageUrl:'');
      const preview=productSrc?`<img alt="معاينة" src="${e(productSrc)}">`:'';
      return input('arProdTitle','اسم المنتج',cfg.title||'')+
        area('arProdDesc','الوصف',cfg.description||'')+
        `<div class="ar-field"><span>السعر</span><input id="arProdPrice" type="number" step="any" min="0" placeholder="25.50" value="${e(cfg.price??'')}"></div>`+
        `<label class="ar-field"><span>العملة</span><select id="arProdCurrency">${['SAR','USD','AED','EGP','SDG','QAR','KWD','BHD','OMR','JOD','MAD','TND','DZD','IQD','LBP','YER','EUR','GBP'].map(c=>`<option value="${c}" ${cfg.currencyCode===c?'selected':''}>${c}</option>`).join('')}</select></label>`+
        `<div class="ar-field ar-img-pick"><span>صورة المنتج (مطلوبة ليظهر المنتج)</span><div class="ar-img-row"><label class="ar-img-btn">🖼️ اختر صورة<input type="file" class="pr-image-file" accept="image/*"></label><button type="button" class="ar-img-del pr-image-clear" ${hasImg?'':'hidden'}>✕ إزالة</button></div><div class="ar-img-preview pr-image-preview" ${hasImg?'':'hidden'}>${preview}</div></div>`+
        `<input type="hidden" id="arProdImageUrl" value="${e(cfg.imageUrl||'')}"><input type="hidden" id="arProdImageLocal" value="${e(cfg.imageLocal||'')}">`+
        `<details class="ar-advanced"><summary>⚙️ إعدادات متقدمة (اختياري)</summary>`+
        input('arProdId','معرّف المنتج',cfg.productId||'')+
        input('arProdRetailer','معرّف المتجر (SKU)',cfg.retailerId||'')+
        input('arProdUrl','رابط المنتج',cfg.url||'')+
        input('arProdOwner','معرّف المتجر (JID) — اختياري',cfg.businessOwnerJid||'')+
        input('arProdBody','نص إضافي مع المنتج',cfg.body||'')+
        input('arProdFooter','التذييل',cfg.footer||'')+
        `</details>`+
        '<div class="ar-note">🛍️ بطاقة منتج واتساب: صورة + سعر + زر عرض. ميزة تجارية تعمل في المحادثات الفردية.<br>💰 يُخزَّن السعر مضروباً في 1000 كما يتطلب بروتوكول واتساب.</div>';
    }
    // ═══ [RICH-TYPES-2 v8.99.14] نماذج الأنواع الخمسة الثانية ═══
    if(type==='album'){
      let cfg={caption:'',footer:'',items:[]};
      try{const p=JSON.parse(r.replyContent||'{}');cfg.caption=p.caption||'';cfg.footer=p.footer||'';cfg.items=Array.isArray(p.items)?p.items:(Array.isArray(p.media)?p.media:[])}catch{}
      return area('arAlbumCaption','نص الرسالة مع الألبوم',cfg.caption||'')+
        input('arAlbumFooter','التذييل (اختياري)',cfg.footer||'')+
        `<div class="al-toolbar"><div><b>وسائط الألبوم</b><small id="arAlbumCount" aria-live="polite">${cfg.items.length} / 30</small></div><label class="ar-img-btn">📁 اختيار صور وفيديوهات<input id="arAlbumFiles" type="file" accept="image/*,video/*" multiple></label><button type="button" class="btn btn-s" id="arAddAlbumItem">＋ إضافة رابط</button></div>`+
        `<p class="ar-note">اختر عدة ملفات دفعة واحدة، أو أضف رابطاً مباشراً. لكل ملف حد 40 ميغابايت؛ الألبوم من 2 إلى 30 وسيطاً.</p>`+
        `<div id="arAlbumProgress" class="al-progress" hidden aria-live="polite"><span></span><progress max="100" value="0"></progress></div>`+
        `<div id="arAlbumItems" class="al-grid">${cfg.items.map(albumItemEditor).join('')}</div>`;
    }
    if(type==='group_invite'){
      let cfg={link:'',subject:'',text:'',expiresInDays:3,imageRef:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{link:p.link||'',subject:p.subject||'',text:p.text||'',expiresInDays:p.expiresInDays||3,imageRef:p.imageRef||''})}catch{}
      return input('arInviteLink','رابط الدعوة (https://chat.whatsapp.com/…)',cfg.link||'')+
        input('arInviteSubject','اسم المجموعة',cfg.subject||'')+
        area('arInviteText','نص الدعوة (اختياري)',cfg.text||'')+
        `<label class="ar-field"><span>صلاحية الرابط</span><select id="arInviteDays">${[1,3,7,14,30,90].map(d=>`<option value="${d}" ${cfg.expiresInDays===d?'selected':''}>${d} يوم</option>`).join('')}</select></label>`+
        '<div class="ar-note">👥 بطاقة دعوة حقيقية: تُظهر اسم المجموعة وزر «انضمام» مباشر.<br>💡 احصل على الرابط من إعدادات المجموعة ← «دعوة عبر رابط».</div>';
    }
    if(type==='ptv'){
      let cfg={ref:'',caption:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{ref:p.ref||'',caption:p.caption||''})}catch{}
      const isLocal=(cfg.ref||'').startsWith('local:');const isUrl=/^https?:\/\//.test(cfg.ref||'');
      return `<div class="ar-field"><span>ملف الفيديو</span><input type="file" id="arPtvFile" accept="video/*"></div>`+
        `<div class="ar-field"><span>أو رابط مباشر</span><input id="arPtvUrl" placeholder="https://…mp4" value="${isUrl?e(cfg.ref):''}"></div>`+
        `<input type="hidden" id="arPtvLocal" value="${isLocal?e(cfg.ref):''}">`+
        input('arPtvCaption','تعليق (اختياري)',cfg.caption||'')+
        '<div class="ar-note">🎥 رسالة فيديو دائرية (Video Note) — تظهر كدائرة تتحرك تلقائياً، مثل رسائل الكاميرا الأمامية.<br>⏱ يُفضَّل فيديو أقل من دقيقة.</div>';
    }
    if(type==='share_phone'){
      let cfg={message:''};
      try{cfg.message=JSON.parse(r.replyContent||'{}').message||''}catch{}
      return area('arShareMsg','نص مصاحب (اختياري)',cfg.message||'')+
        '<div class="ar-note">📤 يُرسل طلب «مشاركة رقم الهاتف» — يظهر للمستخدم زر لمشاركة رقمه مع البوت.<br>💡 مفيد للتحقق من الهوية قبل تقديم خدمة.</div>';
    }
    if(type==='request_phone'){
      let cfg={message:''};
      try{cfg.message=JSON.parse(r.replyContent||'{}').message||''}catch{}
      return area('arRequestMsg','نص مصاحب (اختياري)',cfg.message||'')+
        '<div class="ar-note">📥 يطلب رقم هاتف المتحدث برسالة بروتوكول واتساب الرسمية.<br>⚠️ قد لا يظهر على كل إصدارات واتساب — يُرسَل ردّ نصي بديل تلقائياً عند الرفض.</div>';
    }
    // ═══ [RICH-TYPES-3 v8.99.15] نماذج الوسائط الخمسة ═══
    if(type==='gif'){
      let cfg={ref:'',caption:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{ref:p.ref||'',caption:p.caption||''})}catch{}
      const isLocal=(cfg.ref||'').startsWith('local:');const isUrl=/^https?:\/\//.test(cfg.ref||'');
      return `<div class="ar-field"><span>ملف GIF أو فيديو قصير</span><input type="file" id="arGifFile" accept="video/*,image/gif"></div>`+
        `<div class="ar-field"><span>أو رابط مباشر</span><input id="arGifUrl" placeholder="https://…mp4" value="${isUrl?e(cfg.ref):''}"></div>`+
        `<input type="hidden" id="arGifLocal" value="${isLocal?e(cfg.ref):''}">`+
        input('arGifCaption','تعليق (اختياري)',cfg.caption||'')+
        '<div class="ar-note">🎞️ GIF واتساب = فيديو بلا صوت بتشغيل تلقائي متكرر (gifPlayback).<br>💡 أفضل صيغة: MP4/H.264 بدون صوت · مدة أقل من 10 ثوانٍ.</div>';
    }
    if(type==='voice_note'){
      let cfg={ref:'',seconds:0};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{ref:p.ref||'',seconds:p.seconds||0})}catch{}
      const isLocal=(cfg.ref||'').startsWith('local:');const isUrl=/^https?:\/\//.test(cfg.ref||'');
      return `<div class="ar-field"><span>ملف صوتي</span><input type="file" id="arVoiceFile" accept="audio/*"></div>`+
        `<div class="ar-field"><span>أو رابط مباشر</span><input id="arVoiceUrl" placeholder="https://…ogg" value="${isUrl?e(cfg.ref):''}"></div>`+
        `<input type="hidden" id="arVoiceLocal" value="${isLocal?e(cfg.ref):''}">`+
        '<div class="ar-note">🎤 رسالة صوتية بتصميم موجة واتساب (Voice Note · ptt).<br>⚙️ المدة والموجة تُحسبان تلقائياً — لا حاجة لإدخالهما.<br>💡 الصيغة المثالية: OGG/Opus. MP3/M4A تعمل أيضاً.</div>';
    }
    if(type==='view_once'){
      let cfg={kind:'image',ref:'',caption:''};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{kind:p.kind||'image',ref:p.ref||'',caption:p.caption||''})}catch{}
      const isLocal=(cfg.ref||'').startsWith('local:');const isUrl=/^https?:\/\//.test(cfg.ref||'');
      return `<label class="ar-field"><span>نوع الوسيط</span><select id="arVOType"><option value="image" ${cfg.kind!=='video'?'selected':''}>🖼️ صورة</option><option value="video" ${cfg.kind==='video'?'selected':''}>🎬 فيديو</option></select></label>`+
        `<div class="ar-field"><span>الملف</span><input type="file" id="arVOFile" accept="image/*,video/*"></div>`+
        `<div class="ar-field"><span>أو رابط مباشر</span><input id="arVOUrl" placeholder="https://…" value="${isUrl?e(cfg.ref):''}"></div>`+
        `<input type="hidden" id="arVOLocal" value="${isLocal?e(cfg.ref):''}">`+
        input('arVOCaption','تعليق (اختياري)',cfg.caption||'')+
        '<div class="ar-note">👁️ تُعرض مرة واحدة فقط ثم تُمحى (viewOnceMessage).<br>⚠️ لا يمكن حفظها أو إعادة عرضها.</div>';
    }
    if(type==='audio_once'){
      let cfg={ref:'',seconds:0};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{ref:p.ref||'',seconds:p.seconds||0})}catch{}
      const isLocal=(cfg.ref||'').startsWith('local:');const isUrl=/^https?:\/\//.test(cfg.ref||'');
      return `<div class="ar-field"><span>ملف صوتي</span><input type="file" id="arAOFile" accept="audio/*"></div>`+
        `<div class="ar-field"><span>أو رابط مباشر</span><input id="arAOUrl" placeholder="https://…ogg" value="${isUrl?e(cfg.ref):''}"></div>`+
        `<input type="hidden" id="arAOLocal" value="${isLocal?e(cfg.ref):''}">`+
        '<div class="ar-note">🔊 رسالة صوتية + عرض مرة واحدة: تُسمع مرة ثم تُمحى.<br>💡 للرسائل السرية أو التعليمات التي لا تُحفظ.</div>';
    }
    if(type==='video_msg'){
      let cfg={ref:'',caption:'',seconds:0};
      try{const p=JSON.parse(r.replyContent||'{}');Object.assign(cfg,{ref:p.ref||'',caption:p.caption||'',seconds:p.seconds||0})}catch{}
      const isLocal=(cfg.ref||'').startsWith('local:');const isUrl=/^https?:\/\//.test(cfg.ref||'');
      return `<div class="ar-field"><span>ملف الفيديو</span><input type="file" id="arVidFile" accept="video/*"></div>`+
        `<div class="ar-field"><span>أو رابط مباشر</span><input id="arVidUrl" placeholder="https://…mp4" value="${isUrl?e(cfg.ref):''}"></div>`+
        `<input type="hidden" id="arVidLocal" value="${isLocal?e(cfg.ref):''}">`+
        area('arVidCaption','التعليق (حتى 1024 حرفاً)',cfg.caption||'')+
        '<div class="ar-note">🎬 رسالة فيديو عادية بتحكم كامل في التعليق.<br>📏 الحد 16 ميغابايت · الصيغة المثالية MP4/H.264.</div>';
    }
    // ═══ [POLL-RESULT v8.99.16] نموذج نتيجة التصويت ═══
    if(type==='poll_result'){
      let cfg={name:'',options:[{option:'',votes:0},{option:'',votes:0}],quiz:false};
      try{const p=JSON.parse(r.replyContent||'{}');if(p.name)cfg.name=p.name;
        if(Array.isArray(p.options)&&p.options.length)cfg.options=p.options.map(o=>typeof o==='string'?{option:o,votes:0}:{option:o.option??o.label??'',votes:Number(o.votes??o.count)||0});
        cfg.quiz=p.quiz===true||Number(p.pollType)===1;
      }catch{}
      const rows=cfg.options.map((o,i)=>`<div class="ar-btn-row" data-pr-opt><input class="pr-opt-name" maxlength="100" placeholder="الخيار ${i+1}" value="${e(o.option||'')}" style="flex:2"><input class="pr-opt-votes" type="number" min="0" placeholder="أصوات" value="${o.votes||0}" style="flex:1"><button type="button" class="ar-btn-del" data-pr-del title="حذف">✕</button></div>`).join('');
      return input('arPrName','سؤال التصويت',cfg.name||'')+
        `<div class="ar-field"><span>الخيارات وعدد الأصوات</span><div id="arPrOpts">${rows}</div><button type="button" class="btn btn-s" id="arAddPrOpt">＋ إضافة خيار</button></div>`+
        `<label class="ar-field"><span>النوع</span><select id="arPrType"><option value="0" ${!cfg.quiz?'selected':''}>📊 تصويت عادي</option><option value="1" ${cfg.quiz?'selected':''}>🎯 اختبار (بجواب صحيح)</option></select></label>`+
        '<div class="ar-note">📈 لقطة نتيجة تصويت: تُعرض كبطاقة نتائج رسمية بأشرطة نسب وأعداد.<br>💡 استخدمها لعرض نتائج استفتاء أو تقرير جاهز — لا تصويت حقيقي هنا.</div>';
    }
    if(type==='xo')return '<div class="ar-note">🎮 يرسل لعبة ضد البوت عند مطابقة المفتاح.</div>';
    if(media.includes(type))return `<div class="ar-note">ارفع ملفاً حتى 40 ميغابايت.${type==='sticker'?' الملصق يجب أن يكون WebP.':''} ${r.replyContent?.startsWith('local:')?'يوجد ملف محفوظ؛ اترك الخانة فارغة للاحتفاظ به.':''}</div><label class="ar-field"><span>ملف الوسائط</span><input id="arFile" type="file" accept="${({image:'image/*',video:'video/*',audio:'audio/*',sticker:'image/webp',document:'*/*'})[type]}"></label>`;
    if(type==='rotating')return area('arRotating','الرسائل المتناوبة',(r.rotatingMessages||[]).join('\n'),'رسالة واحدة في كل سطر، وتُرسل بالتتابع.');
    if(type==='morphing')return area('arContent','النص الأولي',r.replyContent||'')+area('arMorph','التعديلات',(r.morphEdits||[]).map(x=>`${x.delaySeconds}|${x.text}`).join('\n'),'كل سطر: الثواني|النص الجديد');
    // ═══ [BUTTON-LAYOUT v8.99.20] 🎛️ نوع الرسالة + ورقة الخيارات ═══
    // أُعيد bottom_sheet بعد حذفه خطأً في v8.99.19. له فائدتان حقيقيتان:
    //   ① يتحكم في ورقة single_select السفلية
    //   ② يجعل الأزرار تظهر **عمودية كاملة** بدل صغيرة مضغوطة على بعض
    //      الأجهزة — تحكم محسوس في المظهر.
    // والأزرار الأفقية الحقيقية خيار منفصل تماماً (قالب قديم).
    function buttonLayoutField(cfg){
      const isTpl=cfg.buttonStyle==='template';
      const style=isTpl?'auto':(cfg.buttonStyle||'auto');
      const layoutOpts=[
        ['auto','افتراضي واتساب','يحدد واتساب العرض حسب الجهاز.','◌ ◌'],
        ['compact','10 أزرار داخل الرسالة','حتى 10 أزرار داخل الرسالة.','▰ ▰ ▰'],
        ['split','زران داخل الرسالة','الباقي في القائمة السفلية.','▰ ▰ ···'],
        ['stacked','زر واحد داخل الرسالة','الباقي في القائمة السفلية.','▰ ···'],
        ['sheet','كل الخيارات في القائمة السفلية','لا أزرار داخل الرسالة.','☰'],
      ];
      const custom=Number.isInteger(Number(cfg.inThreadButtonsLimit))&&cfg.inThreadButtonsLimit!==undefined&&cfg.inThreadButtonsLimit!==''?String(cfg.inThreadButtonsLimit):'';
      const label=isTpl?'أزرار أفقية صغيرة قديمة':(layoutOpts.find(x=>x[0]===style)?.[1]||layoutOpts[0][1]);
      const current=!isTpl&&custom!==''?`${label} · عدد مخصص: ${custom}`:label;
      return `<section class="ar-layout-card"><div class="ar-layout-head"><div><span>🎛️ شكل الأزرار</span><strong id="arLayoutSummary">${e(current)}</strong></div><small>المظهر تقريبي وقد يختلف حسب واتساب والجهاز</small></div>`+
        `<details class="ar-layout-options"><summary>عرض الخيارات وتعديلها</summary>`+
        `<div class="bl-grid"><label class="bl-opt${!isTpl?' bl-on':''}" data-bl="modern"><input type="radio" name="arBtnKind" value="modern" ${!isTpl?'checked':''}><b>أزرار حديثة</b><small>تخطيط قابل للتعديل · حتى 10 أزرار</small></label>`+
        `<label class="bl-opt${isTpl?' bl-on':''}" data-bl="template"><input type="radio" name="arBtnKind" value="template" ${isTpl?'checked':''}><b>⚌ أزرار أفقية صغيرة قديمة</b><small>قالب قديم منفصل · حتى 3 أزرار رد</small><i>▰ ▰ ▰</i></label></div>`+
        `<div id="arClassicLayoutNote" class="ar-note" ${isTpl?'':'hidden'}>⚠️ قد يختلف شكل الصورة والأزرار بين الأجهزة؛ عند تعذّر الإرسال تُجرّب الأزرار الحديثة.</div>`+
        `<div id="arModernLayoutFields" ${isTpl?'hidden':''}><input type="hidden" id="arBtnLimit" value="${e(custom)}" data-style="${e(style)}"><div class="bl-grid bl-presets">${layoutOpts.map(([v,t,d,preview])=>`<label class="bl-opt${style===v?' bl-on':''}" data-bl="${v}"><input type="radio" name="arBtnStyle" value="${v}" data-label="${e(t)}" ${style===v?'checked':''}><b>${e(t)}</b><small>${e(d)}</small><i>${e(preview)}</i></label>`).join('')}</div>`+
        `<label class="ar-field ar-inline"><input id="arBtnDividers" type="checkbox" ${cfg.dividerIndices?'checked':''}><span>فواصل بين الأزرار</span></label></div></details></section>`;
    }
    if(type.startsWith('button_')){let cfg={text:'',entries:[],steps:{}};try{cfg=JSON.parse(r.replyContent||'{}')}catch{}const kind=BTN_KIND[type]||'quick';editingSteps=cfg.steps||{};return area('arButtonBody','نص الرسالة',cfg.text||'')+btnRows(cfg.entries||[],kind,Object.entries(cfg.steps||{}).map(([key,step])=>({key,title:String(step?.title||'')})))+buttonLayoutField(cfg)+stepsEditor(cfg.steps||{})+imagePickerField(r.imageRef,{title:'صورة مع الأزرار (اختياري)'});}
    const withImage=['text','ai'].includes(type)?imagePickerField(r.imageRef,{title:'صورة مع الرد (اختياري)'}):'';
    return area('arContent',type==='ai'?'برومبت الرد (اختياري)':type==='reaction'?'الإيموجي':'نص الرد',r.replyContent==='__ai_default__'?'':r.replyContent||'',type==='text'?'المتغيرات: {name} (منشن في القروبات) {number} {group} {time} {date} {random}':type==='ai'?'اتركه فارغاً لاستخدام الإعداد الافتراضي.':'')+withImage;
  }
  function openEditor(rule){
    editing=rule?structuredClone(rule):{trigger:'',triggerType:'exact',replyType:'text',target:'all',scope:'both',isActive:true};
    editing.id=rule?.id||undefined;
    if(!types[editing.replyType])return toast('⚠️ هذا النوع القديم غير مدعوم للتحرير؛ احتفظ به أو صدّره.');
    openSheet(`<div class="ar-sheet-top"><div><span class="ar-kicker">الردود التلقائية</span><h2>${editing.id?'تعديل الرد':'✨ رد جديد'}</h2></div><button class="ar-close" id="arClose">×</button></div>
      ${editing.id?'':'<button type="button" class="ar-template-launcher" id="arTemplateOpen"><span>⚡</span><b>فتح القوالب الجاهزة</b><small>قوائم، أزرار، ذكاء، ألعاب، وسائط وأكثر</small><strong>›</strong></button>'}
      <form id="arForm"><section class="ar-form-section"><h3>١ · متى يعمل؟</h3>${input('arTrigger','الكلمة أو العبارة',editing.trigger)}${input('arName','🏷️ اسم الرد (يظهر هنا ويُستعمل في !sp)',editing.name||'','text','maxlength="60" placeholder="مثال: ترحيب — ثم اكتب: !sp ترحيب 5"')}${input('arFolder','المجلد (اختياري)',editing.folder||'')}<div id="arConflict" class="ar-conflict" hidden aria-live="polite"></div>${select('arMatch','طريقة التطابق',[['exact','تطابق تام'],['contains','يحتوي'],['starts','يبدأ بـ'],['ends','ينتهي بـ'],['regex','تعبير منتظم']],editing.triggerType||'exact')}<label class="ar-check"><input type="checkbox" id="arCase" ${editing.caseSensitive?'checked':''}> حساس لحالة الأحرف</label></section>
      <section class="ar-form-section"><h3>٢ · ماذا يرسل؟</h3>${typeControl(editing.replyType)}<div id="arTypeFields">${makeBody(editing.replyType,editing)}</div><button type="button" class="btn btn-s ar-preview-toggle" id="arPreviewToggle" aria-expanded="false">👁️ معاينة الرد</button><div class="ar-preview" id="arPreview" hidden></div></section>
      <section class="ar-form-section"><h3>٣ · لمن وأين؟</h3>${select('arTarget','الهدف',[['all','الجميع — يشمل صاحب الرقم ورسائله'],['unknown','🕵️ شخص غير معروف — الخاص فقط'],['self','رسائلي أنا فقط'],['specific','شخص محدد'],['multiple','عدة أشخاص']],editing.target||'all')}<p id="arTargetNote" class="ar-target-note">الجميع يشمل الرسائل الواردة ورسائل صاحب الرقم نفسه.</p><div id="arNumbersWrap">${area('arNumbers','الأرقام الدولية',(editing.targetNumbers||[]).join('\n'),'رقم لكل سطر مع مفتاح الدولة، بدون علامة +.')}</div>${select('arScope','النطاق',[['both','الخاص والمجموعات'],['private','الخاص فقط'],['groups','المجموعات فقط']],editing.scope==='group'?'groups':editing.scope||'both')}</section>
      <details class="ar-advanced ar-policy"><summary>⚙️ الحدود والجدولة واللغة</summary>
        <div class="ar-policy-grid"><div class="ar-policy-card"><h4>📊 حدود الرد</h4>
          ${input('arDaily','الحد الأقصى اليومي',editing.dailyLimit??0,'number','min="0" max="100000" step="1"')}<small>صفر يعني بلا حد يومي. اليوم يُحسب بتوقيت السيرفر، والعداد في الذاكرة ويُصفّر عند إعادة التشغيل.</small>
          ${input('arPerUser','الحد الأقصى لكل شخص',editing.perUserLimit??0,'number','min="0" max="100000" step="1"')}<small>صفر يعطّل حد الشخص. يُحسب لكل مرسل داخل نافذة الوقت التالية.</small>
          ${input('arWindow','مدة حد الشخص بالساعات',editing.perUserWindowHours||8,'number','min="1" max="168" step="any"')}<small>من 1 إلى 168 ساعة؛ لا تؤثر المدة إذا كان حد الشخص صفراً. العداد يُصفّر عند إعادة التشغيل.</small>
        </div><div class="ar-policy-card"><h4>🗓️ أيام وأوقات العمل</h4>
          <div class="ar-days">${['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'].map((day,i)=>`<label><input type="checkbox" name="arScheduleDay" value="${i}" ${!Array.isArray(editing.scheduleDays)||!editing.scheduleDays.length||editing.scheduleDays.includes(i)?'checked':''}> ${day}</label>`).join('')}</div><small>اختر الأيام؛ اختيار الجميع أو إلغاء الجميع يعني كل الأيام. الجدول الليلي بعد منتصف الليل يتبع يوم البداية.</small>
          <div class="ar-grid">${input('arFrom','وقت البداية',editing.scheduleFrom||'','time')}${input('arTo','وقت النهاية',editing.scheduleTo||'','time')}</div><small>اترك الوقتين فارغين للعمل طوال اليوم. إذا كانت النهاية قبل البداية يستمر الرد بعد منتصف الليل.</small>
          ${input('arTimeZone','المنطقة الزمنية (اختياري)',editing.scheduleTimeZone||'','text','list="arZones" placeholder="Africa/Khartoum"')}<datalist id="arZones"><option value="Africa/Khartoum"><option value="Asia/Riyadh"><option value="Africa/Cairo"><option value="Asia/Dubai"><option value="UTC"></datalist><small>اتركها فارغة لتوقيت السيرفر كما في الردود القديمة؛ أو اكتب اسم منطقة زمنية مثل Africa/Khartoum.</small>
        </div><div class="ar-policy-card"><h4>🌐 اللغة والحذف</h4>
          ${select('arLang','لغة الرسالة',[['','كل اللغات'],['arabic','العربية فقط'],['english','الإنجليزية فقط']],editing.langFilter||'')}<small>المختلط عربي/إنجليزي والنص بلا حروف لا يطابقان خيار «فقط»؛ الأرقام والرموز لا تغيّر التصنيف.</small>
          ${input('arDeleteAfter','حذف رد البوت بعد (ثانية)',editing.deleteAfterSec??0,'number','min="0" max="86400" step="1"')}<small>صفر يعطّل الحذف؛ الحد 86400 ثانية. الحذف محاولة عبر واتساب وقد يفشل، ويضيع المؤقت عند إعادة التشغيل. لا يشمل كل المسارات: رسائل الألعاب وHTML والكود والرسائل البديلة قد لا تُحذف تلقائياً.</small>
        </div></div></details>
      <label class="ar-check"><input type="checkbox" id="arActive" ${editing.isActive!==false?'checked':''}> الرد مفعّل</label>
      <!-- ═══ [v8.98.9] 🚫 استثناء مجموعات/أشخاص ═══ -->
      <div class="ar-excl" id="arExclBox" style="margin-top:14px;border:1px solid #e5e7eb;border-radius:12px;padding:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <strong style="font-size:14px">🚫 استثناء من هذا الرد</strong>
          <button type="button" class="btn btn-s" id="arExclPick" style="padding:6px 12px">＋ إضافة استثناء</button>
        </div>
        <p class="ar-note" style="margin:8px 0 0">هذه المحادثات لن يردّ عليها البوت بهذا الرد تحديداً.</p>
        <div id="arExclList" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"></div>
        <div id="arExclPicker" hidden style="margin-top:12px;border-top:1px solid #eef2f7;padding-top:10px">
          <input class="ar-gsearch" id="arExclSearch" placeholder="ابحث باسم المجموعة…" style="width:100%;margin-bottom:8px">
          <div id="arExclGroups" style="max-height:240px;overflow:auto"></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <button type="button" class="btn btn-p" id="arExclDone" style="flex:1">✅ تم</button>
            <button type="button" class="btn btn-s" id="arExclCancel">إلغاء</button>
          </div>
        </div>
      </div>
      <!-- [CMD-OPT-IN v8.83.0] 🎯 مفتاح لكل رد: نص الزر/الخطوة إذا كان أمراً يُنفَّذ فعلياً -->
      <label class="ar-check" style="align-items:flex-start;gap:8px;margin-top:8px">
        <input type="checkbox" id="arRunCmd" ${editing.runAsCommand?'checked':''} style="margin-top:3px">
        <span><b>🎯 تشغيل الأوامر من هذا الرد</b>
          <small style="display:block;font-weight:400;opacity:.75;margin-top:3px">عند التفعيل: إذا كان نص الزر أو الخطوة أمراً (مثل <code>/mg</code> أو <code>/تشغيل الحماية</code>) يُنفَّذ كأمر بدل إرساله حرفياً. غير المفعّل = يُرسل النص كما هو.</small>
        </span>
      </label><p class="ar-note">🧪 «إرسال تجربة» يرسل هذا الرد الآن إلى رقمك على واتساب لتتأكد أنه يعمل (يُحفظ الرد أولاً).</p><div id="arSaveState" class="ar-note" role="status" aria-live="polite"></div><div class="ar-form-actions"><button class="btn btn-s" type="button" id="arTest">🧪 إرسال تجربة</button><button class="btn btn-s" type="button" id="arCancel">إلغاء</button><button class="btn btn-p" id="arSave" type="submit">💾 حفظ الرد</button></div></form>`);
    click('arClose',close);click('arCancel',close);
    // ═══ [v8.98.9] 🚫 ربط أزرار الاستثناء ═══
    try {
      arExclLoad();
      const _pick = $('arExclPick'), _pk = $('arExclPicker'), _done = $('arExclDone'), _cx = $('arExclCancel'), _srch = $('arExclSearch');
      if (_pick) _pick.onclick = () => { _pk.hidden = false; _srch.value=''; arExclRenderGroups(''); _srch.focus(); };
      if (_done) _done.onclick = () => { _pk.hidden = true; toast(`✅ ${arExclSel.size} استثناء — يُحفظ مع الرد`); };
      if (_cx) _cx.onclick = () => { _pk.hidden = true; };
      if (_srch) _srch.oninput = () => arExclRenderGroups(_srch.value);
    } catch (e) { /* لا نُعطّل المحرر إن فشل شيء هنا */ }
    const syncNumbers=()=>{const target=$('arTarget').value;$('arNumbersWrap').style.display=['specific','multiple'].includes(target)?'':'none';const unknown=target==='unknown';$('arCase').disabled=unknown;if(unknown)$('arCase').checked=false;const scope=$('arScope');if(unknown){scope.value='private';scope.disabled=true;}else{scope.disabled=false;}const note=$('arTargetNote');if(note)note.textContent=target==='all'?'الجميع يشمل الرسائل الواردة ورسائل صاحب الرقم نفسه.':target==='unknown'?'يعمل في الخاص فقط مع غير الموجودين في قسم الأشخاص. اترك الكلمة فارغة لمطابقة أي رسالة، والتطابق غير حساس لحالة الأحرف.':target==='self'?'هذا الخيار يطابق رسائل الرقم المرتبط فقط.':'اختر الأرقام المستهدفة في الحقل أدناه.'}; $('arTarget').addEventListener('change',syncNumbers);syncNumbers();
    click('arTypeTrigger',openTypePicker);updateTypeButton();
    $('arType').addEventListener('change',()=>{
      updateTypeButton();
      releasePreviewMedia();releaseAlbumPreviews();releaseProductPreview();releaseEditorImages();resetPreview();
      $('arTypeFields').innerHTML=makeBody($('arType').value,{});
      wireHtmlStudio();
      wireCards();wireRichTypes();wireSteps();wireBtnRows();wireImagePicker(editing.imageRef||'');
      refreshPreview();
    });
    wireHtmlStudio();wireCards();wireRichTypes();wireSteps();wireBtnRows();wireImagePicker(editing.imageRef||'');
    if(!editing.id)wireTemplates();
    $('arForm').addEventListener('change',ev=>{
      if(!['arBtnKind','arBtnStyle'].includes(ev.target?.name))return;
      const form=$('arForm');
      form.querySelectorAll(`input[name="${ev.target.name}"]`).forEach(input=>{
        input.closest('.bl-opt')?.classList.toggle('bl-on',input.checked);
      });
      if(ev.target.name==='arBtnKind'){
        const horizontal=ev.target.value==='template';
        const note=$('arClassicLayoutNote'), modern=$('arModernLayoutFields');
        if(note)note.hidden=!horizontal;
        if(modern)modern.hidden=horizontal;
      }
      const summary=$('arLayoutSummary');
      if(summary){const kind=form.querySelector('input[name="arBtnKind"]:checked')?.value;const chosen=form.querySelector('input[name="arBtnStyle"]:checked');const limit=$('arBtnLimit');const custom=limit&&limit.dataset.style===chosen?.value&&limit.value!==''?` · عدد مخصص: ${limit.value}`:'';summary.textContent=kind==='template'?'أزرار أفقية صغيرة قديمة':(chosen?.dataset?.label||'افتراضي واتساب')+custom}
    });
    const updateConflicts=()=>{const box=$('arConflict');if(!box)return;const current={id:editing.id,trigger:$('arTrigger').value,triggerType:$('arMatch').value,caseSensitive:$('arCase').checked};const found=likelyConflicts(current);box.hidden=!found.length;if(found.length)box.innerHTML='<b>⚠ احتمال تعارض</b><br>'+found.map(r=>`${e(r.name||r.trigger)} — ${e(types[r.replyType]||r.replyType||'نص')}، تطابق ${e(({exact:'تام',contains:'يحتوي',starts:'يبدأ',ends:'ينتهي'})[r.triggerType]||r.triggerType||'تام')}`).join('<br>')+'<br>قد تطابق الكلمات الرسالة نفسها. غيّر الكلمة أو نوع المطابقة أو نطاق أحد الردود؛ لن نغيّرها تلقائياً.'};
    ['arTrigger','arMatch','arCase'].forEach(id=>{$(id)?.addEventListener('input',updateConflicts);$(id)?.addEventListener('change',updateConflicts)});updateConflicts();
    $('arForm').addEventListener('input',refreshPreview);
    $('arPreview').onclick=handlePreviewClick;
    $('arPreviewToggle').onclick=()=>{const box=$('arPreview');if(!box.hidden){closeReplyPreview();return}resetPreview();box.hidden=false;$('arPreviewToggle').textContent='إخفاء المعاينة';$('arPreviewToggle').setAttribute('aria-expanded','true');refreshPreview()};
    $('arForm').addEventListener('change',refreshPreview);
    setTimeout(refreshPreview,0);
    click('arTest',async()=>{
      if(!editing.id)return toast('احفظ الرد أولاً ثم اختبره');
      const btn=$('arTest');const label=btn.textContent;btn.disabled=true;btn.textContent='جارٍ الإرسال…';
      try{
        const res=await api('/api/replies/test',{id:editing.id});
        if(res.ok)toast(`✅ وصلت التجربة إلى رقمك (${res.strategy||'تم الإرسال'})${res.withImage?' مع الصورة':''}`);
        else toast('❌ '+(res.error||'تعذّر الإرسال'));
      }catch(err){toast('❌ '+err.message)}
      finally{btn.disabled=false;btn.textContent=label}
    });
    $('arForm').addEventListener('submit',saveEditor);
  }
  // ═══════════════════════════════════════════════════════════════════════
  // [v8.98.9] 🚫 استثناء مجموعات/أشخاص من هذا الرد
  // اللوحة تعمل مستقلة تماماً: تختار ← تُحفظ في arExclSel ← "تم" تُغلق القائمة
  // ويعرض الشرائح المختارة. لا تلمس شيئاً آخر في المحرر ⇒ لا تُكسر الواجهة.
  // ═══════════════════════════════════════════════════════════════════════
  let arExclSel = new Set();
  let arExclGroups = [];

  function arExclRenderChips(){
    const box = $('arExclList'); if(!box) return;
    if(!arExclSel.size){ box.innerHTML = '<span class="ar-note" style="opacity:.65">لا توجد استثناءات — البوت يردّ في كل المحادثات.</span>'; return; }
    box.innerHTML = Array.from(arExclSel).map(jid => {
      const g = arExclGroups.find(x => x.id === jid);
      const name = g ? g.name : (String(jid).split('@')[0]);
      return `<span class="chip" data-jid="${e(jid)}" style="display:inline-flex;align-items:center;gap:6px;background:#fee2e2;color:#991b1b;border-radius:999px;padding:6px 10px;font-size:13px">${e(name)}<button type="button" class="x" data-rm="${e(jid)}" style="background:none;border:0;color:#991b1b;cursor:pointer;font-size:16px;line-height:1">×</button></span>`;
    }).join('');
    box.querySelectorAll('[data-rm]').forEach(b => {
      b.onclick = () => { arExclSel.delete(b.getAttribute('data-rm')); arExclRenderChips(); arExclRenderGroups(); };
    });
  }

  function arExclRenderGroups(q){
    const box = $('arExclGroups'); if(!box) return;
    const term = String(q || '').trim().toLowerCase();
    const list = arExclGroups.filter(g => !term || String(g.name).toLowerCase().includes(term));
    if(!list.length){
      box.innerHTML = '<p class="ar-note" style="padding:12px;text-align:center">لا توجد مجموعات متاحة. تأكد من ربط واتساب ثم اضغط «تحديث».</p>';
      return;
    }
    box.innerHTML = list.map(g => {
      const on = arExclSel.has(g.id);
      return `<label style="display:flex;align-items:center;gap:10px;padding:9px 6px;border-bottom:1px solid #f3f4f6;cursor:pointer">
        <input type="checkbox" data-gid="${e(g.id)}" ${on?'checked':''} style="width:18px;height:18px;flex:0 0 auto">
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px">${e(g.name)}</span>
        ${g.participants ? `<span class="ar-note" style="font-size:12px;opacity:.6">${g.participants} عضو</span>` : ''}
      </label>`;
    }).join('');
    box.querySelectorAll('[data-gid]').forEach(cb => {
      cb.onchange = () => {
        const gid = cb.getAttribute('data-gid');
        if(cb.checked) arExclSel.add(gid); else arExclSel.delete(gid);
        arExclRenderChips();
      };
    });
  }

  async function arExclLoad(){
    try {
      const r = await api('/api/replies/' + (editing.id ? `exclusions?id=${encodeURIComponent(editing.id)}` : 'exclusions?id='));
      arExclGroups = Array.isArray(r?.groups) ? r.groups : [];
      arExclSel = new Set(Array.isArray(r?.blockedChats) ? r.blockedChats : (editing.blockedChats || []));
    } catch {
      arExclGroups = [];
      arExclSel = new Set(Array.isArray(editing.blockedChats) ? editing.blockedChats : []);
    }
    // أي مجموعة مستثناة لكن غير موجودة في القائمة — نضيفها بالاسم الرقمي
    arExclRenderChips(); arExclRenderGroups('');
  }

  async function saveEditor(event){
    event.preventDefault();const b=$('arSave');if(b.disabled)return;setUploadStatus('');b.disabled=true;b.textContent='جارٍ الحفظ…';const form=$('arForm'),closeButton=$('arClose');if(form)form.inert=true;if(closeButton)closeButton.disabled=true;
    try{
      const type=$('arType').value; const payload={id:editing.id,name:($('arName')?.value||'').trim(),folder:($('arFolder')?.value||'').trim(),trigger:$('arTrigger').value,triggerType:$('arMatch').value,caseSensitive:$('arCase').checked,runAsCommand:Boolean($('arRunCmd')?.checked),replyType:type,target:$('arTarget').value,targetNumbers:$('arNumbers').value,scope:$('arScope').value,dailyLimit:$('arDaily').value,perUserLimit:$('arPerUser').value,perUserWindowHours:$('arWindow').value,deleteAfterSec:$('arDeleteAfter').value,scheduleDays:[...document.querySelectorAll('input[name="arScheduleDay"]:checked')].map(el=>Number(el.value)),scheduleTimeZone:$('arTimeZone').value.trim(),scheduleFrom:$('arFrom').value,scheduleTo:$('arTo').value,langFilter:$('arLang').value,isActive:$('arActive').checked,
        // [v8.98.9] الاستثناءات تُحفظ مع الرد — مصدرها arExclSel
        blockedChats:Array.from(arExclSel),
        replyContent:$('arContent')?.value||''};
      if(type==='html'){
        // [SITE-AUTOCREATE v8.94.2] المشروع يُنشأ تلقائياً إن لم يكن موجوداً،
        // ثم يُحفظ الكود الحالي في index.html قبل حفظ الرد — بلا أي زر إضافي.
        payload.siteProjectId=($('arSiteProjectId')?.value||'').trim();
        const code=String(payload.replyContent||'');
        try{
          const r=await api('/api/sites/from-html',{
            html: code,
            name: ($('arSiteName')?.value||'').trim() || payload.trigger,
            projectId: payload.siteProjectId || null,
          });
          payload.siteProjectId=r.id;
        }catch(err){
          if(!payload.siteProjectId) throw new Error('تعذّر إنشاء مشروع الموقع: '+err.message);
        }
      }
      if(['xo_ultra','xo_multi','ludo'].includes(type)){payload.xoFallbackEnabled=$('arXoFallback').checked;payload.xoFallbackText=$('arXoFallbackText').value;}
      if(type==='rotating')payload.rotatingMessages=$('arRotating').value.split('\n');
      if(type==='morphing')payload.morphEdits=$('arMorph').value.split('\n').filter(x=>x.trim()).map(line=>{const p=line.indexOf('|');if(p<0)throw Error('كل تعديل يجب أن يكون بالشكل ثواني|نص');return {delaySeconds:Number(line.slice(0,p).trim()),text:line.slice(p+1).trim()}});
      if(type==='carousel'){
        const cards=readCards();
        const cardEls=[...document.querySelectorAll('.ar-carousel-card')];
        for(let i=0;i<cards.length;i++){
          const file=cardEls[i]?.querySelector('.cc-image-file')?.files?.[0];
          if(file){b.textContent='جارٍ رفع صورة البطاقة…';cards[i].imageLocal=await uploadPickedImage(file);}
          if(!cards[i].imageLocal)delete cards[i].imageLocal;
          if(!cards[i].imageUrl)delete cards[i].imageUrl;
        }
        payload.replyContent=JSON.stringify({caption:$('arCarouselCaption').value,footer:$('arCarouselFooter').value,cards});
      }
      // ═══ [RICH-TYPES v8.99.13] جمع بيانات الأنواع الخمسة ═══
      if(type==='poll'){
        const name=($('arPollName')?.value||'').trim();
        if(!name)throw Error('اكتب سؤال التصويت');
        const options=[...document.querySelectorAll('[data-poll-opt] .pl-opt')].map(i=>i.value.trim()).filter(Boolean);
        if(options.length<2)throw Error('أضف خيارين على الأقل');
        if(options.length>12)throw Error('الحد 12 خياراً');
        if(new Set(options).size!==options.length)throw Error('لا تكرّر الخيارات');
        payload.replyContent=JSON.stringify({name,options,selectableCount:Number($('arPollSelectable')?.value||1)});
      }
      if(type==='contact'){
        const contacts=[...document.querySelectorAll('[data-contact-row]')].map(el=>({
          name:(el.querySelector('.ct-name')?.value||'').trim(),
          phone:(el.querySelector('.ct-phone')?.value||'').trim(),
          org:(el.querySelector('.ct-org')?.value||'').trim(),
          title:(el.querySelector('.ct-title')?.value||'').trim(),
          email:(el.querySelector('.ct-email')?.value||'').trim(),
        })).filter(c=>c.name||c.phone);
        if(!contacts.length)throw Error('أضف جهة اتصال واحدة على الأقل');
        for(const c of contacts){
          if(!c.name)throw Error('كل جهة اتصال تحتاج اسماً');
          if(!/^\+?\d{6,20}$/.test(c.phone.replace(/[^\d+]/g,'')))throw Error('رقم الهاتف غير صالح: '+c.phone);
        }
        payload.replyContent=JSON.stringify({displayName:($('arContactDisplay')?.value||'').trim(),contacts});
      }
      if(type==='location'){
        const lat=Number($('arLocLat')?.value), lng=Number($('arLocLng')?.value);
        if(!Number.isFinite(lat)||lat<-90||lat>90)throw Error('خط العرض يجب أن يكون بين -90 و 90');
        if(!Number.isFinite(lng)||lng<-180||lng>180)throw Error('خط الطول يجب أن يكون بين -180 و 180');
        payload.replyContent=JSON.stringify({
          latitude:lat,longitude:lng,
          name:($('arLocName')?.value||'').trim(),
          address:($('arLocAddress')?.value||'').trim(),
          url:($('arLocUrl')?.value||'').trim(),
        });
      }
      if(type==='event'){
        const name=($('arEventName')?.value||'').trim();
        if(!name)throw Error('اكتب اسم الحدث');
        const start=($('arEventStart')?.value||'').trim();
        if(!start)throw Error('حدّد تاريخ ووقت البداية');
        const end=($('arEventEnd')?.value||'').trim();
        if(end&&new Date(end)<new Date(start))throw Error('تاريخ النهاية قبل البداية');
        const place=($('arEventPlace')?.value||'').trim();
        payload.replyContent=JSON.stringify({
          name,
          description:($('arEventDesc')?.value||'').trim(),
          startDate:new Date(start).toISOString(),
          ...(end?{endDate:new Date(end).toISOString()}:{}),
          ...(place?{location:{name:place}}:{}),
        });
      }
      if(type==='product'){
        const title=($('arProdTitle')?.value||'').trim();
        if(!title)throw Error('اكتب اسم المنتج');
        const priceRaw=($('arProdPrice')?.value||'').trim();
        const price=Number(priceRaw);
        if(!priceRaw||!Number.isFinite(price)||price<0)throw Error('اكتب سعراً صالحاً');
        b.textContent='جارٍ رفع صورة المنتج…';
        let imageLocal=($('arProdImageLocal')?.value||'').trim();
        const pfile=document.querySelector('.pr-image-file')?.files?.[0];
        if(pfile){imageLocal=await uploadPickedImage(pfile);}
        payload.replyContent=JSON.stringify({
          title,
          description:($('arProdDesc')?.value||'').trim(),
          price,
          currencyCode:($('arProdCurrency')?.value||'SAR'),
          productId:($('arProdId')?.value||'').trim(),
          retailerId:($('arProdRetailer')?.value||'').trim(),
          url:($('arProdUrl')?.value||'').trim(),
          businessOwnerJid:($('arProdOwner')?.value||'').trim(),
          body:($('arProdBody')?.value||'').trim(),
          footer:($('arProdFooter')?.value||'').trim(),
          imageUrl:($('arProdImageUrl')?.value||'').trim(),
          ...(imageLocal?{imageLocal}:{}),
        });
      }
      // ═══ [RICH-TYPES-2 v8.99.14] جمع بيانات الأنواع الخمسة الثانية ═══
      if(type==='album'){
        const elItems=[...document.querySelectorAll('[data-album-item]')];
        if(elItems.length<2||elItems.length>30)throw Error('الألبوم يحتاج من 2 إلى 30 وسيطاً');
        for(const el of elItems){if(!el._albumFile&&!el.querySelector('.al-local').value.trim()&&!el.querySelector('.al-url').value.trim())throw Error('أضف ملفاً أو رابطاً لكل وسيط');}
        const progress=$('arAlbumProgress'),total=elItems.length;
        const pending=elItems.filter(el=>el._albumFile);
        let ready=total-pending.length;
        const progressBar=progress?.querySelector('progress'),progressText=progress?.querySelector('span');
        const showProgress=(fraction=0,message='')=>{if(!progress)return;progress.hidden=false;if(progressBar)progressBar.value=Math.round((ready+fraction)/total*100);if(progressText)progressText.textContent=`تم تجهيز ${ready} من ${total}${message?' · '+message:''}`};
        let failed=[];
        const uploadOne=async(el,attempt)=>{
          const file=el._albumFile;if(!file)return;
          const status=el.querySelector('.al-upload-status');el.classList.remove('al-upload-failed');
          status.textContent=attempt>1?`إعادة المحاولة ${attempt-1}: ${file.name}`:`جارٍ رفع ${file.name}`;
          b.textContent=`جارٍ رفع ${ready+1} من ${total}…`;showProgress(0,status.textContent);
          try{
            const result=await uploadReplyFile(file,el.querySelector('.al-type').value,p=>showProgress(Math.max(0,Math.min(1,p)),status.textContent));
            // Only clear the pending file after receiving a valid server reference.
            el.querySelector('.al-local').value=result.replyContent;el._albumFile=null;el.querySelector('.al-file').value='';
            ready++;status.textContent=`✓ رُفع ${file.name}`;showProgress();
          }catch(error){status.textContent=`⚠ ${file.name}: ${error.message||'تعذر الرفع'}`;el.classList.add('al-upload-failed');failed.push({el,error,file});}
        };
        for(const el of pending)await uploadOne(el,1);
        // Retry transient errors only; successful files are never reuploaded.
        for(let attempt=2;attempt<=3;attempt++){
          const retry=failed.filter(x=>x.error?.retryable),permanent=failed.filter(x=>!x.error?.retryable);
          if(!retry.length)break;
          showProgress(0,`إعادة محاولة ${retry.length} ملف`);
          await new Promise(resolve=>setTimeout(resolve,attempt===2?500:1500));
          failed=permanent;
          for(const item of retry)await uploadOne(item.el,attempt);
        }
        if(failed.length){
          updateAlbum();
          const names=failed.map(x=>x.file.name||'ملف').join('، ');
          showProgress(0,`تعذر رفع ${failed.length}: ${names}. اضغط حفظ لإعادة محاولة الملفات المتبقية فقط.`);
          throw Error(`تعذر رفع ${failed.length} ملف: ${names}. الملفات الأخرى محفوظة مؤقتاً؛ اضغط حفظ لإعادة محاولة المتبقي فقط.`);
        }
        const items=elItems.map(el=>({type:el.querySelector('.al-type').value==='video'?'video':'image',ref:el.querySelector('.al-local').value.trim()||el.querySelector('.al-url').value.trim(),caption:el.querySelector('.al-cap').value.trim()}));
        if(progress&&pending.length)showProgress(0,'اكتمل رفع الوسائط؛ جارٍ حفظ الرد');
        updateAlbum();
        payload.replyContent=JSON.stringify({caption:($('arAlbumCaption')?.value||'').trim(),footer:($('arAlbumFooter')?.value||'').trim(),items});
      }
      if(type==='group_invite'){
        const link=($('arInviteLink')?.value||'').trim();
        const subject=($('arInviteSubject')?.value||'').trim();
        if(!/chat\.whatsapp\.com\/[0-9A-Za-z]{10,}/.test(link))throw Error('رابط الدعوة غير صالح — يجب أن يبدأ بـ https://chat.whatsapp.com/');
        if(!subject)throw Error('اكتب اسم المجموعة');
        payload.replyContent=JSON.stringify({
          link, subject,
          text:($('arInviteText')?.value||'').trim(),
          expiresInDays:Number($('arInviteDays')?.value||3),
        });
      }
      if(type==='ptv'){
        b.textContent='جارٍ رفع الفيديو…';
        let local=($('arPtvLocal')?.value||'').trim();
        const file=$('arPtvFile')?.files?.[0];
        if(file){local=(await uploadReplyFile(file,'video')).replyContent;}
        const url=($('arPtvUrl')?.value||'').trim();
        const ref=local||url;
        if(!ref)throw Error('أضف ملف فيديو أو رابطاً');
        payload.replyContent=JSON.stringify({ref,caption:($('arPtvCaption')?.value||'').trim()});
      }
      if(type==='share_phone'){
        payload.replyContent=JSON.stringify({message:($('arShareMsg')?.value||'').trim()});
      }
      if(type==='request_phone'){
        payload.replyContent=JSON.stringify({message:($('arRequestMsg')?.value||'').trim()});
      }
      // ═══ [RICH-TYPES-3 v8.99.15] جمع بيانات الوسائط الخمسة ═══
      if(type==='gif'||type==='voice_note'||type==='view_once'||type==='audio_once'||type==='video_msg'){
        b.textContent='جارٍ رفع الوسيط…';
        const map={
          gif:{file:'arGifFile',url:'arGifUrl',local:'arGifLocal'},
          voice_note:{file:'arVoiceFile',url:'arVoiceUrl',local:'arVoiceLocal'},
          view_once:{file:'arVOFile',url:'arVOUrl',local:'arVOLocal'},
          audio_once:{file:'arAOFile',url:'arAOUrl',local:'arAOLocal'},
          video_msg:{file:'arVidFile',url:'arVidUrl',local:'arVidLocal'},
        }[type];
        let local=($(map.local)?.value||'').trim();
        const file=$(map.file)?.files?.[0];
        if(file){const mediaType=type==='view_once'?($('arVOType')?.value==='video'?'video':'image'):(['voice_note','audio_once'].includes(type)?'audio':'video');local=(await uploadReplyFile(file,mediaType)).replyContent;}
        const url=($(map.url)?.value||'').trim();
        const ref=local||url;
        if(!ref)throw Error('أضف ملف الوسيط أو رابطاً');
        if(type==='gif'){
          payload.replyContent=JSON.stringify({ref,caption:($('arGifCaption')?.value||'').trim()});
        } else if(type==='voice_note'){
          payload.replyContent=JSON.stringify({ref});
        } else if(type==='view_once'){
          payload.replyContent=JSON.stringify({kind:($('arVOType')?.value||'image'),ref,caption:($('arVOCaption')?.value||'').trim()});
        } else if(type==='audio_once'){
          payload.replyContent=JSON.stringify({ref});
        } else {
          payload.replyContent=JSON.stringify({ref,caption:($('arVidCaption')?.value||'').trim()});
        }
      }
      // [POLL-RESULT v8.99.16]
      if(type==='poll_result'){
        const name=($('arPrName')?.value||'').trim();
        if(!name)throw Error('اكتب سؤال التصويت');
        const rows=[...document.querySelectorAll('[data-pr-opt]')];
        const options=rows.map(el=>({
          option:(el.querySelector('.pr-opt-name')?.value||'').trim(),
          votes:Math.max(0,Math.trunc(Number(el.querySelector('.pr-opt-votes')?.value)||0)),
        })).filter(o=>o.option);
        if(options.length<2)throw Error('أضف خيارين على الأقل');
        if(options.length>12)throw Error('الحد 12 خياراً');
        if(new Set(options.map(o=>o.option)).size!==options.length)throw Error('لا تكرّر الخيارات');
        payload.replyContent=JSON.stringify({name,options,quiz:($('arPrType')?.value||'0')==='1'});
      }
      if(type.startsWith('button_')){
        // [BUTTON-LAYOUT v8.99.20] 🧩 نوع الرسالة + التخطيط
        const btnKind=document.querySelector('input[name="arBtnKind"]:checked')?.value||'modern';
        const btnStyle=document.querySelector('input[name="arBtnStyle"]:checked')?.value||'auto';
        let previous={};
        if(editing.replyType===type){try{const parsed=JSON.parse(editing.replyContent||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))previous=parsed}catch{}}
        const originalStyle=previous.buttonStyle||'auto',selectedStyle=btnKind==='template'?'template':btnStyle;
        const config={...previous};
        if(selectedStyle==='auto')delete config.buttonStyle;else config.buttonStyle=selectedStyle;
        if(originalStyle!==selectedStyle)delete config.inThreadButtonsLimit;
        if(btnKind==='modern'){
          if($('arBtnDividers')?.checked){if(!config.dividerIndices)config.dividerIndices=true;}
          else delete config.dividerIndices;
        }
        const entries=readBtnRows().map(x=>({label:x.label,value:x.value,type:x.type||'quick',...(x.next?{next:x.next}:{})}));
        if(!entries.length)throw Error('أضف زراً واحداً على الأقل');
        if(type==='button_url'&&entries.some(x=>x.type==='url'&&!/^https?:\/\//i.test(x.value)))throw Error('أزرار الروابط تحتاج رابطاً يبدأ بـ https://');
        const steps=readSteps();
        if(Object.values(steps).some(s=>!s.text))throw Error('اكتب نص كل خطوة');
        config.text=$('arButtonBody').value.trim();config.entries=entries;
        if(Object.keys(steps).length)config.steps=steps;else delete config.steps;
        payload.replyContent=JSON.stringify(config);
      }
      // [REPLY-IMAGE] صورة اختيارية مع أي رد نصي أو أزرار
      if(['text','ai','button_quick','button_url','button_list'].includes(type)){
        const ref=await resolveImageRefForSave(editing.imageRef||'');
        payload.imageRef=ref;
      }
      if(media.includes(type)){
        const file=$('arFile').files?.[0];
        if(file){if(type==='sticker'&&!/\.webp$/i.test(file.name))throw Error('اختر ملصق WebP');Object.assign(payload,await uploadReplyFile(file,type));}
        else {if(editing.replyType!==type)throw Error('ارفع ملفاً');payload.replyContent=editing.replyContent||'';payload._audioMime=editing._audioMime||'';payload._fileName=editing._fileName||'';}
      }
      await api('/api/replies/save',payload);close();await refresh();render(host,Q);toast('✅ تم حفظ الرد');
    }catch(err){setUploadStatus('❌ '+err.message+(err.uploadFailure?' — الملف ما زال محدداً؛ يمكنك إعادة المحاولة.':' — المحرر ما زال مفتوحاً.'));toast('❌ '+err.message)}finally{if(form)form.inert=false;if(closeButton)closeButton.disabled=false;if(b.isConnected){b.disabled=false;b.textContent='💾 حفظ الرد'}}
  }
  window.RepliesUI={render};
})();
