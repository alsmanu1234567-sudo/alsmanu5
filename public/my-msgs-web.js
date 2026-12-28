/* واجهة «رسائلي» وإعدادات الأوامر والنسخ بالتفاعل لكل رقم. */
(function () {
  'use strict';
  if (window.MyMsgsUI) return;

  // Keep the code visible and selectable even when the browser denies clipboard access.
  function selectPairingCode(field) {
    try { field.focus(); field.select(); field.setSelectionRange(0, field.value.length); } catch {}
  }
  async function copyPairingText(text, field) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text); return true;
      }
    } catch { /* Clipboard permission can be unavailable in an installed app or webview. */ }
    selectPairingCode(field);
    try { if (document.execCommand('copy') === true) return true; } catch {}
    selectPairingCode(field);
    setTimeout(() => { if (field.isConnected) selectPairingCode(field); }, 0);
    return false;
  }
  function wirePairingCopy(container, code) {
    const field = container.querySelector('[data-pairing-code]');
    const button = container.querySelector('[data-pairing-copy]');
    const status = container.querySelector('[data-pairing-copy-status]');
    if (!field || !button || !status) return;
    const copy = async () => {
      const copied = await copyPairingText(String(code), field);
      status.textContent = copied ? '✅ تم نسخ الكود' : 'تعذّر النسخ تلقائياً. الكود محدد: اضغط مطولاً عليه واختر نسخ من هاتفك.';
    };
    field.addEventListener('click', copy);
    button.addEventListener('click', copy);
  }

  let data = { numbers: [] };
  let phone = '';
  let root = null;

  const el = (id) => root && root.querySelector('#' + id);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const value = (id) => el(id)?.value || '';
  const opts = (items, selected) => items.map(([id, label]) => `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');


  // [TOKEN-FIX v8.83.0] كل طلب يجب أن يحمل x-webapp-token وإلا يرفضه guard()
  function tokenOf() {
    try { const q = new URLSearchParams(location.search).get('token'); if (q) return q; } catch { }
    try { const h = new URLSearchParams(String(location.hash || '').replace(/^#/, '')); const t = h.get('token'); if (t) return t; } catch { }
    try { return sessionStorage.getItem('fw_token') || sessionStorage.getItem('wa_token') || window.TOKEN || window.WEB_TOKEN || ''; }
    catch { return window.TOKEN || window.WEB_TOKEN || ''; }
  }

  async function api(path, body) {
    const response = await fetch(path, body ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-webapp-token': tokenOf() },
      body: JSON.stringify(body),
    } : { headers: { 'x-webapp-token': tokenOf() } });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.error) throw Error(json.error || `HTTP ${response.status}`);
    return json;
  }

  async function fetchData() {
    data = await api('/api/my-msgs/overview' + (phone ? '?phone=' + encodeURIComponent(phone) : ''));
    if (!phone && data.numbers.length === 1) {
      phone = data.numbers[0].number;
      return fetchData();
    }
  }

  function toast(message) {
    const fn = window.toast;
    if (typeof fn === 'function') fn(message);
    else window.alert(message);
  }

  async function refresh(renderAgain = true) {
    await fetchData();
    if (renderAgain) render(root);
  }

  function render(host) {
    root = host;
    fetchData().then(() => draw()).catch((error) => {
      root.innerHTML = `<div class="mm"><section class="mm-card"><h2>📨 رسائلي</h2><p class="mut">❌ ${esc(error.message)}</p></section></div>`;
    });
  }

  function draw() {
    const features = data.features || [];
    root.innerHTML = `<style>
      .mm{display:grid;gap:14px;padding-bottom:35px}.mm-hero{padding:22px;border-radius:18px;background:linear-gradient(135deg,#1e5472,#4e3e91);color:#fff;display:flex;justify-content:space-between;gap:14px;align-items:flex-start}.mm-hero h2{margin:0 0 6px}.mm-card{border:1px solid #8884;border-radius:16px;padding:16px;background:var(--card,transparent)}.mm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}.mm label{display:block;margin:8px 0 4px;font-size:12px}.mm input:not([type=checkbox]),.mm textarea,.mm select{box-sizing:border-box;width:100%;border:1px solid #8887;border-radius:9px;padding:9px;background:transparent;color:inherit;font:inherit}.mm textarea{min-height:65px}.mm button{border:0;border-radius:9px;background:#6754bc;color:white;padding:9px 12px;cursor:pointer;font:inherit}.mm button.alt{background:#817b9a}.mm .mut{font-size:12px;opacity:.76;line-height:1.7}.mm .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.mm details{border-top:1px solid #8884;padding-top:10px;margin-top:10px}.mm summary{cursor:pointer}.mm-save{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
      .mm-picker{display:grid;gap:6px;min-width:0}.mm-picker button.mm-pick-open{background:var(--card2,#272341);border:1px solid var(--line,#40395d);color:var(--txt,#fff);text-align:right;width:100%;min-height:44px}.mm-picker-box{border:1px solid var(--line,#40395d);background:var(--card,#1d1a38);border-radius:10px;padding:8px}.mm-picker-box[hidden]{display:none}.mm-picker .mm-picker-search{max-width:100%;background:var(--card2,#272341)}.mm-picker-list{max-height:220px;overflow:auto;display:grid;gap:5px;margin-top:8px}.mm-picker-list button{background:var(--card2,#272341);color:var(--txt,#fff);border:1px solid var(--line,#40395d);text-align:right;min-height:42px;overflow-wrap:anywhere}.mm-picker-list button:hover,.mm-picker-list button[aria-pressed=true]{border-color:var(--acc,#b8a1ff)}.mm-picker-state{font-size:12px;color:var(--mut,#b6aecf);line-height:1.6}.mm-selected{font-size:12px;color:var(--mut,#b6aecf)}
      .mm > .mm-card:has(#mm-number-info){border:0;padding:0;background:transparent}
      .mm-grid{grid-template-columns:1fr!important;gap:8px}.mm-collapsed-card{padding:0!important;overflow:hidden}
      .mm-feature>summary{padding:14px 15px;cursor:pointer;list-style:none;font-weight:750;display:flex;align-items:center;color:var(--txt)}
      .mm-feature>summary::-webkit-details-marker{display:none}.mm-feature>summary:after{content:'⌄';margin-inline-start:auto;color:var(--mut)}
      .mm-feature[open]>summary:after{content:'⌃'}.mm-feature> :not(summary){margin-inline:15px}.mm-feature> :last-child{margin-bottom:15px}
      .mm-feature input:not([type=checkbox]),.mm-feature textarea,.mm-feature select{max-width:calc(100% - 30px)}
    </style><div class="mm">
      <header class="mm-hero"><div><h2>📨 رسائلي</h2><div>تحكم في أوامرك الشخصية لكل رقم، واحفظ التعديلات من نفس البطاقة.</div></div><button class="alt" id="mm-refresh" type="button">↻ تحديث</button></header>
      <section class="mm-card"><div id="mm-number-info" data-phone="${esc(phone)}"></div></section>
      <section class="mm-card"><label>📱 رقم واتساب</label><select id="mm-phone"><option value="">اختر الرقم</option>${(data.numbers || []).map((n) => `<option value="${esc(n.number)}" ${phone === n.number ? 'selected' : ''}>${esc(n.number)}</option>`).join('')}</select><p class="mut">${data.numbers?.length ? 'هذه إعدادات الأوامر الخاصة بالرقم المحدد.' : 'لا توجد أرقام مرتبطة في حسابك.'}</p></section>
      ${phone ? `<section class="mm-card"><h3>✍️ تنسيق رسائلي</h3><p class="mut">أرسل الكود من رقمك في المحادثة لتفعيل الوضع فيها، ثم أرسل رسالتك ليعدّلها البوت. أرسل نفس الكود مرة أخرى أو /تنسيق_ايقاف للإيقاف. الأوامر الأخرى لا تُنسّق. الأوضاع تُصفّر عند إعادة تشغيل البوت.</p><p dir="ltr"><code>/*</code> Bold · <code>/&gt;</code> Quote · <code>/&gt;*</code> Bold quote · <code>/~</code> Strike</p></section>` : ''}
      ${phone ? `<section class="mm-card"><h3>🎨 إنشاء صورة عبر Meta AI</h3><p class="mut">لن تُعلن الواجهة النجاح ولن ترسل شيئاً قبل وصول bytes صورة فعلية.</p><label>وصف الصورة</label><textarea id="mm-ai-prompt" maxlength="2000" placeholder="مثال: مدينة مستقبلية فوق السحاب وقت الغروب"></textarea><label>وجهة الإرسال</label><input id="mm-ai-to" value="${esc(phone)}@s.whatsapp.net" dir="ltr"><div class="row"><button id="mm-ai-image" type="button">🖼️ إنشاء وإرسال</button><span id="mm-ai-state" class="mut">بانتظار الطلب.</span></div></section>` : ''}
      ${phone ? `<div class="mm-grid">${features.map((f, i) => `<section class="mm-card"><h3>${esc(f.name)}</h3><p class="mut">${esc(f.help)}</p><label>الكود</label><input id="mm-cmd-${i}" value="${esc(f.command)}" dir="auto"><label><input type="checkbox" id="mm-enabled-${i}" ${f.enabled ? 'checked' : ''}> الميزة مفعّلة</label><button data-feature="${i}" type="button">حفظ</button></section>`).join('')}</div>
      <section class="mm-card"><h3>⚡ الأكواد الخاصة</h3><p class="mut">أوامر إضافية تكتبها في واتساب.</p>${(data.customCodes || []).map((c, i) => `<details><summary>${c.enabled === false ? '⛔' : '✅'} ${esc(c.trigger)} · ${esc(c.replyType || 'text')}</summary><label>الكود</label><input id="mm-ct-${i}" value="${esc(c.trigger)}"><label>المطابقة</label><select id="mm-cm-${i}">${opts([['exact','تطابق تام'],['contains','يحتوي'],['starts','يبدأ بـ'],['ends','ينتهي بـ']], c.matchType || 'exact')}</select><label>نوع الرد</label><select id="mm-cr-${i}">${opts([['text','نص'],['rotating','متناوب'],['ai','ذكاء اصطناعي'],['image','بحث صور']], c.replyType || 'text')}</select><label>المحتوى</label><textarea id="mm-cc-${i}">${esc(c.replyContent)}</textarea><label><input id="mm-ce-${i}" type="checkbox" ${c.enabled !== false ? 'checked' : ''}> مفعّل</label><div class="row"><button data-save-code="${i}" type="button">حفظ</button><button class="alt" data-del-code="${i}" type="button">حذف</button></div></details>`).join('')}<details><summary>＋ إضافة كود</summary><label>الكود</label><input id="mm-new-trigger" placeholder="!مرحبا"><label>المطابقة</label><select id="mm-new-match">${opts([['exact','تطابق تام'],['contains','يحتوي'],['starts','يبدأ بـ'],['ends','ينتهي بـ']], 'exact')}</select><label>نوع الرد</label><select id="mm-new-type">${opts([['text','نص'],['rotating','متناوب'],['ai','ذكاء اصطناعي'],['image','بحث صور']], 'text')}</select><label>المحتوى</label><textarea id="mm-new-content"></textarea><button id="mm-add" type="button">إضافة</button></details></section>
      <section class="mm-card"><h3>🔗 مجموعة تنزيل الروابط</h3><p class="mut">اترك المعرف فارغاً لإلغاء التحديد.</p><input id="mm-group" value="${esc(data.linkVideoGroupJid)}" placeholder="…@g.us" dir="ltr"><button id="mm-group-save" type="button">حفظ المجموعة</button></section>` : ''}
      ${phone ? `<section class="mm-card"><h3>📌 نسخ الرسائل بالتفاعل</h3>
        <p class="mut">حدّد إيموجي ومجموعة مصدر ومجموعة هدف. عندما يتفاعل أي شخص في مجموعة المصدر بهذا الإيموجي على رسالة، تُنسخ الرسالة وتُرسل إلى مجموعة الهدف.</p>
        <label><input type="checkbox" id="mm-rc-enabled" ${data.reactCopy?.enabled ? 'checked' : ''}> تفعيل الميزة</label>
        <div class="mm-grid" style="margin-top:10px">
          <div><label>الإيموجي</label><input id="mm-rc-emoji" value="${esc(data.reactCopy?.emoji || '📌')}" maxlength="24" dir="auto" placeholder="📌"></div>
          ${['from','to'].map(key=>`<div class="mm-picker"><label>${key==='from'?'مجموعة المصدر (مراقبة)':'مجموعة الهدف (إرسال)'}</label><input type="hidden" id="mm-rc-${key}" value="${esc(data.reactCopy?.[key] || '')}"><span class="mm-selected" id="mm-rc-${key}-selected">${data.reactCopy?.[key]?'✓ مجموعة محفوظة':'لم تختر مجموعة'}</span><button class="mm-pick-open" type="button" id="mm-rc-${key}-pick" aria-expanded="false" aria-controls="mm-rc-${key}-box">👥 اختر مجموعة</button><div class="mm-picker-box" id="mm-rc-${key}-box" hidden><input class="mm-picker-search" type="search" id="mm-rc-${key}-search" placeholder="ابحث باسم المجموعة" aria-label="بحث في المجموعات"><div class="mm-picker-state" id="mm-rc-${key}-status" role="status"></div><div class="mm-picker-list" id="mm-rc-${key}-list"></div></div></div>`).join('')}
        </div>
        <div style="margin-top:10px;display:grid;gap:6px">
          <label><input type="checkbox" id="mm-rc-all" ${data.reactCopy?.allSenders ? 'checked' : ''}> كل المرسلين (وليس صاحب الرقم فقط)</label>
          <label><input type="checkbox" id="mm-rc-vo" ${data.reactCopy?.viewOnce ? 'checked' : ''}> نسخ رسائل «عرض لمرة واحدة» أيضاً</label>
          <label><input type="checkbox" id="mm-rc-del" ${data.reactCopy?.deleteOriginal ? 'checked' : ''}> حذف الرسالة الأصلية بعد النسخ</label>
        </div>
        <div class="row"><button id="mm-rc-save" type="button">💾 حفظ إعدادات النسخ</button><button class="alt" id="mm-rc-diag" type="button">🔍 تشخيص</button></div>
        <p id="mm-rc-state" class="mut"></p>
        <p class="mut">اختر المجموعتين من قائمة الرقم المحدد، ثم اضغط حفظ.</p>
      </section>` : ''}
      ${phone ? `<section class="mm-card"><h3>🛡️ حماية البيانات من الحذف</h3>
        <p class="mut">يأخذ البوت نسخة كاملة (مضغوطة) من القنوات والردود وصورها كل 30 دقيقة ويحفظها في مجلد مستقل، ويمكنك الاستعادة بضغطة إن حُذف شيء بعد إعادة التشغيل.</p>
        <p id="mm-dg-status" class="mut">⏳ جارٍ قراءة الحالة…</p>
        <div class="row">
          <button id="mm-dg-snap" type="button">📸 نسخة الآن</button>
          <button class="alt" id="mm-dg-restore" type="button">♻️ استعادة أحدث نسخة</button>
        </div>
      </section>` : ''}
      ${phone ? `<section class="mm-card"><h3>🔑 رمز ربط رقم</h3><p class="mut">ينشئ جلسة Android مستقلة ويعرض الكود عند جاهزيته.</p><input id="mm-pair-phone" placeholder="الرقم مع رمز الدولة" dir="ltr"><button id="mm-pair" type="button">طلب رمز الربط</button><p id="mm-pair-result" class="mut"></p></section>` : ''}
    </div>`;
    // Keep feature controls mounted while presenting compact, expandable rows.
    root.querySelectorAll('.mm > .mm-card, .mm-grid > .mm-card').forEach(section => {
      const heading=section.querySelector(':scope > h3');if(!heading)return;
      const details=document.createElement('details');details.className='mm-feature';
      const summary=document.createElement('summary');summary.textContent=heading.textContent;heading.remove();
      while(section.firstChild)details.appendChild(section.firstChild);
      details.prepend(summary);section.appendChild(details);section.classList.add('mm-collapsed-card');
    });
    wire();
  }

  // [NUMBER-INFO v8.67.0] جبل لوحة «معلومات الرقم» داخل قسم رسائلي
  function mountNumberInfo() {
    const host = el('mm-number-info');
    if (!host || !window.NumberInfoUI) return;
    try { window.NumberInfoUI.mount(host, { phone: host.dataset.phone || phone }); }
    catch (error) { host.innerHTML = '<p class="mut">❌ تعذّر تحميل معلومات الرقم</p>'; }
  }

  function wire() {
    mountNumberInfo();
    el('mm-refresh')?.addEventListener('click', () => refresh());
    el('mm-phone')?.addEventListener('change', () => { phone = value('mm-phone'); refresh(); });
    el('mm-ai-image')?.addEventListener('click', async () => {
      const button = el('mm-ai-image');
      const state = el('mm-ai-state');
      button.disabled = true; state.textContent = '⏳ جارٍ انتظار صورة فعلية…';
      try {
        const result = await api('/api/my-msgs/ai-image', { phone, prompt: value('mm-ai-prompt'), to: value('mm-ai-to') });
        state.textContent = `✅ وصلت صورة فعلية (${result.bytes} bytes)`;
      } catch (error) { state.textContent = '❌ ' + error.message; }
      finally { button.disabled = false; }
    });
    root.querySelectorAll('[data-feature]').forEach((button) => button.addEventListener('click', async () => {
      const i = Number(button.dataset.feature);
      try { await api('/api/my-msgs/feature', { phone, id: data.features[i].id, command: value('mm-cmd-' + i), enabled: !!el('mm-enabled-' + i).checked }); await refresh(); toast('تم حفظ الميزة'); }
      catch (error) { toast('❌ ' + error.message); }
    }));
    root.querySelectorAll('[data-save-code]').forEach((button) => button.addEventListener('click', async () => {
      const i = Number(button.dataset.saveCode), code = data.customCodes[i];
      try { await api('/api/my-msgs/custom', { phone, id: code.id, trigger: value('mm-ct-' + i), matchType: value('mm-cm-' + i), replyType: value('mm-cr-' + i), replyContent: value('mm-cc-' + i), enabled: !!el('mm-ce-' + i).checked }); await refresh(); toast('تم حفظ الكود'); }
      catch (error) { toast('❌ ' + error.message); }
    }));
    root.querySelectorAll('[data-del-code]').forEach((button) => button.addEventListener('click', async () => {
      const i = Number(button.dataset.delCode);
      if (!window.confirm('حذف الكود؟')) return;
      try { await api('/api/my-msgs/delete', { phone, id: data.customCodes[i].id }); await refresh(); toast('تم الحذف'); }
      catch (error) { toast('❌ ' + error.message); }
    }));
    el('mm-add')?.addEventListener('click', async () => {
      try { await api('/api/my-msgs/custom', { phone, trigger: value('mm-new-trigger'), matchType: value('mm-new-match'), replyType: value('mm-new-type'), replyContent: value('mm-new-content'), enabled: true }); await refresh(); toast('تمت الإضافة'); }
      catch (error) { toast('❌ ' + error.message); }
    });
    el('mm-group-save')?.addEventListener('click', async () => {
      try { await api('/api/my-msgs/group', { phone, jid: value('mm-group') }); await refresh(); toast('تم حفظ المجموعة'); }
      catch (error) { toast('❌ ' + error.message); }
    });
    // ═══ [v8.98.9] 📌 نسخ بالتفاعل — استعادة ميزة كانت محذوفة من الواجهة ═══
    // ملاحظة السطر الأول في هذا الملف كان: «… بلا نسخ بالتفاعل أو حالات» —
    // أي أن الميزة أُزيلت عمداً من الواجهة بينما بقيت كاملة في الباك إند
    // (`/api/my-msgs/react-copy` + محرّك attachReactCopy). هذا سبب «وين راحت».
    // The picker fetches only on request and keeps the original group IDs for the existing API.
    for (const key of ['from','to']) {
      const button=el(`mm-rc-${key}-pick`), box=el(`mm-rc-${key}-box`), list=el(`mm-rc-${key}-list`), status=el(`mm-rc-${key}-status`), search=el(`mm-rc-${key}-search`), field=el(`mm-rc-${key}`), selected=el(`mm-rc-${key}-selected`);
      if(!button||!box||!list||!status||!search||!field||!selected)continue;
      let groups=[];
      const showList=()=>{
        const query=search.value.trim().toLocaleLowerCase();
        const visible=groups.filter(g=>String(g.subject||'').toLocaleLowerCase().includes(query));
        list.innerHTML=visible.map(g=>`<button type="button" data-group-id="${esc(g.id)}" aria-pressed="${field.value===g.id}">${g.pinned?'⭐ ':''}${esc(g.subject||'مجموعة')}</button>`).join('');
        if(groups.length&&!visible.length)list.textContent='لا توجد نتائج مطابقة.';
        list.querySelectorAll('[data-group-id]').forEach(item=>item.addEventListener('click',()=>{
          const group=groups.find(g=>g.id===item.dataset.groupId);if(!group)return;
          field.value=group.id;selected.textContent='✓ '+group.subject;box.hidden=true;button.setAttribute('aria-expanded','false');button.focus();
        }));
      };
      search.addEventListener('input',showList);
      button.addEventListener('click',async()=>{
        if(!box.hidden){box.hidden=true;button.setAttribute('aria-expanded','false');return;}
        box.hidden=false;button.setAttribute('aria-expanded','true');status.textContent='⏳ جارٍ جلب مجموعات الرقم…';list.innerHTML='';search.value='';
        const requestPhone=phone, requestRoot=root;button.disabled=true;
        try{
          const out=await api('/api/my-msgs/groups?phone='+encodeURIComponent(requestPhone));
          if(phone!==requestPhone||root!==requestRoot||!button.isConnected)return;
          if(out.scoped!==true || out.phone!==requestPhone)throw Error('حدّث البوت وأعد تشغيله لتفعيل اختيار مجموعات الرقم');
          groups=Array.isArray(out.groups)?out.groups.filter(g=>g&&typeof g.id==='string'&&/@g\.us$/.test(g.id)).map(g=>({id:g.id,subject:String(g.subject||g.name||'مجموعة'),pinned:!!g.pinned})):[];
          const match=groups.find(g=>g.id===field.value);if(match)selected.textContent='✓ '+match.subject;
          status.textContent=out.warning || (groups.length?'اختر مجموعة من القائمة.':'لا توجد مجموعات لهذا الرقم حالياً. تأكد من اتصاله وحاول مجدداً.');
          showList();
        }catch(error){if(phone===requestPhone&&root===requestRoot&&button.isConnected)status.textContent='تعذّر جلب المجموعات: '+error.message+'؛ اضغط الزر مجدداً للمحاولة.';}
        finally{button.disabled=false;}
      });
    }
    el('mm-rc-save')?.addEventListener('click', async () => {
      const st = el('mm-rc-state'); const b = el('mm-rc-save');
      b.disabled = true; st.textContent = '⏳ جارٍ الحفظ…';
      try {
        await api('/api/my-msgs/react-copy', {
          phone,
          enabled: !!el('mm-rc-enabled').checked,
          emoji: value('mm-rc-emoji'),
          from: value('mm-rc-from'),
          to: value('mm-rc-to'),
          allSenders: !!el('mm-rc-all').checked,
          viewOnce: !!el('mm-rc-vo').checked,
          deleteOriginal: !!el('mm-rc-del').checked,
        });
        st.textContent = '✅ حُفظت إعدادات النسخ بالتفاعل';
        toast('✅ تم حفظ إعدادات النسخ بالتفاعل');
        await refresh();
      } catch (error) { st.textContent = '❌ ' + error.message; toast('❌ ' + error.message); }
      finally { b.disabled = false; }
    });
    el('mm-rc-diag')?.addEventListener('click', async () => {
      const st = el('mm-rc-state'); st.textContent = '⏳ جارٍ التشخيص…';
      try {
        const d = await api('/api/my-msgs/react-copy/diag?phone=' + encodeURIComponent(phone));
        const recent = Array.isArray(d?.recentReactions) ? d.recentReactions.slice(-3) : [];
        st.textContent = `🔍 المحرّك: ${d?.attached ? 'موصول ✅' : 'غير موصول ⚠️'} · إعدادات محمّلة: ${d?.hasSettings ? 'نعم' : 'لا'}${recent.length ? ' · آخر تفاعلات: ' + recent.map(r => r.emoji || '?').join(' ') : ''}`;
      } catch (error) { st.textContent = '⚠️ تعذّر التشخيص: ' + error.message; }
    });
    // ═══ [v8.98.9] 🛡️ حرس البيانات ═══
    const dgStatus = async () => {
      const st = el('mm-dg-status'); if (!st) return;
      try {
        const d = await api('/api/data-guard/status');
        st.textContent = d.latest
          ? `✅ أحدث نسخة: ${d.latest.file} · ${(d.latest.bytes / 1048576).toFixed(2)}MB · ${new Date(d.latest.at).toLocaleString('ar')}`
          : '⚠️ لا توجد نسخة بعد — اضغط «نسخة الآن».';
      } catch (e) { st.textContent = '⚠️ تعذّر قراءة الحالة: ' + e.message; }
    };
    dgStatus();
    el('mm-dg-snap')?.addEventListener('click', async () => {
      const st = el('mm-dg-status'); const b = el('mm-dg-snap');
      b.disabled = true; st.textContent = '⏳ جارٍ إنشاء اللقطة…';
      try {
        const r = await api('/api/data-guard/snapshot', {});
        st.textContent = `✅ حُفظت ${r.files} ملف (${(r.bytes / 1048576).toFixed(2)}MB) — ${r.file}`;
        toast('✅ تم إنشاء نسخة احتياطية');
      } catch (e) { st.textContent = '❌ ' + e.message; }
      finally { b.disabled = false; }
    });
    el('mm-dg-restore')?.addEventListener('click', async () => {
      if (!window.confirm('استعادة أحدث نسخة؟ سيُستبدل ما هو موجود الآن في القنوات والردود والصور.')) return;
      const st = el('mm-dg-status'); const b = el('mm-dg-restore');
      b.disabled = true; st.textContent = '⏳ جارٍ الاستعادة…';
      try {
        const r = await api('/api/data-guard/restore', {});
        st.textContent = `✅ استُعيد ${r.written} ملف (تُخطّي ${r.skipped}) من ${r.file}`;
        toast('✅ تمت الاستعادة');
      } catch (e) { st.textContent = '❌ ' + e.message; }
      finally { b.disabled = false; }
    });
    el('mm-pair')?.addEventListener('click', async () => {
      const resultEl = el('mm-pair-result');
      try {
        const started = await api('/api/my-msgs/pair', { phone: value('mm-pair-phone') });
        const key = started.sessKey;
        if (!key) throw Error('لم تُنشأ جلسة ربط آمنة');
        resultEl.textContent = '⏳ جارٍ إنشاء جلسة Android…';
        const poll = async (attempt = 0) => {
          try {
            const state = await api('/api/session/pair-android/status?key=' + encodeURIComponent(key));
            if (state.state === 'code' && state.code) {
              const shownCode = resultEl.querySelector('[data-pairing-code]');
              if (!shownCode || shownCode.value !== String(state.code)) {
                resultEl.innerHTML = `🔑 رمز الربط: <input type="text" data-pairing-code dir="ltr" readonly aria-label="كود الربط، اضغط لنسخه" value="${esc(state.code)}" style="display:inline-block;box-sizing:border-box;width:160px;max-width:100%;font-size:20px;letter-spacing:2px;padding:7px;background:#0005;color:inherit;border:1px solid currentColor;border-radius:8px;text-align:center;user-select:text;-webkit-user-select:text"> <button type="button" data-pairing-copy style="font:inherit;padding:8px 13px;border:1px solid currentColor;border-radius:8px;cursor:pointer">📋 نسخ الكود</button><br><span data-pairing-copy-status role="status" aria-live="polite">اضغط على الكود أو زر النسخ</span>`;
                wirePairingCopy(resultEl, state.code);
              }
            }
            else if (state.state === 'connected') { resultEl.textContent = '✅ تم الربط بنجاح'; return; }
            else if (state.state === 'failed' || state.state === 'cancelled') { resultEl.textContent = (state.state === 'failed' ? '❌ ' : '⛔ ') + (state.error || 'انتهت جلسة الربط'); return; }
            else if (attempt === 0) resultEl.textContent = '⏳ انتظر ظهور كود واتساب…';
            if (attempt < 180) setTimeout(() => poll(attempt + 1), 1000);
            else resultEl.textContent = '⌛ لم يظهر الكود خلال المهلة؛ أعد المحاولة بجلسة جديدة.';
          } catch (error) {
            resultEl.textContent = '❌ تعذر قراءة حالة الربط: ' + error.message;
          }
        };
        poll();
      } catch (error) { resultEl.textContent = '❌ ' + error.message; }
    });
  }

  window.MyMsgsUI = { render };
})();
