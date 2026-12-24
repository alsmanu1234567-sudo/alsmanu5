(() => {
  let state = null, host = null, editing = null, dirty = false, busy = false;
  const e = x => esc(String(x ?? '')), $ = id => document.getElementById(id);
  const normNumber = v => String(v||'').replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-0x6f0)).replace(/\D/g,'');
  const labels = {pending:'⏳ بانتظار الموعد', paused:'⏸ متوقف', sent:'📤 نُفّذ الإرسال', failed:'⚠️ فشل', sending:'⏳ قيد الإرسال'};
  const repeats = {daily:'يومياً', weekly:'أسبوعياً', monthly:'شهرياً'};
  const date = t => {try{return new Intl.DateTimeFormat('ar',{timeZone:'Africa/Khartoum',dateStyle:'medium',timeStyle:'short'}).format(new Date(t))}catch{return 'غير محدد'}};
  const local = t => {if(!t)return '';try{return new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Khartoum',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)).replace(' ','T')}catch{return ''}};
  const options = (arr,value,render) => arr.map(x=>{const [k,label]=render(x);return `<option value="${e(k)}" ${String(k)===String(value||'')?'selected':''}>${e(label)}</option>`}).join('');
  const say = text => { const node=$('sch-result'); if(node)node.textContent=text; };
  const canDiscard = () => !dirty || confirm('لديك تغييرات غير محفوظة. هل تريد تجاهلها؟');
  async function refresh(){state=await api('/api/schedule/overview');}
  function applyFilter(){
    const filter=$('sch-filter')?.value||'all', query=String($('sch-search')?.value||'').trim().toLowerCase();let count=0;
    host?.querySelectorAll('[data-sch-row]').forEach(node=>{const ok=(filter==='all'||node.dataset.status===filter)&&(!query||String(node.dataset.search||'').toLowerCase().includes(query));node.style.display=ok?'':'none';if(ok)count++});
    const found=$('sch-filter-count');if(found)found.textContent=`${count} موعد`;
  }
  async function render(el){
    if (dirty && host===el && $('sch-save')) return;
    host=el;
    if(!state){host.innerHTML='<div class="empty">جارٍ تحميل المواعيد…</div>';try{await refresh()}catch(err){host.innerHTML=`<div class="empty">${e(err.message)}</div>`;return}}
    if(TAB!=='schedule')return;
    const rows=state.schedules||[], replies=state.replies||[], numbers=state.numbers||[], job=editing||{};
    const groups=typeof ST!=='undefined' && Array.isArray(ST.groups)?ST.groups.filter(g=>String(g.id||'').endsWith('@g.us')):[];
    const isReply=job.kind==='reply', isEdit=!!job.id, multi=Array.isArray(job.recipients)&&job.recipients.length>1;
    const active=editing ? job.status==='pending' : true;
    const source=job.sourceNumberId ? job.sourceNumber : (!editing && numbers.length===1 ? normNumber(numbers[0].number) : '');
    const pending=rows.filter(r=>r.status==='pending'), failed=rows.filter(r=>r.status==='failed'), paused=rows.filter(r=>r.status==='paused');
    const health=state.health;
    const healthText=!health?'حالة محرك الجدولة غير متاحة':!health.running?'محرك الجدولة غير شغّال على السيرفر':health.lastError?health.lastError:health.processing&&Date.now()-health.lastTickStartedAt>60000?'فحص المواعيد متأخر؛ قد تكون عملية إرسال معلّقة':health.lastTickFinishedAt?'محرك الجدولة يعمل · آخر فحص '+date(health.lastTickFinishedAt):'محرك الجدولة يبدأ الفحص…';
    const next=pending.filter(r=>Number.isFinite(new Date(r.sendAt).getTime())).sort((a,b)=>new Date(a.sendAt)-new Date(b.sendAt))[0];
    const title=r=>r.label || (r.kind==='reply'?(replies.find(x=>String(x.id)===String(r.replyId))?.name||'رد محفوظ'):String(r.message||'رسالة').slice(0,70));
    host.innerHTML=`<style>
      .sch-hero{padding:22px;border:1px solid #4b6f8b;border-radius:20px;background:linear-gradient(135deg,#123932,#14213d);margin-bottom:15px}
      .sch-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.sch-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin:12px 0}
      .sch-field{display:grid;gap:6px;color:var(--mut);font-size:13px;margin:10px 0}.sch-field input,.sch-field select,.sch-field textarea{width:100%;box-sizing:border-box;padding:11px;border-radius:11px;border:1px solid var(--line);background:var(--card2);color:var(--txt)}
      .sch-meta{font-size:12px;color:var(--mut);line-height:1.8}.sch-status{display:inline-block;border-radius:12px;background:#314654;padding:5px 9px;font-size:12px}
      .sch-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px;margin-top:16px}.sch-stat{background:#ffffff0b;border:1px solid #ffffff15;border-radius:12px;padding:10px}.sch-stat b{display:block;font-size:19px;color:var(--txt)}
      .sch-quick{display:flex;gap:7px;flex-wrap:wrap;margin:6px 0}.sch-quick button{border:1px solid var(--line);color:var(--txt);background:var(--card2);border-radius:20px;padding:7px 11px;cursor:pointer}.sch-result{color:var(--warn);min-height:1.3em;white-space:pre-wrap}
    </style>
    <div class="sch-hero"><div style="display:flex;align-items:start;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h2 style="margin:0 0 6px">⏰ جدولة الرسائل والردود</h2><div class="sch-meta">اختر الرقم والمستلم والموعد، ثم أرسل نصاً أو رداً محفوظاً. الأوقات بتوقيت الخرطوم.</div></div><button class="btn btn-s btn-sm" id="sch-refresh" type="button">↻ تحديث القائمة</button></div>
      <div class="sch-meta" style="margin-top:10px" id="sch-engine-status">${e(healthText)} · تشغيل المحرك لا يضمن اتصال الرقم أو وصول الرسالة</div><div class="sch-stats"><div class="sch-stat"><b>${pending.length}</b><span class="sch-meta">قادمة</span></div><div class="sch-stat"><b>${paused.length}</b><span class="sch-meta">متوقفة</span></div><div class="sch-stat"><b>${failed.length}</b><span class="sch-meta">تحتاج مراجعة</span></div><div class="sch-stat"><b style="font-size:13px">${e(next?date(next.sendAt):'لا يوجد')}</b><span class="sch-meta">أقرب موعد</span></div></div></div>
    <section class="sch-card"><h3>${isEdit?'✏️ مراجعة وتعديل الموعد':editing?'📋 نسخة جديدة من الموعد':'➕ موعد جديد'}</h3>
      ${multi?'<div class="sch-meta" style="color:var(--warn)">هذا الموعد يحتوي عدة مستلمين؛ للحفاظ عليهم عدّله من قسم الجدولة في البوت.</div>':''}
      <label class="sch-field">اسم للموعد <small>اختياري، لتسهيل البحث</small><input id="sch-label" maxlength="100" value="${e(job.label||'')}" placeholder="مثال: تذكير الاجتماع"></label>
      <div class="sch-grid"><label class="sch-field">الإرسال من رقمك<select id="sch-source"><option value="">اختر الرقم</option>${options(numbers,source,n=>[normNumber(n.number),n.label||n.number])}</select></label>
      <label class="sch-field">المستلم: رقم دولي أو معرّف قروب<input id="sch-jid" dir="ltr" value="${e(job.jid||'')}" placeholder="249… أو 120…@g.us"></label>
      <label class="sch-field">أو اختر مجموعة من مجموعاتك<select id="sch-group"><option value="">اختيار اختياري</option>${options(groups,job.jid,g=>[g.id,g.name||g.subject||g.id])}</select></label>
      <label class="sch-field">التاريخ والوقت · الخرطوم<input id="sch-time" type="datetime-local" value="${e(local(job.sendAt))}"></label>
      <label class="sch-field">التكرار<select id="sch-repeat"><option value="">مرة واحدة</option>${options([{id:'daily',n:'يومياً'},{id:'weekly',n:'أسبوعياً'},{id:'monthly',n:'شهرياً'}],job.recurringType,x=>[x.id,x.n])}</select></label>
      <label class="sch-field" id="sch-limit-wrap">عدد مرات الإرسال <small>0 يعني بلا حد</small><input id="sch-limit" type="number" min="0" max="100" value="${e(job.recurrenceLimit||0)}"></label></div>
      <div class="sch-meta">اختصارات الوقت</div><div class="sch-quick"><button type="button" data-sch-quick="600000">بعد 10 دقائق</button><button type="button" data-sch-quick="1800000">بعد 30 دقيقة</button><button type="button" data-sch-quick="3600000">بعد ساعة</button><button type="button" data-sch-quick="86400000">بعد يوم</button></div>
      <label class="sch-field">نوع المحتوى<select id="sch-kind"><option value="text" ${!isReply?'selected':''}>رسالة نصية</option><option value="reply" ${isReply?'selected':''}>رد تلقائي محفوظ</option></select></label>
      <div id="sch-text-wrap"><label class="sch-field">نص الرسالة<textarea id="sch-message" rows="3">${e(job.message||'')}</textarea></label></div>
      <div id="sch-reply-wrap"><label class="sch-field">الرد المحفوظ<select id="sch-reply"><option value="">اختر الرد</option>${options(replies,job.replyId,r=>[r.id,`${r.name} · ${r.type}`])}</select></label><div class="sch-meta">يُستخدم محتوى الرد الحالي عند موعد الإرسال. إذا حُذف الرد يظهر سبب الفشل.</div>
      <div id="sch-reaction-wrap"><label class="sch-field">معرّف الرسالة المراد التفاعل معها<input id="sch-target-msg" dir="ltr" value="${e(job.targetMessageId||'')}" placeholder="معرّف رسالة واتساب موجودة"></label><label class="sch-field">صاحب الرسالة في القروب (JID عند الحاجة)<input id="sch-target-person" dir="ltr" value="${e(job.targetParticipant||'')}"></label><label class="sch-field" style="display:flex;align-items:center"><input id="sch-target-from-me" type="checkbox" style="width:auto" ${job.targetFromMe?'checked':''}> الرسالة من رقمي</label><div class="sch-meta">التفاعل يحتاج رسالة موجودة؛ للقروب أدخل صاحب الرسالة إن كانت واردة.</div></div></div>
      <label class="sch-field" style="display:flex;align-items:center"><input id="sch-activate" type="checkbox" style="width:auto" ${active?'checked':''}> تفعيل الموعد بعد الحفظ</label>
      <div class="sch-meta">يجب اتصال الرقم عند الموعد. بعد الاستعادة من GitHub تبقى المواعيد المعلقة متوقفة للمراجعة. تنفيذ الإرسال لا يثبت وصول الرسالة.</div>
      <div class="sch-result" id="sch-result" role="status" aria-live="polite"></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-p" id="sch-save" type="button" ${multi?'disabled':''}>${isEdit?'حفظ التعديلات':'حفظ الموعد'}</button>${editing?'<button class="btn btn-s" id="sch-cancel" type="button">إلغاء التعديل</button>':''}</div></section>
    <section class="sch-card"><h3>📋 إدارة المواعيد <span class="sch-meta" id="sch-filter-count">${rows.length} موعد</span></h3>
      <div class="sch-grid"><label class="sch-field">البحث<input id="sch-search" placeholder="ابحث بالاسم أو المستلم أو الرد"></label><label class="sch-field">الحالة<select id="sch-filter"><option value="all">كل المواعيد</option><option value="pending">القادمة</option><option value="paused">المتوقفة</option><option value="failed">التي فشلت</option><option value="sent">المنفذة</option><option value="sending">قيد الإرسال</option></select></label></div>
      ${rows.length?rows.slice().reverse().map(r=>{const summary=title(r), search=[summary,r.label,r.message,r.jid,r.sourceNumber,r.id].filter(Boolean).join(' ');return `<article class="sch-card" data-sch-row data-status="${e(r.status||'')}" data-search="${e(search)}"><div style="display:flex;justify-content:space-between;gap:8px"><strong>${e(summary)}</strong><span class="sch-status">${e(labels[r.status]||r.status||'غير معروف')}</span></div><div class="sch-meta">📍 ${e(r.jid||'مستلم غير محدد')}${r.recipients?.length>1?' · '+e(r.recipients.length)+' مستلمين':''}<br>🗓 ${e(date(r.sendAt))} · ${e(repeats[r.recurringType]||'مرة واحدة')}${r.recurringType&&r.recurrenceLimit?' · '+e(r.sentCount||0)+' / '+e(r.recurrenceLimit):''}${r.sourceNumber?'<br>📱 من '+e(r.sourceNumber):''}${!r.sourceNumberId&&['pending','paused','failed'].includes(r.status)?'<br>⚠ مهمة قديمة: حدد رقم الإرسال قبل تفعيلها.':''}${r.scheduledFor?'<br>🗓 الموعد الأصلي: '+e(date(r.scheduledFor))+' · إعادة المحاولة: '+e(date(r.sendAt)):''}${r.lastAttemptAt?'<br>🕒 آخر محاولة: '+e(date(r.lastAttemptAt)):''}${r.sentAt?'<br>📤 وقت تنفيذ الإرسال: '+e(date(r.sentAt)):''}${r.lastSentAt?'<br>📤 آخر تنفيذ: '+e(date(r.lastSentAt)):''}${r.status==='pending'&&!r.lastError&&Number(r.sendAt)<Date.now()?'<br>⚠ الموعد متأخر عن وقته؛ راجع حالة المحرك واتصال الرقم.':''}${r.error?'<br>⚠ '+e(r.error):r.lastError?'<br>⚠ '+e(r.lastError)+(r.status==='pending'?' · المحاولة '+e(r._retries||1)+' من 13':''):''}${r.restoreNotice?'<br>⚠ '+e(r.restoreNotice):''}</div><div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">${r.status==='sending'?'<span class="sch-meta">قيد التنفيذ؛ انتظر النتيجة</span>':`${!r.sourceNumberId&&['pending','paused','failed'].includes(r.status)?`<button class="btn btn-s btn-sm" data-bind="${e(r.id)}">تحديد رقم الإرسال</button>`:''}<button class="btn btn-s btn-sm" data-edit="${e(r.id)}">${r.status==='pending'?'تعديل':'مراجعة'}</button><button class="btn btn-s btn-sm" data-copy="${e(r.id)}">نسخ</button>${r.status==='pending'?`<button class="btn btn-s btn-sm" data-pause="${e(r.id)}">إيقاف</button>`:''}<button class="btn btn-s btn-sm" data-delete="${e(r.id)}">حذف</button>`}</div></article>`}).join(''):'<div class="empty">لا توجد مواعيد بعد</div>'}</section>`;
    if(host.addEventListener && !host.__scheduleDirtyWired){
      const track=ev=>{if(ev.target?.id?.startsWith('sch-')&&!['sch-filter','sch-search'].includes(ev.target.id))dirty=true};
      host.addEventListener('input',track);host.addEventListener('change',track);host.__scheduleDirtyWired=true;
    }
    const visibility=()=>{const yes=$('sch-kind').value==='reply';$('sch-reply-wrap').style.display=yes?'':'none';$('sch-text-wrap').style.display=yes?'none':'';const r=replies.find(x=>String(x.id)===$('sch-reply').value);$('sch-reaction-wrap').style.display=yes&&r?.type==='reaction'?'':'none';if($('sch-limit-wrap'))$('sch-limit-wrap').style.display=$('sch-repeat').value?'':'none'};
    $('sch-kind').onchange=visibility;$('sch-reply').onchange=visibility;$('sch-repeat').onchange=visibility;$('sch-group').onchange=()=>{if($('sch-group').value)$('sch-jid').value=$('sch-group').value};visibility();
    if($('sch-search'))$('sch-search').oninput=applyFilter;if($('sch-filter'))$('sch-filter').onchange=applyFilter;
    host.querySelectorAll('[data-sch-quick]').forEach(b=>b.onclick=()=>{const d=local(Date.now()+Number(b.dataset.schQuick));if($('sch-time'))$('sch-time').value=d;dirty=true;say('تم تحديد الوقت بتوقيت الخرطوم؛ راجع الموعد قبل الحفظ.')});
    $('sch-cancel')?.addEventListener('click',()=>{if(!canDiscard())return;editing=null;dirty=false;render(host)});
    $('sch-refresh')?.addEventListener('click',async ev=>{if(busy||!canDiscard())return;const b=ev.currentTarget;b.disabled=true;busy=true;try{await refresh();editing=null;dirty=false;render(host);toast('✅ تم تحديث المواعيد')}catch(err){say('تعذر التحديث: '+err.message)}finally{busy=false;b.disabled=false}});
    $('sch-save').onclick=async ev=>{if(busy)return;const btn=ev.currentTarget,activate=$('sch-activate')?$('sch-activate').checked:true;
      if(activate&&!confirm(isEdit&&['failed','sent'].includes(job.status)?'قد تكون الرسالة السابقة وصلت بالفعل. هل تريد تفعيل الموعد مجدداً؟':'تفعيل هذا الموعد للإرسال التلقائي في الوقت المحدد؟'))return;
      btn.disabled=true;busy=true;say('جارٍ الحفظ…');let saved=false;
      try{await api('/api/schedule/save',{id:job.id,label:$('sch-label')?.value||'',sourceNumber:$('sch-source').value,jid:$('sch-jid').value,sendAt:$('sch-time').value,recurringType:$('sch-repeat').value,recurrenceLimit:$('sch-limit')?.value||0,activate,kind:$('sch-kind').value,message:$('sch-message').value,replyId:$('sch-reply').value,targetMessageId:$('sch-target-msg').value,targetParticipant:$('sch-target-person').value,targetFromMe:$('sch-target-from-me').checked});saved=true;editing=null;dirty=false;
        try{await refresh();render(host);toast(activate?'✅ حُفظ الموعد مفعّلاً':'⏸ حُفظ الموعد متوقفاً')}
        catch(err){state=null;say('تم الحفظ بنجاح، لكن تعذر تحديث القائمة. اضغط تحديث القائمة؛ لا تكرر الحفظ.');toast('✅ تم الحفظ؛ تعذر تحديث القائمة')}
      }catch(err){say('تعذر تأكيد الحفظ. تحقّق من القائمة قبل إعادة المحاولة: '+err.message);toast('⚠️ تعذر تأكيد الحفظ؛ تحقّق من القائمة')}finally{busy=false;if(!saved)btn.disabled=false}};
    host.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{if(!canDiscard())return;dirty=false;editing=rows.find(r=>String(r.id)===b.dataset.edit);dirty=false;render(host);window.scrollTo({top:0,behavior:'smooth'})});
    host.querySelectorAll('[data-bind]').forEach(b=>b.onclick=async()=>{if(busy||!canDiscard())return;
      if(!numbers.length){alert('لا توجد أرقام محفوظة لاختيارها.');return}
      const choice=prompt('حدد رقم الإرسال لهذه المهمة بكتابة رقم الخيار. ستبقى متوقفة للمراجعة:\n'+numbers.map((n,i)=>(i+1)+' - '+(n.label||n.number)+' ('+n.number+')').join('\n'));
      if(choice===null)return;const index=Number(String(choice).trim());if(!Number.isInteger(index)||index<1||index>numbers.length){alert('اختر رقماً صحيحاً من القائمة.');return}
      if(!confirm('ربط هذه المهمة بالرقم '+numbers[index-1].number+'؟ ستبقى متوقفة حتى مراجعتها وتفعيلها.'))return;
      busy=true;b.disabled=true;try{await api('/api/schedule/bind-legacy',{id:b.dataset.bind,numberId:numbers[index-1].id});await refresh();editing=null;dirty=false;render(host);toast('تم تحديد الرقم؛ راجع الموعد قبل تفعيله')}catch(err){alert('تعذر تحديد الرقم: '+err.message)}finally{busy=false;b.disabled=false}
    });
    host.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{if(!canDiscard())return;const original=rows.find(r=>String(r.id)===b.dataset.copy);if(!original)return;editing={...original,id:undefined,status:'paused',sentCount:0};dirty=false;render(host);dirty=true;window.scrollTo({top:0,behavior:'smooth'});say('نسخة للمراجعة فقط؛ اختر وقتاً ثم احفظها.')});
    async function action(b,path,success){if(busy||!canDiscard())return;if(path.endsWith('/delete')&&!confirm('حذف هذا الموعد؟'))return;busy=true;b.disabled=true;let done=false;
      try{await api(path,{id:path.endsWith('/delete')?b.dataset.delete:b.dataset.pause});done=true;editing=null;dirty=false;
        try{await refresh();render(host);toast(success)}catch(err){state=null;say('تم تنفيذ العملية، لكن تعذر تحديث القائمة. اضغط تحديث القائمة.');toast('✅ تم التنفيذ؛ تعذر تحديث القائمة')}
      }catch(err){toast('❌ '+err.message)}finally{busy=false;if(!done)b.disabled=false}}
    host.querySelectorAll('[data-pause]').forEach(b=>b.onclick=()=>action(b,'/api/schedule/pause','⏸ تم الإيقاف'));
    host.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>action(b,'/api/schedule/delete','🗑 تم الحذف'));
  }
  async function autoRefresh(){
    if(TAB!=='schedule'||!host||!state||dirty||editing||busy)return;
    const focused=document.activeElement;
    if(focused&&host.contains?.(focused)&&/^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName))return;
    busy=true;
    try{
      const fresh=await api('/api/schedule/overview');
      const active=document.activeElement;
      if(TAB!=='schedule'||dirty||editing||(active&&host.contains?.(active)&&/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)))return;
      const search=$('sch-search')?.value||'', filter=$('sch-filter')?.value||'all';
      state=fresh;await render(host);
      if($('sch-search'))$('sch-search').value=search;if($('sch-filter'))$('sch-filter').value=filter;applyFilter();
    }catch(err){const status=$('sch-engine-status');if(status)status.textContent='تعذر تحديث الحالة تلقائياً؛ اضغط تحديث القائمة.'}
    finally{busy=false}
  }
  if(typeof window.setInterval==='function')window.setInterval(autoRefresh,50000);
  window.ScheduleUI={render,leave(){if(busy){toast('انتظر انتهاء العملية');return false}if(!canDiscard())return false;state=null;editing=null;dirty=false;return true}};
  window.addEventListener('beforeunload',ev=>{if(dirty||busy){ev.preventDefault();ev.returnValue=''}});
})();
