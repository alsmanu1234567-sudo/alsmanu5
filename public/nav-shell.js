(() => {
  'use strict';
  const tabs=document.querySelector('.tabs'),brand=document.querySelector('.brandline');
  if(!tabs||!brand)return;
  // The existing buttons and selectTab handlers remain the source of truth.
  const order=['chats','groups','replies','channels','dashboard','rules','status','members','schedule','ai','messages','mymsgs','autoJoin','sessions','settings'];
  const byId=new Map([...tabs.querySelectorAll('.tab')].map(b=>[b.dataset.tab,b]));
  for(const id of order){const button=byId.get(id);if(button)tabs.appendChild(button)}
  requestAnimationFrame(()=>{tabs.scrollLeft=0});
  const menu=document.createElement('button');menu.type='button';menu.className='bot-menu-button';menu.setAttribute('aria-label','فتح قائمة الأقسام');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-controls','bot-drawer');menu.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';brand.prepend(menu);
  const shade=document.createElement('div');shade.className='bot-drawer-shade';shade.setAttribute('aria-hidden','true');
  const drawer=document.createElement('aside');drawer.id='bot-drawer';drawer.className='bot-drawer';drawer.setAttribute('aria-label','قائمة البوت');drawer.setAttribute('aria-hidden','true');
  drawer.innerHTML='<div class="bot-drawer-top"><div class="bot-drawer-topline"><span>حساب واتساب</span><button type="button" class="bot-drawer-close" aria-label="إغلاق القائمة">×</button></div><div class="bot-account-avatar" aria-hidden="true">◉</div><div class="bot-account-name">اختر حساب واتساب</div><div class="bot-account-phone"></div><label><span class="bot-account-hint">الحساب المعروض في القائمة</span><select class="bot-account-choice" aria-label="اختر حساب واتساب للعرض"><option value="">اختر رقمك</option></select></label><small class="bot-account-hint">اختيار الحساب هنا للعرض فقط ولا يغيّر رقم إرسال الشات.</small></div><nav class="bot-drawer-list" aria-label="الأقسام"></nav>';
  const list=drawer.querySelector('.bot-drawer-list'),choice=drawer.querySelector('select'),avatar=drawer.querySelector('.bot-account-avatar'),accountName=drawer.querySelector('.bot-account-name'),accountPhone=drawer.querySelector('.bot-account-phone');
  for(const id of order){const original=byId.get(id);if(!original)continue;const b=document.createElement('button');b.type='button';b.dataset.destination=id;b.innerHTML=original.innerHTML;list.appendChild(b);b.onclick=()=>{original.click();close()}}
  document.body.append(shade,drawer);
  let selected='',numbers=[],generation=0,avatarUrl='';
  function token(){return new URLSearchParams(location.search).get('token')||sessionStorage.getItem('fw_token')||''}
  async function request(path){const r=await fetch(path,{headers:{'x-webapp-token':token()}});if(!r.ok)throw Error('HTTP '+r.status);return r}
  function cleanAvatar(){if(avatarUrl){URL.revokeObjectURL(avatarUrl);avatarUrl=''}avatar.textContent='◉'}
  function syncNav(ensureVisible=false){for(const b of list.querySelectorAll('button')){const original=byId.get(b.dataset.destination);if(original?.classList.contains('act'))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
    if(ensureVisible){const active=tabs.querySelector('.tab.act');if(active){const r=active.getBoundingClientRect(),bar=tabs.getBoundingClientRect();const delta=r.left<bar.left?r.left-bar.left-6:r.right>bar.right?r.right-bar.right+6:0;if(delta)tabs.scrollBy({left:delta,behavior:'smooth'})}}
  }
  new MutationObserver(()=>syncNav(true)).observe(tabs,{subtree:true,attributes:true,attributeFilter:['class','aria-current']});syncNav();
  function open(){if(document.body.classList.contains('bot-drawer-open'))return;document.body.classList.add('bot-drawer-open');drawer.setAttribute('aria-hidden','false');menu.setAttribute('aria-expanded','true');list.scrollTop=0;syncNav();requestAnimationFrame(()=>{if(document.body.classList.contains('bot-drawer-open'))drawer.querySelector('.bot-drawer-close').focus({preventScroll:true})});void loadNumbers()}
  function close(){if(!document.body.classList.contains('bot-drawer-open'))return;document.body.classList.remove('bot-drawer-open');drawer.setAttribute('aria-hidden','true');menu.setAttribute('aria-expanded','false');menu.focus({preventScroll:true})}
  menu.onclick=open;shade.onclick=close;drawer.querySelector('.bot-drawer-close').onclick=close;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('bot-drawer-open')){e.preventDefault();e.stopPropagation();close()}},true);
  drawer.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}if(e.key!=='Tab')return;const a=[...drawer.querySelectorAll('button,select')].filter(x=>!x.disabled);if(!a.length)return;if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a[a.length-1].focus()}else if(!e.shiftKey&&document.activeElement===a[a.length-1]){e.preventDefault();a[0].focus()}});
  async function loadNumbers(){const seq=++generation;try{const out=await (await request('/api/wa/chat/numbers')).json();if(seq!==generation)return;numbers=Array.isArray(out.numbers)?out.numbers:[];const chatId=window.ChatsUI?.getSelectedSource?.()||'';if(chatId&&numbers.some(n=>n.id===chatId))selected=chatId;else if(!numbers.some(n=>n.id===selected))selected=numbers.length===1?numbers[0].id:'';
    choice.replaceChildren(new Option('اختر رقمك',''),...numbers.map(n=>new Option((n.label||n.number)+' · '+(n.connected?'متصل':'غير متصل'),n.id)));choice.value=selected;await paintAccount();
  }catch{if(seq===generation){accountName.textContent='تعذّر تحميل الحساب';accountPhone.textContent='تحقق من اتصال البوت';cleanAvatar()}}}
  async function paintAccount(){const seq=++generation,id=selected,n=numbers.find(n=>n.id===id);cleanAvatar();accountName.textContent=n?'جارٍ تحميل الاسم…':'اختر حساب واتساب';accountPhone.textContent=n?.number||'';if(!n)return;
    try{const data=await (await request('/api/wa/chat/account?sourceNumberId='+encodeURIComponent(id))).json();if(seq!==generation)return;accountName.textContent=data.name||'الاسم غير متاح';accountPhone.textContent=data.number||n.number||'';
      if(!data.connected)return;const jid=String(data.number||'').replace(/[^0-9]/g,'')+'@s.whatsapp.net';const q=new URLSearchParams({jid,sourceNumberId:id});const response=await request('/api/wa/chats/pic?'+q);const blob=await response.blob();if(seq!==generation||!blob.type.startsWith('image/')||blob.size>4*1024*1024)return;avatarUrl=URL.createObjectURL(blob);const img=document.createElement('img');img.alt='';img.src=avatarUrl;img.onerror=()=>{if(seq===generation&&avatar.contains(img))cleanAvatar()};avatar.replaceChildren(img);
    }catch{if(seq===generation&&accountName.textContent==='جارٍ تحميل الاسم…')accountName.textContent='الاسم غير متاح'}
  }
  choice.onchange=()=>{selected=choice.value;void paintAccount()};
  window.addEventListener('chat-source-change',e=>{const id=String(e.detail?.sourceNumberId||'');if(id&&numbers.some(n=>n.id===id)){selected=id;choice.value=id;if(document.body.classList.contains('bot-drawer-open'))void paintAccount()}});
  let gesture=null;document.addEventListener('touchstart',e=>{if(e.touches.length!==1||document.getElementById('hck-bg')||document.body.classList.contains('bot-drawer-open')||e.target.closest?.('.tabs,.sheet.open,input,textarea,select'))return;const t=e.touches[0];if(t.clientX>=innerWidth-24)gesture={x:t.clientX,y:t.clientY};},{passive:true});
  document.addEventListener('touchend',e=>{if(!gesture)return;const t=e.changedTouches[0],dx=t.clientX-gesture.x,dy=t.clientY-gesture.y;gesture=null;if(dx < -75 && Math.abs(dx)>Math.abs(dy)*1.5)open()},{passive:true});
})();
