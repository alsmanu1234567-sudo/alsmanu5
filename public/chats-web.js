/* chats-web.js — [CHATS v8.59.1] قسم «الشات»: كل من راسلك على واتساب
   قائمة بطابع هاكر (أحمر/أخضر) بصور بروفايل، بحث، إضافة برقم، وإعدادات لكل شخص
   (تغيير الاسم، تنزيل صورة البروفايل، إخفاء، فتح المحادثة). */
(function () {
  'use strict';
  if (window.ChatsUI) return;

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tokenOf = () => {
    try { return new URLSearchParams(location.search).get('token') || sessionStorage.getItem('fw_token') || localStorage.getItem('fw_token') || window.TOKEN || ''; }
    catch { return window.TOKEN || ''; }
  };
  let root = null;
  let state = { chats: [], numbers: [], sourceNumberId: '', scopeEpoch: 0, filter: '', busy: false, message: '', archiveWarning: '', refreshing: false, lastRefresh: 0 };

  // [CHATS v8.59.1] سبب «أضغط إضافة ولا يصير شي»: نافذة الإضافة/الإعدادات تُلحق
  // بـdocument.body لا بجذر التبويب، وكان el() يبحث داخل الجذر فقط ⇒ كل عناصر
  // النافذة (الرقم، الاسم، زر الإضافة) تُقرأ فارغة والزر لا يجد مستمعاً.
  const el = (id) => {
    try {
      const sheet = document.getElementById('ch-sheet');
      const inSheet = sheet && sheet.querySelector ? sheet.querySelector('#' + id) : null;
      if (inSheet) return inSheet;
    } catch { }
    return root ? root.querySelector('#' + id) : null;
  };
  const val = (id) => el(id)?.value || '';

  async function api(path, body) {
    const scoped=path.startsWith('/api/wa/chats') || path.startsWith('/api/wa/chat/member/truecaller');
    const epoch=state.scopeEpoch,sourceNumberId=state.sourceNumberId;
    if(scoped && !sourceNumberId)throw Error('اختر رقم واتساب لهذا القسم أولاً');
    if(scoped) {
      if(body)body={...body,sourceNumberId};
      else path+=(path.includes('?')?'&':'?')+'sourceNumberId='+encodeURIComponent(sourceNumberId);
    }
    const headers = { 'x-webapp-token': tokenOf() };
    const init = body
      ? { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { headers };
    const checkScope=()=>{if(scoped && (epoch!==state.scopeEpoch || sourceNumberId!==state.sourceNumberId)){const error=Error('تغيّر رقم المحادثة');error.code='CHAT_SCOPE_CHANGED';throw error;}};
    try {
      const response = await fetch(path, init);
      const json = await response.json().catch(() => ({}));
      checkScope();
      if (!response.ok || json.error) throw Error(json.error || ('HTTP ' + response.status));
      return json;
    } catch(error){checkScope();throw error;}
  }

  // A single per-number stream keeps the list fresh; 12-second refresh remains a fallback.
  function listActive(){return Boolean(root?.isConnected && root.querySelector('#ch-list') && (typeof TAB==='undefined' || TAB==='chats'));}
  function stopListLive(){
    state.listGeneration=(state.listGeneration||0)+1;
    state.listAbort?.abort();state.listAbort=null;
    if(state.listRefreshTimer){clearTimeout(state.listRefreshTimer);state.listRefreshTimer=null;}
  }
  function scheduleListLiveRefresh(generation){
    if(state.listRefreshTimer || generation!==state.listGeneration || !listActive())return;
    state.listRefreshTimer=setTimeout(()=>{
      state.listRefreshTimer=null;
      if(generation!==state.listGeneration || !listActive())return;
      if(state.refreshing){scheduleListLiveRefresh(generation);return;}
      void window.ChatsUI.refresh(false);
    },150);
  }
  function startListLive(){
    stopListLive();
    if(!state.sourceNumberId || !listActive() || typeof AbortController==='undefined' || typeof TextDecoder==='undefined')return;
    const generation=state.listGeneration,source=state.sourceNumberId;
    const run=async()=>{
      let delay=1200;
      while(generation===state.listGeneration && source===state.sourceNumberId && listActive()){
        const controller=new AbortController();state.listAbort=controller;
        try{
          const query=new URLSearchParams({sourceNumberId:source});
          const response=await fetch('/api/wa/chats/stream?'+query,{headers:{'x-webapp-token':tokenOf()},cache:'no-store',signal:controller.signal});
          if(!response.ok || !response.body?.getReader)throw Error('stream unavailable');
          const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';delay=1200;
          while(generation===state.listGeneration){
            const part=await reader.read();if(part.done)break;
            buffer+=decoder.decode(part.value,{stream:true}).replace(/\r\n/g,'\n');
            let index;
            while((index=buffer.indexOf('\n\n'))>=0){
              const block=buffer.slice(0,index);buffer=buffer.slice(index+2);
              for(const line of block.split('\n'))if(line.startsWith('data:')){
                try{const data=JSON.parse(line.slice(5).trim());if(data.type==='hello'||data.type==='changed')scheduleListLiveRefresh(generation);}catch{}
              }
            }
            if(buffer.length>16384)buffer='';
          }
        }catch(error){if(controller.signal.aborted)return;}
        if(generation!==state.listGeneration || !listActive())return;
        await new Promise(resolve=>setTimeout(resolve,delay));delay=Math.min(15000,Math.round(delay*1.7));
      }
    };
    void run();
  }
  try {
    document.addEventListener('visibilitychange',()=>{if(!document.hidden && listActive() && state.sourceNumberId){startListLive();void window.ChatsUI.refresh(false);}});
    window.addEventListener('online',()=>{if(listActive() && state.sourceNumberId){startListLive();void window.ChatsUI.refresh(false);}});
  } catch {}

  function toast(message) {
    const fn = window.toast;
    if (typeof fn === 'function') fn(message);
    else if (message) state.message = message;
  }

  function timeOf(ts) {
    if (!ts) return '';
    const date = new Date(Number(ts));
    const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    try {
      return sameDay
        ? date.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
        : date.toLocaleDateString('ar', { day: '2-digit', month: 'short' });
    } catch { return ''; }
  }

  const PIC = (jid) => {const url=`/api/wa/chats/pic?jid=${encodeURIComponent(jid)}&sourceNumberId=${encodeURIComponent(state.sourceNumberId)}&token=${encodeURIComponent(tokenOf())}`;return typeof window.BOT_API_URL === 'function' ? window.BOT_API_URL(url) : url;};
  const initial = (name, number) => esc(String(name || number || '?').replace(/^\+/, '').trim().charAt(0) || '?');

  function row(chat) {
    const displayName=chat.name && !/@(?:lid|s\.whatsapp\.net)$/i.test(chat.name) ? chat.name : (chat.number?'+'+chat.number:'جهة اتصال');
    const preview=chat.preview?(chat.fromMe?'أنت: '+chat.preview:chat.preview):'ابدأ المحادثة';
    const number=chat.number?'<bdi dir="ltr">+'+esc(chat.number)+'</bdi>':'الرقم غير متاح';
    return `<article class="ch-row" data-jid="${esc(chat.jid)}" role="button" tabindex="0" aria-label="فتح محادثة ${esc(displayName)}">
      <div class="ch-av"><img src="${esc(PIC(chat.jid))}" alt="" loading="lazy" onerror="this.style.display='none';this.parentNode.classList.add('noimg')"><span class="ch-initial">${initial(displayName,chat.number)}</span></div>
      <div class="ch-main"><div class="ch-top"><b>${esc(displayName)}</b><span class="ch-time">${esc(timeOf(chat.lastTs))}</span></div><div class="ch-num">${number}</div><div class="ch-prev">${esc(preview)}</div></div>
      <div class="ch-side"><button type="button" class="ch-gear" data-gear="${esc(chat.jid)}" aria-label="إعدادات ${esc(displayName)}" title="إعدادات الشخص"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg></button></div>
    </article>`;
  }

  function listHTML() {
    const needle = String(state.filter || '').toLowerCase();
    const rows = state.chats.filter((chat) => !needle
      || String(chat.name || '').toLowerCase().includes(needle)
      || String(chat.number || '').includes(needle)
      || String(chat.preview || '').toLowerCase().includes(needle));
    if (!rows.length) {
      if(!state.sourceNumberId)return '<div class="ch-empty"><b>اختر رقمك للشات</b>لن تُعرض محادثات رقم آخر تلقائياً.</div>';
      return `<div class="ch-empty">${state.chats.length
        ? '<b>∅ لا نتائج</b>جرّب بحثاً آخر.'
        : '<b>// لا محادثات بعد</b>أي شخص يراسلك سيظهر هنا تلقائياً.<br>ويمكنك إضافة شخص برقمه من الزر أعلى.'}</div>`;
    }
    return rows.map(row).join('');
  }

  const CSS = `
  .ch-wrap{display:grid;gap:12px;padding-bottom:26px}
  .ch-head{display:flex;align-items:center;gap:12px;padding:16px;border:1px solid var(--line,#574150);border-radius:20px;background:var(--card,#1a1018);color:var(--txt,#fff);box-shadow:0 12px 30px #0002}
  .ch-head .ch-emblem{width:48px;height:48px;flex:none;display:grid;place-items:center;border-radius:15px;background:var(--card2,#281c29);border:1px solid var(--line,#574150);color:var(--acc,#ff8294)}
  .ch-emblem svg{width:25px;height:25px;display:block}.ch-head .tt{flex:1;min-width:0;display:grid;gap:4px}.ch-head .tt b{font-size:16px;color:var(--txt,#fff);text-shadow:none;line-height:1.3}.ch-head .tt small{font-size:11px;font-weight:500;color:var(--mut,#aaa);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ch-add{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;border:1px solid var(--acc,#ff8294);background:var(--acc,#ff8294);color:var(--accD,#211);border-radius:12px;padding:9px 13px;font:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap}.ch-add svg{width:16px;height:16px;flex:none}.ch-add:active{transform:scale(.97)}
  .ch-account{display:grid;gap:8px;padding:13px 15px;border:1px solid var(--line,#574150);border-radius:16px;background:var(--card,#1a1018);color:var(--txt,#fff)}.ch-account>span{font-size:11px;font-weight:700;color:var(--mut,#aaa)}.ch-account select{width:100%;min-height:43px;box-sizing:border-box;direction:ltr;text-align:right}
  @media(max-width:360px){.ch-head{gap:8px;padding:12px}.ch-head .ch-emblem{width:40px;height:40px;border-radius:12px}.ch-add{padding:8px;font-size:11px}}
  .ch-tools{display:flex;gap:8px}
  .ch-find{flex:1;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid #ff203830;background:#08050a;
    color:#f4ece8;font:inherit;font-size:12.5px;font-family:ui-monospace,monospace;outline:none}
  .ch-find:focus{border-color:#ff2038aa;box-shadow:0 0 0 3px #ff20381f}
  .ch-list{display:grid;gap:8px}
  .ch-row{display:flex;align-items:center;gap:11px;padding:11px 12px;border-radius:14px;cursor:pointer;
    border:1px solid #ff203826;border-right:3px solid #ff203866;background:linear-gradient(150deg,rgba(26,4,11,.92),rgba(8,5,9,.94));
    transition:border-color .14s,transform .12s,background .14s}
  .ch-row:hover{border-color:#ff2038aa;transform:translateX(-2px);background:linear-gradient(150deg,rgba(44,6,17,.95),rgba(10,5,10,.96))}
  .ch-av{position:relative;width:50px;height:50px;flex:none;border-radius:14px;overflow:hidden;display:grid;place-items:center;
    background:radial-gradient(circle at 30% 20%,#3a0510,#0b0709);border:1px solid #ff203855}
  .ch-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .ch-av .ch-initial{font-size:20px;font-weight:900;color:#ffb3bd}
  .ch-av img + .ch-initial{opacity:0}
  .ch-av.noimg img{display:none}.ch-av.noimg .ch-initial{opacity:1}
  .ch-dot{position:absolute;left:3px;bottom:3px;width:9px;height:9px;border-radius:50%;background:#8bff3d;
    box-shadow:0 0 8px #8bff3d;border:1px solid #04120a}
  .ch-main{flex:1;min-width:0}
  .ch-top{display:flex;align-items:baseline;gap:8px}
  .ch-top b{flex:1;min-width:0;font-size:14px;color:#ffe9ec;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ch-time{font-family:ui-monospace,monospace;font-size:10px;color:#8f7077;white-space:nowrap}
  .ch-num{font-family:ui-monospace,monospace;font-size:10.5px;color:#ff8b99;direction:ltr;text-align:right;margin-top:2px}
  .ch-prev{margin-top:3px;font-size:11.5px;color:#b0939a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ch-side{display:flex;flex-direction:column;align-items:center;gap:6px;flex:none}
  .ch-count{min-width:20px;padding:1px 6px;border-radius:999px;background:#ff203826;color:#ff9aa6;
    font-family:ui-monospace,monospace;font-size:10px;text-align:center}
  .ch-gear{width:32px;height:32px;border-radius:9px;border:1px solid #ff203833;background:#14040988;color:#ffd9de;
    font-size:14px;cursor:pointer}
  .ch-gear:hover{background:#2a0710;border-color:#ff203880;transform:rotate(35deg)}
  .ch-empty{text-align:center;color:#b58f96;padding:48px 16px;font-size:12.5px;line-height:2;
    border:1px dashed #ff203833;border-radius:16px;background:#08050a66}
  .ch-empty b{display:block;font-size:16px;color:#ffd6dc;margin-bottom:6px;text-shadow:0 0 16px #ff203888}

  /* نافذة (إضافة / إعدادات) */
  .ch-sheet{position:fixed;inset:0;z-index:10040;display:none;align-items:center;justify-content:center;padding:14px;
    background:#000000cc;backdrop-filter:blur(6px);direction:rtl}
  .ch-sheet.open{display:flex;animation:chfade .16s ease-out}
  @keyframes chfade{from{opacity:0}to{opacity:1}}
  .ch-card{width:min(460px,100%);max-height:92vh;overflow:auto;border-radius:18px;padding:16px;
    border:1px solid #ff203855;background:linear-gradient(165deg,#1b0410,#0a060c);color:#f4ece8;
    box-shadow:0 26px 70px #000000cc}
  .ch-card h3{margin:0 0 4px;font-size:15px;color:#ffe3e7}
  .ch-card .sub{margin:0 0 12px;font-size:11px;color:#ff8b99;font-family:ui-monospace,monospace;direction:ltr;text-align:right}
  .ch-field{display:block;margin-bottom:10px}
  .ch-field span{display:block;margin-bottom:5px;font-size:11.5px;color:#e2cfd3}
  .ch-field input{width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid #ff20383d;
    background:#070509;color:#f6efec;font:inherit;font-size:13px;outline:none}
  .ch-field input:focus{border-color:#ff2038b3;box-shadow:0 0 0 3px #ff20381f}
  .ch-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
  .ch-btn{min-height:42px;border-radius:10px;border:1px solid #ff203840;background:#14040999;color:#f4ece8;
    font:inherit;font-size:11.5px;font-weight:800;cursor:pointer}
  .ch-btn:hover{background:#26060f;border-color:#ff2038aa}
  .ch-btn.primary{background:linear-gradient(135deg,#ff2038,#ff5a3c);color:#0a0507;border:0}
  .ch-btn.acid{color:#a9ff7a;border-color:#8bff3d55;background:#0a1805}
  .ch-btn.danger{grid-column:1/-1;color:#ffd0d6;border-color:#ff2038cc;background:linear-gradient(135deg,#3a0510,#1a0207)}
  .ch-btn:disabled{opacity:.5;cursor:wait}
  .ch-msg{margin-top:10px;font-size:11.5px;color:#ffb3bd;min-height:14px}
  .ch-prof{display:flex;align-items:center;gap:11px;margin-bottom:12px}
  .ch-prof .av{width:64px;height:64px;border-radius:16px;overflow:hidden;display:grid;place-items:center;flex:none;
    background:radial-gradient(circle at 30% 20%,#3a0510,#0b0709);border:1px solid #ff203866;position:relative}
  .ch-prof .av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .ch-prof .nm{flex:1;min-width:0}
  .ch-prof .nm b{display:block;font-size:15px;color:#ffe9ec}
  .ch-prof .nm span{display:block;margin-top:3px;font-family:ui-monospace,monospace;font-size:11px;color:#ff8b99;direction:ltr}
  .ch-prof .nm small{display:block;margin-top:4px;font-size:10.5px;color:#a1838a}
  /* Refined, theme-aware conversation cards. */
  .ch-wrap{gap:14px}.ch-list{gap:10px}.ch-row{box-sizing:border-box;min-width:0;min-height:94px;padding:14px;gap:13px;border:1px solid var(--line,#56463a);border-radius:20px;background:var(--card,#251f1a);box-shadow:0 5px 20px #0000000b;transition:transform .15s,border-color .15s}.ch-row:hover{transform:translateY(-1px);border-color:var(--acc,#dfbd80);background:var(--card2,#302820)}.ch-row:focus-visible{outline:2px solid var(--acc);outline-offset:3px}.ch-av{width:58px;height:58px;border-radius:19px;background:var(--card2,#382f24);border:1px solid var(--line,#56463a)}.ch-av .ch-initial{font-size:21px;color:var(--acc,#efd090)}.ch-main{display:grid;gap:4px}.ch-top{align-items:center;gap:6px}.ch-top b{font-size:14px;line-height:1.4;color:var(--txt,#fff)}.ch-time{font:500 10px system-ui;color:var(--mut,#aaa)}.ch-num{font:500 11px system-ui;color:var(--mut,#aaa);direction:rtl;text-align:right;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ch-prev{font-size:11.5px;color:var(--mut,#aaa);margin:0}.ch-side{align-self:center}.ch-gear{display:grid;place-items:center;width:38px;height:38px;border-radius:13px;border:1px solid var(--line,#56463a);background:var(--card2,#302820);color:var(--mut,#aaa);transition:color .15s,border-color .15s}.ch-gear svg{width:18px;height:18px}.ch-gear:hover{transform:none;color:var(--acc,#efd090);border-color:var(--acc,#efd090);background:var(--card2,#302820)}.ch-find{background:var(--card2,#302820);border-color:var(--line,#56463a);color:var(--txt,#fff);font-family:inherit}.ch-empty{color:var(--mut,#aaa);border-color:var(--line,#56463a);background:var(--card,#251f1a)}.ch-empty b{color:var(--txt,#fff);text-shadow:none}@media(max-width:340px){.ch-row{padding:11px;gap:9px}.ch-av{width:48px;height:48px;border-radius:16px}.ch-gear{width:34px;height:34px}}
  `;

  function ensureStyle() {
    if (document.getElementById('ch-style')) return;
    const tag = document.createElement('style');
    tag.id = 'ch-style';
    tag.textContent = CSS;
    document.head.appendChild(tag);
  }

  function paint(view) {
    root = view;
    ensureStyle();
    view.innerHTML = `<div class="ch-wrap">
      <div class="ch-head">
        <div class="ch-emblem" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h12a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-5l-3.5 2.5v-2.5H7a3 3 0 0 1-3-3z"/><path d="M20 9.5a3 3 0 0 1 1 2.25v3a3 3 0 0 1-3 3h-.5v2l-2.7-2"/><path d="M8 10.5h7M8 12.5h4"/></svg></div>
        <div class="tt"><b>الشات</b><small>${state.chats.length} محادثة · رسائلك</small></div>
        <button class="ch-add" id="ch-add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>إضافة رقم</span></button>
      </div>
      <label class="ch-account"><span>رقم واتساب لهذا القسم</span><select id="ch-source" class="ch-find" dir="ltr"><option value="">اختر رقمك</option>${state.numbers.map(n=>`<option value="${esc(n.id)}" ${state.sourceNumberId===n.id?'selected':''}>${esc(n.label || n.number)} · ${n.connected?'متصل':'غير متصل'}</option>`).join('')}</select></label>
      <div class="ch-tools"><input class="ch-find" id="ch-find" type="search" placeholder="// ابحث باسم أو رقم أو نص رسالة…" value="${esc(state.filter)}"></div>
      <div id="ch-archive-warning" class="ch-msg" role="status" ${state.archiveWarning?'':'hidden'}>${esc(state.archiveWarning)}</div>
      <div class="ch-list" id="ch-list">${listHTML()}</div>
      ${state.message ? `<div class="ch-msg">${esc(state.message)}</div>` : ''}
    </div>`;
    wire();
  }

  function repaintList() {
    const summary = root?.querySelector('.ch-head .tt small');
    if (summary) summary.textContent = `${state.chats.length} محادثة · رسائلك`;
    const notice=el('ch-archive-warning');if(notice){notice.textContent=state.archiveWarning||'';notice.hidden=!state.archiveWarning;}
    const box = el('ch-list');
    if (box) box.innerHTML = listHTML();
    wire();
  }

  function wire() {
    const source=el('ch-source');
    if(source)source.onchange=async event=>{
      const id=String(event.target.value || '');
      stopListLive();state.scopeEpoch+=1;state.sourceNumberId=id;window.dispatchEvent(new CustomEvent('chat-source-change',{detail:{sourceNumberId:id}}));state.chats=[];state.message='';state.archiveWarning=id?'جارٍ البحث عن المحادثات والأرشيف…':'';closeSheet();repaintList();
      if(!id)return;
      try { const out=await api('/api/wa/chats');state.chats=out.chats || [];state.archiveWarning=out.archiveWarning||'';repaintList(); }
      catch(error){if(error?.code!=='CHAT_SCOPE_CHANGED' && id===state.sourceNumberId){state.archiveWarning='تعذر جلب المحادثات: '+error.message;repaintList();toast(error.message);}}
      finally{if(id===state.sourceNumberId)startListLive();}
    };
    const add=el('ch-add');if(add)add.onclick=()=>{if(!state.sourceNumberId){toast('اختر رقمك للشات أولاً');return;}openAddSheet();};
    const find = el('ch-find');
    if (find) {
      find.oninput = (event) => { state.filter = event.target.value.trim(); repaintList(); };
    }
    root?.querySelectorAll('.ch-row').forEach((node) => {
      node.onclick = (event) => {
        if (event.target.closest('[data-gear]')) return;
        openChat(node.dataset.jid);
      };
      node.onkeydown = (event) => {if(event.target.closest('[data-gear]'))return;if(event.key==='Enter'||event.key===' '){event.preventDefault();openChat(node.dataset.jid)}};
    });
    root?.querySelectorAll('[data-gear]').forEach((button) => {
      button.onclick = (event) => { event.stopPropagation(); openSettings(button.dataset.gear); };
    });
  }

  function openChat(jid) {
    const chat = state.chats.find((item) => item.jid === jid);
    if (!chat) return;
    if (!window.ChatUI?.open) { toast('واجهة الدردشة غير محمّلة'); return; }
    window.ChatUI.open({ jid: chat.jid, name: chat.name, sourceNumberId: state.sourceNumberId });
  }

  function sheet(inner) {
    ensureStyle();
    let bg = document.getElementById('ch-sheet');
    if (!bg) {
      bg = document.createElement('div');
      bg.id = 'ch-sheet';
      bg.className = 'ch-sheet';
      document.body.appendChild(bg);
      bg.addEventListener('click', (event) => { if (event.target === bg) closeSheet(); });
    }
    bg.innerHTML = `<div class="ch-card">${inner}</div>`;
    bg.className = 'ch-sheet open';
    return bg;
  }
  function closeSheet() { const bg = document.getElementById('ch-sheet'); if (bg) bg.className = 'ch-sheet'; }

  function openAddSheet() {
    sheet(`<h3>＋ إضافة شخص برقمه</h3>
      <p class="sub">// ADD_CONTACT</p>
      <label class="ch-field"><span>رقم واتساب (مع رمز الدولة بلا + أو مسافات)</span><input id="ch-phone" inputmode="numeric" placeholder="249xxxxxxxxx"></label>
      <label class="ch-field"><span>اسم تريده لهذا الشخص (اختياري)</span><input id="ch-name" placeholder="مثال: محمد من العمل"></label>
      <div class="ch-acts">
        <button class="ch-btn primary" id="ch-save-add">إضافة</button>
        <button class="ch-btn" id="ch-cancel-add">إلغاء</button>
      </div>
      <div class="ch-msg" id="ch-add-msg"></div>`);
    const msg = (text) => { const node = el('ch-add-msg'); if (node) node.textContent = text; };
    el('ch-cancel-add')?.addEventListener('click', closeSheet);
    el('ch-save-add')?.addEventListener('click', async () => {
      const phone = (val('ch-phone') || '').replace(/[^\d]/g, '');
      if (phone.length < 7) { msg('❌ اكتب الرقم مع رمز الدولة'); return; }
      const button = el('ch-save-add');
      if (button) { button.disabled = true; button.textContent = '⏳ جارٍ الإضافة…'; }
      msg('⏳ نتأكد من الرقم على واتساب ثم نضيفه…');
      try {
        const out = await api('/api/wa/chats/add', { phone, name: val('ch-name') || '' });
        state.chats = [out.chat, ...state.chats.filter((c) => c.jid !== out.chat.jid)];if(out.archiveWarning)state.archiveWarning=out.archiveWarning;
        closeSheet();repaintList();
        await window.ChatsUI.refresh(false);
        // [CHATS v8.59.1] نُظهر نتيجة التحقق: مضاف ومؤكَّد، أو مضاف بلا تأكيد
        if (out.verified === false) toast('⚠️ أُضيف ' + out.chat.name + ' — واتساب لم يؤكّد الرقم');
        else toast('✅ أُضيف ' + out.chat.name);
        // Existing conversations stay in the list; do not create or open a second settings card.
      } catch (error) { msg('❌ ' + (error.message || 'تعذّرت الإضافة')); }
      finally { if (button) { button.disabled = false; button.textContent = 'إضافة'; } }
    });
    // Enter في حقل الرقم = إضافة (كان لا يفعل شيئاً)
    el('ch-phone')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); el('ch-save-add')?.click?.(); }
    });
    el('ch-name')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); el('ch-save-add')?.click?.(); }
    });
    setTimeout(() => { try { el('ch-phone')?.focus?.(); } catch { } }, 60);
  }

  async function openSettings(jid,sourceOverride,options={}) {
    if(sourceOverride && sourceOverride!==state.sourceNumberId) {
      const result=await api('/api/wa/chat/numbers');state.numbers=result.numbers || [];
      if(!state.numbers.some(n=>n.id===sourceOverride))throw Error('الرقم غير متاح لحسابك');
      state.scopeEpoch+=1;state.sourceNumberId=sourceOverride;state.chats=[];
      const list=await api('/api/wa/chats');state.chats=list.chats || [];state.archiveWarning=list.archiveWarning||'';if(root)paint(root);
    }
    if(!state.sourceNumberId)throw Error('اختر رقمك للشات أولاً');
    const epoch=state.scopeEpoch;
    const chat = state.chats.find((item) => item.jid === jid) || { jid, name: jid, number: null };
    sheet(`<h3>⚙ إعدادات الشخص</h3>
      <p class="sub">// CONTACT_SETTINGS</p>
      <div class="ch-prof">
        <div class="av"><img src="${esc(PIC(jid))}" alt="" onerror="this.style.display='none'"><span style="font-size:24px;color:#ffb3bd">☠</span></div>
        <div class="nm"><b id="ch-prof-name">${esc(chat.name)}</b><span>${chat.number ? '+'+esc(chat.number) : esc(jid)}</span>
          <small id="ch-prof-about">جارٍ تحميل الملف…</small></div>
      </div>
      <label class="ch-field"><span>الاسم الذي تريده (يتقدّم على اسم واتساب)</span><input id="ch-edit-name" value="${esc(chat.customName || '')}" placeholder="${esc(chat.pushName || chat.name || '')}"></label>
      <div class="ch-acts">
        <button class="ch-btn primary" id="ch-save-name">💾 حفظ الاسم</button>
        <button class="ch-btn acid" id="ch-open-chat">💬 فتح المحادثة</button>
        <button class="ch-btn" id="ch-download-pic">⬇ تنزيل البروفايل</button>
        <button class="ch-btn" id="ch-clear-name">✕ مسح الاسم المخصّص</button>
        ${options.messageId ? '<button class="ch-btn" id="ch-truecaller">🔎 اسم تروكولر</button>' : ''}
        <button class="ch-btn danger" id="ch-hide">🗑 إخفاء من القائمة</button>
      </div>
      <div class="ch-msg" id="ch-set-msg"></div>`);
    const msg = (text) => { const node = el('ch-set-msg'); if (node) node.textContent = text; };

    try {
      const profile = await api('/api/wa/chats/profile?jid=' + encodeURIComponent(jid));
      const about = el('ch-prof-about');
      if (about) about.textContent = (profile.about || 'لا يوجد وصف') + ' · ' + (profile.totalMessages || 0) + ' رسالة';
      const nameNode = el('ch-prof-name');
      if (nameNode) nameNode.textContent = profile.name;
    } catch { }
    if(epoch!==state.scopeEpoch)return;

    el('ch-truecaller')?.addEventListener('click',async()=>{const button=el('ch-truecaller');if(button)button.disabled=true;msg('جارٍ البحث في تروكولر…');try{const out=await api('/api/wa/chat/member/truecaller',{jid,id:options.messageId});if(epoch===state.scopeEpoch)msg(out.found?'اسم تروكولر: '+out.name:'لم يجد تروكولر اسماً لهذا الرقم')}catch(error){if(epoch===state.scopeEpoch)msg('⚠️ '+error.message)}finally{if(button)button.disabled=false}});
    el('ch-open-chat')?.addEventListener('click', () => { closeSheet(); openChat(jid); });
    el('ch-save-name')?.addEventListener('click', async () => {
      const name = val('ch-edit-name').trim();
      const button = el('ch-save-name');
      if (button) button.disabled = true;
      try {
        await api('/api/wa/chats/name', { jid, name });
        const chat2 = state.chats.find((item) => item.jid === jid);
        if (chat2) { chat2.customName = name || null; chat2.name = name || chat2.pushName || (chat2.number ? '+' + chat2.number : chat2.jid); }
        msg('✅ حُفظ الاسم');
        repaintList();
      } catch (error) { msg('❌ ' + error.message); }
      finally { if (button) button.disabled = false; }
    });
    el('ch-clear-name')?.addEventListener('click', async () => {
      try {
        await api('/api/wa/chats/name', { jid, name: '' });
        const chat2 = state.chats.find((item) => item.jid === jid);
        if (chat2) { chat2.customName = null; chat2.name = chat2.pushName || (chat2.number ? '+' + chat2.number : chat2.jid); }
        const input = el('ch-edit-name'); if (input) input.value = '';
        msg('✅ رجع لاسم واتساب'); repaintList();
      } catch (error) { msg('❌ ' + error.message); }
    });
    el('ch-download-pic')?.addEventListener('click', async () => {
      try {
        const response = await fetch(PIC(jid), { headers: { 'x-webapp-token': tokenOf() } });
        if (!response.ok) throw Error('لا توجد صورة بروفايل ظاهرة');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'profile-' + (chat.number || 'contact') + '.jpg';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        msg('✅ جارٍ تنزيل الصورة');
      } catch (error) { msg('❌ ' + error.message); }
    });
    el('ch-hide')?.addEventListener('click', async () => {
      if (!window.confirm('إخفاء هذه المحادثة من القائمة؟ (لن تُحجب ولن تُمسح الرسائل)')) return;
      try {
        await api('/api/wa/chats/hide', { jid, hidden: true });
        state.chats = state.chats.filter((item) => item.jid !== jid);
        closeSheet(); repaintList(); toast('🗑 أُخفيت المحادثة');
      } catch (error) { msg('❌ ' + error.message); }
    });
  }

  window.ChatsUI = {
    getSelectedSource(){return state.sourceNumberId;},
    async render(view) {
      window.ChatsUI.stopAutoRefresh();
      root = view;
      view.innerHTML = '<div class="ch-empty"><b>// SCANNING</b>جارٍ جلب المحادثات…</div>';
      try {
        const numberResult=await api('/api/wa/chat/numbers');
        state.numbers=numberResult.numbers || [];
        if(!state.numbers.some(n=>n.id===state.sourceNumberId)){state.scopeEpoch+=1;state.sourceNumberId='';}
        state.chats=[];
        if(state.sourceNumberId){const out=await api('/api/wa/chats');state.chats=out.chats || [];state.archiveWarning=out.archiveWarning||'';}
        paint(view);
        window.ChatsUI.startAutoRefresh();
      } catch (error) {
        view.innerHTML = `<div class="ch-empty"><b>⚠ فشل</b>${esc(error.message)}<br><br><button class="ch-add" id="ch-retry">إعادة المحاولة</button></div>`;
        view.querySelector('#ch-retry')?.addEventListener('click', () => window.ChatsUI.render(view));
      }
    },
    // [FAST v8.59.0] تُنادى من واجهة المحادثة لحظة وصول رسالة، فلا تنتظر
    // القائمة المؤقّت الدوري (30 ثانية) حتى يظهر مرسل جديد أو نصه الأخير.
    // بلا وميض: نحدّث النموذج ثم نعيد رسم الصفوف فقط، ونتجاهل النداءات المتلاحقة.
    refresh(quiet) {
      const now = Date.now();
      if (!state.sourceNumberId || state.refreshing) return Promise.resolve();
      if (quiet && now - (state.lastRefresh || 0) < 250) return Promise.resolve();
      state.lastRefresh = now;
      state.refreshing = true;
      return api('/api/wa/chats')
        .then((out) => {
          state.chats = out.chats || [];state.archiveWarning=out.archiveWarning||'';
          if (root) repaintList();
        })
        .catch(() => { })
        .finally(() => { state.refreshing = false; });
    },
    setFilter(value) {
      state.filter = String(value || '').trim();
      const find = el('ch-find');
      if (find && find.value !== state.filter) find.value = state.filter;
      if (root) repaintList();
    },
    openSettings,
    // [FAST v8.59.0] تحديث دوري خفيف أثناء فتح تبويب الشات (كل 12 ثانية)
    // بدل انتظار تحديث الصفحة العام كل 30 ثانية أو إعادة الرسم اليدوية.
    startAutoRefresh() {
      startListLive();
      if (state.autoTimer || typeof setInterval !== 'function') return;
      state.autoTimer = setInterval(() => {
        try {
          if (typeof document !== 'undefined' && document.hidden) return;
          if (!root || !root.isConnected) return;
          window.ChatsUI.refresh(true);
        } catch { }
      }, 12000);
      try { state.autoTimer.unref?.(); } catch { }
    },
    stopAutoRefresh() {
      stopListLive();
      if (state.autoTimer) { clearInterval(state.autoTimer); state.autoTimer = null; }
    },
  };
})();
