/* group-chat-web.js — [HACKER-UI v8.60.0] نفس الواجهة تخدم المجموعة والمحادثة الفردية
   إعادة بناء كاملة: دردشة بطابع «هاكر» (أحمر دم + أخضر حمضي + خلفية هكر)،
   بطاقة عضو تملأ الشاشة، وعلامات صح حقيقية مبنية على إيصالات واتساب
   (messages.update + message-receipt.update) لا على قيمة ابتدائية. */
(function () {
  'use strict';
  if (window.ChatUI) return;

  const BG_IMAGE = '/hacker-bg.jpg';
  const CHAT_AVATAR_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.5-4 3-6 7-6s6.5 2 7 6"/></svg>';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tokenOf = () => {
    try { return new URLSearchParams(location.search).get('token') || sessionStorage.getItem('fw_token') || localStorage.getItem('fw_token') || window.TOKEN || ''; }
    catch { return window.TOKEN || ''; }
  };
  const nowTime = () => { try { return new Date().toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

  const withScope = (path,source=state.sourceNumberId) => path+(path.includes('?')?'&':'?')+'sourceNumberId='+encodeURIComponent(source || '');
  async function api(path, body) {
    const scoped=(path.startsWith('/api/wa/chat/') && !path.startsWith('/api/wa/chat/numbers') && !path.startsWith('/api/wa/chat/languages')) || path.startsWith('/api/wa/chats/');
    const epoch=state.scopeEpoch,sourceNumberId=state.sourceNumberId;
    if(scoped && !sourceNumberId)throw Error('اختر رقم الإرسال أولاً');
    if(scoped) { if(body)body={...body,sourceNumberId}; else path=withScope(path,sourceNumberId); }
    const headers={ 'x-webapp-token': tokenOf() };
    const init=body?{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(body)}:{headers};
    const checkScope=()=>{if(scoped && (epoch!==state.scopeEpoch || sourceNumberId!==state.sourceNumberId)) {const e=Error('تغيّر الرقم أو المحادثة');e.code='CHAT_SCOPE_CHANGED';throw e;}};
    try {
      const response=await fetch(path,init),json=await response.json().catch(()=>({}));
      checkScope();
      if(!response.ok || json.error)throw Error(json.error || ('HTTP '+response.status));
      return json;
    } catch(error) {checkScope();throw error;}
  }

  // Source: https://memesoundeffects.com/whatsapp-sending-message-sound-effect/
  // Playback is best-effort and must never affect whether a message is sent.
  const sendSoundURL=new URL('whatsapp-send.mp3',document.currentScript?.src||location.href).href;
  let sendSoundEnabled=(()=>{try{return localStorage.getItem('hck_send_sound')!=='0'}catch{return true}})(),sendSoundContext=null,sendSoundBuffer=null;
  function prepareSendSound(){if(!sendSoundEnabled)return;try{const Context=window.AudioContext||window.webkitAudioContext;if(!Context)return;if(!sendSoundContext)sendSoundContext=new Context();if(sendSoundContext.state==='suspended')sendSoundContext.resume().catch(()=>{});if(!sendSoundBuffer)sendSoundBuffer=fetch(sendSoundURL,{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error('sound unavailable');return r.arrayBuffer()}).then(b=>sendSoundContext.decodeAudioData(b)).catch(()=>{sendSoundBuffer=null;return null})}catch{}}
  function playSendSound(){if(!sendSoundEnabled||!sendSoundContext||!sendSoundBuffer)return;sendSoundBuffer.then(buffer=>{try{if(!buffer||!sendSoundEnabled||sendSoundContext.state!=='running')return;const node=sendSoundContext.createBufferSource();node.buffer=buffer;node.connect(sendSoundContext.destination);node.start()}catch{}}).catch(()=>{})}
  function paintSendSoundButton(){const b=el('hck-send-sound');if(!b)return;b.textContent=sendSoundEnabled?'🔊':'🔇';b.title=sendSoundEnabled?'إيقاف صوت الإرسال':'تشغيل صوت الإرسال';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(sendSoundEnabled))}

  const state = {
    jid: '', name: '', phoneNumber: '', sourceNumberId: '', scopeEpoch: 0, kind: 'group', messages: [], receipts: {}, filter: '', reply: null,
    archiveHasMore: false, archiveLoadingOlder: false, searchContext:false, presence:null, presenceTimer:null, lastPresenceSubscribe:0,
    sending: false, loading: false, es: null, streamTimer: null, streamGeneration: 0,
    reconnectDelay: 1200, cursor: 0, lastEventAt: 0, lpBusy: false, watchdog: null,
    lastCatch: 0, memberRequest: 0, pending: new Map(), rec: null,
    // [CHAT-INTERACT v8.59.0] تفاعلات + بروفايل المجموعة + الصور
    reactionTarget: null, quickNode: null, groupProfile: null, avatarKey: '', seen: new Set(),
    // [EMPTY-BUBBLE v8.94.1] إخفاء أحداث واتساب غير المرئية افتراضياً
    showSilent: false, savedReplies: null, savedRepliesLoading: false, savedRepliesRequest: 0, mentionMembers:null, mentionLoading:false, mentionSelected:[],
  };

  /* ────────────────────────── الثيم ────────────────────────── */
  const CSS = `
  :root{--ink:#05070a;--blood:#ff2038;--blood-2:#8d0d1f;--acid:#8bff3d;--bone:#f4ece8;--smoke:#a98f95}
  #hck-bg{position:fixed;inset:0;z-index:9990;display:flex;flex-direction:column;background:#04060a;color:var(--bone);direction:rtl;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,Arial,sans-serif;overflow:hidden}
  #hck-bg::before{content:"";position:absolute;inset:0;background-image:url(${BG_IMAGE});background-size:cover;background-position:center;
    opacity:.42;filter:saturate(1.25) contrast(1.15);z-index:0}
  #hck-bg::after{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;
    background:linear-gradient(180deg,rgba(4,4,8,.86),rgba(10,3,8,.94) 55%,rgba(3,3,6,.97)),
      repeating-linear-gradient(180deg,rgba(255,32,56,.045) 0 1px,transparent 1px 3px)}
  .hck-layer{position:relative;z-index:2;display:flex;flex-direction:column;flex:1;min-height:0}

  /* الرأس */
  .hck-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #ff20382e;
    background:linear-gradient(180deg,rgba(24,4,10,.92),rgba(8,4,8,.86));backdrop-filter:blur(6px);flex:none}
  .hck-av{width:44px;height:44px;flex:none;border-radius:12px;display:grid;place-items:center;font-size:21px;
    background:radial-gradient(circle at 30% 20%,#ff2038,#3a0510 70%);border:1px solid #ff203866;
    box-shadow:0 0 18px #ff203855,inset 0 0 12px #00000088}
  .hck-title{flex:1;min-width:0}
  .hck-title b{display:block;font-size:15.5px;font-weight:900;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
    text-shadow:0 0 12px #ff203899,0 0 26px #ff203844}
  .hck-title small{display:block;margin-top:3px;font-family:inherit;font-size:11px;color:var(--mut,#c8b6b2);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:ltr;text-align:right}
  .hck-pill{display:inline-flex;align-items:center;gap:6px;padding:6px 9px;border-radius:8px;font-size:10px;font-weight:900;
    border:1px solid #ff20384d;background:#1a0308;color:#ff9aa6;white-space:nowrap}
  .hck-pill i{width:6px;height:6px;border-radius:50%;background:var(--blood);box-shadow:0 0 8px var(--blood);animation:hck-pulse 1.5s infinite}
  .hck-pill.live{color:#a9ff7a;border-color:#8bff3d4d;background:#0a1805}.hck-pill.live i{background:var(--acid);box-shadow:0 0 8px var(--acid)}
  .hck-pill.bad{color:#ffb3b3;border-color:#ff20388c;background:#25040a}
  @keyframes hck-pulse{0%,100%{opacity:1}50%{opacity:.25}}
  .hck-av img{width:100%;height:100%;object-fit:cover;border-radius:11px}.hck-av svg{width:24px;height:24px}
  .hck-title{cursor:pointer}
  .hck-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:10px;cursor:pointer;font-size:16px;
    border:1px solid #ff203833;background:#14040988;color:#ffd9de}
  .hck-ico:hover{background:#2a0710;border-color:#ff203880}

  /* أدوات */
  .hck-tools{display:flex;gap:8px;padding:9px 12px;flex:none;background:#0a0509cc;border-bottom:1px solid #ff20381f}
  .hck-find{flex:1;min-width:0;padding:9px 11px;border-radius:9px;font:inherit;font-size:12px;outline:none;
    border:1px solid #ff203830;background:#08050a;color:#f4ece8;font-family:ui-monospace,monospace}
  .hck-find:focus{border-color:#ff2038aa;box-shadow:0 0 0 3px #ff20381f}

  /* الجسم */
  .hck-body{flex:1;min-height:0;overflow-y:auto;padding:14px 12px 20px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
  .hck-body::-webkit-scrollbar{width:7px}.hck-body::-webkit-scrollbar-thumb{background:#ff20386b;border-radius:9px}
  .hck-empty{text-align:center;color:#b58f96;padding:60px 16px;font-size:13px;line-height:2}
  .hck-empty b{display:block;font-size:17px;color:#ffd6dc;margin-bottom:6px;text-shadow:0 0 18px #ff203888}

  /* فقاعة الرسالة */
  .hck-msg{position:relative;max-width:min(86%,660px);align-self:flex-start;padding:10px 12px 8px;cursor:pointer;
    border:1px solid #ff203836;border-right:3px solid var(--blood);border-radius:4px 14px 14px 14px;
    background:linear-gradient(165deg,rgba(38,6,14,.9),rgba(9,5,9,.93));
    box-shadow:0 8px 22px #00000066,inset 0 1px 0 #ff20381f;user-select:none;touch-action:pan-y;transition:transform .12s,border-color .12s}
  .hck-short-preview{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:20px;background:#000e}.hck-short-preview>div{width:min(560px,100%);background:#14231d;border:1px solid #526f5c;border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:12px}.hck-short-preview video{width:100%;max-height:55dvh;object-fit:contain;background:#000}.hck-short-preview-actions{display:flex;gap:8px;justify-content:center}.hck-video-badge{position:absolute;inset:auto 4px 4px auto;background:#000b;border-radius:6px;padding:2px 5px;color:#fff;font-size:11px;pointer-events:none}
  .hck-adult-source{display:flex;align-items:center;gap:8px;font-size:13px}.hck-adult-source select{flex:1;min-width:0;color:inherit;background:#1e3026;border:1px solid #526f5c;border-radius:10px;padding:8px;font:inherit}.hck-adult-gate{display:flex;flex-direction:column;gap:10px;line-height:1.7;font-size:13px}.hck-adult-gate[hidden],.hck-adult-body[hidden]{display:none}.hck-adult-gate p{margin:8px 0;color:#d7ddd8}.hck-adult-body{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}
  .hck-img-overlay{position:fixed;inset:0;z-index:10020;background:#000b;display:flex;align-items:flex-end;justify-content:center;animation:imgfade .2s ease}
  .hck-img-overlay[hidden]{display:none}.hck-img-panel{box-sizing:border-box;width:min(700px,100%);height:min(78dvh,700px);background:#111b19;color:#edf7ef;border:1px solid #4f6a58;border-radius:24px 24px 0 0;display:flex;flex-direction:column;padding:16px;gap:12px;box-shadow:0 -16px 60px #0009;animation:imgup .25s ease}
  .hck-img-head,.hck-img-form{display:flex;align-items:center;gap:8px}.hck-img-head b{flex:1;font-size:18px}.hck-img-panel button,.hck-img-panel input{font:inherit;border:1px solid #526f5c;border-radius:12px;padding:10px;color:inherit;background:#1e3026}.hck-img-panel button{cursor:pointer}.hck-img-form input{flex:1;min-width:0}.hck-img-results{min-height:0;overflow-x:hidden;overflow-y:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:max-content;gap:6px;align-content:start;flex:1 1 0;overscroll-behavior:contain}.hck-img-cell{position:relative;min-width:0;width:100%}.hck-img-cell::before{content:'';display:block;padding-top:100%}.hck-img-panel .hck-img-results .hck-img-cell button{position:absolute;inset:0;display:block;box-sizing:border-box;width:100%;height:100%;min-width:0;min-height:0;padding:0;overflow:hidden;border-radius:9px;background:#283a2e}.hck-img-results .hck-img-cell img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}.hck-img-source{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#b3ccb9;font-size:12px}.hck-img-source button{white-space:nowrap;padding:7px 10px}.hck-img-status{font-size:13px;min-height:18px;color:#b3ccb9}@keyframes imgup{from{transform:translateY(40px);opacity:.3}to{transform:translateY(0);opacity:1}}@keyframes imgfade{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:reduce){.hck-img-panel,.hck-img-overlay{animation:none}}
  .hck-mention{color:var(--acc,#89e6b1);font-weight:800;unicode-bidi:isolate}
  .hck-mention-list{max-height:180px;overflow:auto;margin-bottom:8px;padding:7px;border:1px solid var(--line,#466459);border-radius:14px;background:var(--card,#172e27);color:var(--txt,#fff)}
  .hck-mention-list[hidden]{display:none}.hck-mention-list small{display:block;padding:5px;color:var(--mut,#bcd5c8)}
  .hck-mention-list button{display:flex;width:100%;border:0;border-radius:9px;background:transparent;color:inherit;padding:10px;text-align:right;font:inherit;cursor:pointer}.hck-mention-list button{align-items:center;justify-content:space-between;gap:10px}.hck-mention-list button small{font-size:11px;direction:ltr;white-space:nowrap}.hck-mention-list button:hover,.hck-mention-list button:focus-visible{background:var(--card2,#284539)}
  .hck-pf img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}
  .hck-pf.has-avatar{padding:0;overflow:hidden}
  .hck-msg.swiping{transition:none;will-change:transform}
  .hck-msg:hover{border-color:#ff2038aa}
  .hck-msg.me{align-self:flex-end;border-right-color:#8bff3d55;border-right-width:1px;border-left:3px solid var(--acid);
    border-radius:14px 4px 14px 14px;background:linear-gradient(165deg,rgba(6,22,8,.92),rgba(6,5,8,.94))}
  .hck-msg.pressing{transform:scale(.975);border-color:var(--acid);box-shadow:0 0 0 2px #8bff3d55}
  .hck-msg.pending{opacity:.6}
  #hck-showhidden.on{border-color:#8bff3d;color:#8bff3d}
  .hck-msg.failed{border-color:#ff2038cc;background:#3a0510cc}
  .hck-who{display:inline-flex;align-items:center;gap:5px;margin-bottom:4px;font-family:ui-monospace,monospace;font-size:10.5px;
    font-weight:900;color:#ff8b99;letter-spacing:.3px}
  .hck-msg.me .hck-who{color:#a9ff7a}
  .hck-who:hover{color:#fff;text-shadow:0 0 10px var(--blood)}
  .hck-rich{min-width:0;max-width:100%;margin-top:8px;padding:9px;border:1px solid #ffffff20;border-radius:12px;background:#ffffff08;overflow:hidden;word-break:break-word}
  .hck-rich-label{font-size:10px;opacity:.65;margin-bottom:5px}.hck-rich-title{font-weight:700;font-size:13px;white-space:pre-wrap}.hck-rich-text{font-size:13px;line-height:1.55;white-space:pre-wrap;margin-top:4px}.hck-rich-footer,.hck-rich-note{font-size:10px;opacity:.65;margin-top:7px}.hck-rich-item{margin-top:5px;padding:6px 8px;border:1px solid #ffffff20;border-radius:8px;font-size:12px}.hck-rich-button{margin-top:6px;padding:8px;text-align:center;border:1px solid #8bff3d45;border-radius:8px;color:var(--acc,#a9ff7a);font-size:12px}.hck-rich-button small{display:block;opacity:.65;font-size:9px}.hck-rich-options{display:flex;flex-direction:column;text-align:start;color:inherit;opacity:.8}.hck-rich-cards{display:flex;gap:7px;overflow-x:auto;overscroll-behavior-inline:contain;max-width:100%;margin-top:7px;scroll-snap-type:x proximity}.hck-rich-card{flex:0 0 min(190px,82%);min-width:0;scroll-snap-align:start;border:1px solid #ffffff20;border-radius:9px;padding:8px}.hck-rich-image{border-radius:7px;background:#ffffff0c;padding:15px 6px;font-size:10px;opacity:.7;text-align:center}
  .hck-txt{font-size:14px;line-height:1.62;color:#f6efec;word-break:break-word;white-space:pre-wrap}
  .hck-rep{margin-bottom:6px;padding:5px 8px;border-right:2px solid var(--acid);border-radius:4px;background:#00000055;
    color:#b9c9bb;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hck-kind{display:inline-flex;align-items:center;gap:5px;margin-bottom:5px;padding:3px 7px;border-radius:4px;
    border:1px solid #ff203855;background:#2a030c;color:#ffb3bd;font-family:ui-monospace,monospace;font-size:10px;font-weight:900}
  .hck-meta{display:flex;align-items:center;gap:7px;margin-top:6px;font-family:ui-monospace,monospace;font-size:9.5px;
    color:#9d7f86;direction:ltr}
  .hck-meta .hck-ticks{margin-left:auto;display:inline-flex;align-items:center;gap:3px;font-size:11px;letter-spacing:-1.5px;color:#9d7f86}
  .hck-ticks.delivered{color:#efe4e2}
  .hck-ticks.read{color:#5ec8ff;text-shadow:0 0 8px #5ec8ff77}
  .hck-ticks.played{color:#8bff3d;text-shadow:0 0 8px #8bff3d66}
  .hck-count{font-family:ui-monospace,monospace;font-size:9px;letter-spacing:0;color:#8f7a80;margin-left:4px}
  #hck-bg button.hck-count{border:0;background:transparent;padding:3px;color:var(--acc,#9dd6c1);text-decoration:underline;cursor:pointer;font:inherit;font-size:10px}
  .hck-edit-button svg{width:16px;height:16px;display:block}
  .hck-edit-overlay{position:fixed;inset:0;z-index:10045;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:16px;background:#071322aa;direction:rtl}
  .hck-edit-dialog{box-sizing:border-box;width:min(460px,100%);max-height:calc(100dvh - 32px);overflow:auto;padding:20px;border:1px solid var(--line,#78675a);border-radius:22px;background:var(--card,#251e21);color:var(--txt,#fff);box-shadow:0 22px 70px #0005}
  .hck-edit-head{display:flex;align-items:flex-start;gap:12px}.hck-edit-head>div{flex:1;min-width:0}.hck-edit-head h2{margin:0;font-size:18px;line-height:1.4;font-weight:700}.hck-edit-head p{margin:4px 0 14px;color:var(--mut,#bbb);font-size:12px;line-height:1.5}
  .hck-edit-dialog button{font:inherit;cursor:pointer}.hck-edit-close{flex:none;width:38px;height:38px;border:1px solid var(--line,#555);border-radius:12px;background:var(--card2,#333);color:var(--txt,#fff);font-size:22px!important}
  .hck-edit-label{display:block;margin-bottom:6px;font-size:12px;font-weight:700}.hck-edit-dialog textarea{box-sizing:border-box;display:block;width:100%;min-height:130px;max-height:35dvh;resize:vertical;padding:12px;border:1px solid var(--line,#555);border-radius:14px;background:var(--card2,#333);color:var(--txt,#fff);font:inherit;font-size:16px;line-height:1.6;outline:none}
  .hck-edit-dialog textarea:focus{border-color:var(--acc,#91b9ff);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc,#91b9ff) 18%,transparent)}
  .hck-edit-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:6px 2px 12px;color:var(--mut,#bbb);font-size:11px}.hck-edit-status{min-height:18px;margin:0 0 10px;font-size:12px;line-height:1.5;color:var(--del,#ffa5aa)}.hck-edit-status:empty{display:none}
  .hck-edit-actions{display:flex;gap:8px}.hck-edit-actions button{flex:1;min-height:44px;padding:8px 14px;border:1px solid var(--line,#555);border-radius:12px;background:var(--card2,#333);color:var(--txt,#fff);font-weight:700}.hck-edit-actions [data-edit-save]{background:var(--acc,#8cb5ff);color:var(--accD,#122);border-color:var(--acc,#8cb5ff)}.hck-edit-dialog button:disabled{opacity:.55;cursor:wait}
  @media(max-width:480px){.hck-edit-overlay{align-items:flex-end;padding:0}.hck-edit-dialog{width:100%;max-height:90dvh;padding:20px 18px calc(18px + env(safe-area-inset-bottom));border-radius:22px 22px 0 0}}
  .hck-readers{position:fixed;inset:0;z-index:10040;display:grid;place-items:center;padding:16px;background:#000a;direction:rtl}
  .hck-readers section{box-sizing:border-box;width:min(420px,100%);max-height:75dvh;overflow:auto;padding:18px;border:1px solid var(--line,#555);border-radius:18px;background:var(--card,#222);color:var(--txt,#fff)}
  .hck-readers header{display:flex;align-items:center;justify-content:space-between;gap:10px}.hck-readers button{padding:7px 12px;border:1px solid var(--line,#555);border-radius:10px;background:var(--card2,#333);color:inherit;cursor:pointer}.hck-readers li{padding:9px 0;border-bottom:1px solid var(--line,#555)}.hck-readers small{display:block;color:var(--mut,#aaa);line-height:1.5}


  /* وسائط */
  .hck-media{display:block;max-width:min(330px,72vw);max-height:330px;margin-top:7px;border-radius:10px;
    border:1px solid #ff203833;object-fit:cover;background:#000;cursor:zoom-in}
  .hck-media.sticker{width:min(160px,42vw);height:auto;max-height:160px;object-fit:contain;border:0;background:transparent}
  .hck-media.audio{width:min(290px,68vw);height:38px;cursor:default}
  .hck-file{display:flex;align-items:center;gap:9px;min-width:min(250px,62vw);margin-top:7px;padding:10px;border-radius:10px;
    background:#00000066;border:1px solid #ff203830}
  .hck-file .fi{flex:1;min-width:0}.hck-file b{display:block;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hck-file span{display:block;margin-top:2px;color:#a1838a;font-size:10px;direction:ltr}
  .hck-dl{border:1px solid #8bff3d55;background:#0d2007;color:#a9ff7a;border-radius:6px;padding:6px 8px;font:inherit;
    font-size:10px;font-weight:900;cursor:pointer;white-space:nowrap}
  .hck-dl:disabled{opacity:.5;cursor:wait}

  /* الإدخال */
  .hck-sticker-launch{display:flex;justify-content:flex-end;margin-top:3px}.hck-sticker-launch button{border:1px solid var(--line,#78675a);border-radius:11px;background:var(--card2,#443b38);color:var(--txt,#fff);padding:5px 10px;font:600 11px system-ui;cursor:pointer}.hck-sticker-shelf,.hck-sticker-popup{position:fixed;inset:0;z-index:10040;background:#0009;display:flex;align-items:flex-end;justify-content:center;direction:rtl}.hck-sticker-shelf>section{box-sizing:border-box;width:min(620px,100%);height:min(43dvh,360px);background:var(--card,#172a22);color:var(--txt,#fff);border:1px solid var(--line,#52705d);border-radius:20px 20px 0 0;padding:10px 12px calc(10px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:6px;box-shadow:0 -12px 40px #0008}.hck-sticker-shelf-head{display:flex;align-items:center;gap:8px}.hck-sticker-shelf-head b{flex:1}.hck-sticker-shelf button,.hck-sticker-popup button{font:inherit;color:inherit;cursor:pointer}.hck-sticker-shelf-head button,.hck-sticker-popup-actions button{border:1px solid var(--line,#52705d);border-radius:10px;background:var(--card2,#294338);padding:7px 10px}.hck-sticker-shelf small{font-size:10px;color:var(--mut,#b3ccb9)}.hck-sticker-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:min-content;gap:7px;overflow:auto;overscroll-behavior:contain;flex:1;min-height:0}.hck-sticker-card{position:relative;min-width:0;aspect-ratio:1;border-radius:12px;background:#ffffff08;border:1px solid #ffffff13}.hck-sticker-use{border:0;background:transparent;width:100%;height:100%;padding:8px}.hck-sticker-use img{width:100%;height:100%;object-fit:contain}.hck-sticker-badge{position:absolute;left:4px;bottom:4px;background:#18382c;color:#b5ffdc;border-radius:8px;padding:2px 5px}.hck-sticker-remove{position:absolute;right:3px;top:3px;border:1px solid #ffffff30;border-radius:50%;width:25px;height:25px;background:#321b21;color:white;line-height:1}.hck-sticker-popup{z-index:10060;align-items:center;padding:12px}.hck-sticker-popup>section{box-sizing:border-box;width:min(380px,100%);max-height:90dvh;overflow:auto;padding:15px;border:1px solid var(--line,#52705d);border-radius:20px;background:var(--card,#172a22);color:var(--txt,#fff);box-shadow:0 12px 40px #0009}.hck-sticker-popup-preview{display:grid;place-items:center;height:130px;margin:8px 0;background:#0002;border-radius:12px}.hck-sticker-popup-preview img{max-width:120px;max-height:120px;object-fit:contain}.hck-sticker-popup p{font-size:12px;color:var(--mut,#b3ccb9)}.hck-sticker-popup label{display:block;margin-top:12px;font-size:12px}.hck-sticker-popup input{display:block;max-width:100%;margin-top:5px}.hck-sticker-popup-actions{display:flex;flex-wrap:wrap;gap:6px}.hck-sticker-popup-actions button:first-child{background:var(--acc,#a9ff7a);color:var(--accD,#102018);font-weight:700}.hck-sticker-popup button:disabled{opacity:.5}
  .hck-sticker-editor{position:fixed;inset:0;z-index:10050;display:grid;place-items:center;padding:12px;background:#09060ada;direction:rtl}.hck-sticker-editor>section{box-sizing:border-box;width:min(460px,100%);max-height:calc(100dvh - 24px);overflow:auto;padding:16px;border:1px solid var(--line,#78675a);border-radius:20px;background:var(--card,#251e21);color:var(--txt,#fff);box-shadow:0 18px 60px #0009}.sticker-head{display:flex;align-items:start;justify-content:space-between;gap:8px}.sticker-head b,.sticker-head small{display:block}.sticker-head small,.sticker-help,.sticker-audio-choice small{color:var(--mut,#bbb);font-size:11px}.sticker-head button,.sticker-actions button{border:1px solid var(--line,#78675a);border-radius:12px;background:var(--card2,#443b38);color:var(--txt,#fff);padding:10px 14px;font:inherit;cursor:pointer}.sticker-preview{display:grid;place-items:center;height:175px;margin:10px 0;border-radius:14px;background:#0005;overflow:hidden}.sticker-preview img,.sticker-preview video{max-width:100%;max-height:175px}.sticker-fields{display:grid;grid-template-columns:1fr 1fr;gap:8px}.hck-sticker-editor label{display:block;font-size:12px;font-weight:700;margin:8px 0}.hck-sticker-editor label[hidden],.hck-sticker-editor audio[hidden]{display:none}.hck-sticker-editor input[type=number],.hck-sticker-editor input[type=file]{box-sizing:border-box;width:100%;margin-top:4px;padding:9px;border:1px solid var(--line,#78675a);border-radius:10px;background:var(--card2,#443b38);color:var(--txt,#fff);font:inherit}.hck-sticker-editor audio{width:100%;height:38px}.sticker-error{color:var(--del,#ffacb1);font-size:12px;min-height:18px}.sticker-actions{display:flex;gap:8px}.sticker-actions button{flex:1}.sticker-actions [data-sticker-send]{background:var(--acc,#efd090);border-color:var(--acc,#efd090);color:var(--accD,#20140b);font-weight:800}.sticker-actions button:disabled{opacity:.55;cursor:wait}
  .hck-foot{position:relative;flex:none;padding:9px 11px 12px;border-top:1px solid #ff20382e;background:linear-gradient(180deg,rgba(12,4,9,.95),rgba(4,4,7,.98));
    backdrop-filter:blur(6px)}
  .hck-ai-overlay{position:absolute;inset:0;z-index:10050;background:#000b;display:flex;align-items:flex-end;justify-content:center}
  .hck-ai-panel{width:min(100%,600px);max-height:90%;display:flex;flex-direction:column;gap:10px;padding:16px;background:#15171c;color:#eee;border:1px solid #6749bd;border-radius:18px 18px 0 0;box-sizing:border-box;box-shadow:0 0 40px #000b}
  .hck-ai-panel header{display:flex;align-items:center;justify-content:space-between;font-size:16px;font-weight:700}.hck-ai-panel button{border:0;border-radius:9px;padding:9px 12px;background:#6048ac;color:white;font:inherit;cursor:pointer}.hck-ai-panel button:disabled{opacity:.5;cursor:wait}
  .hck-ai-panel textarea{width:100%;box-sizing:border-box;border:1px solid #54525f;border-radius:9px;background:#0c0e13;color:#fff;font:inherit;padding:9px;resize:vertical;min-height:54px}.hck-ai-context,.hck-ai-note{font-size:12px;color:#c5bfd6}.hck-ai-log{overflow:auto;min-height:50px;max-height:26vh;display:flex;flex-direction:column;gap:6px}.hck-ai-log p{margin:0;padding:8px;border-radius:9px;white-space:pre-wrap;background:#292936;overflow-wrap:anywhere}.hck-ai-actions{display:flex;gap:7px;flex-wrap:wrap}.hck-ai-actions button{flex:1}.hck-ai-status{font-size:12px;color:#ffb4b4;min-height:16px}
  .hck-reply{display:none;align-items:center;gap:8px;margin-bottom:8px;padding:7px 9px;border-radius:8px;
    border-right:2px solid var(--acid);background:#0b1a08;color:#c9d8c9;font-size:11px}
  .hck-reply.on{display:flex}.hck-reply span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .hck-reply button{width:26px;height:26px;border:0;border-radius:6px;background:#ffffff12;color:#eee;cursor:pointer}
  .hck-row{display:flex;align-items:flex-end;gap:7px}
  .hck-attach{box-sizing:border-box;position:absolute;bottom:100%;right:10px;width:min(310px,calc(100vw - 24px));padding:8px;display:grid;gap:4px;background:var(--card,#251e21);border:1px solid var(--line,#78675a);border-radius:17px;box-shadow:0 12px 36px #0009;z-index:20}.hck-attach[hidden]{display:none}.hck-attach button{display:flex;align-items:center;gap:10px;width:100%;padding:10px;border:0;border-radius:11px;color:var(--txt,#fff);background:transparent;text-align:right;font:inherit;cursor:pointer}.hck-attach button:hover,.hck-attach button:focus-visible{background:var(--card2,#443b38)}.hck-attach button span{width:31px;height:31px;display:grid;place-items:center;border-radius:10px;background:var(--card2,#443b38);color:var(--acc,#efd090);font-weight:800}.hck-attach button b{font-size:13px}.hck-attach button small{display:block;color:var(--mut,#bbb);font-size:10px}.hck-sticker-sound{display:block;margin:7px 0 0;border:1px solid var(--line,#78675a);border-radius:10px;background:var(--card2,#443b38);color:var(--txt,#fff);padding:7px 10px;font:inherit;cursor:pointer}

  .hck-in{flex:1;min-width:0;min-height:44px;max-height:120px;resize:none;padding:11px 12px;border-radius:10px;font:inherit;
    font-size:14px;line-height:1.45;outline:none;border:1px solid #ff20383d;background:#070509;color:#f6efec}
  .hck-in:focus{border-color:#ff2038b3;box-shadow:0 0 0 3px #ff20381f}
  .hck-send{height:44px;padding:0 18px;border:0;border-radius:10px;cursor:pointer;font:inherit;font-size:13px;font-weight:900;
    color:#0a0507;background:linear-gradient(135deg,#ff2038,#ff5a3c);box-shadow:0 8px 22px #ff203855}
  .hck-send:disabled{opacity:.5;cursor:wait}
  /* WhatsApp-like arrangement, but retains the selected application theme. */
  #hck-bg .hck-row{display:flex;direction:rtl;align-items:flex-end;gap:8px;min-width:0}
  #hck-bg .hck-compose-box{display:flex;direction:rtl;align-items:flex-end;flex:1;min-width:0;min-height:48px;padding:2px 3px;box-sizing:border-box;border:1px solid var(--line,#526f5c);border-radius:26px;background:var(--card2,#202c2d)}
  #hck-bg .hck-compose-box:focus-within{border-color:var(--acc,#25d366)}
  #hck-bg .hck-row .hck-compose-tool{box-sizing:border-box;display:grid;place-items:center;flex:none;width:42px;height:42px;padding:9px;border:0;border-radius:50%;background:transparent;color:var(--mut,#9da8aa);cursor:pointer}
  #hck-bg .hck-row .hck-compose-tool:focus-visible,#hck-bg .hck-row .hck-compose-action:focus-visible{outline:2px solid var(--acc,#25d366);outline-offset:2px}
  #hck-bg .hck-row .hck-compose-tool svg,#hck-bg .hck-row .hck-compose-action svg{width:100%;height:100%;display:block}
  #hck-bg .hck-row .hck-in{box-sizing:border-box;flex:1;min-width:0;min-height:42px;max-height:120px;padding:10px 4px;resize:none;border:0;border-radius:0;background:transparent;box-shadow:none;color:var(--txt,#fff);font:inherit;font-size:14px;line-height:1.45}
  #hck-bg .hck-row .hck-in:focus{border:0;outline:0;box-shadow:none;background:transparent}
  #hck-bg .hck-action-slot{display:flex;flex:none;align-items:flex-end}
  #hck-bg .hck-row .hck-compose-action{box-sizing:border-box;display:grid;place-items:center;flex:none;width:48px;min-width:48px;height:48px;min-height:48px;padding:12px;border:0;border-radius:50%;background:var(--acc,#25d366);color:var(--accD,#102018);box-shadow:none;cursor:pointer}
  #hck-bg #hck-send svg{transform:scaleX(-1)}
  #hck-bg .hck-row .hck-compose-action:disabled{opacity:.5;cursor:wait}
  #hck-bg .hck-row [hidden]{display:none!important}
  #hck-bg .hck-attach{left:10px;right:auto}
  @media(max-width:360px){#hck-bg .hck-row{gap:6px}#hck-bg .hck-row .hck-compose-tool{width:38px;height:42px;padding:8px}#hck-bg .hck-row .hck-compose-action{width:46px;min-width:46px;height:46px;min-height:46px;padding:11px}}
  #hck-sub.is-online::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;margin-inline-end:6px;background:var(--ok,#8bff3d);vertical-align:middle}
  #hck-sub.typing{color:#8bff3d;font-weight:800;animation:hck-typing 1.4s ease-in-out infinite}
  @keyframes hck-typing{0%,100%{opacity:.65}50%{opacity:1}}
  .hck-note{margin-top:7px;text-align:center;font-family:ui-monospace,monospace;font-size:10px;color:#8b7077;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hck-note.ok{color:#a9ff7a}.hck-note.err{color:#ff9aa6}.hck-note.warn{color:#ffd166}

  .hck-vdraft{margin:0 0 10px;padding:14px;border:1px solid var(--line,#744);border-radius:20px;background:var(--card,#1a1018);color:var(--txt,#fff);box-shadow:0 16px 44px #0004;animation:voiceStudioIn .38s cubic-bezier(.2,.8,.2,1) both;max-height:min(60vh,480px);overflow:auto;overscroll-behavior:contain}
  @keyframes voiceStudioIn{from{opacity:0;transform:translateY(16px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
  .hck-vdraft-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.hck-vdraft-head b,.hck-vdraft-head small{display:block}.hck-vdraft-head b{font-size:15px;line-height:1.35}.hck-vdraft-head small{color:var(--acc,#ff8294);font:700 9px ui-monospace,monospace;letter-spacing:1.3px;margin-bottom:4px}
  .hck-vdraft-head button{width:34px;height:34px;border:1px solid var(--line,#744);border-radius:11px;background:var(--card2,#271b25);color:var(--txt,#fff);font-size:17px;cursor:pointer}
  .hck-vdraft-choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.hck-vdraft-choices button{min-width:0;text-align:right;padding:9px;border:1px solid var(--line,#744);border-radius:13px;background:var(--card2,#271b25);color:var(--txt,#fff);font:inherit;cursor:pointer;transition:transform .18s,border-color .18s,box-shadow .18s}.hck-vdraft-choices button:active{transform:scale(.96)}.hck-vdraft-choices button.selected{border-color:var(--acc,#ff8294);box-shadow:inset 0 0 0 1px var(--acc,#ff8294),0 4px 15px #0002}.hck-vdraft-choices button:disabled{opacity:.65;cursor:wait}.hck-vdraft-choices span,.hck-vdraft-choices b,.hck-vdraft-choices small{display:block}.hck-vdraft-choices span{width:22px;height:22px;color:var(--acc,#ff8294)}.hck-vdraft-choices svg{width:100%;height:100%}.hck-vdraft-choices b{font-size:11px;margin-top:4px}.hck-vdraft-choices small{font-size:9px;color:var(--mut,#aaa);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hck-vdraft-live{padding:12px;border:1px solid var(--line,#744);border-radius:15px;background:var(--card2,#271b25);animation:voiceStudioIn .24s ease-out both}.hck-vdraft-live-top{display:flex;align-items:center;gap:7px}.hck-vdraft-live-top i{width:8px;height:8px;border-radius:50%;background:var(--acc,#ff8294);box-shadow:0 0 0 4px color-mix(in srgb,var(--acc,#ff8294) 15%,transparent);animation:voiceStudioPulse 1.5s ease-in-out infinite}.hck-vdraft-live-top b{font-size:11px;flex:1}.hck-vdraft-clock{direction:ltr;font:700 15px ui-monospace,monospace;letter-spacing:1px;font-variant-numeric:tabular-nums;color:var(--txt,#fff)}
  @keyframes voiceStudioPulse{50%{opacity:.45;box-shadow:0 0 0 7px transparent}}.hck-vdraft-wave{display:flex;direction:ltr;align-items:center;justify-content:center;gap:3px;height:54px;overflow:hidden;margin:5px 0}.hck-vdraft-wave i{width:3px;height:42px;flex:1;max-width:5px;border-radius:5px;background:var(--acc,#ff8294);opacity:.82;transform:scaleY(.08);transition:transform .08s linear;will-change:transform}.hck-vdraft-live-foot{display:flex;justify-content:space-between;gap:8px;font-size:10px;color:var(--mut,#aaa)}.hck-vdraft[data-phase="paused"] .hck-vdraft-wave i{opacity:.45}.hck-vdraft[data-phase="paused"] .hck-vdraft-live-top i{animation:none;opacity:.5}
  .hck-vdraft-status{font-size:11px;color:var(--mut,#bbb);margin:10px 1px 7px;min-height:16px}.hck-vdraft audio{width:100%;height:34px;margin:0 0 8px}.hck-vdraft [hidden]{display:none!important}.hck-vdraft-actions{display:flex;gap:7px}.hck-vdraft-actions button{flex:1;min-width:0;min-height:42px;border:1px solid var(--line,#744);border-radius:12px;background:var(--card2,#271b25);color:var(--txt,#fff);font:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:transform .16s,opacity .16s}.hck-vdraft-actions button:active{transform:scale(.96)}.hck-vdraft-actions [data-voice-send]{background:var(--acc,#ff8294);border-color:var(--acc,#ff8294);color:var(--accD,#19060a)}.hck-vdraft-actions [data-voice-cancel-inline]{flex:0 0 44px;font-size:17px}.hck-vdraft-actions button:focus-visible,.hck-vdraft-choices button:focus-visible,.hck-vdraft-head button:focus-visible{outline:2px solid var(--acc,#ff8294);outline-offset:2px}
  @media(prefers-reduced-motion:reduce){.hck-vdraft,.hck-vdraft-live,.hck-vdraft-live-top i{animation:none}.hck-vdraft-choices button,.hck-vdraft-wave i,.hck-vdraft-actions button{transition:none}}

  /* توست */
  .hck-toast{position:fixed;right:50%;bottom:22px;z-index:10020;max-width:calc(100% - 28px);transform:translate(50%,18px);opacity:0;
    pointer-events:none;padding:10px 15px;border-radius:9px;border:1px solid #ff203866;background:#120309f2;color:#ffe3e7;
    font-size:12px;font-weight:800;box-shadow:0 16px 36px #000000cc;transition:opacity .2s,transform .2s}
  .hck-toast.on{opacity:1;transform:translate(50%,0)}

  /* معاينة الصورة */
  .hck-lb{position:fixed;inset:0;z-index:10015;display:flex;align-items:center;justify-content:center;padding:14px;
    background:#000000f2}.hck-lb>*{max-width:100%;max-height:92vh;border-radius:12px}

  /* ══════ بطاقة العضو: تملأ الشاشة — طابع هاكر ══════ */
  /* [CHAT-OPTIONS v8.62.0] كانت القاعدة #hck-member,#hck-group تُكتب في CSS
     بينما العقدة تُنشأ بعد الحقن ⇒ القاعدة لا تصل للـDOM إطلاقاً، والضغط على
     ⋯ أو ⚙ لا يظهر شيئاً. الآن الحاوية تحمل class ثابت .hm-overlay دائماً. */
  .hm-overlay{position:fixed;inset:0;z-index:10050;display:none;direction:rtl;color:var(--bone);overflow:hidden;
    background:#04060a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,Arial,sans-serif}
  .hm-overlay.open{display:block !important;animation:hck-fade .2s ease-out}
  #hck-member,#hck-group,#hck-chatopts{position:fixed;inset:0;z-index:10050;display:none;direction:rtl;color:var(--bone);overflow:hidden;
    background:#04060a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,Arial,sans-serif}
  #hck-member.open,#hck-group.open,#hck-chatopts.open{display:block !important;animation:hck-fade .2s ease-out}
  @keyframes hck-fade{from{opacity:0}to{opacity:1}}
  .hm-overlay::before,#hck-member::before,#hck-group::before,#hck-chatopts::before{content:"";position:absolute;inset:0;background-image:url(${BG_IMAGE});background-size:cover;
    background-position:center;opacity:.5;filter:saturate(1.4) contrast(1.2)}
  .hm-overlay::after,#hck-member::after,#hck-group::after,#hck-chatopts::after{content:"";position:absolute;inset:0;
    background:radial-gradient(120% 80% at 50% 0%,rgba(255,32,56,.22),transparent 60%),linear-gradient(180deg,rgba(4,4,8,.9),rgba(6,2,6,.97)),
      repeating-linear-gradient(180deg,rgba(255,32,56,.05) 0 1px,transparent 1px 3px)}
  body.hck-sheet-open{overflow:hidden}
  .hm-shell{position:relative;z-index:2;height:100%;display:grid;grid-template-rows:auto 1fr auto;min-height:0}
  .hm-top{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #ff20383d;
    background:linear-gradient(180deg,rgba(30,3,10,.9),transparent)}
  .hm-top .hm-tag{flex:1;font-family:ui-monospace,monospace;font-size:10.5px;color:#ff8b99;letter-spacing:.6px}
  .hm-x{width:38px;height:38px;border-radius:10px;border:1px solid #ff203855;background:#1a0308;color:#ffd9de;
    font-size:17px;cursor:pointer}
  .hm-x:hover{background:#2c0510;transform:rotate(90deg);transition:transform .2s}
  .hm-scroll{overflow-y:auto;padding:16px 14px 20px;display:flex;flex-direction:column;gap:13px;min-height:0}
  .hm-hero{display:flex;flex-direction:column;align-items:center;text-align:center;gap:9px;padding:6px 0 2px}
  .hm-ring{position:relative;width:132px;height:132px;display:grid;place-items:center;border-radius:50%;
    background:conic-gradient(from 140deg,var(--blood),#5a0714,var(--blood),#2a0309,var(--blood));
    padding:4px;box-shadow:0 0 34px #ff203866,inset 0 0 22px #000000aa;animation:hck-spin 9s linear infinite}
  @keyframes hck-spin{to{transform:rotate(360deg)}}
  .hm-ring>.hm-face{width:100%;height:100%;border-radius:50%;overflow:hidden;display:grid;place-items:center;
    background:#08050a;font-size:46px;color:#ff6b7d;animation:hck-spin 9s linear infinite reverse}
  .hm-face img{width:100%;height:100%;object-fit:cover}
  .hm-name{font-size:20px;font-weight:900;letter-spacing:.3px;text-shadow:0 0 16px #ff2038aa,2px 0 #8bff3d55,-2px 0 #ff203855}
  .hm-num{font-family:ui-monospace,monospace;font-size:12px;color:#ffb3bd;direction:ltr}
  .hm-badges{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
  .hm-badge{padding:4px 9px;border-radius:5px;font-family:ui-monospace,monospace;font-size:10px;font-weight:900;
    border:1px solid #ff20384d;background:#1a0308;color:#ffb3bd}
  .hm-badge.ok{color:#a9ff7a;border-color:#8bff3d55;background:#0a1805}
  .hm-badge.gold{color:#ffd166;border-color:#ffd16655;background:#1f1603}
  .hm-badge.bad{color:#ff8b99;border-color:#ff2038aa;background:#2a040b}
  .hm-sec{border:1px solid #ff20382e;border-radius:10px;background:rgba(6,4,8,.72);padding:12px}
  .hm-sec h4{margin:0 0 8px;display:flex;justify-content:space-between;gap:8px;font-family:ui-monospace,monospace;
    font-size:10px;letter-spacing:.7px;color:#ff8b99;font-weight:900}
  .hm-sec h4 span:last-child{color:#8b7077;font-weight:400}
  .hm-about{font-size:12.5px;line-height:1.75;color:#eadfdc;white-space:pre-wrap}
  .hm-kv{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px dashed #ff203822;font-size:12px}
  .hm-kv:first-of-type{border-top:0}.hm-kv b{color:#f4ece8;font-weight:800}.hm-kv span{color:#a1838a;font-family:ui-monospace,monospace;direction:ltr}
  .hm-vio{display:flex;gap:8px;padding:7px 0;border-top:1px dashed #ff203822;font-size:11.5px}
  .hm-vio:first-of-type{border-top:0}.hm-vio b{color:#ff8b99;white-space:nowrap}.hm-vio span{margin-right:auto;color:#8b7077;font-size:10px}
  .hm-empty{color:#8b7077;font-size:12px}
  .hm-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:12px 14px 16px;border-top:1px solid #ff20383d;
    background:linear-gradient(0deg,rgba(24,3,9,.95),rgba(6,3,7,.9))}
  .hm-btn{min-height:44px;border-radius:9px;border:1px solid #ff203840;background:#14040999;color:#f4ece8;
    font:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:background .15s,border-color .15s}
  .hm-btn:hover{background:#26060f;border-color:#ff2038aa}
  .hm-btn:disabled{opacity:.45;cursor:wait}
  .hm-btn.acid{color:#a9ff7a;border-color:#8bff3d55;background:#0a1805}
  .hm-btn.kick{grid-column:1/-1;color:#ffd0d6;border-color:#ff2038cc;background:linear-gradient(135deg,#3a0510,#1a0207)}
  .hm-load{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:52vh;
    font-family:ui-monospace,monospace;font-size:12px;color:#ff8b99}
  .hm-scan{width:78%;height:2px;background:linear-gradient(90deg,transparent,var(--blood),transparent);animation:hck-scan 1.2s infinite}
  @keyframes hck-scan{0%{transform:translateX(-40%)}100%{transform:translateX(40%)}}
  .hm-msg{display:none;margin:0 14px 10px;padding:9px 11px;border-radius:8px;font-size:11.5px;line-height:1.6}
  .hm-msg.on{display:block}
  .hm-msg.ok{color:#a9ff7a;background:#0a1805;border:1px solid #8bff3d44}
  .hm-msg.err{color:#ffb3bd;background:#2a040b;border:1px solid #ff203866}
  /* ══════ [CHAT-INTERACT v8.59.0] تفاعل · حذف-لدي · دائرة صاحب الرسالة ══════ */
  .hck-av{cursor:pointer;overflow:hidden;position:relative}
  .hck-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:11px}
  .hck-av:active{transform:scale(.96)}
  .hck-headline{display:flex;align-items:center;gap:8px;margin-bottom:5px}
  .hck-pf{width:30px;height:30px;flex:none;border-radius:50%;overflow:hidden;display:grid;place-items:center;position:relative;
    background:radial-gradient(circle at 30% 20%,#3a0510,#0b0709);border:1px solid #ff203866;cursor:pointer;
    font-size:13px;color:#ffb3bd;transition:transform .14s,border-color .14s}
  .hck-pf:hover{transform:scale(1.08);border-color:#8bff3d}
  .hck-pf img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .hck-msg.revoked{border-style:dashed;background:linear-gradient(165deg,rgba(22,9,13,.92),rgba(8,6,9,.94))}
  .hck-rev{display:inline-flex;align-items:center;gap:6px;margin-top:6px;padding:3px 8px;border-radius:6px;
    border:1px dashed #ff203866;background:#2a040b88;font-size:11px;color:#ffc2ca}
  .hck-rev b{color:#ff8b99;font-weight:900}
  .hck-orig{margin-top:6px;padding:6px 8px;border-radius:6px;border-right:2px solid #ffd166;
    background:#00000055;color:#b9a98f;font-size:11.5px;line-height:1.6;text-decoration:line-through;white-space:pre-wrap}
  .hck-orig span{display:block;margin-bottom:3px;font-family:ui-monospace,monospace;font-size:9px;
    letter-spacing:.5px;color:#ffd166;text-decoration:none}

  .hck-typing-tray{flex:none;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:3px 14px 8px;max-height:108px;overflow:auto;direction:rtl}
  .hck-typing-tray[hidden]{display:none}
  .hck-typing-person{display:flex;align-items:center;gap:7px;max-width:100%;font-size:11px;color:var(--mut,#b9c9bb)}
  .hck-typing-avatar{width:32px;height:32px;flex:none;overflow:hidden;border-radius:50%;display:grid;place-items:center;background:var(--card2,#183128);color:var(--acc,#8bff3d);border:1px solid var(--line,#3c5e50)}
  .hck-typing-avatar svg{width:20px;height:20px}.hck-typing-avatar img{grid-area:1/1;width:100%;height:100%;object-fit:cover}.hck-typing-avatar span{grid-area:1/1}
  .hck-typing-bubble{height:30px;display:flex;align-items:center;gap:4px;padding:0 11px;border-radius:16px 16px 4px 16px;background:var(--card2,#24352e)}
  .hck-typing-bubble i{width:6px;height:6px;border-radius:50%;background:var(--acc,#8bff3d);animation:hck-dot 1.15s ease-in-out infinite}.hck-typing-bubble i:nth-child(2){animation-delay:.15s}.hck-typing-bubble i:nth-child(3){animation-delay:.3s}
  @keyframes hck-dot{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-4px)}}
  @media(prefers-reduced-motion:reduce){.hck-typing-bubble i{animation:none;opacity:.8}}
  html #hck-member.hm-contact-overlay{background:#000a;backdrop-filter:blur(6px)}
  html #hck-member.hm-contact-overlay::before,html #hck-member.hm-contact-overlay::after{display:none}
  .hm-contact-shell{position:relative;z-index:2;display:flex;flex-direction:column;justify-content:center;max-width:470px;margin:auto;height:100%;padding:16px;box-sizing:border-box}
  .hm-contact-card{max-height:90vh;overflow:auto;border:1px solid var(--line,#47665b);border-radius:20px;background:var(--card,#172e27);padding:18px;color:var(--txt,#f3fff7);box-shadow:0 24px 70px #0009}
  .hm-contact-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px}.hm-contact-head h3{margin:0;font-size:19px}
  .hm-contact-person{display:flex;align-items:center;gap:12px;margin-bottom:14px}.hm-contact-face{width:64px;height:64px;border-radius:15px;overflow:hidden;display:grid;place-items:center;background:var(--card2,#28453a);flex:none}.hm-contact-face svg{width:30px;height:30px}.hm-contact-face img{grid-area:1/1;width:100%;height:100%;object-fit:cover}.hm-contact-face span{grid-area:1/1;font-size:26px}
  .hm-contact-person strong,.hm-contact-person small{display:block;overflow-wrap:anywhere}.hm-contact-person small{color:var(--mut,#bed5c8);margin-top:4px}.hm-contact-label{display:block;font-size:13px;margin-bottom:7px}
  .hm-contact-input{box-sizing:border-box;width:100%;padding:11px;border-radius:10px;border:1px solid var(--line,#47665b);color:var(--txt,#fff);background:var(--card2,#28453a);font:inherit}
  .hm-contact-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:13px}.hm-contact-actions button{min-height:46px;padding:8px;border-radius:10px;border:1px solid var(--line,#47665b);background:var(--card2,#28453a);color:var(--txt,#fff);font:inherit;font-weight:700;cursor:pointer}.hm-contact-actions .primary{background:var(--acc,#9edbb4);color:var(--accD,#102b1d)}.hm-contact-actions .danger{grid-column:1/-1;border-color:#eb737c;color:#ff9aa2}.hm-contact-status{min-height:1.5em;margin-top:8px;font-size:12px;overflow-wrap:anywhere}
  @media(max-width:350px){.hm-contact-actions{grid-template-columns:1fr}.hm-contact-actions .danger{grid-column:auto}}

  .hck-edited{font-family:ui-monospace,monospace;font-size:9px;color:#ffd166;opacity:.9}
  .hm-input{width:100%;margin:6px 0 10px;padding:10px 12px;border-radius:8px;background:#0b0409;
    border:1px solid #ff203855;color:#f5e9ec;font-family:inherit;font-size:13px;direction:rtl}
  .hm-input:focus{outline:none;border-color:#8bff3d;box-shadow:0 0 0 2px #8bff3d22}
  .hm-lbl{display:block;margin-top:8px;font-size:11.5px;color:#ffb3bd;font-family:ui-monospace,monospace}
  .hm-hint{margin-top:6px;font-size:11px;color:#9aa0a6;line-height:1.7}
  select.hm-input[multiple]{height:auto}
  .hck-tr{margin-top:5px;padding:6px 8px;border-radius:6px;border-right:2px solid #8bff3d;
    background:#0a180566;color:#d9ffc4;font-size:12.5px;line-height:1.7;white-space:pre-wrap}
  .hck-tr span,.hck-origtrans span{display:block;margin-bottom:3px;font-family:ui-monospace,monospace;
    font-size:9px;letter-spacing:.5px;color:#8bff3d;opacity:.85}
  .hck-origtrans{margin-top:4px;font-size:10.5px;color:#9aa0a6;opacity:.75;white-space:pre-wrap;line-height:1.6}
  .hck-origtrans[hidden]{display:none}
  .hck-origbtn{margin-top:5px;padding:2px 8px;border-radius:999px;cursor:pointer;font-size:10px;
    border:1px solid #8bff3d44;background:#0a180533;color:#8bff3d;font-family:ui-monospace,monospace}
  .hck-reactrow{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
  .hck-react{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;cursor:pointer;
    border:1px solid #ff203855;background:#1b0410;color:#ffe3e7;font-size:13px;line-height:1.2}
  .hck-react:hover{border-color:#8bff3d;box-shadow:0 0 0 2px #8bff3d22}
  .hck-react.mine{border-color:#8bff3d88;background:#0a1805}
  .hck-react .n{font-family:ui-monospace,monospace;font-size:10px;color:#ffb3bd}
  .hck-react.mine .n{color:#a9ff7a}
  .hck-rbtn{width:24px;height:24px;display:grid;place-items:center;border-radius:50%;cursor:pointer;font-size:12px;
    border:1px solid #ff203836;background:#16040999;color:#ffd9de;opacity:.7;transition:opacity .12s,transform .12s}
  .hck-rbtn:hover{opacity:1;transform:scale(1.12);border-color:#8bff3d}
  .hck-quick{position:fixed;z-index:10025;display:flex;gap:3px;padding:6px;border-radius:999px;direction:ltr;
    border:1px solid #ff2038aa;background:#120309f5;box-shadow:0 16px 40px #000000dd;animation:hck-pop .14s ease-out}
  @keyframes hck-pop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:scale(1)}}
  .hck-quick button{width:33px;height:33px;border:0;border-radius:50%;cursor:pointer;font-size:18px;background:#1e0510;color:#fff}
  .hck-quick button:hover{background:#3a0714;transform:scale(1.12)}
  #hck-emojis{position:fixed;inset:0;z-index:10035;display:none;align-items:center;justify-content:center;padding:14px;
    background:#000000cc;backdrop-filter:blur(6px);direction:rtl}
  #hck-emojis.open{display:flex}
  .he-card{width:min(420px,100%);max-height:88vh;overflow:auto;border-radius:18px;padding:15px;
    border:1px solid #ff203855;background:linear-gradient(165deg,#1b0410,#0a060c);box-shadow:0 26px 70px #000000cc}
  .he-card h3{margin:0 0 3px;font-size:15px;color:#ffe3e7}
  .he-card .he-sub{margin:0 0 10px;font-family:ui-monospace,monospace;font-size:10.5px;color:#ff8b99;direction:ltr;text-align:right}
  .he-prev{margin:0 0 11px;padding:8px 10px;border-radius:8px;border-right:2px solid #8bff3d;
    background:#00000066;color:#b9c9bb;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .he-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:7px}
  .he-grid button{aspect-ratio:1;display:grid;place-items:center;font-size:22px;border-radius:11px;cursor:pointer;
    border:1px solid #ff203836;background:#16040999;transition:transform .12s,border-color .12s}
  .he-grid button:hover{transform:scale(1.1);border-color:#8bff3d;background:#0d2007}
  .he-grid button.first{border-color:#ff203899;background:linear-gradient(160deg,#3a0510,#1a0207);box-shadow:0 0 16px #ff203855}
  .he-acts{display:grid;grid-template-columns:1fr;gap:8px;margin-top:12px}
  .hm-toggle{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;
    border-top:1px dashed #ff203822;font-size:12.5px}
  .hm-toggle:first-of-type{border-top:0}
  .hm-toggle small{display:block;margin-top:2px;font-size:10px;color:#8b7077}
  .hm-sw{width:46px;height:26px;flex:none;border-radius:999px;border:1px solid #ff203855;background:#1a0308;
    position:relative;cursor:pointer;transition:background .16s,border-color .16s}
  .hm-sw::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;
    background:#ff8b99;transition:transform .16s,background .16s}
  .hm-sw.on{border-color:#8bff3d88;background:#0a1805}
  .hm-sw.on::after{transform:translateX(20px);background:#8bff3d}
  @media(min-width:760px){.hm-shell{max-width:720px;margin:0 auto;border-inline:1px solid #ff20382e}}
  @media(max-width:560px){.hck-msg{max-width:92%;font-size:13.5px}.hck-av{width:40px;height:40px}.hm-acts{grid-template-columns:1fr}.hm-btn.kick{grid-column:auto}}
  `;

  function ensureStyle() {
    if (document.getElementById('hck-style')) return;
    const style = document.createElement('style');
    style.id = 'hck-style';
    style.textContent = CSS;
    (document.head || document.body)?.appendChild(style);
  }

  const el = (id) => { try { return document.getElementById(id); } catch { return null; } };
  const q = (sel) => { try { return document.querySelector(sel); } catch { return null; } };

  function toast(message) {
    try {
      if (typeof window.toast === 'function') { window.toast(message); return; }
      let node = el('hck-toast');
      if (!node) {
        node = document.createElement('div');
        node.id = 'hck-toast'; node.className = 'hck-toast';
        document.body.appendChild(node);
      }
      node.textContent = message;
      node.className = 'hck-toast on';
      clearTimeout(node._t);
      node._t = setTimeout(() => { node.className = 'hck-toast'; }, 2800);
    } catch { }
  }
  // [TYPING v8.63.0] مؤشر الكتابة الصادر: مرة كل ~2.5 ثانية أثناء الكتابة،
  // و«paused» بعد توقّف 4 ثوانٍ أو عند الإرسال/الخروج.
  let typingTimer = null;
  let typingLast = 0;
  let typingOn = false;
  function notifyTyping(active) {
    if (!state.jid) return;
    if (!active) {
      if (!typingOn) { if (typingTimer) { clearTimeout(typingTimer); typingTimer = null; } return; }
      typingOn = false;
      typingLast = 0;
      if (typingTimer) { clearTimeout(typingTimer); typingTimer = null; }
      api('/api/wa/chat/typing', { jid: state.jid, state: 'paused', phoneNumber: state.phoneNumber }).catch(() => { });
      return;
    }
    const now = Date.now();
    if (now - typingLast > 2500) {
      typingLast = now;
      typingOn = true;
      api('/api/wa/chat/typing', { jid: state.jid, state: 'composing', phoneNumber: state.phoneNumber }).catch(() => { });
    }
    if (typingTimer) clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { typingTimer = null; notifyTyping(false); }, 4000);
  }

  // [TYPING v8.63.0] مؤشر الكتابة الوارد: «فلان يكتب…» في الترويسة
  let typingList = [];
  let typingClearTimer = null;
  function setIncomingTyping(list) {
    typingList = Array.isArray(list) ? list.filter((row) => row && (row.name || row.id)) : [];
    paintTyping();
    if (typingClearTimer) clearTimeout(typingClearTimer);
    if (typingList.length) typingClearTimer = setTimeout(() => { typingList = []; paintTyping(); }, 7000);
  }

  function typingPicture(id){
    const query=new URLSearchParams({jid:state.kind==='group'?state.jid:id,sourceNumberId:state.sourceNumberId});
    const endpoint=state.kind==='group'?'/api/wa/chat/member/pic':'/api/wa/chats/pic';
    if(state.kind==='group')query.set('id',id);if(tokenOf())query.set('token',tokenOf());
    const path=endpoint+'?'+query;return typeof window.BOT_API_URL==='function'?window.BOT_API_URL(path):path;
  }
  function paintTypingTray(){
    const tray=el('hck-typing-tray');if(!tray)return;
    const rows=typingList.slice(0,3);tray.hidden=!rows.length;
    tray.innerHTML=rows.map(row=>{
      const id=state.kind==='direct'?state.jid:String(row.id||'');
      const known=state.messages.find(m=>!m.fromMe&&(m.participant===id||m.senderKey===id));
      const name=String(row.name||known?.name||(state.kind==='direct'?state.name:'عضو')||'عضو');
      const safeName=/@(?:lid|s\.whatsapp\.net)$/i.test(name)?'عضو':name;
      const valid=/^[A-Za-z0-9_.-]{1,100}@(s\.whatsapp\.net|lid)$/i.test(id);
      return `<div class="hck-typing-person"><div class="hck-typing-avatar"><span aria-hidden="true">${CHAT_AVATAR_ICON}</span>${valid?`<img src="${esc(typingPicture(id))}" alt="">`:''}</div><span class="hck-typing-bubble" aria-hidden="true"><i></i><i></i><i></i></span><span>${esc(safeName)} ${row.recording?'يسجّل صوتاً':'يكتب الآن'}</span></div>`;
    }).join('');
    tray.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>img.remove()));
  }

  function setContactPresence(row){
    if(state.kind!=='direct' || !row || Number(row.at||0)<Number(state.presence?.at||0))return;
    state.presence=row;paintTyping();
  }
  function presenceLabel(){
    const row=state.presence;if(!row)return 'حالة الاتصال غير متاحة';
    if(Date.now()-Number(row.at||0)<=60000 && ['available','composing','recording'].includes(row.status))return 'متصل الآن';
    if(row.lastSeen){try{return 'آخر ظهور '+new Date(Number(row.lastSeen)).toLocaleString('ar',{dateStyle:'short',timeStyle:'short'});}catch{}}
    return 'حالة الاتصال غير متاحة';
  }
  async function subscribePresence(){
    if(state.kind!=='direct'||!state.jid)return;const epoch=state.scopeEpoch;state.lastPresenceSubscribe=Date.now();
    try{const out=await api('/api/wa/chat/presence',{jid:state.jid});if(epoch===state.scopeEpoch && out.presence)setContactPresence(out.presence);}catch{}
  }
  function paintTyping() {
    paintTypingTray();const sub=el('hck-sub');if(!sub)return;
    if(!typingList.length){sub.textContent=state.kind==='direct'?presenceLabel():'محادثة جماعية';sub.classList.remove('typing');sub.classList.toggle('is-online',state.kind==='direct' && sub.textContent==='متصل الآن');return;}
    sub.classList.remove('is-online');
    if(state.kind==='direct')sub.textContent=typingList.some(row=>row.recording)?'يسجّل رسالة صوتية…':'يكتب الآن…';
    else {const names=typingList.slice(0,3).map(row=>row.name||String(row.id).split('@')[0]);sub.textContent=names.join('، ')+' يكتب الآن…';}
    sub.classList.add('typing');
  }

  function setNote(text, kind) {
    const node = el('hck-note');
    if (node) { node.textContent = text; node.className = 'hck-note' + (kind ? ' ' + kind : ''); }
  }
  function setState(text, kind) {
    const node = el('hck-state');
    if (node) node.className = 'hck-pill' + (kind ? ' ' + kind : '');
    const label = q('#hck-state span');
    if (label) label.textContent = text;
    else if (node) node.innerHTML = '<i></i><span>' + esc(text) + '</span>';
  }

  /* ─────────────────────── علامات الصح الحقيقية ─────────────────────── */
  const TICK_LABEL = { 0: '⏳', 1: '✓', 2: '✓✓', 3: '✓✓', 4: '✓✓' };
  function receiptOf(message) {
    return state.receipts[String(message?.id)] || message?.receipt || null;
  }
  function ticksFor(message) {
    if (!message?.fromMe) return '';
    const receipt = receiptOf(message);
    const ack = Math.max(Number(message.ack) || 0, Number(receipt?.ack) || 0);
    const cls = ack >= 4 ? 'played' : ack >= 3 ? 'read' : ack >= 2 ? 'delivered' : '';
    const title = ack >= 4 ? 'شُغّلت' : ack >= 3 ? 'قُرئت' : ack >= 2 ? 'وصلت' : ack >= 1 ? 'أُرسلت' : 'قيد الإرسال';
    // الأعداد تأتي من إيصالات الأعضاء الحقيقية فقط (لا تخمين)
    const counts = receipt && (receipt.read || receipt.delivered)
      ? `${receipt.read ? (state.kind==='group'?`<button type="button" class="hck-count" data-readers aria-label="عرض من قرأ الرسالة">قرأ ${Number(receipt.read)||0}</button>`:`<span class="hck-count">قرأ ${Number(receipt.read)||0}</span>`) : ''}${receipt.read && receipt.delivered ? ' · ' : ''}${receipt.delivered ? `<span class="hck-count">وصل ${Number(receipt.delivered)||0}</span>` : ''}`
      : '';
    return `<span class="hck-ticks ${cls}" title="${title}">${TICK_LABEL[Math.min(4, ack)] || '✓'}</span>${counts}`;
  }

  async function openReaders(message){
    el('hck-readers')?.remove();const epoch=state.scopeEpoch;
    const root=document.createElement('div');root.id='hck-readers';root.className='hck-readers';
    root.innerHTML='<section role="dialog" aria-modal="true" aria-label="من قرأ الرسالة"><header><b>قرأ الرسالة</b><button type="button" data-close aria-label="إغلاق">✕</button></header><p data-status>جارٍ تحميل الإيصالات…</p><ul></ul><small>تظهر الإيصالات التي وصلت للبوت فقط.</small></section>';
    el('hck-bg').appendChild(root);root.querySelector('[data-close]').onclick=()=>root.remove();root.onclick=e=>{if(e.target===root)root.remove()};root.addEventListener('keydown',e=>{if(e.key==='Escape')root.remove()});
    try{const out=await api('/api/wa/chat/group/readers',{jid:state.jid,id:message.id});if(epoch!==state.scopeEpoch||!root.isConnected)return;
      const members=Array.isArray(out.members)?out.members:[];root.querySelector('[data-status]').textContent=members.length?'الأشخاص الذين وصل إيصال قراءتهم:':'لا تتوفر أسماء قارئين لهذا الإيصال حالياً.';
      root.querySelector('ul').innerHTML=members.map((m,i)=>'<li>'+esc(m.name||(m.number?'+'+m.number:'عضو غير معروف'))+'</li>').join('');root.querySelector('small').textContent=out.note||'تظهر الإيصالات التي وصلت للبوت فقط.';
    }catch(error){if(epoch===state.scopeEpoch&&root.isConnected)root.querySelector('[data-status]').textContent='تعذّر تحميل الإيصالات: '+error.message;}
  }

  /* ───────────────────────────── الوسائط ───────────────────────────── */
  const isAudio = (m) => m.type === 'audio' || m.type === 'ptt' || String(m.mimetype || '').startsWith('audio/');
  const isImage = (m) => m.type === 'image' || m.type === 'sticker' || String(m.mimetype || '').startsWith('image/');
  const isVideo = (m) => m.type === 'video' || String(m.mimetype || '').startsWith('video/');
  const KIND = { interactive: 'رسالة تفاعلية', poll: 'تصويت', event: 'مناسبة', product: 'منتج', album: 'ألبوم', invite: 'دعوة مجموعة', phone: 'الهاتف', image: 'صورة', video: 'فيديو', audio: 'صوت', ptt: 'رسالة صوتية', sticker: 'ملصق', document: 'ملف', viewOnce: 'عرض مرة', 'view-once': 'عرض مرة', location: 'موقع', contact: 'جهة اتصال', text: 'نص' };
  const labelOf = (m) => KIND[m.type] || (m.type ? m.type : 'وسائط');
  function mediaUrl(message) {
    const query = new URLSearchParams({ jid: message.jid || state.jid, id: message.id, sourceNumberId: state.sourceNumberId });
    if (state.phoneNumber) query.set('phoneNumber', state.phoneNumber);
    if (tokenOf()) query.set('token', tokenOf());
    return '/api/wa/chat/media?' + query.toString();
  }
  function mediaBlock(m) {
    if (!m.hasMedia && !m.thumb && m.type !== 'document') return '';
    if (isAudio(m)) return voiceMarkup(m);
    const src = mediaUrl(m);
    if (isImage(m)) return `<img class="hck-media${m.type === 'sticker' ? ' sticker' : ''}" data-media="1" data-kind="img" loading="lazy" src="${esc(src)}" alt="${m.type === 'sticker' ? 'ملصق' : 'صورة'}" onerror="this.style.opacity=.35">${m.type === 'sticker' && m.hasStickerSound ? `<button type="button" class="hck-sticker-sound" data-sticker-sound="${esc(m.id)}" aria-label="تشغيل صوت الملصق">🔊 تشغيل الصوت</button>` : ''}`;
    if (isVideo(m)) return `<video controls preload="metadata" class="hck-media" data-media="1" data-kind="video" src="${esc(src)}"></video>`;
    return `<div class="hck-file"><span>📄</span><div class="fi"><b>${esc(m.fileName || 'ملف مرفق')}</b><span>${esc(m.mimetype || 'ملف')}</span></div><button class="hck-dl" data-dl="${esc(m.id)}">تيليجرام</button></div>`;
  }

  // One player lives outside the message DOM so live updates never interrupt it.
  const voice = { audio: null, key: '', rate: 1, muted: false, loading: false, error: '', pendingRatio: null };
  const voiceDownloads = new Map();
  const transcriptStates = new Map();
  const voiceKey = (m) => JSON.stringify([state.sourceNumberId, state.jid, String(m.id)]);
  const voiceTime = (value) => {
    const n = Math.floor(Number(value)); if (!Number.isFinite(n) || n < 0) return '--:--';
    return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  };
  function transcriptMarkup(m) {
    if (m.revoked || m.viewOnce) return '';
    const t=transcriptStates.get(voiceKey(m))||{}, text=String(m.transcript||'');
    const label=t.loading?'جارٍ التحويل أو الحفظ…':text?'إعادة حفظ النص':'تحويل الصوت إلى نص';
    const status=t.error||t.warning||(t.saved?'تم الحفظ في GitHub':text?'اضغط النص لنسخه · تحقق من الحفظ بإعادة الحفظ':'سيُرسل الصوت إلى FreeTTS عند التحويل');
    return `<div class="hck-transcript"><button type="button" class="hck-transcript-action" ${t.loading?'disabled':''}>✦ ${esc(label)}</button>${text?`<button type="button" class="hck-transcript-text" title="اضغط لنسخ النص">${esc(text)}</button>`:''}<small role="status" class="${t.error||t.warning?'is-error':''}">${esc(status)}</small></div>`;
  }
  async function transcribeVoice(message) {
    const key=voiceKey(message),epoch=state.scopeEpoch, prior=transcriptStates.get(key)||{};
    if(prior.loading)return;
    if(!message.transcript&&!window.confirm('سيُرسل الصوت إلى خدمة FreeTTS الخارجية لتحويله. لن يُرسل النص إلى واتساب. هل تريد المتابعة؟'))return;
    transcriptStates.set(key,{loading:true});render(null,true);
    try {
      const result=await api('/api/wa/chat/transcript',{jid:state.jid,id:message.id});
      if(epoch!==state.scopeEpoch)return;
      const current=state.messages.find(m=>String(m.id)===String(message.id));
      if(current)current.transcript=result.text;
      transcriptStates.set(key,{saved:result.savedToGithub===true,warning:result.warning||''});
    }catch(e){if(epoch!==state.scopeEpoch)return;transcriptStates.set(key,{error:String(e?.message||'تعذر التحويل').slice(0,220)});}
    if(epoch===state.scopeEpoch)render(null,true);
  }
  async function copyTranscript(message){
    const text=String(message.transcript||'');if(!text)return;
    try{await navigator.clipboard.writeText(text);const t=transcriptStates.get(voiceKey(message))||{};transcriptStates.set(voiceKey(message),{...t,copied:true});
      const card=Array.from(document.querySelectorAll('.hck-voice')).find(el=>el.dataset.voiceId===String(message.id))?.querySelector('.hck-transcript small');if(card)card.textContent='تم نسخ النص';
    }catch{const card=Array.from(document.querySelectorAll('.hck-voice')).find(el=>el.dataset.voiceId===String(message.id))?.querySelector('.hck-transcript small');if(card)card.textContent='تعذّر النسخ؛ تحقق من صلاحية الحافظة';}
  }
  function voiceMarkup(m) {
    let seed = 17; for (const ch of String(m.id || '')) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const bars = Array.from({length: 33}, (_, i) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const contour = 0.6 + 0.4 * Math.sin(Math.PI * (i + 1) / 34);
      const height = Math.round((7 + (seed % 24)) * contour);
      return `<i style="height:${height}px"></i>`;
    }).join('');
    const duration = Number(m.seconds) > 0 ? voiceTime(m.seconds) : '--:--';
    return `<div class="hck-voice" data-voice-id="${esc(m.id)}" role="group" aria-label="مشغّل رسالة صوتية">
      <div class="hck-voice-top"><span class="hck-voice-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm-6-4a6 6 0 0 0 12 0M12 17v3m-3 0h6"/></svg></span><span class="hck-voice-name">${m.type === 'ptt' ? 'رسالة صوتية' : 'مقطع صوتي'}<small>صوت</small></span><button class="hck-voice-mute" type="button" aria-label="كتم الصوت" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12-1c1.5 1 2.3 2.2 2.3 4s-.8 3-2.3 4"/></svg></button><button class="hck-voice-speed" type="button" aria-label="سرعة التشغيل">1×</button></div>
      <div class="hck-voice-controls"><button class="hck-voice-play" type="button" aria-label="تشغيل الرسالة الصوتية"><svg class="hck-voice-play-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.3v13.4L19 12z"/></svg><svg class="hck-voice-pause-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg></button>
       <div class="hck-voice-content"><div class="hck-voice-wave"><div class="hck-voice-bars" aria-hidden="true">${bars}</div><input class="hck-voice-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="موضع تشغيل الصوت"></div><div class="hck-voice-times"><span class="hck-voice-elapsed">0:00</span><span class="hck-voice-duration">${duration}</span></div></div>
      </div><div class="hck-voice-bottom"><div class="hck-voice-status" role="status">اضغط للتشغيل</div><button type="button" class="hck-voice-download" aria-label="تنزيل الصوت إلى الجهاز" title="تنزيل الصوت إلى جهازك"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 18v2h14v-2"/></svg><span>تنزيل</span></button></div>${transcriptMarkup(m)}</div>`;
  }
  function syncVoice() {
    const body = el('hck-body'); if (!body) return;
    body.querySelectorAll('.hck-voice').forEach((card) => {
      const message = state.messages.find((m) => String(m.id) === card.dataset.voiceId);
      if (!message) return;
      const active = voice.key === voiceKey(message) && voice.audio;
      const audio = active ? voice.audio : null;
      const playing = Boolean(audio && !audio.paused && !audio.ended && !voice.error);
      const duration = audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (Number(message.seconds) > 0 ? Number(message.seconds) : 0);
      let elapsed = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      if (audio && voice.pendingRatio != null && duration) elapsed = duration * voice.pendingRatio;
      const ratio = active && voice.pendingRatio != null ? voice.pendingRatio : duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : 0;
      const download = voiceDownloads.get(voiceKey(message));
      card.classList.toggle('is-playing', playing); card.classList.toggle('is-loading', Boolean(active && voice.loading)); card.classList.toggle('has-error', Boolean((active && voice.error) || download?.state === 'error'));
      const downloadButton = card.querySelector('.hck-voice-download'); downloadButton.disabled = download?.state === 'loading';
      downloadButton.setAttribute('aria-label', download?.state === 'loading' ? 'جارٍ تنزيل الصوت' : 'تنزيل الصوت إلى الجهاز');
      const button = card.querySelector('.hck-voice-play');
      button.setAttribute('aria-label', playing ? 'إيقاف مؤقت للرسالة الصوتية' : 'تشغيل الرسالة الصوتية');
      card.querySelector('.hck-voice-elapsed').textContent = voiceTime(elapsed);
      card.querySelector('.hck-voice-duration').textContent = duration ? voiceTime(duration) : '--:--';
      const range = card.querySelector('.hck-voice-seek'); range.value = String(Math.round(ratio * 1000));
      range.setAttribute('aria-valuetext', `${voiceTime(elapsed)} من ${duration ? voiceTime(duration) : 'مدة غير معروفة'}`);
      card.querySelectorAll('.hck-voice-bars i').forEach((bar, index, bars) => bar.classList.toggle('played', index / bars.length < ratio));
      const speed = card.querySelector('.hck-voice-speed'); speed.textContent = `${voice.rate}×`; speed.setAttribute('aria-label', `سرعة التشغيل ${voice.rate} مرة`);
      const mute = card.querySelector('.hck-voice-mute'); mute.setAttribute('aria-pressed', String(voice.muted)); mute.setAttribute('aria-label', voice.muted ? 'إلغاء كتم الصوت' : 'كتم الصوت');
      const status = card.querySelector('.hck-voice-status'), label = download?.label || (active && voice.error ? voice.error : active && voice.loading ? 'جارٍ تحميل الصوت…' : playing ? 'قيد التشغيل' : active && elapsed > 0 ? 'متوقف مؤقتاً' : 'اضغط للتشغيل');
      if (status.textContent !== label) status.textContent = label;
    });
  }
  function voiceElement() {
    if (voice.audio) return voice.audio;
    const audio = document.createElement('audio'); audio.preload = 'none';
    audio.addEventListener('loadedmetadata', () => {
      voice.loading = false;
      if (voice.pendingRatio != null && Number.isFinite(audio.duration) && audio.duration > 0) {
        try { audio.currentTime = audio.duration * voice.pendingRatio; } catch {} voice.pendingRatio = null;
      }
      syncVoice();
    });
    ['timeupdate', 'durationchange', 'play', 'pause', 'ended', 'seeked'].forEach(name => audio.addEventListener(name, syncVoice));
    audio.addEventListener('waiting', () => { if (voice.key) { voice.loading = true; syncVoice(); } });
    audio.addEventListener('playing', () => { voice.loading = false; voice.error = ''; syncVoice(); });
    audio.addEventListener('canplay', () => { voice.loading = false; syncVoice(); });
    audio.addEventListener('error', () => { if (voice.key) { voice.loading = false; voice.pendingRatio = null; voice.error = 'تعذّر تشغيل الصوت أو جلبه'; try { audio.pause(); } catch {} syncVoice(); } });
    voice.audio = audio; return audio;
  }
  function selectVoice(message) {
    const audio = voiceElement(), key = voiceKey(message);
    if (voice.key !== key) {
      voice.key = ''; audio.pause(); voice.error = ''; voice.loading = false; voice.pendingRatio = null;
      voice.key = key; audio.src = mediaUrl(message); audio.playbackRate = voice.rate; audio.muted = voice.muted;
    }
    return audio;
  }
  async function toggleVoice(message) {
    const key = voiceKey(message), wasActive = voice.key === key && voice.audio;
    const audio = selectVoice(message);
    if (wasActive && !audio.paused && !audio.ended && !voice.error) { audio.pause(); voice.loading = false; syncVoice(); return; }
    const retry = wasActive && Boolean(voice.error);
    voice.error = ''; voice.loading = true; syncVoice();
    if (retry) { try { audio.load(); } catch {} }
    try { await audio.play(); if (voice.key === key) { voice.loading = false; syncVoice(); } }
    catch (error) { if (voice.key === key && error?.name !== 'AbortError') { voice.loading = false; voice.error = 'تعذّر تشغيل الصوت أو جلبه'; syncVoice(); } }
  }
  function voiceDownloadName(message, type) {
    const mimetype = String(type || '').split(';')[0].trim().toLowerCase();
    const extensions = { 'audio/ogg':'.ogg', 'audio/opus':'.opus', 'audio/mpeg':'.mp3', 'audio/mp4':'.m4a', 'audio/aac':'.aac', 'audio/wav':'.wav', 'audio/x-wav':'.wav', 'audio/webm':'.webm', 'audio/amr':'.amr', 'audio/3gpp':'.3gp' };
    const fallback = String(message.mimetype || '').split(';')[0].trim().toLowerCase();
    const ext = extensions[mimetype] || extensions[fallback] || '.audio';
    const id = String(message.id || 'message').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48) || 'message';
    return `voice-${id}${ext}`;
  }
  async function downloadVoice(message) {
    const key = voiceKey(message), epoch = state.scopeEpoch;
    if (voiceDownloads.get(key)?.state === 'loading') return;
    const item = { state:'loading', label:'جارٍ تنزيل الصوت…', controller:new AbortController() };
    voiceDownloads.set(key, item); syncVoice();
    try {
      const response = await fetch(mediaUrl(message) + '&dl=1', { cache:'no-store', signal:item.controller.signal });
      if (!response.ok) {
        let reason = ''; try { reason = String((await response.json())?.error || '').slice(0, 140); } catch {}
        throw Error(reason || 'الملف غير متاح الآن');
      }
      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (/^(text\/html|application\/json)\b/.test(contentType)) throw Error('الاستجابة ليست ملفاً صوتياً');
      const blob = await response.blob();
      if (!blob.size) throw Error('الملف فارغ');
      if (item.controller.signal.aborted || epoch !== state.scopeEpoch || voiceDownloads.get(key) !== item) return;
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url; anchor.download = voiceDownloadName(message, contentType || blob.type); anchor.style.display = 'none';
      document.body.appendChild(anchor);
      try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
      item.state = 'done'; item.label = 'تم طلب تنزيل الصوت';
      setTimeout(() => { if (voiceDownloads.get(key) === item) { voiceDownloads.delete(key); syncVoice(); } }, 4000);
    } catch (error) {
      if (item.controller.signal.aborted || epoch !== state.scopeEpoch || voiceDownloads.get(key) !== item) return;
      item.state = 'error'; item.label = 'تعذّر التنزيل: ' + String(error?.message || 'حاول مرة أخرى').slice(0, 140);
      setTimeout(() => { if (voiceDownloads.get(key) === item) { voiceDownloads.delete(key); syncVoice(); } }, 7000);
    } finally { if (voiceDownloads.get(key) === item) syncVoice(); }
  }
  function wireVoice(node, message) {
    const card = node.querySelector('.hck-voice'); if (!card) return;
    card.addEventListener('pointerdown', event => event.stopPropagation());
    card.addEventListener('click', event => event.stopPropagation());
    card.addEventListener('contextmenu', event => event.stopPropagation());
    card.querySelector('.hck-transcript-action')?.addEventListener('click', () => { void transcribeVoice(message); });
    card.querySelector('.hck-transcript-text')?.addEventListener('click', () => { void copyTranscript(message); });
    card.querySelector('.hck-voice-play').addEventListener('click', () => { void toggleVoice(message); });
    card.querySelector('.hck-voice-download').addEventListener('click', () => { void downloadVoice(message); });
    card.querySelector('.hck-voice-mute').addEventListener('click', () => {
      voice.muted = !voice.muted; if (voice.audio) voice.audio.muted = voice.muted; syncVoice();
    });
    card.querySelector('.hck-voice-speed').addEventListener('click', () => {
      const speeds = [1, 1.5, 2]; voice.rate = speeds[(speeds.indexOf(voice.rate) + 1) % speeds.length];
      if (voice.audio) voice.audio.playbackRate = voice.rate; syncVoice();
    });
    card.querySelector('.hck-voice-seek').addEventListener('input', event => {
      const audio = selectVoice(message), ratio = Math.max(0, Math.min(1, Number(event.target.value) / 1000));
      voice.error = '';
      if (Number.isFinite(audio.duration) && audio.duration > 0) { voice.pendingRatio = null; try { audio.currentTime = audio.duration * ratio; } catch {} }
      else { const needsLoad = !voice.loading; voice.pendingRatio = ratio; voice.loading = true; if (needsLoad) { try { audio.load(); } catch {} } }
      syncVoice();
    });
  }
  function stopVoice() {
    for (const item of voiceDownloads.values()) item.controller?.abort();
    voiceDownloads.clear();
    voice.key = ''; voice.loading = false; voice.error = ''; voice.pendingRatio = null;
    if (voice.audio) { try { voice.audio.pause(); voice.audio.removeAttribute('src'); voice.audio.load(); } catch {} }
  }

  // [CHAT-INTERACT v8.59.0] تجميع التفاعلات: كل شخص تفاعل واحد، ونعرض الرمز + العدد
  function reactionsBlock(m) {
    const list = Array.isArray(m.reactions) ? m.reactions : [];
    if (!list.length) return '';
    const groups = new Map();
    for (const item of list) {
      const emoji = String(item?.emoji || '').trim();
      if (!emoji) continue;
      const row = groups.get(emoji) || { emoji, count: 0, mine: false, names: [] };
      row.count += 1;
      if (item.fromMe) row.mine = true;
      if (item.name) row.names.push(item.name);
      groups.set(emoji, row);
    }
    if (!groups.size) return '';
    const chips = [...groups.values()].map((row) => `<span class="hck-react${row.mine ? ' mine' : ''}" data-react="${esc(row.emoji)}" title="${esc(row.names.join(' · ') || 'تفاعل')}">${esc(row.emoji)}<span class="n">${row.count}</span></span>`).join('');
    return `<div class="hck-reactrow">${chips}</div>`;
  }

  // Profile images are transient, scoped to the open chat, and loaded only when visible.
  let avatarGeneration=0,avatarCache=new Map(),avatarQueue=[],avatarActive=0,avatarObserver=null;
  function clearMessageAvatars(){
    avatarGeneration++;avatarObserver?.disconnect();avatarObserver=null;avatarQueue=[];
    for(const row of avatarCache.values())if(row.url)try{URL.revokeObjectURL(row.url)}catch{}
    avatarCache.clear();
  }
  function pumpMessageAvatars(){
    while(avatarActive<4 && avatarQueue.length){
      const task=avatarQueue.shift();if(task.gen!==avatarGeneration)continue;avatarActive++;
      (async()=>{let url='';try{
        const response=await fetch(task.path,{headers:{'x-webapp-token':tokenOf()}});if(!response.ok)throw Error('no picture');
        const blob=await response.blob();if(!blob.size||blob.size>4*1024*1024||!String(blob.type||'').startsWith('image/'))throw Error('invalid picture');
        if(task.gen!==avatarGeneration)return;url=URL.createObjectURL(blob);task.row.url=url;
        for(const node of task.row.nodes)if(node.isConnected){node.innerHTML='<img alt="">';node.classList.add('has-avatar');node.firstElementChild.src=url;}
      }catch{}finally{task.row.nodes.clear();avatarActive--;pumpMessageAvatars()}})();
    }
  }
  function bindMessageAvatar(node,message){
    if(!node||message.fromMe)return;
    const who=String(state.kind==='group'?(message.participant||message.senderKey||''):state.jid).replace(/:(?:device|\d+)@/,'@');
    if(!/^[0-9]{1,30}@(s\.whatsapp\.net|lid)$/i.test(who))return;
    let row=avatarCache.get(who);if(row?.url){node.innerHTML='<img alt="">';node.classList.add('has-avatar');node.firstElementChild.src=row.url;return;}
    if(!row){row={nodes:new Set(),url:''};avatarCache.set(who,row);avatarQueue.push({gen:avatarGeneration,path:typingPicture(who),row});}
    row.nodes.add(node);pumpMessageAvatars();
  }
  const personId=x=>String(x||'').trim().toLowerCase().replace(/:\d+(?=@)/,'').replace(/@c\.us$/,'@s.whatsapp.net');
  function memberDisplayName(member){
    if(member?.name&&member.name!=='عضو'&&!/^[+\d\s().-]+$/.test(member.name))return member.name;
    const ids=new Set([member?.id,...(member?.aliases||[])].map(personId).filter(Boolean));
    const recent=[...state.messages].reverse().find(x=>!x.fromMe&&[x.participant,x.participantAlt,x.senderKey].some(id=>ids.has(personId(id)))&&x.name&&!/^(عضو|[+\d\s().-]+)$/.test(x.name));
    return recent?.name||'عضو';
  }
  function messageName(m){
    const current=String(m.name||'').trim();if(current&&!/^(عضو|[+\d\s().-]+)$/.test(current))return current;
    const ids=[m.participant,m.participantAlt,m.senderKey].map(personId).filter(Boolean);const member=state.mentionMembers?.find(x=>[x.id,...(x.aliases||[])].some(id=>ids.includes(personId(id))));return member ? memberDisplayName(member) : (current||'عضو');
  }
  function profileCircle(m) {
    const who = m.participant || m.senderKey || (m.fromMe ? state.jid : '');
    if (!who && !m.name) return '';
    const label = m.fromMe ? 'أنت' : messageName(m);
    return `<div class="hck-pf" data-pf="${esc(m.id)}" data-member="${esc(m.id)}" title="${esc(label || 'البروفايل')}">${esc((label || '☠').trim().slice(0, 1) || '☠')}</div>`;
  }

  function mentionName(id){
    const member=state.mentionMembers?.find(x=>x.id===id||x.aliases?.includes(id));if(member)return memberDisplayName(member);
    const row=state.messages.find(x=>(x.participant||x.senderKey)===id&&x.name);if(row?.name)return row.name;
    return id.endsWith('@s.whatsapp.net')?'+'+id.split('@')[0]:'عضو';
  }
  function renderMentionText(text,mentions){
    const ids=Array.isArray(mentions)?mentions:[],byNumber=new Map(ids.map(id=>[String(id).split('@')[0],String(id)]));
    const raw=String(text||'');let out='',last=0;for(const match of raw.matchAll(/@(\d{1,30})(?!\d)/g)){const id=byNumber.get(match[1]);if(!id)continue;out+=esc(raw.slice(last,match.index))+'<span class="hck-mention">@'+esc(mentionName(id))+'</span>';last=match.index+match[0].length;}return out+esc(raw.slice(last));
  }
  // Rich WhatsApp controls are a faithful, display-only preview; they do not
  // masquerade as working WhatsApp actions in this client.
  function richBlock(m) {
    const r=m.rich;if(!r || typeof r!=='object' || r.kind==='response')return '';
    const labels={interactive:'رسالة تفاعلية',poll:'تصويت',contact:'جهة اتصال',location:'موقع',event:'مناسبة',product:'منتج',album:'ألبوم',invite:'دعوة مجموعة',phone:'الهاتف'};
    const cut=(v,n=1000)=>String(typeof v==='string'?v:'').slice(0,n);
    const section=(x,card=false)=>{
      const title=cut(x?.title,200),text=cut(x?.text,3500),footer=cut(x?.footer,200);
      const items=Array.isArray(x?.items)?x.items.slice(0,20):[];
      const buttons=Array.isArray(x?.buttons)?x.buttons.slice(0,10):[];
      return `${x?.hasImage?'<div class="hck-rich-image">▧ صورة مرفقة · المعاينة غير متاحة</div>':''}${title?`<div class="hck-rich-title">${esc(title)}</div>`:''}${text && (card||text!==m.text)?`<div class="hck-rich-text">${esc(text)}</div>`:''}${items.map(item=>`<div class="hck-rich-item">${esc(cut(item,300))}</div>`).join('')}${footer?`<div class="hck-rich-footer">${esc(footer)}</div>`:''}${buttons.map(b=>`<div class="hck-rich-button"><span>${esc(cut(b?.label,120))}</span><small>${esc(cut(b?.kind,30))}</small>${Array.isArray(b?.options)&&b.options.length?`<div class="hck-rich-options">${b.options.slice(0,20).map(o=>`<span>· ${esc(cut(o,100))}</span>`).join('')}</div>`:''}</div>`).join('')}`;
    };
    const cards=Array.isArray(r.cards)?r.cards.slice(0,10):[];
    return `<div class="hck-rich" dir="auto"><div class="hck-rich-label">${esc(labels[r.kind]||'رسالة')}</div>${section(r)}${cards.length?`<div class="hck-rich-cards">${cards.map(card=>`<div class="hck-rich-card">${section(card,true)}</div>`).join('')}</div>`:''}${r.kind==='interactive'||r.kind==='poll'?'<div class="hck-rich-note">للعرض فقط · التفاعل من واتساب</div>':''}</div>`;
  }
  function bubble(m) {
    const mine = m.fromMe ? ' me' : '';
    const revoked = Boolean(m.revoked);
    const edited = Boolean(m.edited);
    const kind = (m.type && m.type !== 'text' && !isAudio(m)) ? `<div class="hck-kind">◈ ${esc(labelOf(m))}${m.seconds ? ' · ' + esc(m.seconds) + 'ث' : ''}</div>` : '';
    const reply = m.replyTo ? `<div class="hck-rep">↩ ${esc(m.replyPreview || m.replyTo)}</div>` : '';
    // [EDIT v8.59.1] النص الجديد فوق، والنص القديم تحته في نفس الرسالة
    const original = edited && m.originalText && m.originalText !== m.text
      ? `<div class="hck-orig" title="النص قبل التعديل"><span>قبل التعديل</span>${esc(m.originalText)}</div>`
      : '';
    const editedTag = edited ? `<span class="hck-edited" title="${esc(new Date(Number(m.editedAt) || Date.now()).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }))}">✎ عُدّلت</span>` : '';
    // [TRANSLATE v8.64.0] كانت الفقاعة تُفرَّغ تماماً عند تفعيل الترجمة:
    // m.translated موجود لكن النص فارغ (رسالة قديمة/ترجمة لم تُحفظ) ⇒
    // «الرسالة بتروح وفي الشات بتختفي النص». الآن:
    //   • الترجمة تُعرض إن وُجد نصها، وإلا يُعرض النص الأصلي كما هو.
    //   • لا تُفرَّغ الفقاعة أبداً طالما هناك أي نص.
    const translatedText = String(m.translated?.text || '').trim();
    const hasTranslation = Boolean(m.translated && (translatedText || String(m.text || '').trim()));
    const translatedOf = hasTranslation
      ? `<div class="hck-tr" title="مترجمة تلقائياً"><span>🌐 ${esc(langLabel(m.translated.lang || 'auto'))}</span>${esc(translatedText || m.text || '')}</div>`
      : '';
    // الفقاعة: الترجمة إن وُجدت، وإلا النص الأصلي — ولا حالة فراغ
    const text = hasTranslation
      ? ''
      : (m.text ? `<div class="hck-txt">${renderMentionText(m.text,m.mentions)}</div>${original}` : original);
    const translated = translatedOf;
    // احتياط أخير: رسالة نصية بلا أي نص معروض ⇒ نعرض النص الخام بدل فقاعة فارغة
    const fallbackText = (!hasTranslation && !m.text && !original && m.replyPreview)
      ? `<div class="hck-txt">${esc(m.replyPreview)}</div>`
      : '';
    // الرسالة المحذوفة تبقى كما هي + سطر «حُذفت» فقط
    const deletedLine = revoked
      ? `<div class="hck-rev">🚫 <b>حُذفت هذه الرسالة</b></div>`
      : '';
    const who = (!m.fromMe && (m.name||m.participant))
      ? `<div class="hck-who" data-pf="${esc(m.id)}" data-member="${esc(m.id)}" title="اضغط لفتح بروفايل العضو">◤ ${esc(messageName(m))}</div>`
      : '';
    const dl = !revoked && m.type === 'sticker' ? `<button class="hck-dl" data-sticker-download="${esc(m.id)}">⇩ تنزيل</button>` : (!revoked && !m.fromMe && (m.hasMedia || m.type === 'document')) ? `<button class="hck-dl" data-dl="${esc(m.id)}">⇩ تيليجرام</button>` : '';
    const reactBtn = revoked ? '' : `<button class="hck-rbtn" data-reactbtn="${esc(m.id)}" title="تفاعل بإيموجي">😊</button>`;
    // [EDIT v8.59.1] تعديل رسالتي أنا فقط (واتساب لا يقبل تعديل رسائل الآخرين)
    const aiBtn = (!m.fromMe && !revoked && !m.viewOnce && String(m.text||'').trim()) ? `<button type="button" class="hck-rbtn" data-aibtn="${esc(m.id)}" title="رد بالذكاء الاصطناعي" aria-label="رد بالذكاء الاصطناعي">✦</button>` : '';
    const editBtn = (m.fromMe && !revoked)
      ? `<button type="button" class="hck-rbtn hck-edit-button" data-editbtn="${esc(m.id)}" title="تعديل الرسالة" aria-label="تعديل الرسالة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/></svg></button>`
      : '';
    return `<article class="hck-msg${mine}${m.pending ? ' pending' : ''}${revoked ? ' revoked' : ''}" data-id="${esc(m.id)}" data-preview="${esc((m.text || labelOf(m) || '').slice(0, 110))}">
      <div class="hck-headline">${m.fromMe && String(document.documentElement.dataset.chatDesign||'').startsWith('modern') ? '' : profileCircle(m)}<div style="flex:1;min-width:0">${who}${reply}${kind}</div></div>
      ${text}${translated}${fallbackText}${deletedLine}${mediaBlock(m)}${richBlock(m)}${revoked ? '' : reactionsBlock(m)}
      <div class="hck-meta"><span>${esc(m.time || nowTime())}</span>${editedTag}${dl}${aiBtn}${editBtn}${reactBtn}${ticksFor(m)}</div>
    </article>`;
  }

  /* ───────────────────────────── العرض ───────────────────────────── */
  // [EMPTY-BUBBLE v8.94.1] سجل الشات كان يعرض كل حدث واتساب كفقاعة، فتظهر
  // فقاعات فارغة (ACK، رسائل مقموعة، أحداث بروتوكول). الآن تُخفى الأحداث غير
  // المرئية، ويبقى زر «عرض الأحداث المخفية» لمن يريد رؤية كل شيء.
  const isSilentEvent = (m) => Boolean(m && m.silent) && !m.revoked && !m.hasMedia && !m.thumb;
  function visible() {
    const needle = String(state.filter || '').toLowerCase();
    const base = state.showSilent === true ? state.messages : state.messages.filter((m) => !isSilentEvent(m));
    if (!needle) return base;
    return base.filter((m) => [m.text, m.name, m.type, m.fileName].filter(Boolean).join(' ').toLowerCase().includes(needle));
  }
  /** عدد الأحداث المخفية — لعرضه في زر الشريط */
  function hiddenCount() {
    return state.messages.filter((m) => isSilentEvent(m)).length;
  }
  // Date separators are a display-only part of the optional chat design.
  function chatTimeline(list){
    if(!String(document.documentElement.dataset.chatDesign||'').startsWith('modern'))return list.map(bubble).join('');
    const today=new Date(),yesterday=new Date();yesterday.setDate(today.getDate()-1);let previous='';
    return list.map(message=>{const ts=chatTimestamp(message.ts);if(!ts)return bubble(message);const date=new Date(ts);if(!Number.isFinite(date.getTime()))return bubble(message);const key=date.toDateString();if(key===previous)return bubble(message);previous=key;
      const label=key===today.toDateString()?'اليوم':key===yesterday.toDateString()?'أمس':date.toLocaleDateString('ar',{year:'numeric',month:'long',day:'numeric'});
      return '<div class="hck-day">'+esc(label)+'</div>'+bubble(message);
    }).join('');
  }
  function render(messages, preserveScroll) {
    const body = el('hck-body');
    if (!body) return;
    const beforeBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 140;
    if (Array.isArray(messages)) state.messages = messages;
    state.messages.sort(compareMessages);
    const list = visible();
    if (!list.length) {
      body.innerHTML = state.messages.length
        ? '<div class="hck-empty"><b>∅ لا نتائج</b>جرّب كلمة بحث أخرى.</div>'
        : '<div class="hck-empty"><b>// لا رسائل بعد</b>ستظهر رسائل الأعضاء هنا فور وصولها.<br>أرسل أول رسالة لبدء الاقتحام.</div>';
      return;
    }
    const counter = el('hck-hidden-count');
    if (counter) counter.textContent = String(hiddenCount());
    body.innerHTML = (state.searchContext ? '<div class="hck-archive-gap">عرض نتيجة قديمة؛ قد لا تكون الرسائل بينها وبين الأحدث محمّلة. <button type="button" id="hck-return-latest">العودة للأحدث</button></div>' : '') + (state.archiveHasMore ? '<button type="button" class="hck-older" id="hck-older">تحميل الرسائل الأقدم</button>' : '') + chatTimeline(list);
    el('hck-older')?.addEventListener('click',loadOlder);
    el('hck-return-latest')?.addEventListener('click',()=>{state.searchContext=false;state.messages=state.messages.filter(m=>m.pending);state.archiveHasMore=false;void load(true)});
    avatarObserver?.disconnect();avatarObserver=null;
    if(typeof IntersectionObserver==='function')avatarObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){avatarObserver?.unobserve(entry.target);const message=state.messages.find(m=>String(m.id)===entry.target.dataset.pf);if(message)bindMessageAvatar(entry.target,message)}},{root:body,rootMargin:'120px'});
    body.querySelectorAll('.hck-msg').forEach((node) => {
      const message = state.messages.find((m) => String(m.id) === String(node.dataset.id));
      if (message) {wireMessage(node, message);const avatar=node.querySelector('.hck-pf');if(avatar){if(avatarObserver)avatarObserver.observe(avatar);else bindMessageAvatar(avatar,message)}}
    });
    syncVoice();
    if(el('hck-mentions')&&!el('hck-mentions').hidden)renderMentions();
    const bottom = !preserveScroll || beforeBottom;
    if (bottom) {
      const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 0);
      raf(() => { try { body.scrollTop = body.scrollHeight; } catch { } });
    }
  }

  /* ═════════ [CHAT-INTERACT v8.59.0] نافذة الإيموجيات: القلب أولاً ═════════ */
  const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '💯', '👏', '🤝', '🤔', '😍', '😡', '🥰', '🎉', '💔', '👌', '🤯', '😴', '✅', '❌', '☠️', '💀', '🖤'];

  function openReactionSheet(message) {
    if (!message) return;
    state.reactionTarget = message;
    let bg = el('hck-emojis');
    if (!bg) {
      bg = document.createElement('div');
      bg.id = 'hck-emojis';
      document.body.appendChild(bg);
      bg.addEventListener('click', (event) => { if (event.target === bg) closeReactionSheet(); });
    }
    const mine = (Array.isArray(message.reactions) ? message.reactions : []).find((r) => r.fromMe);
    const preview = String(message.text || labelOf(message) || 'رسالة').slice(0, 90);
    bg.innerHTML = `<div class="he-card">
      <h3>تفاعل بإيموجي</h3>
      <p class="he-sub">// PICK_REACTION · ${esc(message.name || (message.fromMe ? 'أنت' : ''))}</p>
      <div class="he-prev">${esc(preview)}</div>
      <div class="he-grid">${REACTIONS.map((emoji, index) => `<button data-emoji="${esc(emoji)}" class="${index === 0 ? 'first' : ''}" title="${index === 0 ? 'القلب — الأكثر استخداماً' : emoji}">${esc(emoji)}</button>`).join('')}</div>
      <div class="he-acts">
        ${mine ? `<button class="hck-dl" id="he-remove" style="min-height:42px">✕ إزالة تفاعلي (${esc(mine.emoji)})</button>` : ''}
      </div>
    </div>`;
    bg.className = 'open';
    bg.querySelectorAll('[data-emoji]').forEach((button) => {
      button.onclick = () => sendReaction(message, button.dataset.emoji);
    });
    el('he-remove')?.addEventListener('click', () => sendReaction(message, ''));
  }

  function closeReactionSheet() {
    const bg = el('hck-emojis');
    if (bg) bg.className = '';
    state.reactionTarget = null;
  }

  let editDraft=null;
  function closeEditDialog(force=false){
    const d=editDraft;if(!d || (d.busy&&!force))return;
    editDraft=null;d.root.remove();const bubble=d.opener?.closest('.hck-msg');if(bubble)delete bubble.dataset.skip;if(d.opener?.isConnected)try{d.opener.focus({preventScroll:true})}catch{}
  }
  function editMessage(message,opener){
    if(!message?.fromMe||message.revoked){toast('يمكن تعديل رسائلك فقط');return;}
    closeEditDialog(true);const epoch=state.scopeEpoch,root=document.createElement('div');let current=String(message.text||'');
    root.id='hck-edit-dialog';root.className='hck-edit-overlay';
    root.innerHTML='<section class="hck-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="hck-edit-title"><div class="hck-edit-head"><div><h2 id="hck-edit-title">تعديل الرسالة</h2><p>عدّل النص ثم احفظه في واتساب. قد يرفض واتساب تعديل الرسائل القديمة.</p></div><button type="button" class="hck-edit-close" data-edit-close aria-label="إغلاق">×</button></div><label class="hck-edit-label" for="hck-edit-text">نص الرسالة</label><textarea id="hck-edit-text" dir="auto" maxlength="3500" rows="5"></textarea><div class="hck-edit-foot"><span>التعديل لرسائلك فقط</span><span data-edit-count></span></div><p class="hck-edit-status" role="status" aria-live="polite"></p><div class="hck-edit-actions"><button type="button" data-edit-cancel>إلغاء</button><button type="button" data-edit-save>حفظ التعديل</button></div></section>';
    el('hck-bg').appendChild(root);const input=root.querySelector('textarea'),save=root.querySelector('[data-edit-save]'),status=root.querySelector('.hck-edit-status'),d=editDraft={root,opener,epoch,busy:false};input.value=current;
    const count=()=>{root.querySelector('[data-edit-count]').textContent=input.value.length+' / 3500';};input.addEventListener('input',count);count();
    root.querySelector('[data-edit-close]').onclick=()=>closeEditDialog();root.querySelector('[data-edit-cancel]').onclick=()=>closeEditDialog();root.onclick=e=>{if(e.target===root)closeEditDialog()};
    root.addEventListener('keydown',event=>{if(event.key!=='Tab')return;const controls=[...root.querySelectorAll('button:not(:disabled),textarea:not(:disabled)')];if(!controls.length)return;const index=controls.indexOf(document.activeElement);if(event.shiftKey&&index===0){event.preventDefault();controls.at(-1).focus()}else if(!event.shiftKey&&index===controls.length-1){event.preventDefault();controls[0].focus()}});
    save.onclick=async()=>{
      if(d.busy)return;const body=input.value.trim();status.textContent='';
      if(!body){status.textContent='اكتب نص الرسالة أولاً.';input.focus();return;}
      if(body.length>3500){status.textContent='الحد الأقصى 3500 حرف.';input.focus();return;}
      if(body===current.trim()&&!d.unsynced){closeEditDialog();return;}
      d.busy=true;root.querySelectorAll('button,textarea').forEach(node=>node.disabled=true);save.textContent='جارٍ الحفظ…';
      try{
        const out=await api('/api/wa/chat/edit',{jid:state.jid,id:message.id,text:body,phoneNumber:state.phoneNumber});
        if(editDraft!==d || epoch!==state.scopeEpoch)return;
        const updated=state.messages.find(m=>String(m.id)===String(message.id));
        if(updated){if(!updated.edited)updated.originalText=current||updated.text||null;updated.text=body;updated.edited=true;updated.editedAt=Date.now();}
        current=body;d.unsynced=out.synced!==true;render(state.messages,true);if(out.synced===true){setNote('🟢 أُرسل التعديل إلى واتساب','ok');closeEditDialog(true);}else{d.busy=false;root.querySelectorAll('button,textarea').forEach(node=>node.disabled=false);save.textContent='حفظ التعديل';status.textContent='حُفظ التعديل محلياً فقط، ولم يتزامن مع واتساب. '+(out.message||'');setNote('⚠️ حُفظ محلياً فقط؛ لم يتزامن مع واتساب','warn');}
      }catch(error){if(editDraft===d&&epoch===state.scopeEpoch)status.textContent='تعذّر التعديل: '+error.message+'؛ راجع واتساب قبل إعادة المحاولة.';}
      finally{if(editDraft===d){d.busy=false;root.querySelectorAll('button,textarea').forEach(node=>node.disabled=false);save.textContent='حفظ التعديل';}}
    };
    input.focus();input.setSelectionRange(input.value.length,input.value.length);
  }

  async function sendReaction(message, emoji) {
    if (!message) return;
    const target = message;
    closeReactionSheet();
    // تفاؤلي: نحدّث الرسالة فوراً حتى لا يبدو الزر ميتاً
    const list = Array.isArray(target.reactions) ? target.reactions.filter((r) => !r.fromMe) : [];
    if (emoji) list.push({ emoji, fromMe: true, at: Date.now() });
    target.reactions = list;
    render(state.messages, true);
    try {
      const out = await api('/api/wa/chat/react', { jid: state.jid, id: target.id, emoji, phoneNumber: state.phoneNumber });
      if (Array.isArray(out.reactions)) { target.reactions = out.reactions; render(state.messages, true); }
      setNote(emoji ? '🟢 أُرسل التفاعل ' + emoji : '🟡 أُزيل تفاعلك', 'ok');
    } catch (error) {
      target.reactions = (Array.isArray(target.reactions) ? target.reactions : []).filter((r) => !r.fromMe);
      render(state.messages, true);
      toast('تعذّر التفاعل: ' + error.message);
      setNote('❌ ' + error.message, 'err');
    }
  }

  let stickerSoundPlayer=null,stickerSoundKey='';
  function stopStickerSound(){if(stickerSoundPlayer){try{stickerSoundPlayer.pause();stickerSoundPlayer.removeAttribute('src');stickerSoundPlayer.load()}catch{}}stickerSoundPlayer=null;stickerSoundKey='';}
  async function playStickerSound(message,button){
    if(stickerSoundPlayer && stickerSoundKey===message.id && !stickerSoundPlayer.paused){stopStickerSound();button.textContent='🔊 تشغيل الصوت';return;}
    stopStickerSound();
    const query=new URLSearchParams({jid:state.jid,id:message.id,sourceNumberId:state.sourceNumberId});if(tokenOf())query.set('token',tokenOf());
    const path='/api/wa/chat/sticker-audio?'+query;const url=typeof window.BOT_API_URL==='function'?window.BOT_API_URL(path):path;
    const audio=new Audio(url);stickerSoundPlayer=audio;stickerSoundKey=message.id;button.textContent='⏸ إيقاف الصوت';
    audio.onended=()=>{if(stickerSoundPlayer===audio){stopStickerSound();if(button.isConnected)button.textContent='🔊 تشغيل الصوت'}};
    audio.onerror=()=>{if(stickerSoundPlayer===audio){stopStickerSound();if(button.isConnected)button.textContent='🔊 تشغيل الصوت';setNote('الصوت لم يعد متاحاً محلياً','warn')}};
    try{await audio.play()}catch{stopStickerSound();button.textContent='🔊 تشغيل الصوت';setNote('تعذّر تشغيل صوت الملصق','warn')}
  }
  function wireMessage(node, message) {
    longPress(node, message);
    wireVoice(node, message);
    node.addEventListener('click',event=>{if(node.dataset.skip){event.preventDefault();event.stopImmediatePropagation()}},true);
    node.onclick = (event) => {
      // Reply is selected by a right swipe, not by an accidental tap.
      if (node.dataset.skip) return;
    };
    node.querySelector('[data-aibtn]')?.addEventListener('click',event=>{event.stopPropagation();openChatAi(message,true)});
    node.querySelector('[data-readers]')?.addEventListener('click',event=>{event.stopPropagation();void openReaders(message)});
    // [EDIT v8.59.1] تعديل رسالتي: نكتب النص الجديد ويبقى القديم ظاهراً تحته
    node.querySelectorAll('[data-editbtn]').forEach((button) => button.addEventListener('click', (event) => {
      event.stopPropagation();
      node.dataset.skip = '1';
      editMessage(message, button);
      setTimeout(() => { delete node.dataset.skip; }, 420);
    }));
    // زر التفاعل السريع داخل الفقاعة
    node.querySelectorAll('[data-reactbtn]').forEach((button) => button.addEventListener('click', (event) => {
      event.stopPropagation();
      node.dataset.skip = '1';
      openReactionSheet(message);
      setTimeout(() => { delete node.dataset.skip; }, 420);
    }));
    // الضغط على التفاعل الظاهر = تفاعل/إزالة سريعة بنفس الإيموجي
    node.querySelectorAll('[data-react]').forEach((chip) => chip.addEventListener('click', (event) => {
      event.stopPropagation();
      const emoji = chip.dataset.react || '';
      const mine = (Array.isArray(message.reactions) ? message.reactions : []).some((r) => r.fromMe && r.emoji === emoji);
      sendReaction(message, mine ? '' : emoji);
    }));
    // دائرة البروفايل بجانب الرسالة
    node.querySelectorAll('[data-pf]').forEach((label) => label.addEventListener('click', (event) => {
      event.stopPropagation();
      node.dataset.skip = '1';
      openMemberSheet(message);
      setTimeout(() => { delete node.dataset.skip; }, 420);
    }));
    node.querySelectorAll('[data-media][data-kind]').forEach((media) => media.addEventListener('click', (event) => {
      event.stopPropagation();
      if(message.type==='sticker')void openStickerPopup(message);else openLightbox(media.getAttribute('src'), media.dataset.kind);
    }));
    node.querySelectorAll('[data-sticker-download]').forEach(button=>button.addEventListener('click',event=>{event.stopPropagation();void downloadSticker(message,button)}));
    node.querySelectorAll('[data-sticker-sound]').forEach(button=>button.addEventListener('click',event=>{event.stopPropagation();void playStickerSound(message,button)}));
    node.querySelectorAll('[data-dl]').forEach((button) => button.addEventListener('click', (event) => {
      event.stopPropagation();
      sendToTelegram(button, message.id);
    }));
  }

  function longPress(node, message) {
    let timer=null,fired=false,startX=0,startY=0,pointerId=null,swipe=false,moved=false;
    const open=()=>{fired=true;try{openMemberSheet(message)}catch{}};
    const cancel=()=>{if(timer){clearTimeout(timer);timer=null}};
    const reset=()=>{node.style.transform='';node.classList.remove('swiping')};
    const start=event=>{
      if(event.pointerType==='mouse'&&event.button!==0)return;
      if(event.target.closest?.('button,a,input,video,audio,[data-pf],.hck-voice,.hck-react'))return;
      cancel();reset();fired=false;swipe=false;moved=false;pointerId=event.pointerId;startX=event.clientX||0;startY=event.clientY||0;timer=setTimeout(open,440);
    };
    const move=event=>{
      if(pointerId===null||event.pointerId!==pointerId||fired)return;
      const dx=(event.clientX||0)-startX,dy=(event.clientY||0)-startY;
      if(Math.hypot(dx,dy)>12){cancel();moved=true}
      if(dx>12&&dx>Math.abs(dy)*1.3){swipe=true;node.classList.add('swiping');node.style.transform=`translateX(${Math.min(70,dx)}px)`}
      else if(swipe){swipe=false;reset()}
    };
    const end=event=>{
      if(pointerId===null||event.pointerId!==pointerId)return;
      const dx=(event.clientX||0)-startX,dy=(event.clientY||0)-startY;
      const shouldReply=swipe&&!fired&&dx>=48&&dx>Math.abs(dy)*1.3;cancel();reset();pointerId=null;
      if(shouldReply){setReply({id:message.id,preview:node.dataset.preview,type:message.type});try{navigator.vibrate?.(15)}catch{}}
      if(shouldReply||fired||moved){node.dataset.skip='1';setTimeout(()=>{delete node.dataset.skip},400);try{event.preventDefault()}catch{}}
    };
    node.addEventListener('pointerdown',start);node.addEventListener('pointermove',move,{passive:true});node.addEventListener('pointerup',end);
    node.addEventListener('pointercancel',()=>{cancel();reset();pointerId=null});
    node.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse'){cancel();reset();pointerId=null}});
    node.addEventListener('contextmenu',event=>{event.preventDefault();cancel();reset();fired=true;openMemberSheet(message)});
  }

  function openLightbox(src, kind) {
    if (!src) return;
    try {
      const box = document.createElement('div');
      box.className = 'hck-lb';
      const node = document.createElement(kind === 'video' ? 'video' : 'img');
      node.src = src;
      if (kind === 'video') node.controls = true;
      box.appendChild(node);
      box.onclick = () => box.remove();
      document.body.appendChild(box);
    } catch { }
  }

  /* ───────────────────────── بطاقة العضو ───────────────────────── */
  const VIO = { warned: 'تحذير', kicked: 'طرد', deleted: 'حذف رسالة', join: 'انضمام', left: 'خروج' };
  function fmtDate(ts) {
    try {
      const n = Number(ts);
      const d = new Date(Number.isFinite(n) && n > 0 && n < 1e12 ? n * 1000 : ts);
      return d.toLocaleDateString('ar', { day: '2-digit', month: 'short' }) + ' · ' + d.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  }
  // [CHAT-OPTIONS v8.62.0] يربط زراً في الترويسة مباشرةً + تفويضاً على الحاوية،
  // ويُرجع دالة لإعادة الربط. لا يفشل لو كان العنصر مفقوداً وقت البناء.
  function bindHeaderButton(id, handler) {
    const attach = () => {
      const node = el(id) || document.getElementById(id);
      if (!node) return false;
      node.onclick = (event) => { try { event?.preventDefault?.(); } catch { } handler(); };
      node.style.pointerEvents = 'auto';
      return true;
    };
    if (!attach()) setTimeout(attach, 120);
    const layer = document.querySelector('.hck-head') || document;
    if (layer && layer.addEventListener) {
      layer.addEventListener('click', (event) => {
        const hit = event?.target?.closest?.('#' + id);
        if (hit) handler();
      });
    }
    return attach;
  }

  function memberShell(inner, shellId = 'hck-member', tag = 'MEMBER_INTEL') {
    let bg = el(shellId);
    if (!bg) {
      bg = document.createElement('div');
      bg.id = shellId;
      document.body.appendChild(bg);
    }
    // [CHAT-OPTIONS v8.62.0] class ثابت + display صريح: البطاقة تظهر حتى لو
    // فشل أي CSS خارجي أو تغيّر ترتيب الحقن.
    bg.classList.add('hm-overlay');
    bg.style.display = 'block';
    try { document.body.classList.add('hck-sheet-open'); } catch { }
    bg.innerHTML = `<div class="hm-shell">
      <div class="hm-top"><button class="hm-x" data-close="${esc(shellId)}" aria-label="إغلاق">✕</button>
        <div class="hm-tag">// ${esc(tag)} · WhatsApp</div><span style="font-size:15px">◈</span></div>
      <div class="hm-scroll" id="${esc(shellId)}-scroll">${inner}</div>
      <div class="hm-acts" id="${esc(shellId)}-acts"></div>
    </div>`;
    bg.className = 'open';
    bg.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.dataset.close === 'hck-group') closeGroupSheet();
        else if (button.dataset.close === 'hck-chatopts') closeOptionsSheet();
        else closeMemberSheet();
      });
    });
    return bg;
  }
  function closeMemberSheet() { state.memberRequest += 1; const bg = el('hck-member'); if (bg) { bg.className = 'hm-overlay'; bg.style.display = 'none'; } releaseBody(); }
  // [GROUP-PROFILE v8.59.0] بطاقة المجموعة مستقلة عن بطاقة العضو
  function closeGroupSheet() { const bg = el('hck-group'); if (bg) { bg.className = 'hm-overlay'; bg.style.display = 'none'; } releaseBody(); }
  function releaseBody() {
    const anyOpen = ['hck-member', 'hck-group', 'hck-chatopts'].some((id) => el(id)?.style?.display === 'block');
    if (!anyOpen) { try { document.body.classList.remove('hck-sheet-open'); } catch { } }
  }
  // [CHAT-OPTIONS v8.60.0] ورقة خيارات المحادثة (ترجمة/سبام/صورة البروفايل)
  function closeOptionsSheet() { const bg = el('hck-chatopts'); if (bg) { bg.className = 'hm-overlay'; bg.style.display = 'none'; } releaseBody(); }

  // إجراءات صورة البروفايل من ورقة الخيارات — تعمل للفردي والمجموعة
  async function chatOptionsAction(action, button) {
    const disabled = Boolean(button?.disabled);
    if (disabled) return;
    if (button) button.disabled = true;
    try {
      if (action === 'pic-telegram') {
        const out = await api('/api/wa/chat/profile/pic/telegram', { jid: state.jid, phoneNumber: state.phoneNumber, name: state.name });
        sheetMsg(out.message || '✅ أُرسلت صورة البروفايل', 'ok', 'hck-opts-msg');
      } else if (action === 'diag') {
        const out = await api('/api/wa/chat/diag?jid=' + encodeURIComponent(state.jid));
        const lines = [
          `المحادثة: ${out.jid}`,
          `chatExists: ${out.chatExists ? 'نعم' : 'لا'}`,
          `requestUid: ${out.requestUid} · canonUid: ${out.canonUid} · owner: ${out.ownerUid}`,
          `canonFn: ${out.canonFn ? 'موجود' : 'مفقود'}`,
          `لغة الواردة: ${out.incomingLanguage || 'معطّلة'}`,
          `لغات الصادرة: ${(out.outgoingLanguages || []).join(', ') || 'معطّلة'}`,
          `آخر ${out.lastMessages?.length || 0} رسالة:`,
          ...(out.lastMessages || []).map((row) => `  • ${row.fromMe ? 'أنا' : 'هم'} | ${row.translated ? 'مترجمة' : 'أصلية'} | ${row.text || '(بلا نص)'}`),
        ];
        toast(lines.join('\n'));
      } else if (action === 'pic-download') {
        const url = '/api/wa/chat/profile/pic?jid=' + encodeURIComponent(state.jid) +
          '&sourceNumberId=' + encodeURIComponent(state.sourceNumberId) + '&token=' + encodeURIComponent(tokenOf()) + '&v=' + Date.now() +
          (state.phoneNumber ? '&phoneNumber=' + encodeURIComponent(state.phoneNumber) : '');
        const response = await fetch(url, { headers: { 'x-webapp-token': tokenOf() } });
        if (!response.ok) throw Error('لا توجد صورة بروفايل ظاهرة لهذا الحساب');
        const blob = await response.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'profile-' + String(state.jid).split('@')[0] + '.jpg';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
        sheetMsg('✅ جارٍ تنزيل الصورة', 'ok', 'hck-opts-msg');
      }
    } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-opts-msg'); }
    finally { if (button) button.disabled = false; }
  }

  function memberBody(card, id) {
    const face = card.pictureUrl
      ? `<img src="${esc(card.pictureUrl + (card.pictureUrl.includes('?')?'&':'?') + 'token=' + encodeURIComponent(tokenOf()))}" alt="">`
      : '<span>☠</span>';
    const badge = (text, cls) => `<span class="hm-badge ${cls || ''}">${esc(text)}</span>`;
    const badges = [
      card.isSuperAdmin ? badge('👑 OWNER · مالك', 'gold') : card.isAdmin ? badge('🛡 ADMIN · مشرف', 'ok') : badge('◇ MEMBER · عضو'),
      card.isMe ? badge('أنت', 'ok') : '',
      card.isBot ? badge('BOT', 'bad') : '',
      card.warnings ? badge('⚠ ' + card.warnings + ' تحذير', 'bad') : '',
    ].filter(Boolean).join('');
    const number = card.number ? '+' + card.number : (card.id || id || '—');
    const violations = card.guardIsolationPending ? '<div class="hm-empty">سجل الحماية غير متاح حتى اكتمال عزل الرقم</div>' : (card.violations || []).length
      ? card.violations.map((v) => `<div class="hm-vio"><b>${esc(VIO[v.kind] || v.kind || 'حدث')}</b><div style="flex:1">${esc(v.reason || v.text || '—')}</div><span>${esc(fmtDate(v.at))}</span></div>`).join('')
      : '<div class="hm-empty">لا سجل مخالفات — الملف نظيف ✔</div>';
    return `
      <div class="hm-hero">
        <div class="hm-ring"><div class="hm-face">${face}</div></div>
        <div class="hm-name">${esc(card.name || 'عضو مجهول')}</div>
        <div class="hm-num">${esc(number)}</div>
        <div class="hm-badges">${badges}</div>
      </div>
      <div class="hm-sec">
        <h4><span>◇ IDENT</span><span>${esc(card.jid || state.jid)}</span></h4>
        <div class="hm-kv"><b>المعرّف</b><span>${esc(id || card.id || '—')}</span></div>
        <div class="hm-kv"><b>الانضمام</b><span>${esc(card.joinedAt ? fmtDate(card.joinedAt) : '—')}</span></div>
        <div class="hm-kv"><b>حجم المجموعة</b><span>${esc(card.size || '—')}</span></div>
      </div>
      ${card.about ? `<div class="hm-sec"><h4><span>◇ STATUS</span><span>الوصف</span></h4><div class="hm-about">${esc(card.about)}</div></div>` : ''}
      <div class="hm-sec"><h4><span>◇ RECORD</span><span>${(card.violations || []).length}</span></h4>${violations}
        ${card.kickedBefore ? '<div class="hm-empty" style="margin-top:8px;color:#ff8b99">سبق تسجيل طرد هذا العضو</div>' : ''}</div>
      <div class="hm-msg" id="hm-msg"></div>`;
  }
  function memberActions(card) {
    return `
      <button class="hm-btn acid" data-act="to-telegram">📩 أرسل البروفايل لتيليجرام</button>
      <button class="hm-btn" data-act="copy-pic">🖼️ انسخ صورته لي</button>
      <button class="hm-btn" data-act="copy-name">✏️ انسخ اسمه لي</button>
      ${card.isAdmin && !card.isSuperAdmin ? '<button class="hm-btn" data-act="demote">⬇️ أنزل من الإشراف</button>' : '<button class="hm-btn" data-act="promote">⬆️ ارفع مشرفاً</button>'}
      <button class="hm-btn kick" data-act="kick">🚪 اطرد من المجموعة</button>`;
  }
  function sheetMsg(text, kind, target = 'hm-msg') {
    const node = el(target);
    if (!node) return;
    node.className = 'hm-msg on ' + (kind === 'err' ? 'err' : 'ok');
    node.textContent = text;
  }
  /* ═════════ [GROUP-PROFILE v8.59.0] بروفايل المجموعة + خياراتها ═════════ */
  // فوق مكان «الهيك العظمي» تظهر صورة المجموعة، والضغط عليها يفتح هذه البطاقة:
  // خيارات واتساب الحقيقية (إرسال/تعديل معلومات المجموعة، قبول الأعضاء،
  // الوصف، رابط الدعوة) + الحماية + قائمة الأعضاء + مغادرة المجموعة.
  async function openGroupProfile() {
    if (!state.jid) return;
    if (state.kind === 'direct') {
      if (window.ChatsUI && window.ChatsUI.openSettings) window.ChatsUI.openSettings(state.jid,state.sourceNumberId);
      return;
    }
    state.groupProfileRequest = (state.groupProfileRequest || 0) + 1;
    const request = state.groupProfileRequest;
    memberShell('<div class="hm-load"><div class="hm-scan"></div><div>// جارٍ قراءة بروفايل المجموعة…</div></div>', 'hck-group', 'GROUP_PROFILE');
    try {
      const out = await api('/api/wa/chat/group/profile', { jid: state.jid, phoneNumber: state.phoneNumber });
      if (request !== state.groupProfileRequest) return;
      state.groupProfile = out;
      memberShell(groupProfileBody(out), 'hck-group', 'GROUP_PROFILE');
      const acts = el('hck-group-acts');
      if (acts) acts.innerHTML = groupProfileActions(out);
      acts?.querySelectorAll('[data-act]').forEach((button) => {
        button.onclick = () => groupProfileAction(button.dataset.act, button, out);
      });
      const scroll = el('hck-group-scroll');
      scroll?.querySelectorAll('[data-toggle]').forEach((node) => {
        node.onclick = () => toggleGroupOption(node, out);
      });
      scroll?.querySelectorAll('[data-member-id]').forEach((node) => {
        node.onclick = () => {
          closeMemberSheet();
          const message = state.messages.find((m) => (m.participant || m.senderKey) === node.dataset.memberId);
          if (message) openMemberSheet(message);
          else toast('لا توجد رسالة من هذا العضو بعد — أرسل له داخل القائمة');
        };
      });
    } catch (error) {
      if (request !== state.groupProfileRequest) return;
      memberShell(`<div class="hm-sec"><h4><span>◇ ERROR</span><span>فشل</span></h4><div class="hm-empty" style="color:#ff8fb0">${esc(error.message)}</div></div>`, 'hck-group', 'GROUP_PROFILE');
    }
  }

  // [TRANSLATE v8.60.0] اسم عربي قصير للغة
  const LANG_NAMES = { ar: 'العربية', en: 'الإنجليزية', fr: 'الفرنسية', de: 'الألمانية', es: 'الإسبانية',
    it: 'الإيطالية', pt: 'البرتغالية', tr: 'التركية', ru: 'الروسية', zh: 'الصينية', ja: 'اليابانية',
    ko: 'الكورية', hi: 'الهندية', ur: 'الأردية', fa: 'الفارسية', id: 'الإندونيسية', sw: 'السواحيلية',
    am: 'الأمهرية', so: 'الصومالية', bn: 'البنغالية' };
  const langLabel = (code) => LANG_NAMES[String(code || '').toLowerCase()] || String(code || '—');

  /* [CHAT-OPTIONS v8.60.0] «خيارات المحادثة»: ترجمة الرسائل الواردة بلغة واحدة،
     وترجمة رسائلي الصادرة إلى لغة أو أكثر، وزر السبام. تعمل في الفردي والمجموعة
     لأنها تعتمد على jid فقط. */
  let optionsState = null;
  async function openChatOptions() {
    if (!state.jid) return;
    optionsState = { langs: [], incoming: { enabled: false, lang: null }, outgoing: { enabled: false, langs: [] }, spam: { count: 5, text: '' } };
    memberShell('<div class="hm-load"><div class="hm-scan"></div><div>// جارٍ قراءة إعدادات المحادثة…</div></div>', 'hck-chatopts', 'CHAT_OPTIONS');
    try {
      const out = await api('/api/wa/chat/options?jid=' + encodeURIComponent(state.jid));
      optionsState.langs = out.languages || [];
      optionsState.incoming = out.options.incoming || optionsState.incoming;
      optionsState.outgoing = out.options.outgoing || optionsState.outgoing;
      optionsState.spam.count = out.options.spam?.lastCount || 5;
      optionsState.spam.text = out.options.spam?.lastText || '';
    } catch (error) { toast('❌ ' + error.message); return; }
    renderChatOptions();
  }

  function renderChatOptions() {
    const st = optionsState;
    const langSelect = (id, value, multiple) => `<select id="${id}" ${multiple ? 'multiple size="6"' : ''} class="hm-input">
      ${st.langs.map((row) => `<option value="${esc(row.code)}" ${(multiple ? st.outgoing.langs.includes(row.code) : value === row.code) ? 'selected' : ''}>${esc(row.name || langLabel(row.code))}</option>`).join('')}
    </select>`;
    memberShell(`
      <div class="hm-sec"><h4><span>◇ TRANSLATE_IN</span><span>ترجمة الواردة</span></h4>
        ${toggleRow('in.on', 'ترجمة الرسائل الواردة', 'كل رسالة غير لغتك تصل مترجمة', st.incoming.enabled)}
        <label class="hm-lbl">اللغة التي أريد استلام الرسائل بها</label>
        ${langSelect('in-lang', st.incoming.lang, false)}
        <div class="hm-hint">عند التفعيل: الرسالة غير العربية تُترجم قبل عرضها، ويظهر الأصل تحتها.</div>
      </div>
      <div class="hm-sec"><h4><span>◇ TRANSLATE_OUT</span><span>ترجمة رسائلي</span></h4>
        ${toggleRow('out.on', 'ترجمة رسائلي قبل الإرسال', 'تُرسل بلغات مختارة (حتى 4)', st.outgoing.enabled)}
        <label class="hm-lbl">لغات الإرسال (اضغط Ctrl لاختيار أكثر من لغة)</label>
        ${langSelect('out-langs', null, true)}
      </div>
      <div class="hm-sec"><h4><span>◇ SPAM</span><span>تكرار رسالة</span></h4>
        <label class="hm-lbl">العدد (1 – 50)</label>
        <input id="spam-count" class="hm-input" type="number" min="1" max="50" value="${esc(String(st.spam.count || 5))}">
        <label class="hm-lbl">الرسالة</label>
        <textarea id="spam-text" class="hm-input" rows="3">${esc(st.spam.text || '')}</textarea>
        <button class="hm-btn acid" id="spam-send">🚀 أرسل الرسالة بالعدد المطلوب</button>
      </div>
      <div class="hm-msg" id="hck-opts-msg"></div>`,
      'hck-chatopts', 'CHAT_OPTIONS');
    const root = el('hck-chatopts');
    if (!root) return;
    const acts = el('hck-chatopts-acts');
    if (acts) {
      acts.innerHTML = [
        '<button class="hm-btn acid" id="opts-save">💾 حفظ إعدادات الترجمة</button>',
        '<button class="hm-btn" id="opts-close">✕ إغلاق</button>',
        '<button class="hm-btn" data-act="pic-telegram">📩 أرسل صورة البروفايل لتيليجرام</button>',
        '<button class="hm-btn" data-act="pic-download">⬇ تنزيل صورة البروفايل</button>',
        '<button class="hm-btn" data-act="diag">🩺 فحص الترجمة والرسائل</button>',
      ].join('');
      const saveBtn = acts.querySelector('#opts-save');
      if (saveBtn) saveBtn.onclick = () => saveChatOptions();
      const closeBtn = acts.querySelector('#opts-close');
      if (closeBtn) closeBtn.onclick = () => closeOptionsSheet();
      acts.querySelectorAll('[data-act]').forEach((button) => {
        button.onclick = () => chatOptionsAction(button.dataset.act, button);
      });
    }
    // [CHAT-OPTIONS v8.62.0] أي عنصر مفقود لا يوقف بناء البطاقة
    const pick = (selector) => { try { return root.querySelector(selector); } catch { return null; } };
    const inToggle = pick('[data-toggle="in.on"]');
    if (inToggle) inToggle.onclick = (event) => {
      optionsState.incoming.enabled = !optionsState.incoming.enabled;
      event.currentTarget.classList.toggle('on', optionsState.incoming.enabled);
    };
    const outToggle = pick('[data-toggle="out.on"]');
    if (outToggle) outToggle.onclick = (event) => {
      optionsState.outgoing.enabled = !optionsState.outgoing.enabled;
      event.currentTarget.classList.toggle('on', optionsState.outgoing.enabled);
    };
    const inLang = pick('#in-lang');
    if (inLang) inLang.onchange = (event) => { optionsState.incoming.lang = event.target.value; };
    const outLangs = pick('#out-langs');
    if (outLangs) outLangs.onchange = (event) => {
      optionsState.outgoing.langs = Array.from(event.target.selectedOptions).map((o) => o.value).slice(0, 4);
    };
    const spamBtn = pick('#spam-send');
    if (spamBtn) spamBtn.onclick = () => runSpam(root);
  }

  async function saveChatOptions() {
    try {
      const out = await api('/api/wa/chat/options', {
        jid: state.jid,
        incoming: { enabled: optionsState.incoming.enabled, lang: optionsState.incoming.lang },
        outgoing: { enabled: optionsState.outgoing.enabled, langs: optionsState.outgoing.langs },
      });
      sheetMsg('✅ حُفظت إعدادات الترجمة', 'ok', 'hck-opts-msg');
      optionsState.incoming = out.options.incoming;
      optionsState.outgoing = out.options.outgoing;
    } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-opts-msg'); }
  }

  async function runSpam(root) {
    const count = Number(root.querySelector('#spam-count')?.value || 0);
    const text = String(root.querySelector('#spam-text')?.value || '').trim();
    if (!text) { sheetMsg('❌ اكتب الرسالة أولاً', 'err', 'hck-opts-msg'); return; }
    if (!count || count < 1 || count > 50) { sheetMsg('❌ العدد من 1 إلى 50', 'err', 'hck-opts-msg'); return; }
    const button = root.querySelector('#spam-send');
    button.disabled = true;
    button.textContent = '⏳ جارٍ الإرسال…';
    try {
      const out = await api('/api/wa/chat/spam', { jid: state.jid, text, count, phoneNumber: state.phoneNumber });
      sheetMsg(`✅ أُرسلت ${out.sent} من ${out.requested} رسالة`, 'ok', 'hck-opts-msg');
      optionsState.spam = { count, text };
      load(true);
    } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-opts-msg'); }
    finally {
      if (button) { button.disabled = false; button.textContent = '🚀 أرسل الرسالة بالعدد المطلوب'; }
    }
  }

  function toggleRow(key, label, hint, on) {
    return `<div class="hm-toggle"><div><b>${esc(label)}</b><small>${esc(hint || '')}</small></div>
      <div class="hm-sw${on ? ' on' : ''}" data-toggle="${esc(key)}" role="switch" aria-checked="${on ? 'true' : 'false'}"></div></div>`;
  }

  function groupProfileBody(profile) {
    const name = profile.name || state.name || 'المجموعة';
    const picture = `/api/wa/chat/group/pic?jid=${encodeURIComponent(state.jid)}&sourceNumberId=${encodeURIComponent(state.sourceNumberId)}&token=${encodeURIComponent(tokenOf())}&v=${Date.now()}`;
    const admins = (profile.members || []).filter((m) => m.isAdmin).slice(0, 12);
    const badge = (text, cls) => `<span class="hm-badge ${cls || ''}">${esc(text)}</span>`;
    const memberRows = (profile.members || []).slice(0, 60).map((member) => `
      <div class="hm-kv" data-member-id="${esc(member.id)}" style="cursor:pointer">
        <b>${esc(member.name || (member.number ? '+' + member.number : member.id))}</b>
        <span>${member.isSuperAdmin ? '👑' : member.isAdmin ? '🛡' : (member.number ? '+' + esc(member.number) : esc(member.id))}</span>
      </div>`).join('') || '<div class="hm-empty">لا أعضاء ظاهرين</div>';
    return `
      <div class="hm-hero">
        <div class="hm-ring"><div class="hm-face" id="hm-group-face"><span style="font-size:44px">☠</span></div></div>
        <div class="hm-name">${esc(name)}</div>
        <div class="hm-num">${esc(profile.memberCount || 0)} عضو · ${esc(profile.adminCount || 0)} مشرف</div>
        <div class="hm-badges">
          ${profile.isAdmin ? badge('🛡 أنت مشرف', 'ok') : badge('◇ عضو')}
          ${profile.connected === false ? badge('⚠ غير متصل', 'bad') : badge('LIVE', 'ok')}
          ${profile.approvalMode ? badge('موافقة المشرف', 'gold') : ''}
        </div>
      </div>
      ${profile.description ? `<div class="hm-sec"><h4><span>◇ DESC</span><span>الوصف</span></h4><div class="hm-about">${esc(profile.description)}</div></div>` : ''}
      <div class="hm-sec"><h4><span>◇ OPTIONS</span><span>خيارات المجموعة</span></h4>
        ${toggleRow('announcement', 'إرسال الرسائل', 'المشرفون فقط يرسلون عند التشغيل', profile.announcement)}
        ${toggleRow('locked', 'تعديل معلومات المجموعة', 'المشرفون فقط يعدّلون الاسم والوصف', profile.locked)}
        ${toggleRow('approvalMode', 'قبول الأعضاء الجدد', 'يتطلب موافقة مشرف', profile.approvalMode)}
      </div>
      ${profile.guardIsolationPending ? '<div class="hm-sec">إعدادات الحماية لم تُعزل للرقم بعد ولا يمكن تعديلها من هنا.</div>' : ''}
      ${profile.guard ? `<div class="hm-sec"><h4><span>◇ GUARD</span><span>الحماية</span></h4>
        ${toggleRow('guard.enabled', 'حماية المجموعة', 'الحذف/التحذير/الطرد الآلي', profile.guard.enabled)}
        ${toggleRow('guard.linkGuard', 'منع الروابط', 'حذف روابط واتساب والدعوات', profile.guard.linkGuard)}
        ${toggleRow('guard.wordGuard', 'منع الكلمات', 'الكلمات الممنوعة في قائمة الحماية', profile.guard.wordGuard)}
        ${toggleRow('guard.stickerGuard', 'منع الملصقات', 'حذف الملصقات غير المسموحة', profile.guard.stickerGuard)}
        ${toggleRow('guard.reactionGuard', 'منع تفاعلات معيّنة', 'مثل 🖕 — يُحذف التفاعل ويُحذَّر صاحبه', profile.guard.reactionGuard)}
        <div class="hm-kv"><b>تحذيرات</b><span>${esc(profile.guard.warnings || 0)}</span></div>
        <div class="hm-kv"><b>مطرودون مسجّلون</b><span>${esc(profile.guard.kicked || 0)}</span></div>
      </div>` : ''}
      <div class="hm-sec"><h4><span>◇ ADMINS</span><span>${admins.length}</span></h4>
        ${admins.map((m) => `<div class="hm-kv" data-member-id="${esc(m.id)}" style="cursor:pointer"><b>${esc(m.name || (m.number ? '+' + m.number : m.id))}</b><span>${m.isSuperAdmin ? '👑 مالك' : '🛡 مشرف'}</span></div>`).join('') || '<div class="hm-empty">لا مشرفين ظاهرين</div>'}
      </div>
      <div class="hm-sec"><h4><span>◇ MEMBERS</span><span>${esc(profile.memberCount || 0)}</span></h4>${memberRows}</div>
      ${profile.inviteLink ? `<div class="hm-sec"><h4><span>◇ INVITE</span><span>رابط الدعوة</span></h4><div class="hm-about" style="direction:ltr;text-align:left">${esc(profile.inviteLink)}</div></div>` : ''}
      <div class="hm-msg" id="hck-group-msg"></div>`;
  }

  function groupProfileActions(profile) {
    return `
      <button class="hm-btn acid" data-act="pic-telegram">📩 أرسل صورة البروفايل لتيليجرام</button>
      <button class="hm-btn" data-act="pic-download">⬇ تنزيل صورة البروفايل</button>
      <button class="hm-btn" data-act="invite">🔗 ${profile.inviteLink ? 'انسخ رابط الدعوة' : 'اجلب رابط الدعوة'}</button>
      <button class="hm-btn" data-act="rename">✏️ غيّر اسم المجموعة</button>
      <button class="hm-btn" data-act="desc">📝 عدّل الوصف</button>
      <button class="hm-btn" data-act="refresh">↻ تحديث البيانات</button>
      <button class="hm-btn" data-act="guard-open">🛡 إعدادات الحماية الكاملة</button>
      <button class="hm-btn kick" data-act="leave">🚪 مغادرة المجموعة</button>`;
  }

  async function toggleGroupOption(node, profile) {
    const key = String(node.dataset.toggle || '');
    if (!key) return;
    const on = !node.classList.contains('on');
    if (key.startsWith('guard.')) {
      const field = key.slice(6);
      node.classList.toggle('on', on);
      try {
        const out = await api('/api/wa/chat/group/action', { jid: state.jid, action: 'guard', phoneNumber: state.phoneNumber, patch: { [field]: on } });
        sheetMsg(out.message || '✅ تم', 'ok', 'hck-group-msg');
      } catch (error) { node.classList.toggle('on', !on); sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg'); }
      return;
    }
    node.classList.toggle('on', on);
    try {
      const out = await api('/api/wa/chat/group/action', { jid: state.jid, action: 'settings', phoneNumber: state.phoneNumber, [key]: on });
      sheetMsg(out.message || '✅ تم تحديث الخيار', 'ok', 'hck-group-msg');
    } catch (error) {
      node.classList.toggle('on', !on);
      sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg');
    }
  }

  async function groupProfileAction(action, button, profile) {
    if (action === 'pic-telegram') {
      button.disabled = true;
      try {
        const out = await api('/api/wa/chat/profile/pic/telegram', { jid: state.jid, phoneNumber: state.phoneNumber, name: profile?.name || state.name });
        sheetMsg(out.message || '✅ أُرسلت', 'ok', 'hck-group-msg');
      } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg'); }
      finally { button.disabled = false; }
      return;
    }
    if (action === 'pic-download') {
      try {
        const url = '/api/wa/chat/profile/pic?jid=' + encodeURIComponent(state.jid) +
          '&sourceNumberId=' + encodeURIComponent(state.sourceNumberId) + '&token=' + encodeURIComponent(tokenOf()) + '&v=' + Date.now() +
          (state.phoneNumber ? '&phoneNumber=' + encodeURIComponent(state.phoneNumber) : '');
        const response = await fetch(url, { headers: { 'x-webapp-token': tokenOf() } });
        if (!response.ok) throw Error('لا توجد صورة بروفايل ظاهرة');
        const blob = await response.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'group-' + String(state.jid).split('@')[0] + '.jpg';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
        sheetMsg('✅ جارٍ تنزيل الصورة', 'ok', 'hck-group-msg');
      } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg'); }
      return;
    }
    if (action === 'invite') {
      if (profile?.inviteLink) { try { await navigator.clipboard.writeText(profile.inviteLink); sheetMsg('✅ نُسخ رابط الدعوة', 'ok', 'hck-group-msg'); } catch { sheetMsg('🔗 ' + profile.inviteLink, 'ok', 'hck-group-msg'); } return; }
      try {
        const out = await api('/api/wa/chat/group/action', { jid: state.jid, action: 'revoke-invite', phoneNumber: state.phoneNumber });
        sheetMsg(out.inviteLink ? '🔗 ' + out.inviteLink : '✅ تم', 'ok', 'hck-group-msg');
      } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg'); }
      return;
    }
    if (action === 'refresh') { closeGroupSheet(); openGroupProfile(); return; }
    if (action === 'guard-open') {
      if(profile?.guardIsolationPending){sheetMsg('الحماية لم تُعزل للرقم بعد', 'err', 'hck-group-msg');return;}
      closeGroupSheet();
      if (window.GroupGuardUI && window.GroupGuardUI.openFor) window.GroupGuardUI.openFor(state.jid);
      else toast('إعدادات الحماية الكاملة في تبويب المجموعات');
      return;
    }
    if (action === 'leave') {
      if (!window.confirm('مغادرة المجموعة نهائياً؟')) return;
      try {
        await api('/api/wa/chat/group/action', { jid: state.jid, action: 'leave', phoneNumber: state.phoneNumber });
        sheetMsg('✅ خرجت من المجموعة', 'ok', 'hck-group-msg');
        setTimeout(close, 900);
      } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg'); }
      return;
    }
    if (action === 'rename' || action === 'desc') {
      const isName = action === 'rename';
      const current = isName ? (profile?.name || state.name || '') : (profile?.description || '');
      const value = window.prompt(isName ? 'اسم المجموعة الجديد:' : 'وصف المجموعة الجديد:', current);
      if (value == null || !String(value).trim()) return;
      button.disabled = true;
      try {
        const out = await api('/api/wa/chat/group/action', { jid: state.jid, action: isName ? 'subject' : 'description', phoneNumber: state.phoneNumber, subject: String(value), description: String(value) });
        sheetMsg(out.message || '✅ تم', 'ok', 'hck-group-msg');
        if (isName) { state.name = String(value).trim(); const title = q('#hck-title b'); if (title) title.textContent = state.name; }
      } catch (error) { sheetMsg('❌ ' + error.message, 'err', 'hck-group-msg'); }
      finally { button.disabled = false; }
    }
  }


  async function openMemberSheet(message) {
    if(state.kind==='direct'){
      if(window.ChatsUI?.openSettings)Promise.resolve(window.ChatsUI.openSettings(state.jid,state.sourceNumberId,{messageId:!message?.fromMe?message?.id:null})).catch(e=>toast(e.message||'تعذر فتح الإعدادات'));
      else toast('واجهة إعدادات الشخص غير متاحة');return;
    }
    if(!message)return;
    if(message.fromMe){toast('هذه رسالتك — افتح بطاقة عضو آخر');return;}
    const id=String(message.participant||message.author||message.senderKey||'').trim();
    if(!/^[A-Za-z0-9_.-]{1,100}@(s\.whatsapp\.net|lid)$/i.test(id)){toast('لا يمكن تحديد صاحب الرسالة');return;}
    const request=++state.memberRequest,epoch=state.scopeEpoch,source=state.sourceNumberId;
    const active=()=>request===state.memberRequest&&epoch===state.scopeEpoch&&source===state.sourceNumberId;
    const hinted=String(message.name||'').trim(),display=hinted&&!/@(?:lid|s\.whatsapp\.net)$/i.test(hinted)?hinted:'عضو';
    let bg=el('hck-member');if(!bg){bg=document.createElement('div');bg.id='hck-member';document.body.appendChild(bg)}
    bg.className='open hm-contact-overlay';bg.style.display='block';document.body.classList.add('hck-sheet-open');
    const path=typingPicture(id);
    bg.innerHTML=`<div class="hm-contact-shell"><section class="hm-contact-card" role="dialog" aria-modal="true" aria-labelledby="hm-contact-title"><div class="hm-contact-head"><h3 id="hm-contact-title">⚙ إعدادات الشخص</h3><button type="button" class="hm-x" id="hm-contact-close" aria-label="إغلاق">✕</button></div><div class="hm-contact-person"><div class="hm-contact-face"><span aria-hidden="true">${CHAT_AVATAR_ICON}</span><img src="${esc(path)}" alt=""></div><div><strong id="hm-contact-name">${esc(display)}</strong><small id="hm-contact-number">${esc(id.endsWith('@lid')?'الرقم غير متاح':'+'+id.split('@')[0])}</small><small id="hm-contact-about">جارٍ تحميل الملف…</small></div></div><label class="hm-contact-label" for="hm-contact-input">الاسم الذي تريده (يتقدّم على اسم واتساب)</label><input id="hm-contact-input" class="hm-contact-input" maxlength="60" placeholder="${esc(display)}"><div class="hm-contact-actions"><button type="button" class="primary" id="hm-contact-save">💾 حفظ الاسم</button><button type="button" id="hm-contact-open">💬 فتح المحادثة</button><button type="button" id="hm-contact-download">⬇ تنزيل البروفايل</button><button type="button" id="hm-contact-clear">✕ مسح الاسم المخصّص</button><button type="button" id="hm-contact-truecaller">🔎 اسم تروكولر</button><button type="button" id="hm-contact-details">⚙ إجراءات المجموعة</button><button type="button" class="danger" id="hm-contact-hide">🗑 إخفاء من قائمة المحادثات</button></div><div id="hm-contact-status" class="hm-contact-status" role="status"></div></section></div>`;
    let nameChanged=false;el('hm-contact-input').addEventListener('input',()=>{nameChanged=true});
    const status=text=>{if(active()&&el('hm-contact-status'))el('hm-contact-status').textContent=text};
    bg.querySelector('img')?.addEventListener('error',e=>e.currentTarget.remove());
    el('hm-contact-close').onclick=closeMemberSheet;
    bg.onclick=e=>{if(e.target===bg||e.target.classList.contains('hm-contact-shell'))closeMemberSheet()};
    el('hm-contact-open').onclick=()=>{if(!active())return;closeMemberSheet();open({jid:id,name:el('hm-contact-name')?.textContent||display,sourceNumberId:source})};
    el('hm-contact-details').onclick=()=>{if(active())openMemberDetails(message)};
    el('hm-contact-truecaller').onclick=async e=>{const button=e.currentTarget;button.disabled=true;status('جارٍ البحث في تروكولر…');try{const result=await api('/api/wa/chat/member/truecaller',{jid:state.jid,id:message.id});if(active())status(result.found?'اسم تروكولر: '+result.name:'لم يجد تروكولر اسماً لهذا الرقم')}catch(error){status('⚠️ '+error.message)}finally{button.disabled=false}};
    const changeName=async(name,button)=>{nameChanged=true;button.disabled=true;try{const out=await api('/api/wa/chats/name',{jid:id,name});if(!active())return;el('hm-contact-input').value=name;el('hm-contact-name').textContent=name||display;status((name?'✅ حُفظ الاسم':'✅ مسح الاسم المخصّص')+(out.archiveWarning?' · ⚠️ '+out.archiveWarning:''));window.ChatsUI?.refresh?.(false)}catch(e){status('❌ '+e.message)}finally{button.disabled=false}};
    el('hm-contact-save').onclick=e=>{const name=el('hm-contact-input').value.trim();void changeName(name,e.currentTarget)};
    el('hm-contact-clear').onclick=e=>{void changeName('',e.currentTarget)};
    el('hm-contact-hide').onclick=async e=>{if(!window.confirm('إخفاء هذه المحادثة من القائمة؟ لن يُحظر الشخص أو يُطرد من المجموعة ولن تُمسح الرسائل.'))return;const button=e.currentTarget;button.disabled=true;try{const out=await api('/api/wa/chats/hide',{jid:id,hidden:true});if(!active())return;status('✅ أُخفيت من قائمة المحادثات'+(out.archiveWarning?' · ⚠️ '+out.archiveWarning:''));window.ChatsUI?.refresh?.(false)}catch(err){status('❌ '+err.message)}finally{button.disabled=false}};
    el('hm-contact-download').onclick=async e=>{const button=e.currentTarget;button.disabled=true;try{const response=await fetch(path,{headers:{'x-webapp-token':tokenOf()}});if(!response.ok)throw Error('لا توجد صورة بروفايل ظاهرة');const blob=await response.blob();if(!active())return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='profile-'+(id.endsWith('@lid')?'contact':id.split('@')[0])+'.jpg';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);status('✅ جارٍ تنزيل الصورة')}catch(err){status('❌ '+err.message)}finally{button.disabled=false}};
    try{const profile=await api('/api/wa/chats/profile?jid='+encodeURIComponent(id));if(!active())return;if(!nameChanged){el('hm-contact-input').value=profile.customName||'';el('hm-contact-name').textContent=profile.customName||((profile.name&&profile.name!=='جهة اتصال')?profile.name:display);}el('hm-contact-about').textContent=(profile.about||'لا يوجد وصف')+' · '+(profile.totalMessages||0)+' رسالة'}catch(e){if(active())el('hm-contact-about').textContent='تعذّر تحميل الملف؛ يمكنك استخدام الإعدادات'}
  }

  async function openMemberDetails(message) {
    if(el('hck-member'))el('hck-member').onclick=null;
    // [CHATS v8.58.0] في المحادثة الفردية تُفتح بطاقة الشخص (اسم/بروفايل/تنزيل/إخفاء)
    if (state.kind === 'direct') {
      if (window.ChatsUI && window.ChatsUI.openSettings) { window.ChatsUI.openSettings(state.jid,state.sourceNumberId); return; }
      return;
    }
    if (!message) return;
    if (message.fromMe) { toast('هذه رسالتك — افتح بطاقة أي عضو آخر'); return; }
    const id = message.participant || message.author;
    if (!id) { toast('لا يمكن تحديد صاحب الرسالة'); return; }
    const request = ++state.memberRequest;
    memberShell('<div class="hm-load"><div class="hm-scan"></div><div>// جارٍ اختراق بطاقة العضو…</div></div>');
    try {
      const query = new URLSearchParams({ jid: state.jid, id, name: message.name || '' });
      if (state.phoneNumber) query.set('phoneNumber', state.phoneNumber);
      if (tokenOf()) query.set('token', tokenOf());
      const card = await api('/api/wa/chat/member?' + query.toString());
      if (request !== state.memberRequest) return;
      memberShell(memberBody(card, id));
      const acts = el('hck-member-acts');
      if (acts) acts.innerHTML = memberActions(card);
      acts?.querySelectorAll('[data-act]').forEach((button) => {
        button.onclick = () => memberAction(card, button.dataset.act, button);
      });
    } catch (error) {
      if (request !== state.memberRequest) return;
      memberShell(`<div class="hm-sec"><h4><span>◇ ERROR</span><span>فشل</span></h4><div class="hm-empty" style="color:#ff8fb0">${esc(error.message)}</div></div>`);
    }
  }
  async function memberAction(card, action, button) {
    if (action === 'kick' && !window.confirm('طرد ' + (card.name || 'العضو') + ' من المجموعة؟')) return;
    const old = button.textContent;
    button.disabled = true;
    button.textContent = '⏳ تنفيذ…';
    try {
      const out = await api('/api/wa/chat/member/action', { jid: state.jid, id: card.id, phoneNumber: state.phoneNumber, action });
      sheetMsg(out.message || '✅ تم التنفيذ', 'ok');
      if (action === 'kick') setTimeout(closeMemberSheet, 1100);
    } catch (error) { sheetMsg('❌ ' + error.message, 'err'); }
    finally { button.disabled = false; button.textContent = old; }
  }

  /* ───────────────────────── النقل اللحظي ───────────────────────── */
  function markLive() { state.lastEventAt = Date.now(); setState('LIVE', 'live'); }
  function chatTimestamp(value) {
    let n=Number(value);if(!Number.isFinite(n)&&typeof value==='string'&&/^\d{4}-\d\d-\d\d[T ]/.test(value))n=Date.parse(value);
    if(!Number.isFinite(n)||n<=0)return 0;return n<100000000000?n*1000:n;
  }
  function compareMessages(a,b){const diff=chatTimestamp(a?.ts)-chatTimestamp(b?.ts);if(diff)return diff;const x=Number(a?.messageOrder),y=Number(b?.messageOrder);return (Number.isFinite(x)&&x>0?x:0)-(Number.isFinite(y)&&y>0?y:0);}
  function lastTsOf() { return state.messages.reduce((max, m) => m.pending ? max : Math.max(max, chatTimestamp(m.ts)), 0); }
  function mergeReceipts(map) {
    if (!map || typeof map !== 'object') return;
    Object.assign(state.receipts, map);
  }
  // [FAST v8.59.0] أي رسالة تصل تُحدّث قائمة قسم الشات فوراً بدل انتظار
  // المؤقّت الدوري (30 ثانية) — وهو السبب الأكبر في إحساس «الرسائل بطيئة».
  let _listRefreshTimer = null;
  function pokeChatsList() {
    try {
      if (!window.ChatsUI || typeof window.ChatsUI.refresh !== 'function') return;
      if (_listRefreshTimer) return;
      _listRefreshTimer = setTimeout(() => {
        _listRefreshTimer = null;
        try { window.ChatsUI.refresh(true); } catch { }
      }, 400);
    } catch { }
  }

  function onIncoming(message) {
    if (!message || !message.id) return;
    if (message.jid && String(message.jid) !== state.jid) return;
    markLive();
    pokeChatsList();
    noteNewMessages([message]);
    const pending = state.messages.find((m) => m.pending && m.fromMe && m.text === message.text);
    if (pending) {
      state.pending.delete(pending.id);
      const i = state.messages.findIndex((m) => m.id === pending.id);
      if (i >= 0) state.messages.splice(i, 1, message); else state.messages.push(message);
      render(state.messages, true);
      return;
    }
    const index = state.messages.findIndex((m) => String(m.id) === String(message.id));
    if (index >= 0) {
      const current = state.messages[index];
      // [CHAT-INTERACT v8.59.0] التفاعلات و«حُذفت» لا تُفقد عند تحديث الرسالة،
      // وإلا اختفى التفاعل بعد أي إيصال أو إعادة تحميل.
      const reactions = (Array.isArray(message.reactions) && message.reactions.length)
        ? message.reactions
        : (current.reactions || []);
      state.messages.splice(index, 1, {
        ...current, ...message, reactions,
        ts:current.timestampSource==='wa'&&message.timestampSource!=='wa'?current.ts:(chatTimestamp(message.ts)||chatTimestamp(current.ts)),
        timestampSource:current.timestampSource==='wa'&&message.timestampSource!=='wa'?'wa':message.timestampSource,
        messageOrder:current.messageOrder||message.messageOrder,
        transcript:message.transcript||current.transcript,
        revoked: Boolean(message.revoked ?? current.revoked),
        edited: Boolean(message.edited ?? current.edited),
        originalText: message.originalText ?? current.originalText ?? null,
        editedAt: message.editedAt ?? current.editedAt ?? null,
        ack: Math.max(Number(current.ack || 0), Number(message.ack || 0)),
      });
      render(state.messages, true);
      return;
    }
    state.messages.push(message);
    render(state.messages, true);
  }
  function onReceipt(payload) {
    if (!payload || !payload.id) return;
    const id = String(payload.id);
    const next = { ...(state.receipts[id] || {}), ...(payload.receipt || {}), ack: Math.max(Number(state.receipts[id]?.ack || 0), Number(payload.receipt?.ack || 0), Number(payload.ack || 0)) };
    state.receipts[id] = next;
    const message = state.messages.find((m) => String(m.id) === id);
    if (message) { message.receipt = next; message.ack = Math.max(Number(message.ack || 0), Number(next.ack || 0)); render(state.messages, true); }
  }
  function onAck(payload) {
    pokeChatsList();
    const message = state.messages.find((m) => String(m.id) === String(payload.id));
    if (message && Number(payload.ack) > Number(message.ack || 0)) {
      message.ack = Number(payload.ack);
      state.receipts[String(message.id)] = { ...(state.receipts[String(message.id)] || {}), ack: Number(payload.ack) };
      render(state.messages, true);
    }
  }

  // [FAST v8.59.0] علامة خفيفة للرسائل الجديدة (بلا صوت مزعج): تُظهر شارة في
  // العنوان فقط عند وصول رسالة لم تكن ظاهرة، حتى لا يشعر المستخدم بالبطء.
  function noteNewMessages(list) {
    try {
      let fresh = 0;
      for (const message of list) {
        if (!message?.id || state.seen.has(String(message.id))) continue;
        state.seen.add(String(message.id));
        if (!message.fromMe) fresh += 1;
      }
      if (state.seen.size > 1200) state.seen.clear();
      if (!fresh || typeof document === 'undefined' || document.hidden) return;
      setNote('🟢 ' + fresh + ' رسالة جديدة وصلت الآن', 'ok');
    } catch { }
  }

  function closeStream(clearTimer) {
    state.streamGeneration += 1;
    if (state.es) { try { state.es.close(); } catch { } state.es = null; }
    if (clearTimer !== false && state.streamTimer) { clearTimeout(state.streamTimer); state.streamTimer = null; }
  }
  function stopWatchdog() { if (state.watchdog) { clearInterval(state.watchdog); state.watchdog = null; } }
  function scheduleReconnect(generation) {
    if (!state.jid || generation !== state.streamGeneration || state.streamTimer) return;
    const wait = state.reconnectDelay;
    state.reconnectDelay = Math.min(15000, Math.round(state.reconnectDelay * 1.6));
    state.streamTimer = setTimeout(() => { state.streamTimer = null; connectStream(); }, wait);
  }

  async function catchUp() {
    if (!state.jid || state.loading) return;
    const since = lastTsOf();
    try {
      const query = new URLSearchParams({ jid: state.jid, limit: '60' });
      if (since) query.set('since', String(Math.max(0, since - 1000)));
      if (state.phoneNumber) query.set('phoneNumber', state.phoneNumber);
      if (tokenOf()) query.set('token', tokenOf());
      const out = await api('/api/wa/chat/messages?' + query.toString());
      if (Number(out.cursor || 0) > state.cursor) state.cursor = Number(out.cursor);
      mergeReceipts(out.receipts);
      const incoming = out.messages || [];
      if (incoming.length) {
        render(mergeLists(state.messages, incoming), true);
        markLive();
        pokeChatsList();
        // [FAST v8.59.0] الرسائل التي ظهرت توّاً فقط (لا وميض للقائمة)
        noteNewMessages(incoming);
      }
    } catch (error) { if(error?.code!=='CHAT_SCOPE_CHANGED')setState('سجل فقط', 'bad'); }
  }

  async function longPollLoop(generation) {
    if (state.lpBusy) return;
    state.lpBusy = true;
    try {
      while (state.jid && generation === state.streamGeneration) {
        const query = new URLSearchParams({ jid: state.jid, since: String(state.cursor || 0), timeout: '20000' });
        if (state.phoneNumber) query.set('phoneNumber', state.phoneNumber);
        if (tokenOf()) query.set('token', tokenOf());
        let out = null;
        try { out = await api('/api/wa/chat/wait?' + query.toString()); }
        catch { await new Promise((r) => setTimeout(r, 1500)); continue; }
        if (generation !== state.streamGeneration) break;
        const events = out.events || [];
        for (const item of events) {
          if (item.seq) state.cursor = Math.max(state.cursor, Number(item.seq));
          if (item.type === 'message') onIncoming(item.message);
          else if (item.type === 'update') onIncoming(item.message);
          else if (item.type === 'ack') onAck(item);
          else if (item.type === 'receipt') onReceipt(item);
          else if (item.type === 'typing') setIncomingTyping(item.typing);
          else if (item.type === 'presence') setContactPresence(item.presence);
        }
        if (!events.length && Number(out.cursor || 0) > state.cursor) state.cursor = Number(out.cursor);
        if (events.length) markLive();
      }
    } finally { if(generation===state.streamGeneration)state.lpBusy = false; }
  }
  function startLongPoll() {
    if (state.lpBusy || !state.jid) return;
    setNote('🟡 اتصال بديل', 'warn');
    longPollLoop(state.streamGeneration);
  }
  function startWatchdog() {
    stopWatchdog();
    if (typeof setInterval !== 'function') return;
    state.watchdog = setInterval(() => {
      if (!state.jid || document.hidden) return;
      const idle = Date.now() - (state.lastEventAt || 0);
      const open = Boolean(state.es && state.es.readyState === 1);
      // [FAST v8.59.0] الشبكة صارت أسرع: نعتبر البث ميتاً بعد 7 ثوانٍ صمت
      // بدل 12، ونسأل عن الفارق كل 2.5 ثانية بدل 4.
      if (open && idle < 7000) return;
      if (!open && idle > 1200) startLongPoll();
      if (open && idle > 9000) startLongPoll();
      if (Date.now() - (state.lastCatch || 0) < 1800) return;
      state.lastCatch = Date.now();
      catchUp();
    }, 1000);
    try { state.watchdog.unref?.(); } catch { }
  }

  function connectStream() {
    if (!state.jid) return;
    closeStream(false);
    const generation = state.streamGeneration;
    const query = new URLSearchParams({ jid: state.jid, sourceNumberId: state.sourceNumberId, retry: '600' });
    if (state.cursor) query.set('since', String(state.cursor));
    if (state.phoneNumber) query.set('phoneNumber', state.phoneNumber);
    if (tokenOf()) query.set('token', tokenOf());
    let source = null;
    try { source = new EventSource('/api/wa/chat/stream?' + query.toString()); }
    catch { startLongPoll(); return; }
    state.es = source;
    source.onopen = () => {
      if (generation !== state.streamGeneration) return;
      state.reconnectDelay = 900;
      markLive();
      setNote('🟢 متصل مباشرة', 'ok');
      catchUp();
    };
    source.onmessage = (event) => {
      if (generation !== state.streamGeneration) return;
      let data = null;
      try { data = JSON.parse(event.data); } catch { return; }
      markLive();
      if (data.seq) state.cursor = Math.max(state.cursor, Number(data.seq));
      if (data.type === 'message') onIncoming(data.message);
      else if (data.type === 'update') onIncoming(data.message);
      else if (data.type === 'ack') onAck(data);
      else if (data.type === 'receipt') onReceipt(data);
      else if (data.type === 'typing') setIncomingTyping(data.typing);
      else if (data.type === 'presence') setContactPresence(data.presence);
      else if (data.type === 'hello' && !state.cursor && data.cursor) state.cursor = Number(data.cursor) || 0;
    };
    source.onerror = () => {
      if (generation !== state.streamGeneration) return;
      try { source.close(); } catch { }
      if (state.es === source) state.es = null;
      setState('إعادة اتصال', '');
      startLongPoll();
      scheduleReconnect(generation);
    };
  }

  function mergeLists(current, incoming) {
    const map = new Map();
    const put = (item) => {
      if (!item || !item.id) return;
      const key = String(item.id);
      const old = map.get(key);
      if (!old) { map.set(key, item); return; }
      map.set(key, {
        ...old, ...item,
        ts:old.timestampSource==='wa'&&item.timestampSource!=='wa'?old.ts:(chatTimestamp(item.ts)||chatTimestamp(old.ts)),
        timestampSource:old.timestampSource==='wa'&&item.timestampSource!=='wa'?'wa':item.timestampSource,
        messageOrder:old.messageOrder||item.messageOrder,
        transcript:item.transcript||old.transcript,
        // التفاعلات و«حُذفت» تبقى حتى لو جاء السجل بلا هذه الحقول
        reactions: (Array.isArray(item.reactions) && item.reactions.length) ? item.reactions : (old.reactions || []),
        mentions: (Array.isArray(item.mentions) && item.mentions.length) ? item.mentions : (old.mentions || []),
        revoked: Boolean(item.revoked ?? old.revoked),
        edited: Boolean(item.edited ?? old.edited),
        originalText: item.originalText ?? old.originalText ?? null,
        editedAt: item.editedAt ?? old.editedAt ?? null,
        ack: Math.max(Number(old.ack || 0), Number(item.ack || 0)),
      });
    };
    (current || []).forEach(put);
    (incoming || []).forEach(put);
    return [...map.values()].sort(compareMessages);
  }

  // Archive search stays inside the selected direct chat and does not send WhatsApp messages.
  function openArchiveSearch(){
    if(state.kind!=='direct')return;
    el('hck-archive-dialog')?.remove();const epoch=state.scopeEpoch,host=el('hck-bg');if(!host)return;
    const overlay=document.createElement('div');overlay.className='hck-archive-overlay';overlay.id='hck-archive-dialog';
    overlay.innerHTML=`<section class="hck-archive-panel" role="dialog" aria-modal="true" aria-labelledby="hck-archive-title"><div class="hck-archive-head"><div><small>أرشيف المحادثة</small><h2 id="hck-archive-title">البحث في الرسائل</h2></div><button type="button" class="hck-archive-close" aria-label="إغلاق البحث">×</button></div><p>ابحث في الرسائل المحفوظة لهذه المحادثة والرقم المحدد.</p><form class="hck-archive-form"><input type="search" maxlength="100" minlength="2" aria-label="كلمة البحث" placeholder="اكتب كلمة للبحث…" required><button type="submit">بحث</button></form><div class="hck-archive-status" role="status">اكتب حرفين على الأقل.</div><div class="hck-archive-results"></div></section>`;
    host.appendChild(overlay);const input=overlay.querySelector('input'),status=overlay.querySelector('.hck-archive-status'),results=overlay.querySelector('.hck-archive-results');let request=0;
    const closeDialog=()=>{request++;overlay.remove();if(epoch===state.scopeEpoch)el('hck-archive-search')?.focus()};
    overlay.addEventListener('click',ev=>{if(ev.target===overlay||ev.target.closest('.hck-archive-close'))closeDialog();});
    overlay.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.preventDefault();closeDialog();return;}if(ev.key==='Tab'){const nodes=[...overlay.querySelectorAll('button,input')].filter(n=>!n.disabled&&n.offsetParent!==null);if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus()}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus()}}});
    overlay.querySelector('form').addEventListener('submit',async ev=>{
      ev.preventDefault();const query=input.value.trim();if(query.length<2){status.textContent='اكتب حرفين على الأقل.';return;}
      const seq=++request;status.textContent='جارٍ البحث في الأرشيف…';results.innerHTML='';
      try{
        const out=await api('/api/wa/chat/archive-search',{jid:state.jid,query});if(seq!==request||epoch!==state.scopeEpoch||!overlay.isConnected)return;
        status.textContent=(out.warning?'⚠️ '+out.warning+' · ':'')+(out.total?`${out.total} نتيجة${out.limited?' · تظهر أحدث 40 نتيجة':''}`:'لم نجد رسائل مطابقة.');
        results.innerHTML=(out.matches||[]).map(m=>{let date='وقت غير متاح';try{if(m.ts)date=new Date(m.ts).toLocaleString('ar',{timeZone:'Africa/Khartoum',dateStyle:'medium',timeStyle:'short'})}catch{}return `<button type="button" class="hck-archive-result" data-search-id="${esc(m.id)}"><span>${m.fromMe?'أنت':'الطرف الآخر'} · ${esc(date)}</span><b>${esc(m.text||'رسالة')}</b><small>عرض في المحادثة ←</small></button>`}).join('');
      }catch(error){if(seq===request&&epoch===state.scopeEpoch&&overlay.isConnected)status.textContent='⚠️ '+String(error.message||'تعذر البحث');}
    });
    results.addEventListener('click',async ev=>{const button=ev.target.closest('[data-search-id]');if(!button)return;const id=button.dataset.searchId,seq=++request;status.textContent='جارٍ فتح الرسالة…';button.disabled=true;
      try{const query=new URLSearchParams({jid:state.jid,limit:'50',aroundId:id});const out=await api('/api/wa/chat/messages?'+query.toString());if(seq!==request||epoch!==state.scopeEpoch||!overlay.isConnected)return;
        state.archiveHasMore=out.archiveHasMore===true;state.searchContext=out.archiveHasNewer===true;state.filter='';
        render(mergeLists(out.messages||[],state.messages),true);closeDialog();
        const message=[...el('hck-body').querySelectorAll('.hck-msg')].find(node=>node.dataset.id===id);message?.scrollIntoView?.({block:'center'});if(message){message.classList.add('hck-archive-highlight');setTimeout(()=>message.classList.remove('hck-archive-highlight'),3000)}
        if(out.archiveWarning)setNote('⚠️ '+out.archiveWarning,'warn');
      }catch(error){if(seq===request&&epoch===state.scopeEpoch&&overlay.isConnected){status.textContent='⚠️ '+String(error.message||'تعذر فتح الرسالة');button.disabled=false;}}
    });
    input.focus();
  }

  /* ─────────────────────────── التحميل والإرسال ─────────────────────────── */
  async function loadOlder() {
    if(state.archiveLoadingOlder||!state.messages.length)return;
    const epoch=state.scopeEpoch,first=state.messages[0],body=el('hck-body');state.archiveLoadingOlder=true;
    const btn=el('hck-older');if(btn)btn.disabled=true;
    const oldHeight=body?.scrollHeight||0,oldTop=body?.scrollTop||0;
    try{
      const query=new URLSearchParams({jid:state.jid,limit:'50',beforeId:String(first.id)});
      if(tokenOf())query.set('token',tokenOf());
      const out=await api('/api/wa/chat/messages?'+query.toString());
      if(epoch!==state.scopeEpoch)return;
      state.archiveHasMore=out.archiveHasMore===true;
      render(mergeLists(out.messages||[],state.messages),true);
      requestAnimationFrame(()=>{if(body)body.scrollTop=oldTop+(body.scrollHeight-oldHeight)});
      if(out.archiveWarning)setNote('⚠️ '+out.archiveWarning,'warn');
    }catch(error){if(error?.code!=='CHAT_SCOPE_CHANGED')setNote('⚠️ '+error.message,'warn');}
    finally{if(epoch===state.scopeEpoch){state.archiveLoadingOlder=false;const b=el('hck-older');if(b)b.disabled=false;}}
  }
  async function load(force) {
    if (!state.jid || state.loading) return;
    const epoch=state.scopeEpoch;
    state.loading = true;
    if (!state.messages.length) {
      const body = el('hck-body');
      if (body) body.innerHTML = '<div class="hck-empty"><b>// INITIALIZING</b>جارٍ تحميل سجل المجموعة…</div>';
    }
    try {
      const query = new URLSearchParams({ jid: state.jid, limit: '50' });
      if (state.phoneNumber) query.set('phoneNumber', state.phoneNumber);
      if (tokenOf()) query.set('token', tokenOf());
      const out = await api('/api/wa/chat/messages?' + query.toString());
      if (out.group) {
        state.name = out.group.name || state.name;
        state.phoneNumber = out.group.phoneNumber || state.phoneNumber;
        const title = q('#hck-title b');
        if (title) title.textContent = state.name || 'المحادثة';
      }
      mergeReceipts(out.receipts);
      if (Number(out.cursor || 0) > state.cursor) state.cursor = Number(out.cursor);
      const live = state.messages.slice();
      state.archiveHasMore=out.archiveHasMore===true;
      render(mergeLists(out.messages || [], live), Boolean(live.length && !force));
      if (out.group?.connected === false) { setState('غير متصل', 'bad'); setNote('⚠️ الرقم غير متصل؛ قد يتعذر جلب الوسائط', 'warn'); }
      if(out.archiveWarning)setNote('⚠️ '+out.archiveWarning,'warn');
    } catch (error) {
      if(error?.code==='CHAT_SCOPE_CHANGED')return;
      const body = el('hck-body');
      if (body) body.innerHTML = `<div class="hck-empty"><b>⚠ فشل التحميل</b>${esc(error.message)}<br><br><button class="hck-send" id="hck-retry">إعادة المحاولة</button></div>`;
      el('hck-retry')?.addEventListener('click', () => load(true));
      setState('فشل', 'bad'); setNote('❌ ' + error.message, 'err');
    } finally { if(epoch===state.scopeEpoch)state.loading = false; }
  }

  function setReply(reply) {
    state.reply = reply || null;
    const bar = el('hck-reply');
    if (!bar) return;
    if (!state.reply) { bar.className = 'hck-reply'; const t = q('#hck-reply span'); if (t) t.textContent = ''; return; }
    bar.className = 'hck-reply on';
    const t = q('#hck-reply span');
    if (t) t.textContent = '↩ ردّ على: ' + (state.reply.preview || KIND[state.reply.type] || 'رسالة');
    el('hck-in')?.focus?.();
  }

  function syncComposer(){
    const input=el('hck-in'),mic=el('hck-mic'),sendButton=el('hck-send'),camera=el('hck-camera');
    if(!input||!mic||!sendButton)return;
    const hasText=String(input.value||'').trim().length>0;
    mic.hidden=hasText;mic.disabled=!!state.sending;sendButton.hidden=!hasText;if(camera)camera.hidden=hasText;
  }

  function closeChatAi(){el('hck-ai-overlay')?.remove()}
  function openChatAi(target=null,auto=false,initial=''){
    if(!state.jid||el('hck-ai-overlay'))return;
    const epoch=state.scopeEpoch,jid=state.jid,replyId=target?.id||state.reply?.id||'',replyPreview=target?.text||state.reply?.preview||'';
    const overlay=document.createElement('div');overlay.id='hck-ai-overlay';overlay.className='hck-ai-overlay';
    overlay.innerHTML=`<section class="hck-ai-panel" role="dialog" aria-modal="true" aria-label="محادثة الذكاء الاصطناعي"><header><span>✦ محادثة الذكاء</span><button type="button" data-ai-close aria-label="إغلاق">✕</button></header><div class="hck-ai-context"></div><small class="hck-ai-note">السؤال ونص الرسالة المختارة يُرسلان إلى مزوّد الذكاء. لن يُرسل شيء للشات حتى تضغط إرسال للشات.</small><div class="hck-ai-log" aria-live="polite"></div><textarea data-ai-question maxlength="4000" placeholder="اكتب سؤالك للذكاء…"></textarea><div class="hck-ai-actions"><button type="button" data-ai-ask>اسأل الذكاء</button><button type="button" data-ai-regenerate disabled>تغيير الرد</button></div><textarea data-ai-answer maxlength="12000" placeholder="سيظهر الرد هنا ويمكنك تعديله"></textarea><div class="hck-ai-status" role="status"></div><button type="button" data-ai-send disabled>إرسال الرد للشات</button></section>`;
    el('hck-bg').appendChild(overlay);const query=overlay.querySelector('[data-ai-question]'),answer=overlay.querySelector('[data-ai-answer]'),log=overlay.querySelector('.hck-ai-log'),status=overlay.querySelector('.hck-ai-status'),ask=overlay.querySelector('[data-ai-ask]'),regen=overlay.querySelector('[data-ai-regenerate]'),sendBtn=overlay.querySelector('[data-ai-send]');
    overlay.querySelector('.hck-ai-context').textContent=replyId?'↩ الرد سيكون على: '+String(replyPreview||'الرسالة المختارة').slice(0,140):'الرد سيُرسل كرسالة عادية';
    overlay.querySelector('[data-ai-close]').onclick=closeChatAi;overlay.addEventListener('click',e=>{if(e.target===overlay)closeChatAi()});query.value=initial;let lastQuestion='',busy=false;
    function alive(){return epoch===state.scopeEpoch&&jid===state.jid&&overlay.isConnected}
    function setBusy(value){busy=value;ask.disabled=value;regen.disabled=value||!lastQuestion;sendBtn.disabled=value||!answer.value.trim()}
    function addLog(who,text){const line=document.createElement('p');line.textContent=who+': '+text;log.appendChild(line);while(log.children.length>30)log.firstChild.remove();log.scrollTop=log.scrollHeight}
    async function generate(change=false){
      if(busy||!alive())return;const text=change?'أعطني جواباً مختلفاً للسؤال السابق، بدون مقدمات.':query.value.trim();if(!text){status.textContent='اكتب سؤالك أولاً';query.focus();return}
      status.textContent='⏳ الذكاء يفكر…';setBusy(true);if(!change){lastQuestion=text;addLog('أنت',text)}
      try{const out=await api('/api/wa/chat/ai',{jid,text,replyTo:replyId});if(!alive())return;answer.value=String(out.reply||'');addLog('الذكاء',answer.value);status.textContent=answer.value?'راجع الرد وعدّله قبل الإرسال.':'لم يصل رد';if(!change)query.value='';}
      catch(error){if(alive())status.textContent='تعذّر توليد الرد: '+error.message}
      finally{if(alive())setBusy(false)}
    }
    ask.onclick=()=>generate(false);regen.onclick=()=>generate(true);answer.addEventListener('input',()=>{sendBtn.disabled=busy||!answer.value.trim()});
    sendBtn.onclick=async()=>{
      const text=answer.value.trim();if(busy||!text||!alive()||state.sending)return;setBusy(true);state.sending=true;status.textContent='⏳ جارٍ الإرسال للشات…';
      try{const out=await api('/api/wa/chat/send',{jid,text,replyTo:replyId});if(!alive())return;if(out.message)state.messages=mergeLists(state.messages,[out.message]);render(state.messages,true);if(replyId&&state.reply?.id===replyId)setReply(null);playSendSound();closeChatAi();setNote('🟢 أُرسلت · بانتظار الإيصال','ok');setTimeout(()=>catchUp(),900)}
      catch(error){if(alive())status.textContent='تعذّر تأكيد الإرسال: '+error.message+'؛ تحقق من الشات قبل إعادة المحاولة.'}
      finally{if(epoch===state.scopeEpoch){state.sending=false;if(alive())setBusy(false);syncComposer()}}
    };
    if(auto){query.value='اكتب رداً مناسباً ومختصراً على هذه الرسالة فقط.';void generate(false)}else query.focus();
  }
  function activateAiCommand(){
    const input=el('hck-in');if(!input||!state.jid||el('hck-ai-overlay'))return false;
    const match=String(input.value||'').match(/^\s*\/ai(?:\s+([\s\S]*))?\s*$/i);if(!match)return false;
    input.value='';syncComposer();openChatAi(null,false,(match[1]||'').trim());return true;
  }
  let imageCommandTimer=null;
  function activateImageCommand(){
    const input=el('hck-in');if(!input || !state.jid || el('hck-image-overlay') || el('hck-adult-overlay'))return false;
    const value=input.value,cursor=input.selectionStart??value.length;
    // Some Arabic keyboards insert direction marks or put the slash after the word.
    const re=/(^|\s)(?:\/[\u200e\u200f\u061c]*(?:صور|سكس)|(?:صور|سكس)[\u200e\u200f\u061c]*\/)(?=$|[\s\u200e\u200f\u061c])/gu;
    let chosen=null,match;while((match=re.exec(value))){const start=match.index+match[1].length,end=match.index+match[0].length;if(end<=cursor && /^[\s\u200e\u200f\u061c]*$/u.test(value.slice(end,cursor)))chosen={start,end};}
    if(!chosen)return false;
    const adult=value.slice(chosen.start,chosen.end).includes('سكس');input.value=value.slice(0,chosen.start)+value.slice(chosen.end);syncComposer();
    const next=Math.max(chosen.start,cursor-(chosen.end-chosen.start));input.setSelectionRange(next,next);
    if(adult)openAdultImageSearch();else openImageSearch();return true;
  }
  function scheduleImageCommand(delay=0){
    clearTimeout(imageCommandTimer);const epoch=state.scopeEpoch,field=el('hck-in');
    imageCommandTimer=setTimeout(()=>{imageCommandTimer=null;if(epoch===state.scopeEpoch && field===el('hck-in'))activateImageCommand();},delay);
  }
  let imageSearchGeneration=0,imageSearchState=null;
  function closeImageSearch(){imageSearchGeneration++;imageSearchState=null;const overlay=el('hck-image-overlay');if(overlay)overlay.remove();}
  function openImageSearch(){
    closeImageSearch();const generation=imageSearchGeneration,epoch=state.scopeEpoch,overlay=document.createElement('div');overlay.id='hck-image-overlay';overlay.className='hck-img-overlay';
    overlay.innerHTML=`<section class="hck-img-panel" role="dialog" aria-modal="true" aria-label="بحث الصور"><div class="hck-img-head"><b>✦ ابحث عن صورة</b><button type="button" id="hck-img-close" aria-label="إغلاق">✕</button></div><form class="hck-img-form"><input id="hck-img-query" type="search" maxlength="150" placeholder="اكتب ما تبحث عنه…" autocomplete="off"><button type="submit">بحث</button></form><div class="hck-img-source"><span>النتائج هنا من بحث الصور في رسائلي</span><button type="button" id="hck-img-google">Google ↗</button></div><div class="hck-img-status" role="status">اكتب موضوعاً واضغط بحث</div><div class="hck-img-results"></div></section>`;
    el('hck-bg').appendChild(overlay);const form=overlay.querySelector('form'),input=overlay.querySelector('input'),grid=overlay.querySelector('.hck-img-results'),status=overlay.querySelector('.hck-img-status');
    const active=()=>generation===imageSearchGeneration&&epoch===state.scopeEpoch&&overlay.isConnected;
    overlay.querySelector('#hck-img-close').onclick=closeImageSearch;overlay.addEventListener('click',e=>{if(e.target===overlay)closeImageSearch()});
    overlay.addEventListener('keydown',e=>{if(e.key==='Escape')closeImageSearch()});
    overlay.querySelector('#hck-img-google').onclick=()=>{
      const query=input.value.trim();if(!query){status.textContent='اكتب موضوع البحث أولاً';input.focus();return}
      const url=new URL('https://www.google.com/search');url.searchParams.set('q',query);url.searchParams.set('udm','2');
      const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';document.body.appendChild(link);link.click();link.remove();
      status.textContent='فُتح Google في تبويب آخر؛ اختر الصورة هناك ثم أرفقها في الشات';
    };
    const keyOf=url=>{const copy=new URL(url.href);copy.hash='';for(const k of [...copy.searchParams.keys()])if(/^utm_/i.test(k)||/^(fbclid|gclid)$/i.test(k))copy.searchParams.delete(k);return copy.href};
    function scheduleMore(){
      const local=imageSearchState;if(!active()||!local||local.loading||local.next==null)return;
      if(grid.scrollHeight<=grid.clientHeight+120)setTimeout(()=>{if(active()&&local===imageSearchState&&!local.loading&&local.next!=null&&grid.scrollHeight<=grid.clientHeight+120)void loadPage(false)},80);
    }
    function add(items,local){
      for(const item of items){
        let url;try{url=new URL(item.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)continue}catch{continue}
        const key=keyOf(url);if(local.seen.has(key))continue;local.seen.add(key);
        const cell=document.createElement('div'),button=document.createElement('button'),img=document.createElement('img');
        cell.className='hck-img-cell';button.type='button';button.setAttribute('aria-label','إرسال الصورة');img.loading='lazy';img.referrerPolicy='no-referrer';img.alt='';
        img.onerror=()=>{cell.remove();if(active()&&local===imageSearchState){if(!grid.children.length&&local.next==null&&!local.loading)status.textContent='تعذّر تحميل الصور؛ جرّب بحثاً آخر';scheduleMore()}};
        img.src=url.href;button.appendChild(img);cell.appendChild(button);grid.appendChild(cell);
        button.onclick=async()=>{
          if(!active()||local!==imageSearchState||local.sending)return;local.sending=true;button.disabled=true;status.textContent='جارٍ إرسال الصورة…';
          try{await api('/api/wa/chat/image-search/send',{jid:state.jid,searchId:local.id,index:item.index});if(active()&&local===imageSearchState){closeImageSearch();setNote('🟢 أُرسلت الصورة','ok');setTimeout(()=>catchUp(),900)}}
          catch(error){if(active()&&local===imageSearchState){status.textContent='تعذّر الإرسال: '+error.message;button.disabled=false;local.sending=false}}
        };
      }
    }
    async function loadPage(first){
      if(!active()||!imageSearchState||imageSearchState.loading)return;const local=imageSearchState,offset=first?0:local.next;let success=false;local.loading=true;status.textContent='جارٍ البحث عن الصور…';
      try{
        const out=await api('/api/wa/chat/image-search',first?{jid:state.jid,query:local.query}:{jid:state.jid,searchId:local.id,offset});
        if(!active()||local!==imageSearchState)return;local.id=out.searchId;
        local.next=Number.isInteger(out.next)&&out.next>offset?out.next:null;add(Array.isArray(out.items)?out.items:[],local);success=true;
        status.textContent=grid.children.length?(local.next!==null?'اسحب للأسفل للمزيد · اضغط صورة لإرسالها':'اضغط صورة لإرسالها'):(local.next!==null?'جارٍ تحميل المزيد…':'لم نجد صوراً؛ جرّب بحثاً آخر');
      }catch(error){if(active()&&local===imageSearchState){status.textContent=(error.message==='HTTP 404'?'السيرفر الحالي لا يحتوي خدمة البحث؛ حدّث البوت وأعد تشغيله.':('تعذّر البحث: '+error.message))+' ';const retry=document.createElement('button');retry.type='button';retry.textContent='إعادة المحاولة';retry.onclick=()=>loadPage(first);status.appendChild(retry)}}
      finally{local.loading=false;if(success&&active()&&local===imageSearchState)scheduleMore()}
    }
    form.onsubmit=e=>{e.preventDefault();const query=input.value.trim();if(!query)return;grid.innerHTML='';imageSearchState={query,id:null,next:null,loading:false,sending:false,seen:new Set()};void loadPage(true)};
    grid.addEventListener('scroll',()=>{if(imageSearchState?.next!=null&&imageSearchState?.id&&grid.scrollTop+grid.clientHeight>=grid.scrollHeight-180)void loadPage(false)});
    input.focus();
  }

  // PornPics permits cross-origin browser access; never relay search via the bot.
  const directBlocked=/(?:\b(?:minor|underage|under.?age|child(?:ren)?|kid(?:s)?|preteen|teen(?:ager)?|loli|shota|school(?:girl|boy)?|rape|raped|forced|nonconsensual|unconscious|incest|hidden.?cam)\b|قاصر|قاصرين|طفل|اطفال|أطفال|صغير[هة]|صغار|مراهق|اغتصاب|إغتصاب|مغتصب|بالإكراه|بالاكراه|بدون\s*موافقة|محارم)/iu;
  function directSafeText(x){try{return !directBlocked.test(decodeURIComponent(String(x||'')))}catch{return !directBlocked.test(String(x||''))}}
  function directSafeURL(x,base,hosts){try{const u=new URL(x,base);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.includes(u.hostname.toLowerCase())&&directSafeText(u.href)?u.href:null}catch{return null}}
  async function directHtml(url){let r;try{r=await fetch(url,{signal:AbortSignal.timeout(12000),credentials:'omit',referrerPolicy:'no-referrer'})}catch{throw Error('الموقع لا يسمح بالبحث من متصفحك أو الاتصال فشل')}if(!r.ok)throw Error('الموقع رجّع HTTP '+r.status);if(Number(r.headers.get('content-length'))>3*1024*1024)throw Error('رد الموقع كبير جداً');const text=await r.text();if(text.length>3*1024*1024)throw Error('رد الموقع كبير جداً');return new DOMParser().parseFromString(text,'text/html')}
  async function createDirectSearch(query){query=String(query||'').trim()||'romantic';if(query.length>100||!directSafeText(query))throw Error('موضوع البحث غير مسموح');const url=new URL('https://www.pornpics.com/');url.searchParams.set('q',query);const doc=await directHtml(url.href),galleries=[],seen=new Set();for(const a of doc.querySelectorAll('a.rel-link[href*="/galleries/"]')){const link=directSafeURL(a.getAttribute('href'),url,['www.pornpics.com','pornpics.com']);if(link&&directSafeText(a.getAttribute('title'))&&!seen.has(link)){seen.add(link);galleries.push(link)}}return {galleries:galleries.slice(0,80),nextGallery:0,items:[],seen:new Set()}}
  async function directSearchPage(d,offset){const limit=20;while(d.items.length<offset+limit&&d.nextGallery<d.galleries.length&&d.items.length<400){const url=d.galleries[d.nextGallery],doc=await directHtml(url);if(directSafeText(doc.querySelector('title')?.textContent))for(const a of doc.querySelectorAll('a.rel-link[href]')){const img=a.querySelector('img'),full=directSafeURL(a.getAttribute('href'),url,['cdni.pornpics.com']),thumb=directSafeURL(img?.getAttribute('data-src')||img?.getAttribute('src'),url,['cdni.pornpics.com']);if(!full||!thumb||!directSafeText(img?.getAttribute('alt'))||d.seen.has(full)||d.items.length>=400)continue;d.seen.add(full);d.items.push({url:full,thumb})}d.nextGallery++}return {source:'PornPics',items:d.items.slice(offset,offset+limit).map((item,i)=>({...item,index:offset+i})),next:(offset+limit<d.items.length||d.nextGallery<d.galleries.length)&&offset+limit<400?offset+limit:null}}
  async function directImageBlob(url){let r;try{r=await fetch(url,{signal:AbortSignal.timeout(15000),credentials:'omit',referrerPolicy:'no-referrer'})}catch{throw Error('تعذّر تنزيل الصورة من الموقع في المتصفح')}if(!r.ok)throw Error('تعذّر تنزيل الصورة من الموقع');if(Number(r.headers.get('content-length'))>10*1024*1024)throw Error('الصورة أكبر من 10 ميجابايت');const blob=await r.blob();if(!blob.size||blob.size>10*1024*1024)throw Error('حجم الصورة غير صالح');const h=new Uint8Array(await blob.slice(0,12).arrayBuffer()),jpeg=h[0]===255&&h[1]===216&&h[2]===255,png=h[0]===137&&h[1]===80&&h[2]===78&&h[3]===71,webp=String.fromCharCode(...h.slice(0,4))==='RIFF'&&String.fromCharCode(...h.slice(8,12))==='WEBP';if(!jpeg&&!png&&!webp)throw Error('نوع الصورة غير مدعوم للإرسال المباشر');return new Blob([blob],{type:jpeg?'image/jpeg':png?'image/png':'image/webp'})}

  // Only short preview clips that the source explicitly places in public results.
  async function directShortVideoPage(local,offset){
    if(!local.video){let q=String(local.query||'').trim()||'romantic';if(q.length>100||!directSafeText(q))throw Error('موضوع البحث غير مسموح');const u=new URL('https://www.youjizz.com/search');u.searchParams.set('q',q);local.video={nextURL:u.href,items:[],seen:new Set(),pages:0}}
    const v=local.video;let attempts=0;while(v.items.length<offset+20&&v.nextURL&&v.items.length<300&&attempts++<8&&v.pages<15){const url=v.nextURL,doc=await directHtml(url);for(const a of doc.querySelectorAll('a[data-clip]')){const card=a.closest('.video-item'),title=card?.querySelector('.video-title')?.textContent||'',img=a.querySelector('img'),clip=directSafeURL(a.getAttribute('data-clip'),url,['cdne-mobile.youjizz.com']),thumb=directSafeURL(img?.getAttribute('data-original')||img?.getAttribute('src'),url,['cdne-pics.youjizz.com','cdne-static.youjizz.com']);if(!title||!directSafeText(title)||!directSafeText(a.getAttribute('href'))||!directSafeText(img?.getAttribute('alt'))||!clip||!thumb||v.seen.has(clip))continue;const u=new URL(clip);if(!/^\/videos\/(?:[a-f0-9]\/){5}[a-f0-9]{20,80}-clip\.mp4$/i.test(u.pathname))continue;v.seen.add(clip);v.items.push({url:clip,thumb,video:true});if(v.items.length>=300)break}
      const next=directSafeURL(doc.querySelector('a.pagination-next[href]')?.getAttribute('href'),url,['www.youjizz.com']);v.nextURL=next&&new URL(next).pathname.startsWith('/search/')?next:null;v.pages++}
    return {source:'YouJizz',items:v.items.slice(offset,offset+20).map((item,i)=>({...item,index:offset+i})),next:offset+20<v.items.length||v.nextURL&&offset+20<=v.items.length&&v.pages<15?offset+20:null};
  }

  let adultImageGeneration=0,adultImageState=null;
  function closeAdultImageSearch(){adultImageGeneration++;adultImageState=null;el('hck-adult-overlay')?.remove();}
  function openAdultImageSearch(){
    closeImageSearch();closeAdultImageSearch();el('hck-in')?.blur();const generation=adultImageGeneration,epoch=state.scopeEpoch,overlay=document.createElement('div');overlay.id='hck-adult-overlay';overlay.className='hck-img-overlay';
    overlay.innerHTML=`<section class="hck-img-panel" role="dialog" aria-modal="true" aria-label="صور للبالغين"><div class="hck-img-head"><b>صور للبالغين · +18</b><button type="button" data-adult-close aria-label="إغلاق">✕</button></div><div class="hck-adult-gate"><p>هذه النافذة قد تعرض صوراً صريحة للبالغين. كلمة البحث ستُرسل إلى الموقع الذي تختاره؛ لا ترسل شيئاً إلا لشخص بالغ وموافق.</p><button type="button" data-adult-accept>عمري 18 سنة أو أكثر، متابعة</button><button type="button" data-adult-cancel>إلغاء</button></div><div class="hck-adult-body" hidden><label class="hck-adult-source">الموقع <select data-adult-provider><option value="pornpics">PornPics · بحث من المتصفح</option><option value="youjizz">YouJizz · فيديو قصير من المتصفح</option><option value="arabx">عرب إكس · يحتاج السيرفر</option><option value="zebawy">زباوي · يحتاج السيرفر</option></select></label><form class="hck-img-form"><input data-adult-query type="search" maxlength="100" placeholder="ابحث هنا…" autocomplete="off"><button type="submit">بحث</button></form><div class="hck-img-source"><span>PornPics والفيديو القصير بحثهما من جهازك؛ إرسال الفيديو يحتاج البوت</span></div><div class="hck-img-status" role="status"></div><div class="hck-img-results"></div></div></section>`;
    el('hck-bg').appendChild(overlay);const gate=overlay.querySelector('.hck-adult-gate'),body=overlay.querySelector('.hck-adult-body'),form=body.querySelector('form'),input=body.querySelector('input'),provider=body.querySelector('[data-adult-provider]'),grid=body.querySelector('.hck-img-results'),status=body.querySelector('.hck-img-status');
    const active=()=>generation===adultImageGeneration&&epoch===state.scopeEpoch&&overlay.isConnected;
    overlay.querySelector('[data-adult-close]').onclick=closeAdultImageSearch;overlay.querySelector('[data-adult-cancel]').onclick=closeAdultImageSearch;overlay.onclick=e=>{if(e.target===overlay)closeAdultImageSearch()};overlay.onkeydown=e=>{if(e.key==='Escape')closeAdultImageSearch()};
    const more=()=>{const x=adultImageState;if(active()&&x&&!x.loading&&x.next!=null&&grid.scrollHeight<=grid.clientHeight+120)setTimeout(()=>{if(active()&&x===adultImageState&&!x.loading&&x.next!=null&&grid.scrollHeight<=grid.clientHeight+120)void loadPage(false)},100)};
    function previewShortVideo(item,local){
      const popup=document.createElement('div');popup.className='hck-short-preview';popup.innerHTML='<div role="dialog" aria-modal="true" aria-label="معاينة فيديو قصير"><b>معاينة فيديو قصير</b><video controls playsinline preload="metadata"></video><small>هذا مقطع المعاينة القصير من الموقع، وقد يكون صامتاً.</small><div class="hck-short-preview-actions"><button type="button" data-send>إرسال</button><button type="button" data-close>إلغاء</button></div><span role="status"></span></div>';overlay.querySelector('.hck-img-panel').appendChild(popup);const video=popup.querySelector('video'),status=popup.querySelector('[role=status]'),button=popup.querySelector('[data-send]');video.src=item.url;const close=()=>{video.pause();video.removeAttribute('src');video.load();popup.remove()};popup.querySelector('[data-close]').onclick=close;popup.onclick=e=>{if(e.target===popup)close()};video.play().catch(()=>{});
      button.onclick=async()=>{if(!active()||local!==adultImageState||local.sending)return;if(!window.confirm('إرسال هذا المقطع؟ سيرفر البوت سينزّله من الموقع للإرسال. تأكد أن المستلم بالغ وموافق.'))return;local.sending=true;button.disabled=true;status.textContent='جارٍ تنزيل المقطع وإرساله…';try{const result=await api('/api/wa/chat/send-short-preview',{jid:state.jid,url:item.url});if(!result.sent)throw Error('تعذّر الإرسال');playSendSound();if(active()&&local===adultImageState){close();closeAdultImageSearch();setNote('أُرسل الفيديو','ok');setTimeout(()=>catchUp(),900)}}catch(error){if(active()&&popup.isConnected){status.textContent=error.message==='HTTP 404'?'تحديث سيرفر البوت مطلوب لإرسال الفيديو':'تعذّر إرسال الفيديو: '+error.message;button.disabled=false;local.sending=false}}};
    }
    function add(items,local){for(const item of items){if(!Number.isInteger(item.index)||local.seen.has(item.index))continue;local.seen.add(item.index);const cell=document.createElement('div'),button=document.createElement('button'),img=document.createElement('img');cell.className='hck-img-cell';button.type='button';button.setAttribute('aria-label','اختيار صورة');img.loading='lazy';img.referrerPolicy='no-referrer';img.alt='';if(local.provider==='pornpics'||local.provider==='youjizz')img.src=item.thumb;else{const q=new URLSearchParams({jid:state.jid,sourceNumberId:state.sourceNumberId,searchId:local.id,index:String(item.index)});if(tokenOf())q.set('token',tokenOf());const path='/api/wa/chat/adult-image-preview?'+q;img.src=typeof window.BOT_API_URL==='function'?window.BOT_API_URL(path):path;}img.onerror=()=>{cell.remove();if(active()&&local===adultImageState)more()};button.appendChild(img);cell.appendChild(button);if(item.video){const badge=document.createElement('span');badge.className='hck-video-badge';badge.textContent='▶ فيديو';cell.appendChild(badge)}grid.appendChild(cell);
      button.onclick=async()=>{if(!active()||local!==adultImageState||local.sending)return;if(item.video){previewShortVideo(item,local);return}const destination=state.name||state.jid;if(!window.confirm('إرسال الصورة إلى «'+destination+'»؟ تأكد أن الطرف المستلم بالغ وموافق.'))return;local.sending=true;button.disabled=true;status.textContent='جارٍ إرسال الصورة…';try{if(local.provider==='pornpics'){const blob=await directImageBlob(item.url);if(!active()||local!==adultImageState)return;if(!await uploadBlob(blob,'image','')){if(active()&&local===adultImageState){status.textContent='تعذّر إرسال الصورة؛ حاول مرة أخرى';button.disabled=false;local.sending=false}return}}else{await api('/api/wa/chat/adult-image-send',{jid:state.jid,searchId:local.id,index:item.index});playSendSound()}if(active()&&local===adultImageState){closeAdultImageSearch();setNote('أُرسلت الصورة','ok');setTimeout(()=>catchUp(),900)}}catch(error){if(active()&&local===adultImageState){status.textContent='تعذّر الإرسال: '+error.message;button.disabled=false;local.sending=false}}};}}
    async function loadPage(first){if(!active()||!adultImageState||adultImageState.loading)return;const local=adultImageState,offset=first?0:local.next;local.loading=true;let success=false;status.textContent='جارٍ البحث…';try{const out=local.provider==='pornpics'?await directSearchPage(local.client||(local.client=await createDirectSearch(local.query)),offset):local.provider==='youjizz'?await directShortVideoPage(local,offset):await api('/api/wa/chat/adult-image-search',first?{jid:state.jid,query:local.query,provider:local.provider,adultConfirmed:true}:{jid:state.jid,searchId:local.id,offset});if(!active()||local!==adultImageState)return;const expectedSource={pornpics:'PornPics',youjizz:'YouJizz',arabx:'عرب إكس',zebawy:'زباوي'}[local.provider];if(first&&out.source!==expectedSource)throw Error('السيرفر لم يحدّث دعم الموقع المحدد؛ حدّث البوت وأعد تشغيله');local.id=out.searchId||null;local.next=Number.isInteger(out.next)&&out.next>offset?out.next:null;add(Array.isArray(out.items)?out.items:[],local);success=true;status.textContent=grid.children.length?(local.next!==null?'اضغط صورة لاختيارها · اسحب للمزيد':'اضغط صورة لاختيارها · انتهت النتائج'):'ما لقينا صور؛ جرّب كلمة بحث تانية';}catch(error){if(active()&&local===adultImageState){status.textContent=(error.message==='HTTP 404'?'السيرفر الحالي لا يحتوي خدمة البحث؛ حدّث البوت وأعد تشغيله.':('تعذّر البحث: '+error.message))+' ';const retry=document.createElement('button');retry.type='button';retry.textContent='إعادة المحاولة';retry.onclick=()=>loadPage(first);status.appendChild(retry)}}finally{local.loading=false;if(success&&active()&&local===adultImageState)more()}}
    function search(){grid.innerHTML='';adultImageState={query:input.value.trim(),provider:provider.value,id:null,next:null,loading:false,sending:false,seen:new Set()};void loadPage(true)}
    overlay.querySelector('[data-adult-accept]').onclick=()=>{gate.hidden=true;body.hidden=false;search()};form.onsubmit=e=>{e.preventDefault();search()};provider.onchange=()=>{if(!['pornpics','youjizz'].includes(provider.value)&&!window.confirm('هذا الموقع لا يسمح بالبحث المباشر من المتصفح. البحث فيه يستخدم سيرفر البوت. متابعة؟')){provider.value=adultImageState?.provider||'pornpics';return}search()};grid.onscroll=()=>{if(adultImageState?.next!=null&&grid.scrollTop+grid.clientHeight>=grid.scrollHeight-180)void loadPage(false)};
  }

  function mentionQuery(){
    if(state.kind!=='group')return null;const input=el('hck-in');if(!input)return null;
    const value=input.value,end=input.selectionStart??value.length,before=value.slice(0,end),m=before.match(/(?:^|\s)@([^\s@]{0,60})$/u);
    if(!m)return null;return {value,end,start:end-m[1].length-1,query:m[1].toLocaleLowerCase()};
  }
  let mentionLimit=40,mentionSearchKey='',mentionRenderKey='';
  function renderMentions(){
    const box=el('hck-mentions'),query=mentionQuery();if(!box)return;box.hidden=!query;if(!query){box.innerHTML='';mentionSearchKey='';mentionRenderKey='';return}
    const searchKey=state.scopeEpoch+'|'+query.query;if(searchKey!==mentionSearchKey){mentionSearchKey=searchKey;mentionLimit=40;mentionRenderKey='';box.scrollTop=0}
    if(state.mentionLoading){box.innerHTML='<small>جارٍ تحميل أعضاء المجموعة…</small>';mentionRenderKey='';return}
    if(!state.mentionMembers){box.innerHTML='<small>تعذّر تحميل الأعضاء؛ اكتب @ مجدداً للمحاولة.</small>';mentionRenderKey='';return}
    const matches=state.mentionMembers.map(m=>({...m,name:memberDisplayName(m)})).filter(m=>m.name.toLocaleLowerCase().includes(query.query)||(m.number||'').includes(query.query));
    const shown=matches.slice(0,mentionLimit),signature=JSON.stringify([searchKey,mentionLimit,matches.length,shown.map(m=>[m.id,m.name,m.number])]);
    if(signature===mentionRenderKey)return;mentionRenderKey=signature;const scroll=box.scrollTop;
    box.innerHTML=shown.length?'<small>اختر الشخص للذكر · '+matches.length+' عضو</small>'+shown.map((m,i)=>`<button type="button" data-mention-index="${i}"><span>${esc(m.name)}</span>${m.number?`<small dir="ltr">+${esc(m.number)}</small>`:''}</button>`).join('')+(shown.length<matches.length?'<button type="button" data-mention-more>عرض المزيد</button>':''):'<small>لا يوجد عضو مطابق</small>';
    box.scrollTop=scroll;const more=()=>{if(mentionLimit<matches.length){mentionLimit+=40;renderMentions()}};
    box.querySelector('[data-mention-more]')?.addEventListener('click',more);
    box.onscroll=()=>{if(box.scrollTop+box.clientHeight>=box.scrollHeight-20)more()};
    box.querySelectorAll('[data-mention-index]').forEach(button=>button.addEventListener('click',()=>{
      const m=shown[Number(button.dataset.mentionIndex)],q=mentionQuery(),input=el('hck-in');if(!m||!q||!input)return;
      let token='@'+m.name.replace(/[@\r\n]/g,' ').trim().slice(0,60);if(token==='@')token='@عضو';
      let suffix=2,base=token;while(state.mentionSelected.some(x=>x.id!==m.id&&x.token===token))token=base+' ['+(suffix++)+']';
      state.mentionSelected=state.mentionSelected.filter(x=>x.id!==m.id);state.mentionSelected.push({id:m.id,token});
      input.value=q.value.slice(0,q.start)+token+' '+q.value.slice(q.end);const cursor=q.start+token.length+1;input.focus();input.setSelectionRange(cursor,cursor);syncComposer();box.hidden=true;
    }));
  }
  async function loadGroupMembers(){
    if(state.kind!=='group'||state.mentionMembers||state.mentionLoading)return;
    const epoch=state.scopeEpoch;state.mentionLoading=true;renderMentions();
    try{const out=await api('/api/wa/chat/group/profile',{jid:state.jid});if(epoch!==state.scopeEpoch)return;
      state.mentionMembers=(Array.isArray(out.members)?out.members:[]).filter(m=>/^\d{1,30}@(s\.whatsapp\.net|lid)$/i.test(String(m.id||''))).map(m=>{
        const aliases=[m.id,...(Array.isArray(m.aliases)?m.aliases:[])];const ids=new Set(aliases.map(personId));const recent=[...state.messages].reverse().find(x=>!x.fromMe&&[x.participant,x.participantAlt,x.senderKey].some(id=>ids.has(personId(id)))&&x.name&&!/^(عضو|[+\d\s().-]+)$/.test(x.name));
        const name=String((m.name&&m.name!=='عضو'?m.name:null)||recent?.name||'').replace(/[@\r\n]/g,' ').trim();const number=/^\d{6,20}$/.test(String(m.number||''))?String(m.number):'';return {id:String(m.id),aliases,name:name||'عضو',number};
      });
      render(state.messages,true);
    }catch(error){if(epoch===state.scopeEpoch)state.mentionMembers=null}finally{if(epoch===state.scopeEpoch){state.mentionLoading=false;renderMentions()}}
  }
  async function updateMentions(){
    const input=el('hck-in');if(input)state.mentionSelected=state.mentionSelected.filter(x=>input.value.includes(x.token));
    if(!mentionQuery()){renderMentions();return}if(state.mentionMembers||state.mentionLoading){renderMentions();return}
    await loadGroupMembers();
  }
  function prepareMentions(text){
    let wire=text;const ids=[];
    for(const item of [...state.mentionSelected].sort((a,b)=>b.token.length-a.token.length)){if(!wire.includes(item.token))continue;wire=wire.split(item.token).join('@'+item.id.split('@')[0]);ids.push(item.id)}
    return {wire,ids:[...new Set(ids)]};
  }

  function savedQuery() {
    const input=el('hck-in');if(!input)return null;
    const value=input.value, end=input.selectionStart ?? value.length;
    const start=value.lastIndexOf('~',Math.max(0,end-1));
    if(start<0 || start>=end || /[\r\n~]/.test(value.slice(start+1,end)))return null;
    return {start,end,query:value.slice(start+1,end).trim().toLocaleLowerCase(),value};
  }
  const savedReplyTypes={text:'نص',image:'صورة',video:'فيديو',audio:'صوت',document:'ملف',sticker:'ملصق',reaction:'تفاعل',rotating:'متناوب',morphing:'متغير',album:'ألبوم',button_quick:'أزرار',button_list:'قائمة',button_url:'رابط',carousel:'بطاقات',ai:'ذكاء اصطناعي',poll:'تصويت',contact:'جهة اتصال',location:'موقع',event:'حدث',code:'كود',html:'صفحة'};
  function renderSavedReplies() {
    const box=el('hck-saved'),list=el('hck-saved-list'),status=el('hck-saved-status'),q=savedQuery();
    if(!box || !list || !status)return;
    box.hidden=!q;if(!q){list.innerHTML='';return;}
    if(state.savedRepliesLoading){status.textContent='جارٍ تحميل الردود…';list.innerHTML='';return;}
    if(!state.savedReplies){status.textContent='تعذّر تحميل الردود. احذف ~ واكتبها مجدداً للمحاولة.';list.innerHTML='';return;}
    const rows=state.savedReplies.filter(r=>(r.name+' '+r.type+' '+(savedReplyTypes[r.type]||'')).toLocaleLowerCase().includes(q.query));
    status.textContent=rows.length?'':state.savedReplies.length?'لا توجد ردود مطابقة.':'لا توجد ردود محفوظة بعد.';
    list.innerHTML=rows.map((r,i)=>`<button type="button" data-saved-index="${i}"><span>${esc(r.name)}</span><small>${esc(savedReplyTypes[r.type]||r.type)}</small></button>`).join('');
    list.querySelectorAll('[data-saved-index]').forEach(button=>button.addEventListener('click',()=>sendSavedReply(rows[Number(button.dataset.savedIndex)])));
  }
  async function updateSavedReplies() {
    const q=savedQuery();if(!q){renderSavedReplies();return;}
    if(state.savedReplies || state.savedRepliesLoading){renderSavedReplies();return;}
    const epoch=state.scopeEpoch,request=++state.savedRepliesRequest;state.savedRepliesLoading=true;renderSavedReplies();
    try {
      const out=await api('/api/wa/chat/saved-replies');
      if(epoch!==state.scopeEpoch || request!==state.savedRepliesRequest)return;
      state.savedReplies=Array.isArray(out.replies)?out.replies.filter(r=>r&&typeof r.id==='string').map(r=>({id:r.id,name:String(r.name||'رد محفوظ'),type:String(r.type||'text')})):[];
    }catch(error){if(epoch===state.scopeEpoch && request===state.savedRepliesRequest)state.savedReplies=null;}
    finally{if(epoch===state.scopeEpoch && request===state.savedRepliesRequest){state.savedRepliesLoading=false;renderSavedReplies();}}
  }
  async function sendSavedReply(reply) {
    const q=savedQuery(),input=el('hck-in');if(!reply || !q || !input || state.sending)return;
    if(reply.type==='reaction' && !state.reply?.id){setNote('اختر الرسالة المراد التفاعل معها أولاً', 'warn');return;}
    const epoch=state.scopeEpoch,button=el('hck-send'),original=q.value;
    state.sending=true;if(button)button.disabled=true;syncComposer();
    el('hck-saved').hidden=true;setNote('⏳ جارٍ إرسال الرد المحفوظ…','warn');
    try{
      await api('/api/wa/chat/send-saved-reply',{jid:state.jid,id:reply.id,replyTo:state.reply?.id||''});
      if(epoch!==state.scopeEpoch)return;
      if(input.value===original)input.value=original.slice(0,q.start)+original.slice(q.end);syncComposer();
      if(reply.type==='reaction')setReply(null);
      state.savedReplies=null;renderSavedReplies();playSendSound();setNote('🟢 أُرسل الرد · قد يتأخر ظهوره في السجل','ok');
      setTimeout(()=>catchUp(),900);
    }catch(error){if(epoch===state.scopeEpoch){setNote('❌ '+error.message,'err');toast('تعذّر الإرسال: '+error.message+'؛ تحقّق من المحادثة قبل إعادة المحاولة.');renderSavedReplies();}}
    finally{if(epoch===state.scopeEpoch){state.sending=false;if(button)button.disabled=false;syncComposer();}}
  }

  async function send() {
    if (state.sending || !state.jid) return;
    prepareSendSound();
    const epoch=state.scopeEpoch;
    const input = el('hck-in');
    // Never send the command as a chat message if an IME delayed its input event.
    if(activateAiCommand()||activateImageCommand())return;
    const original = (input?.value || '').trim();
    if (!original) return;
    const selected=state.mentionSelected.slice(),prepared=prepareMentions(original),text=prepared.wire,mentions=prepared.ids;
    try { notifyTyping(false); } catch { }   // [TYPING v8.63.0] توقّف عن «يكتب» عند الإرسال
    state.sending = true;
    const button = el('hck-send');
    if (button) button.disabled = true;
    const tempId = 'tmp-' + Date.now() + '-' + Math.random().toString(16).slice(2);
    const temp = { id: tempId, jid: state.jid, fromMe: true, type: 'text', text, ts: Date.now(), time: nowTime(), ack: 0, pending: true };
    state.messages.push(temp);
    state.pending.set(tempId, temp);
    render(state.messages, true);
    if (input) input.value = '';syncComposer();state.mentionSelected=[];if(el('hck-mentions'))el('hck-mentions').hidden=true;
    const replyId = state.reply?.id || null;
    setReply(null);
    try {
      const out = await api('/api/wa/chat/send', { jid: state.jid, phoneNumber: state.phoneNumber, text, replyTo: replyId, ...(mentions.length?{mentions}:{}) });
      const index = state.messages.findIndex((m) => m.id === tempId);
      if (out.message) { if (index >= 0) state.messages.splice(index, 1); state.messages=mergeLists(state.messages,[out.message]); }
      else if (index >= 0) state.messages[index].pending = false;
      state.pending.delete(tempId);
      render(state.messages, true);
      playSendSound();
      setNote('🟢 أُرسلت · بانتظار الإيصال', 'ok');
      setTimeout(() => catchUp(), 900);
    } catch (error) {
      if(error?.code==='CHAT_SCOPE_CHANGED')return;
      const index = state.messages.findIndex((m) => m.id === tempId);
      if (index >= 0) state.messages.splice(index, 1);
      state.pending.delete(tempId);
      if(input){input.value=original+(input.value?'\n'+input.value:'');state.mentionSelected=[...selected,...state.mentionSelected.filter(m=>!selected.some(old=>old.id===m.id))];}syncComposer();
      render(state.messages, true);
      toast('تعذّر الإرسال: ' + error.message);
      setNote('❌ ' + error.message, 'err');
    } finally {
      if(epoch===state.scopeEpoch){state.sending = false;if (button) button.disabled = false;syncComposer();}
    }
  }

  async function sendToTelegram(button, id) {
    if (!button || button.disabled) return;
    const old = button.textContent;
    button.disabled = true;
    button.textContent = '…';
    try {
      await api('/api/wa/chat/to-telegram', { jid: state.jid, id, phoneNumber: state.phoneNumber });
      button.textContent = '✅';
      setNote('✅ أُرسل الوسيط إلى تيليجرام', 'ok');
      setTimeout(() => { button.textContent = old; button.disabled = false; }, 2200);
    } catch (error) { button.textContent = '❌'; toast(error.message); button.disabled = false; }
  }

  function kindOfFile(file) {
    const mime = String(file.type || '').toLowerCase();
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    return 'document';
  }
  async function uploadBlob(blob, kind, name) {
    const epoch=state.scopeEpoch,source=state.sourceNumberId,replyId=state.reply?.id || '';
    if(!source || !state.jid)throw Error('اختر رقم المحادثة أولاً');
    try {
      setNote('⏳ جارٍ الإرسال…', 'warn');
      const query = new URLSearchParams({ jid: state.jid, sourceNumberId: state.sourceNumberId, kind, phoneNumber: state.phoneNumber || '', caption: name || '', replyTo:replyId });
      if (tokenOf()) query.set('token', tokenOf());
      const response = await fetch('/api/wa/chat/send-media?' + query.toString(), {
        method: 'POST',
        headers: { 'x-webapp-token': tokenOf(), 'content-type': blob.type || 'application/octet-stream', 'x-mime':blob.type || 'application/octet-stream', 'x-file-name':encodeURIComponent(name || '') },
        body: blob,
      });
      const json = await response.json().catch(() => ({}));
      if(epoch!==state.scopeEpoch || source!==state.sourceNumberId)return false;
      if (!response.ok || json.error) throw Error(json.error || 'HTTP ' + response.status);
      if(replyId && state.reply?.id===replyId)setReply(null);
      playSendSound();setNote('🟢 أُرسل الوسيط', 'ok');
      setTimeout(() => catchUp(), 700);
      return true;
    } catch (error) { if(epoch===state.scopeEpoch){setNote('❌ ' + error.message, 'err');toast(error.message);} return false; }
  }
  async function uploadFile(file,kindOverride='') {
    if (file.size > 16 * 1024 * 1024) { toast('الحجم أكبر من 16 ميجابايت'); return false; }
    return uploadBlob(file, kindOverride || kindOfFile(file), file.name || 'ملف');
  }
  // Sticker bytes live in IndexedDB on this browser only. A stable content hash
  // deduplicates repeated messages; a hashed login scopes the local collection.
  const stickerStore={db:null,urls:[],busy:false,generation:0};
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  async function stickerOwner(){const token=tokenOf();if(!token)throw Error('سجّل الدخول أولاً لفتح ملصقاتك');if(!window.crypto?.subtle)throw Error('حفظ الملصقات يحتاج اتصال HTTPS');return digest(new TextEncoder().encode(token));}
  function stickerDB(){if(stickerStore.db)return stickerStore.db;stickerStore.db=new Promise((resolve,reject)=>{const req=indexedDB.open('alsmanu-sticker-library',2);req.onupgradeneeded=()=>{const db=req.result,store=db.objectStoreNames.contains('stickers')?req.transaction.objectStore('stickers'):db.createObjectStore('stickers',{keyPath:'id'});if(!store.indexNames.contains('owner'))store.createIndex('owner','owner',{unique:false})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('تعذر فتح مكتبة الملصقات'));req.onblocked=()=>reject(Error('مكتبة الملصقات مشغولة'));});stickerStore.db.catch(()=>{stickerStore.db=null});return stickerStore.db;}
  async function stickerTransaction(mode,operation){const db=await stickerDB();return new Promise((resolve,reject)=>{const tx=db.transaction('stickers',mode),store=tx.objectStore('stickers');let req;try{req=operation(store)}catch(e){reject(e);return}tx.oncomplete=()=>resolve(req?.result);tx.onerror=()=>reject(tx.error||Error('تعذر حفظ الملصق على الجهاز'));tx.onabort=()=>reject(tx.error||Error('أُلغيت العملية'));});}
  const stickerGet=id=>stickerTransaction('readonly',s=>s.get(id));
  const stickerPut=entry=>stickerTransaction('readwrite',s=>s.put(entry));
  const stickerDelete=id=>stickerTransaction('readwrite',s=>s.delete(id));
  async function stickerList(owner){return (await stickerTransaction('readonly',s=>s.index('owner').getAll(owner))).sort((a,b)=>(b.lastUsed||0)-(a.lastUsed||0));}
  function stickerAudioSeconds(blob){return new Promise(resolve=>{
    const el=document.createElement('audio'),url=URL.createObjectURL(blob);let done=false;
    const finish=value=>{if(done)return;done=true;clearTimeout(timer);el.removeAttribute('src');URL.revokeObjectURL(url);resolve(Number.isFinite(value)&&value>0?Math.max(.1,Math.min(15,value)):5)};
    const timer=setTimeout(()=>finish(5),3500);el.onloadedmetadata=()=>finish(el.duration);el.onerror=()=>finish(5);el.preload='metadata';el.src=url;
  });}
  async function stickerData(visual,audio=null){
    if(!(visual instanceof Blob)||visual.size<12||visual.size>900*1024)throw Error('حجم الملصق غير صالح');
    const data=new Uint8Array(await visual.arrayBuffer()),tag=(a,b)=>String.fromCharCode(...data.slice(a,b));
    if(tag(0,4)!=='RIFF'||tag(8,12)!=='WEBP'||new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(4,true)!==data.length-8)throw Error('اختر ملصق WebP صالحاً');
    let animated=false;for(let pos=12;pos+8<=data.length;){const name=tag(pos,pos+4),size=new DataView(data.buffer,data.byteOffset+pos+4,4).getUint32(0,true);if(name==='ANIM')animated=true;if(size>data.length-pos-8)throw Error('ملف الملصق غير مكتمل');pos+=8+size+(size%2)}
    if(audio){if(audio.size<16||audio.size>512*1024)throw Error('حجم صوت الملصق غير صالح');const bytes=new Uint8Array(await audio.arrayBuffer());if(String.fromCharCode(...bytes.slice(0,4))!=='OggS'||!new TextDecoder('latin1').decode(bytes).includes('OpusHead'))throw Error('صوت الملصق يجب أن يكون OGG/Opus');}
    const owner=await stickerOwner();const content=await new Blob([visual,audio||new Blob([])]).arrayBuffer();const id=owner+':'+await digest(content);return {id,owner,visual,audio,animated,lastUsed:Date.now(),duration:audio?await stickerAudioSeconds(audio):0};
  }
  function clearStickerUrls(){for(const u of stickerStore.urls)URL.revokeObjectURL(u);stickerStore.urls=[];}
  function stickerObjectURL(blob){const url=URL.createObjectURL(blob);stickerStore.urls.push(url);return url;}
  async function readStickerMessage(message){
    const epoch=state.scopeEpoch,source=state.sourceNumberId;
    const fetchBlob=async url=>{const r=await fetch(url,{headers:{'x-webapp-token':tokenOf()},cache:'no-store'});if(!r.ok)throw Error('الملصق أو صوته لم يعد متاحاً');const b=await r.blob();if(!b.size)throw Error('الملف فارغ');return b};
    const visual=await fetchBlob(mediaUrl(message));let audio=null;
    if(message.hasStickerSound){const q=new URLSearchParams({jid:message.jid||state.jid,id:message.id,sourceNumberId:source});audio=await fetchBlob('/api/wa/chat/sticker-audio?'+q)}
    if(epoch!==state.scopeEpoch||source!==state.sourceNumberId)throw Error('تغيّرت المحادثة؛ حاول مجدداً');
    return stickerData(visual,audio);
  }
  async function downloadSticker(message,button){
    if(button?.disabled)return;const epoch=state.scopeEpoch;if(button)button.disabled=true;
    try{const r=await fetch(mediaUrl(message)+'&dl=1',{headers:{'x-webapp-token':tokenOf()},cache:'no-store'});if(!r.ok)throw Error('الملصق غير متاح');const b=await r.blob();if(epoch!==state.scopeEpoch)return;if(!b.size)throw Error('الملف فارغ');const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='sticker-'+String(message.id).replace(/[^\w-]/g,'').slice(0,40)+'.webp';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);setNote(message.hasStickerSound?'تم طلب تنزيل WebP؛ الصوت لا يُضمَّن في ملف الصورة':'تم طلب تنزيل الملصق في الهاتف','ok');}catch(e){toast(e.message)}finally{if(button)button.disabled=false;}
  }
  function closeStickerPopup(){el('hck-sticker-popup')?.remove();}
  async function openStickerPopup(message){
    closeStickerPopup();const epoch=state.scopeEpoch,root=document.createElement('div');root.id='hck-sticker-popup';root.className='hck-sticker-popup';root.innerHTML='<section role="dialog" aria-modal="true" aria-label="خيارات الملصق"><b>خيارات الملصق</b><div class="hck-sticker-popup-preview"></div><p role="status">جارٍ تجهيز الملصق…</p><div class="hck-sticker-popup-actions"><button type="button" data-save disabled>جارٍ التحقق…</button><button type="button" data-download>تنزيل في الهاتف</button><button type="button" data-close>إغلاق</button></div></section>';el('hck-bg').appendChild(root);
    root.onclick=e=>{if(e.target===root)closeStickerPopup()};root.querySelector('[data-close]').onclick=closeStickerPopup;root.querySelector('[data-download]').onclick=()=>downloadSticker(message,root.querySelector('[data-download]'));
    const img=document.createElement('img');img.src=mediaUrl(message);img.alt='معاينة الملصق';root.querySelector('.hck-sticker-popup-preview').appendChild(img);const status=root.querySelector('p'),save=root.querySelector('[data-save]');
    try{const entry=await readStickerMessage(message);if(epoch!==state.scopeEpoch||!root.isConnected)return;let exists=Boolean(await stickerGet(entry.id));if(!root.isConnected)return;const update=()=>{save.textContent=exists?'إلغاء الحفظ':'حفظ الملصق';save.disabled=false;status.textContent=entry.audio?'ملصق بصوت · يُحفظ على هذا الجهاز':'ملصق · الصوت غير الظاهر هنا لن يُحفظ';};update();save.onclick=async()=>{save.disabled=true;try{if(exists)await stickerDelete(entry.id);else await stickerPut(entry);exists=!exists;update();toast(exists?'تم حفظ الملصق على الجهاز':'أُلغي حفظ الملصق');}catch(e){status.textContent=e.message;save.disabled=false;}};
    }catch(e){if(root.isConnected)status.textContent=e.message;}
  }
  function closeStickerShelf(){stickerStore.generation++;el('hck-sticker-shelf')?.remove();clearStickerUrls();el('hck-open-stickers')?.setAttribute('aria-expanded','false');}
  async function sendSavedSticker(item,button){
    if(stickerStore.busy)return;stickerStore.busy=true;button.disabled=true;const epoch=state.scopeEpoch,source=state.sourceNumberId,replyId=state.reply?.id||'',q=new URLSearchParams({jid:state.jid,sourceNumberId:source,replyTo:replyId});
    try{let url='/api/wa/chat/send-sticker?'+q,body=item.visual,headers={'x-webapp-token':tokenOf(),'content-type':'image/webp'};
      if(item.audio){const meta=new TextEncoder().encode(JSON.stringify({visualBytes:item.visual.size,audioBytes:item.audio.size,duration:item.duration||5,animated:item.animated===true})),head=new Uint8Array(4);new DataView(head.buffer).setUint32(0,meta.length);body=new Blob([head,meta,item.visual,item.audio],{type:'application/octet-stream'});url='/api/wa/chat/send-sound-sticker?'+q;headers={'x-webapp-token':tokenOf(),'x-sticker-format':'v3','content-type':'application/octet-stream'};}
      setNote('جارٍ إرسال الملصق…','warn');const r=await fetch(url,{method:'POST',headers,body}),out=await r.json().catch(()=>({}));if(!r.ok||out.error||!out.sent)throw Error(out.error||'تعذّر إرسال الملصق');
      // Update recency only after the server accepts the send; do not resurrect
      // an item the user deleted while the request was in flight.
      try{const current=await stickerGet(item.id);if(current){current.lastUsed=Date.now();await stickerPut(current)}}catch{ /* send succeeded; never present it as failed */ }
      if(epoch===state.scopeEpoch&&source===state.sourceNumberId){if(replyId&&state.reply?.id===replyId)setReply(null);playSendSound();setNote(out.warning||'أُرسل الملصق',out.warning?'warn':'ok');closeStickerShelf();setTimeout(()=>catchUp(),700)}
    }catch(e){if(epoch===state.scopeEpoch){setNote('تعذّر الإرسال: '+e.message,'err');toast(e.message)}}finally{stickerStore.busy=false;if(button.isConnected)button.disabled=false;}
  }
  async function renderStickerShelf(){
    const root=el('hck-sticker-shelf');if(!root)return;const gen=++stickerStore.generation,list=root.querySelector('.hck-sticker-grid'),status=root.querySelector('[role=status]'),epoch=state.scopeEpoch;clearStickerUrls();list.innerHTML='';
    try{const owner=await stickerOwner(),items=await stickerList(owner);if(!root.isConnected||epoch!==state.scopeEpoch||gen!==stickerStore.generation)return;status.textContent=items.length?'اضغط الملصق لإرساله · مرتبة حسب آخر استخدام':'ما عندك ملصقات محفوظة بعد';
      for(const item of items){const card=document.createElement('div');card.className='hck-sticker-card';const send=document.createElement('button');send.type='button';send.className='hck-sticker-use';send.setAttribute('aria-label',item.audio?'إرسال ملصق بصوت':'إرسال ملصق');const image=document.createElement('img');image.src=stickerObjectURL(item.visual);image.alt='';send.appendChild(image);if(item.audio){const badge=document.createElement('span');badge.className='hck-sticker-badge';badge.textContent='♫';send.appendChild(badge)}send.onclick=()=>sendSavedSticker(item,send);const del=document.createElement('button');del.type='button';del.className='hck-sticker-remove';del.setAttribute('aria-label','حذف الملصق');del.textContent='×';del.onclick=async()=>{if(!window.confirm('تحذف الملصق المحفوظ من هذا الجهاز؟'))return;try{await stickerDelete(item.id);await renderStickerShelf()}catch(e){toast(e.message)}};card.append(send,del);list.appendChild(card)}
    }catch(e){if(root.isConnected)status.textContent=e.message;}
  }
  function openStickerImport(){
    closeStickerPopup();const root=document.createElement('div');root.id='hck-sticker-popup';root.className='hck-sticker-popup';root.innerHTML='<section role="dialog" aria-modal="true" aria-label="إضافة ملصق"><b>إضافة ملصق من الجهاز</b><label>ملف WebP<input type="file" data-visual accept="image/webp,.webp"></label><label>صوت OGG/Opus اختياري<input type="file" data-audio accept="audio/ogg,.ogg,.opus"></label><p role="status">الملصقات المتحركة مدعومة حسب المتصفح</p><div class="hck-sticker-popup-actions"><button type="button" data-save>إضافة</button><button type="button" data-close>إغلاق</button></div></section>';el('hck-bg').appendChild(root);root.onclick=e=>{if(e.target===root)closeStickerPopup()};root.querySelector('[data-close]').onclick=closeStickerPopup;root.querySelector('[data-save]').onclick=async()=>{const button=root.querySelector('[data-save]');button.disabled=true;try{const file=root.querySelector('[data-visual]').files[0],audio=root.querySelector('[data-audio]').files[0]||null;if(!file)throw Error('اختر ملف ملصق أولاً');const entry=await stickerData(file,audio);if(await stickerGet(entry.id))throw Error('الملصق محفوظ بالفعل');await stickerPut(entry);closeStickerPopup();await renderStickerShelf();toast('أُضيف الملصق على الجهاز')}catch(e){root.querySelector('[role=status]').textContent=e.message;button.disabled=false;}};
  }
  function openStickerShelf(){
    if(el('hck-sticker-shelf')){closeStickerShelf();return}el('hck-in')?.blur();const root=document.createElement('div');root.id='hck-sticker-shelf';root.className='hck-sticker-shelf';root.innerHTML='<section role="dialog" aria-modal="true" aria-label="الملصقات المحفوظة"><div class="hck-sticker-shelf-head"><b>✦ ملصقاتي</b><button type="button" data-add>＋ إضافة</button><button type="button" data-close aria-label="إغلاق">✕</button></div><small role="status">جارٍ التحميل…</small><div class="hck-sticker-grid"></div></section>';el('hck-bg').appendChild(root);el('hck-open-stickers')?.setAttribute('aria-expanded','true');root.onclick=e=>{if(e.target===root)closeStickerShelf()};root.querySelector('[data-close]').onclick=closeStickerShelf;root.querySelector('[data-add]').onclick=openStickerImport;root.addEventListener('keydown',e=>{if(e.key==='Escape')closeStickerShelf()});void renderStickerShelf();
  }

  async function copyPickedStickerFile(file){
    if(!file||file.size>16*1024*1024)throw Error('الملف أكبر من 16 ميجابايت أو غير متاح.');
    try{const bytes=typeof file.arrayBuffer==='function'?await file.arrayBuffer():await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(file)});return new File([bytes],file.name||'media',{type:file.type||'application/octet-stream',lastModified:file.lastModified||Date.now()});}
    catch{throw Error('تعذّر قراءة الملف من الهاتف؛ احفظه على الجهاز ثم اختره مجدداً.');}
  }
  let stickerDraft=null;
  function closeStickerEditor(){
    const d=stickerDraft;if(!d)return;stickerDraft=null;d.controller?.abort();
    for(const media of d.root.querySelectorAll('video,audio'))try{media.pause()}catch{}
    for(const url of [d.visualUrl,d.audioUrl])if(url)try{URL.revokeObjectURL(url)}catch{}
    d.root.remove();
  }
  function openStickerEditor(file){
    if(file.size>16*1024*1024){toast('الملف أكبر من 16 ميجابايت');return;}
    closeStickerEditor();const root=document.createElement('div');root.className='hck-sticker-editor';root.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="sticker-editor-title"><div class="sticker-head"><div><b id="sticker-editor-title">استوديو الملصق بالصوت</b><small>قص المقطع واختر الصوت قبل الإرسال</small></div><button type="button" data-sticker-cancel aria-label="إغلاق">✕</button></div><div class="sticker-preview"></div><div class="sticker-fields"><label data-video-start>بداية الفيديو بالثواني<input data-start type="number" min="0" max="3600" step="0.1" value="0"></label><label>مدة الملصق والصوت بالثواني<input data-duration type="number" min="1" max="15" step="0.1" value="5"></label></div><label class="sticker-audio-choice">اختر صوتاً من جهازك <small>اختياري للفيديو؛ يستبدل الصوت الأصلي</small><input data-audio-file type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.opus"></label><audio data-audio-preview controls hidden></audio><label data-audio-start hidden>بداية الصوت المختار بالثواني<input data-audio-offset type="number" min="0" max="3600" step="0.1" value="0"></label><p class="sticker-help">التحويل على جهازك؛ يُحمَّل محرّكه أول مرة (نحو 31 ميجابايت). المدة حتى 15 ثانية تجريبية، وقد لا يقبل واتساب المقطع كاملاً.</p><div class="sticker-error" role="status" aria-live="polite"></div><div class="sticker-actions"><button type="button" data-sticker-cancel>إلغاء</button><button type="button" data-sticker-send>تحويل وإرسال</button></div></section>`;
    document.body.appendChild(root);let visualUrl='';try{visualUrl=URL.createObjectURL(file)}catch{}
    const isImage=String(file.type||'').startsWith('image/');const preview=root.querySelector('.sticker-preview');const visual=document.createElement(isImage?'img':'video');visual.src=visualUrl;if(!isImage){visual.controls=true;visual.muted=true;visual.playsInline=true;}visual.alt=isImage?'معاينة الصورة':'';preview.appendChild(visual);
    root.querySelector('[data-video-start]').hidden=isImage;const d=stickerDraft={root,file,isImage,visualUrl,audioUrl:'',audioFile:null,epoch:state.scopeEpoch,busy:false,controller:new AbortController()};
    root.querySelectorAll('[data-sticker-cancel]').forEach(btn=>btn.onclick=()=>closeStickerEditor());
    const audio=root.querySelector('[data-audio-preview]'),audioInput=root.querySelector('[data-audio-file]'),audioLabel=root.querySelector('[data-audio-start]');
    audioInput.onchange=async()=>{const selected=audioInput.files?.[0]||null,seq=d.audioSeq=(d.audioSeq||0)+1;d.audioLoading=true;d.audioFile=null;root.querySelector('.sticker-error').textContent='';
      try{const copy=selected?await copyPickedStickerFile(selected):null;if(stickerDraft!==d||seq!==d.audioSeq)return;if(d.audioUrl)URL.revokeObjectURL(d.audioUrl);d.audioFile=copy;d.audioUrl=copy?URL.createObjectURL(copy):'';audio.hidden=!copy;audioLabel.hidden=!copy;if(copy)audio.src=d.audioUrl;else audio.removeAttribute('src');}
      catch(e){if(stickerDraft===d&&seq===d.audioSeq){root.querySelector('.sticker-error').textContent=e.message;audio.hidden=true;audioLabel.hidden=true;}}
      finally{if(seq===d.audioSeq)d.audioLoading=false;}
    };
    const start=root.querySelector('[data-start]'),duration=root.querySelector('[data-duration]'),audioOffset=root.querySelector('[data-audio-offset]');
    start.onchange=()=>{if(!isImage)try{visual.currentTime=Math.max(0,Number(start.value)||0)}catch{}};
    audioOffset.onchange=()=>{if(d.audioFile)try{audio.currentTime=Math.max(0,Number(audioOffset.value)||0)}catch{}};
    if(!isImage)visual.ontimeupdate=()=>{const end=(Number(start.value)||0)+(Number(duration.value)||0);if(end>0&&visual.currentTime>=end)visual.pause()};
    audio.ontimeupdate=()=>{const end=(Number(audioOffset.value)||0)+(Number(duration.value)||0);if(end>0&&audio.currentTime>=end)audio.pause()};
    root.querySelector('[data-sticker-send]').onclick=async()=>{
      if(d.busy)return;const error=root.querySelector('.sticker-error');error.textContent='';if(d.audioLoading){error.textContent='انتظر حتى يكتمل تحميل الصوت.';return;}
      if(!duration.checkValidity()||!start.checkValidity()||!audioOffset.checkValidity()){error.textContent='تحقق من البداية والمدة: من ثانية واحدة إلى 15 ثانية.';return;}
      if(isImage&&!d.audioFile){error.textContent='اختر ملف صوت للصورة أولاً.';return;}
      if(!isImage&&Number.isFinite(visual.duration)&&Number(start.value)>=visual.duration){error.textContent='بداية الفيديو بعد نهاية الملف.';return;}
      if(d.audioFile&&Number.isFinite(audio.duration)&&Number(audioOffset.value)>=audio.duration){error.textContent='بداية الصوت بعد نهاية الملف.';return;}
      if(file.size+(d.audioFile?.size||0)>16*1024*1024-2052){error.textContent='مجموع الملفات أكبر من 16 ميجابايت.';return;}
      d.busy=true;const button=root.querySelector('[data-sticker-send]');button.disabled=true;button.textContent='جارٍ التحويل…';
      let seconds=Number(duration.value);if(!isImage&&Number.isFinite(visual.duration))seconds=Math.min(seconds,visual.duration-(Number(start.value)||0));if(d.audioFile&&Number.isFinite(audio.duration))seconds=Math.min(seconds,audio.duration-(Number(audioOffset.value)||0));
      const ok=await uploadSoundSticker(d,{start:Number(start.value)||0,duration:seconds,audioStart:Number(audioOffset.value)||0});
      if(stickerDraft!==d)return;if(ok)closeStickerEditor();else{d.busy=false;button.disabled=false;button.textContent='تحويل وإرسال';error.textContent='تعذّر الإرسال؛ راجع الرسالة في الشات ثم حاول مجدداً.';}
    };
    root.querySelector('[data-sticker-cancel]').focus();
  }
  async function uploadSoundSticker(d,options){
    const epoch=d.epoch,source=state.sourceNumberId,replyId=state.reply?.id||'';
    const query=new URLSearchParams({jid:state.jid,sourceNumberId:source,replyTo:replyId});
    try{
      const module=await import(new URL('./sticker-codec/convert.js',document.baseURI).href);
      const converted=await module.convertSticker({file:d.file,audioFile:d.audioFile,isImage:d.isImage,...options,signal:d.controller.signal,onProgress:msg=>{if(stickerDraft===d)setNote('⏳ '+msg,'warn')}});
      if(epoch!==state.scopeEpoch||stickerDraft!==d)return false;
      const meta={visualBytes:converted.sticker.length,audioBytes:converted.audio.length,duration:converted.audioSeconds,animated:converted.animated};
      const encoded=new TextEncoder().encode(JSON.stringify(meta));const prefix=new Uint8Array(4);new DataView(prefix.buffer).setUint32(0,encoded.length,false);
      const payload=new Blob([prefix,encoded,converted.sticker,converted.audio],{type:'application/octet-stream'});
      setNote('⏳ جارٍ إرسال الملصق المُحوّل…','warn');
      const r=await fetch('/api/wa/chat/send-sound-sticker?'+query,{method:'POST',headers:{'x-webapp-token':tokenOf(),'x-sticker-format':'v3','content-type':'application/octet-stream'},body:payload});
      const out=await r.json().catch(()=>({}));if(epoch!==state.scopeEpoch)return false;
      if(!r.ok||out.error)throw Error(out.error||'تعذّر إرسال الملصق');
      if(replyId&&state.reply?.id===replyId)setReply(null);setNote('🟢 أُرسل الملصق بالصوت','ok');setTimeout(()=>catchUp(),500);return true;
    }catch(error){if(epoch===state.scopeEpoch && stickerDraft===d){setNote('❌ '+error.message,'err');toast(error.message)}return false;}
  }
  const voiceChoices = [
    ['natural', '<path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4m-3 0h6"/>', 'الطبيعي', 'صوتك الأصلي'],
    ['hacker', '<path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16"/>', 'هاكر', 'عميق وإلكتروني'],
    ['scary', '<path d="M5 20V10a7 7 0 0 1 14 0v10l-2.3-1.7L14.4 20 12 18.3 9.6 20l-2.3-1.7Z"/><path d="M9 11h.01M15 11h.01M10 14c1.2 1 2.8 1 4 0"/>', 'مرعب', 'غليظ مع صدى'],
    ['robot', '<rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6M2 12h2m16 0h2"/>', 'روبوت', 'معدني وآلي'],
    ['funny', '<circle cx="12" cy="12" r="9"/><path d="M8 10h.01M16 10h.01M8 14c1.5 3 6.5 3 8 0"/>', 'مضحك', 'كرتوني ورفيع'],
    ['radio', '<rect x="3" y="8" width="18" height="12" rx="3"/><path d="m5 8 11-5M7 12h7m-7 3h4m6-3h.01m-.01 3h.01"/>', 'راديو', 'جهاز اتصال'],
  ];
  let voiceDraft = null;
  function closeVoiceMeter(d) {
    clearInterval(d.clockTimer); cancelAnimationFrame(d.waveFrame);
    try { d.meterSource?.disconnect(); } catch {}
    try { d.meterContext?.close()?.catch?.(() => {}); } catch {}
    d.meterSource = null; d.meterContext = null; d.analyser = null;
  }
  function discardVoiceDraft() {
    const draft = voiceDraft; voiceDraft = null;
    if (!draft) return;
    closeVoiceMeter(draft); draft.abort?.abort();
    if (draft.url) URL.revokeObjectURL(draft.url);
    try { if (draft.recorder && draft.recorder.state !== 'inactive') draft.recorder.stop(); } catch {}
    try { draft.stream?.getTracks().forEach(t => t.stop()); } catch {}
    state.rec = null;
    el('hck-voice-panel')?.remove();
    const mic = el('hck-mic'); if (mic) { mic.classList.remove('rec'); mic.setAttribute('aria-expanded', 'false'); }
  }
  function voiceElapsed(d) {
    return Math.max(0, (d.elapsedMs || 0) + (d.phase === 'recording' ? performance.now() - d.segmentStart : 0));
  }
  function voiceClock(ms) {
    const seconds = Math.min(120, Math.floor(ms / 1000));
    return String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
  }
  function paintVoiceDraft() {
    const d = voiceDraft, panel = el('hck-voice-panel'); if (!d || !panel) return;
    const live = d.phase === 'recording' || d.phase === 'paused';
    panel.dataset.phase = d.phase;
    panel.querySelector('.hck-vdraft-choices').hidden = live || d.phase === 'finishing' || d.phase === 'sending';
    panel.querySelectorAll('[data-voice-choice]').forEach(b => {
      const selected = b.dataset.voiceChoice === d.effect;
      b.classList.toggle('selected', selected); b.setAttribute('aria-pressed', String(selected));
      b.disabled = live || d.phase === 'starting' || d.phase === 'processing' || d.phase === 'finishing' || d.phase === 'sending';
    });
    panel.querySelector('.hck-vdraft-head b').textContent = live ? 'رسالتك الصوتية' : 'اختار صوتك';
    panel.querySelector('.hck-vdraft-live').hidden = !live;
    panel.querySelector('.hck-vdraft-live-top b').textContent = d.phase === 'paused' ? 'متوقف مؤقتاً' : 'جارٍ التسجيل';
    panel.querySelector('.hck-vdraft-clock').textContent = voiceClock(voiceElapsed(d));
    panel.querySelector('.hck-vdraft-live-foot span').textContent = voiceChoices.find(v => v[0] === d.effect)?.[2] || 'الطبيعي';
    panel.querySelector('.hck-vdraft-meter-note').textContent = d.meterUnavailable ? 'الموجة غير مدعومة في المتصفح' : 'الموجة تتفاعل مع صوتك';
    const msg = panel.querySelector('.hck-vdraft-status');
    msg.textContent = ({choose:'التحويل على جهازك · تنزيل المحرك أول مرة نحو 31 ميجابايت · الحد دقيقتان', starting:'جارٍ فتح الميكروفون…', recording:'تقدر توقف مؤقتاً أو تعاين قبل الإرسال', paused:'التسجيل محفوظ مؤقتاً · اضغط متابعة', finishing:'جارٍ إنهاء التسجيل…', processing:d.progress || 'جارٍ تجهيز الصوت على جهازك…', ready:'اسمع التسجيل قبل الإرسال، أو جرّب صوتاً آخر', sending:d.progress || 'جارٍ تجهيز وإرسال الصوت…', error:d.error || 'تعذّر تجهيز الصوت'})[d.phase] || '';
    const start = panel.querySelector('[data-voice-start]');
    start.hidden = !['choose','ready','error'].includes(d.phase);
    start.textContent = d.raw ? 'تسجيل جديد' : 'بدء التسجيل';
    const pause = panel.querySelector('[data-voice-pause]'); pause.hidden = !live;
    pause.textContent = d.phase === 'paused' ? '▶ متابعة' : 'Ⅱ إيقاف مؤقت';
    pause.setAttribute('aria-label', d.phase === 'paused' ? 'متابعة التسجيل' : 'إيقاف التسجيل مؤقتاً');
    panel.querySelector('[data-voice-review]').hidden = !live;
    panel.querySelector('[data-voice-cancel-inline]').hidden = !live;
    panel.querySelector('[data-voice-send]').hidden = !(live || d.phase === 'ready');
    panel.querySelector('[data-voice-retry]').hidden = d.phase !== 'error' || !d.raw;
    const audio = panel.querySelector('audio');
    audio.hidden = d.phase !== 'ready';
    if (d.phase === 'ready' && audio.src !== d.url) audio.src = d.url;
    panel.querySelector('[data-voice-cancel]').disabled = d.phase === 'sending';
  }
  function startVoiceMeter(d, stream) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) { d.meterUnavailable = true; return; }
    try {
      const context = new Context(); d.meterContext = context;
      const analyser = context.createAnalyser(); analyser.fftSize = 512;
      const source = context.createMediaStreamSource(stream); source.connect(analyser);
      d.meterSource = source; d.analyser = analyser; d.meterUnavailable = false;
      context.resume?.().catch?.(() => {});
      const samples = new Uint8Array(analyser.fftSize); let last = 0;
      const draw = (now) => {
        if (voiceDraft !== d || !d.analyser) return;
        if (d.phase === 'recording' && now - last >= 65) {
          last = now; analyser.getByteTimeDomainData(samples);
          const bars = el('hck-voice-panel')?.querySelectorAll('.hck-vdraft-wave i') || [];
          bars.forEach((bar, index) => {
            const start = Math.floor(index * samples.length / bars.length), end = Math.floor((index + 1) * samples.length / bars.length);
            let peak = 0; for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i] - 128) / 128);
            bar.style.transform = `scaleY(${Math.max(.08, Math.min(1, Math.pow(peak, .65) * 2.8)).toFixed(3)})`;
          });
        }
        d.waveFrame = requestAnimationFrame(draw);
      };
      d.waveFrame = requestAnimationFrame(draw);
    } catch { d.meterUnavailable = true; try { d.meterContext?.close(); } catch {} d.meterContext=null; d.analyser=null; }
  }
  async function voiceEffectRequest(blob, effect, format, d, signal) {
    const module=await import(new URL('./sticker-codec/voice.js?v=1',document.baseURI).href);
    if(signal.aborted)throw new DOMException('أُلغي التحويل','AbortError');
    const result=await module.convertVoice(blob,{effect,format,signal,onProgress:message=>{
      if(voiceDraft===d && d.epoch===state.scopeEpoch && !signal.aborted){d.progress=message;paintVoiceDraft()}
    }});
    if(voiceDraft!==d || d.epoch!==state.scopeEpoch)throw Error('تغيّرت المحادثة');
    return result;
  }
  async function previewVoiceDraft(d) {
    if (!d.raw || voiceDraft !== d) return;
    d.abort?.abort(); const controller = new AbortController(); d.abort = controller;
    const effect = d.effect; d.phase = 'processing'; d.progress=''; d.error = ''; paintVoiceDraft();
    try {
      const result = await voiceEffectRequest(d.raw, effect, 'wav', d, controller.signal);
      if (voiceDraft !== d || d.abort !== controller) return;
      if (d.url) URL.revokeObjectURL(d.url);
      d.preview = result; d.url = URL.createObjectURL(result); d.phase = 'ready'; paintVoiceDraft();
    } catch (error) {
      if (voiceDraft !== d || d.abort !== controller || error.name === 'AbortError') return;
      d.phase = 'error'; d.error = error.message || 'تعذّر التحويل على جهازك';
      paintVoiceDraft();
    }
    if (voiceDraft === d && d.phase === 'ready' && d.intent === 'send') { d.intent = ''; void sendVoiceDraft(d); }
    else if (d.phase === 'error') d.intent = '';
  }
  function finishVoiceDraft(d, intent = 'review') {
    if (voiceDraft !== d || !['recording','paused'].includes(d.phase)) return;
    d.elapsedMs = voiceElapsed(d); d.intent = intent; d.phase = 'finishing'; paintVoiceDraft();
    try { d.recorder.stop(); }
    catch (error) { closeVoiceMeter(d); d.stream?.getTracks().forEach(t=>t.stop()); state.rec=null; d.phase='error'; d.error='تعذّر إنهاء التسجيل'; paintVoiceDraft(); }
  }
  function togglePauseVoiceDraft(d) {
    if (voiceDraft !== d) return;
    try {
      if (d.phase === 'recording') { d.recorder.pause(); d.elapsedMs = voiceElapsed(d); d.phase='paused'; }
      else if (d.phase === 'paused') { d.recorder.resume(); d.segmentStart=performance.now(); d.phase='recording'; }
      paintVoiceDraft();
    } catch { toast('الإيقاف المؤقت غير مدعوم في هذا المتصفح'); }
  }
  async function beginVoiceDraft(d) {
    if (!navigator?.mediaDevices?.getUserMedia || !window.MediaRecorder) { d.phase='error'; d.error='التسجيل غير مدعوم في هذا المتصفح'; paintVoiceDraft(); return; }
    d.abort?.abort(); if (d.url) { URL.revokeObjectURL(d.url); d.url = ''; } d.raw = null; d.preview = null; d.intent=''; d.elapsedMs=0; d.failed=false;
    d.phase = 'starting'; paintVoiceDraft();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (voiceDraft !== d || d.epoch !== state.scopeEpoch) { stream.getTracks().forEach(t=>t.stop()); return; }
      d.stream = stream;
      const types = ['audio/ogg;codecs=opus','audio/webm;codecs=opus','audio/mp4','audio/webm'];
      const mime = types.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
      const recorder = new MediaRecorder(stream, mime ? {mimeType:mime} : undefined), chunks = [];
      d.recorder = recorder; state.rec = recorder;
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      recorder.onerror = () => { if (voiceDraft === d) { d.failed=true; closeVoiceMeter(d); stream.getTracks().forEach(t=>t.stop()); state.rec=null; d.error='تعذّر تسجيل الصوت'; d.phase='error'; paintVoiceDraft(); } };
      recorder.onstop = () => {
        closeVoiceMeter(d); stream.getTracks().forEach(t=>t.stop());
        if (state.rec === recorder) state.rec = null;
        if (voiceDraft !== d || d.epoch !== state.scopeEpoch || d.failed) return;
        el('hck-mic')?.classList.remove('rec');
        d.raw = new Blob(chunks, {type:recorder.mimeType || mime || 'audio/webm'});
        if (d.raw.size < 900 || d.raw.size > 10 * 1024 * 1024) { d.intent=''; d.phase='error'; d.error='التسجيل قصير جداً أو أكبر من 10 ميجابايت'; paintVoiceDraft(); return; }
        void previewVoiceDraft(d);
      };
      recorder.start(); d.segmentStart=performance.now(); d.phase='recording'; startVoiceMeter(d,stream); el('hck-mic')?.classList.add('rec'); paintVoiceDraft();
      d.clockTimer = setInterval(() => {
        if (voiceDraft !== d) return;
        const elapsed = voiceElapsed(d), clock = el('hck-voice-panel')?.querySelector('.hck-vdraft-clock');
        if (clock) clock.textContent = voiceClock(elapsed);
        if (d.phase === 'recording' && elapsed >= 120000) finishVoiceDraft(d, 'review');
      }, 120);
    } catch (error) { closeVoiceMeter(d); d.stream?.getTracks().forEach(t=>t.stop()); if (state.rec === d.recorder) state.rec=null; if (voiceDraft === d) { d.phase='error'; d.error='تعذّر فتح الميكروفون: '+error.message; paintVoiceDraft(); } }
  }
  async function sendVoiceDraft(d) {
    if (['recording','paused'].includes(d.phase)) { finishVoiceDraft(d,'send'); return; }
    if (d.phase !== 'ready' || !d.preview) return;
    d.phase='sending'; d.progress=''; paintVoiceDraft();
    const controller = new AbortController(); d.abort=controller;
    try {
      const opus = await voiceEffectRequest(d.preview, 'natural', 'opus', d, controller.signal);
      if (voiceDraft !== d || d.epoch !== state.scopeEpoch) return;
      d.progress='جارٍ إرسال الصوت…';paintVoiceDraft();
      const sent = await uploadBlob(opus, 'ptt', 'رسالة صوتية');
      if (voiceDraft !== d) return;
      if (sent) discardVoiceDraft();
      else { d.phase='ready'; paintVoiceDraft(); }
    } catch (error) { if (voiceDraft === d && error.name !== 'AbortError') { d.phase='error'; d.error=error.message; paintVoiceDraft(); } }
  }
  function openVoiceDraft() {
    if (voiceDraft) { if (['recording','paused'].includes(voiceDraft.phase)) togglePauseVoiceDraft(voiceDraft); else if (!['sending','finishing'].includes(voiceDraft.phase)) discardVoiceDraft(); return; }
    if (!state.jid || !state.sourceNumberId) { toast('اختر محادثة أولاً'); return; }
    const d = voiceDraft = {effect:'natural', phase:'choose', epoch:state.scopeEpoch, source:state.sourceNumberId, jid:state.jid};
    const panel = document.createElement('section');
    panel.id='hck-voice-panel'; panel.className='hck-vdraft'; panel.setAttribute('aria-label','تسجيل رسالة صوتية');
    panel.innerHTML = `<div class="hck-vdraft-head"><div><small>VOICE STUDIO</small><b>اختار صوتك</b></div><button type="button" data-voice-cancel aria-label="إلغاء التسجيل">×</button></div>
      <div class="hck-vdraft-choices">${voiceChoices.map(([id,icon,name,description])=>`<button type="button" data-voice-choice="${id}" aria-pressed="false"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg></span><b>${name}</b><small>${description}</small></button>`).join('')}</div>
      <div class="hck-vdraft-live" hidden><div class="hck-vdraft-live-top"><i></i><b>جارٍ التسجيل</b><time class="hck-vdraft-clock" aria-label="مدة التسجيل">00:00</time></div><div class="hck-vdraft-wave" aria-label="موجة الصوت">${'<i></i>'.repeat(34)}</div><div class="hck-vdraft-live-foot"><span>الطبيعي</span><span class="hck-vdraft-meter-note">الموجة تتفاعل مع صوتك</span></div></div>
      <div class="hck-vdraft-status" role="status" aria-live="polite"></div><audio controls preload="metadata" hidden aria-label="معاينة التسجيل"></audio>
      <div class="hck-vdraft-actions"><button type="button" data-voice-cancel-inline hidden aria-label="إلغاء التسجيل">×</button><button type="button" data-voice-start></button><button type="button" data-voice-pause hidden></button><button type="button" data-voice-review hidden>معاينة</button><button type="button" data-voice-retry hidden>إعادة المحاولة</button><button type="button" data-voice-send hidden>إرسال</button></div>`;
    el('hck-saved').hidden = true; el('hck-saved').before(panel); el('hck-mic').setAttribute('aria-expanded','true');
    panel.querySelector('[data-voice-cancel]').onclick = discardVoiceDraft;
    panel.querySelector('[data-voice-cancel-inline]').onclick = discardVoiceDraft;
    panel.querySelector('[data-voice-start]').onclick = () => void beginVoiceDraft(d);
    panel.querySelector('[data-voice-pause]').onclick = () => togglePauseVoiceDraft(d);
    panel.querySelector('[data-voice-review]').onclick = () => finishVoiceDraft(d,'review');
    panel.querySelector('[data-voice-send]').onclick = () => void sendVoiceDraft(d);
    panel.querySelector('[data-voice-retry]').onclick = () => void previewVoiceDraft(d);
    panel.querySelectorAll('[data-voice-choice]').forEach(b => b.onclick = () => { if (d.effect === b.dataset.voiceChoice) return; d.effect=b.dataset.voiceChoice; paintVoiceDraft(); if (d.raw) void previewVoiceDraft(d); });
    paintVoiceDraft();
  }

  async function selftest(show) {
    let result = null, error = null;
    try { result = await api('/api/wa/chat/selftest'); } catch (e) { error = e.message; }
    if (!show) return result;
    const lines = ['// DIAGNOSTICS · chat log + live + receipts', '─'.repeat(34)];
    if (error) lines.push('❌ ' + error);
    if (result) {
      lines.push('shared log: ' + (result.sameModule ? 'OK' : 'NO'));
      lines.push('chats: ' + (result.chats || []).length + ' · messages: ' + result.totalMessages);
      if (result.live) {
        lines.push('live: seq=' + result.live.seq + ' subs=' + result.live.subscribers + ' ring=' + result.live.size + ' attached=' + result.live.attached);
        lines.push('uid: ' + result.live.canonUid + ' aliases: ' + (result.live.aliases || []).join(','));
      }
      if (result.receipts) lines.push('receipts: status=' + result.receipts.statusUpdates + ' member=' + result.receipts.receipts + ' entries=' + result.receipts.entries);
      if (result.tap) lines.push('tap: ' + (result.tap.installed ? 'OK' : 'OFF'));
    }
    const body = el('hck-body');
    if (body) body.innerHTML = `<pre style="direction:ltr;text-align:left;white-space:pre-wrap;line-height:1.8;color:#ffb3bd;background:#08050a;border:1px solid #ff203844;border-radius:10px;padding:13px;font:11.5px ui-monospace,monospace">${esc(lines.join('\n'))}</pre>`;
    return result;
  }


  // Pointer capture + touch-action:none lets the drawer track the finger in real time.
  function setCurtain(open, immediate = false) {
    const curtain = el('hck-curtain'), clip = el('hck-curtain-clip'), handle = el('hck-curtain-handle');
    if (!curtain || !clip || !handle) return;
    if (immediate) curtain.classList.add('no-motion');
    curtain.dataset.open = open ? 'true' : 'false';
    clip.style.height = open ? `${clip.scrollHeight}px` : '0px';
    clip.inert = !open; clip.setAttribute('aria-hidden', String(!open));
    handle.setAttribute('aria-expanded', String(open));
    const hint = handle.querySelector('small'); if (hint) hint.textContent = open ? 'اسحب للأعلى لإخفاء الأدوات' : 'اسحب للأسفل لعرض الأدوات';
    if (immediate) requestAnimationFrame(() => curtain.classList.remove('no-motion'));
  }
  function wireCurtain() {
    const curtain = el('hck-curtain'), clip = el('hck-curtain-clip'), handle = el('hck-curtain-handle');
    let drag = null;
    const height = () => clip.scrollHeight;
    handle.addEventListener('pointerdown', event => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      const open = curtain.dataset.open === 'true';
      drag = { id:event.pointerId, y:event.clientY, at:performance.now(), open, height:open ? height() : 0, delta:0 };
      curtain.classList.add('dragging');
      try { handle.setPointerCapture(event.pointerId); } catch {}
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.delta = event.clientY - drag.y;
      clip.style.height = `${Math.max(0, Math.min(height(), drag.height + drag.delta))}px`;
    });
    const finish = (event, cancelled) => {
      if (!drag || event.pointerId !== drag.id) return;
      const d = drag; drag = null; curtain.classList.remove('dragging');
      const range = height(), distance = d.delta, velocity = Math.abs(distance) / Math.max(1, performance.now() - d.at);
      let open = d.open;
      if (!cancelled && Math.abs(distance) >= 9) {
        open = Math.abs(distance) >= 18 && velocity > 0.45 ? distance > 0 : (d.height + distance) > range * 0.42;
      }
      setCurtain(open);
      try { handle.releasePointerCapture(event.pointerId); } catch {}
    };
    handle.addEventListener('pointerup', event => finish(event, false));
    handle.addEventListener('pointercancel', event => finish(event, true));
    handle.addEventListener('lostpointercapture', event => finish(event, true));
    // Tap is deliberately not a toggle. Keyboard and assistive-technology activation remain available.
    handle.addEventListener('click', event => { event.preventDefault(); if (event.detail === 0) setCurtain(curtain.dataset.open !== 'true'); });
    handle.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setCurtain(event.key === 'ArrowDown'); }
    });
    setCurtain(false, true);
  }

  /* ───────────────────────────── الهيكل ───────────────────────────── */
  function build() {
    if (el('hck-bg')) return;
    ensureStyle();
    const bg = document.createElement('div');
    bg.id = 'hck-bg';
    bg.innerHTML = `<div class="hck-layer">
      <header class="hck-head">
        <div class="hck-av" id="hck-av">${CHAT_AVATAR_ICON}</div>
        <div class="hck-title"><b id="hck-title">المحادثة</b><small id="hck-sub" aria-live="polite">حالة الاتصال غير متاحة</small></div>
        <span class="hck-pill" id="hck-state" title="حالة اتصال الشات بالبوت"><i></i><span>جارٍ الاتصال</span></span>
        <button class="hck-ico" id="hck-archive-search" title="البحث في أرشيف المحادثة" aria-label="البحث في أرشيف المحادثة">⌕</button>
        <button class="hck-ico" id="hck-close" title="إغلاق" aria-label="إغلاق">✕</button>
      </header>
      <section class="hck-curtain" id="hck-curtain" data-open="false">
        <div class="hck-curtain-clip" id="hck-curtain-clip" aria-hidden="true" inert><div class="hck-tools">
          <button class="hck-ico" id="hck-chatopts-btn" title="خيارات المحادثة" aria-label="خيارات المحادثة">⋯</button>
          <button class="hck-ico" id="hck-settings" title="إعدادات الشخص" aria-label="إعدادات الشخص" style="display:none">⚙</button>
          <button type="button" class="hck-ico" id="hck-send-sound" title="صوت الإرسال" aria-label="صوت الإرسال" aria-pressed="true">🔊</button>
          <button class="hck-ico" id="hck-test" title="فحص" aria-label="فحص">🩺</button>
          <button class="hck-ico" id="hck-reload" title="تحديث" aria-label="تحديث">↻</button>
          <button class="hck-ico" id="hck-showhidden" title="عرض/إخفاء أحداث واتساب غير المرئية" aria-label="عرض الأحداث المخفية">👁 <span id="hck-hidden-count">0</span></button>
        </div></div>
        <button type="button" class="hck-curtain-handle" id="hck-curtain-handle" aria-controls="hck-curtain-clip" aria-expanded="false" aria-label="أدوات المحادثة: اسحب للأسفل أو استخدم لوحة المفاتيح"><span></span><small>اسحب للأسفل لعرض الأدوات</small><b aria-hidden="true">⌄</b></button>
      </section>
      <main class="hck-body" id="hck-body"><div class="hck-empty"><b>// INITIALIZING</b>جارٍ الاتصال بالقناة…</div></main>
      <div class="hck-typing-tray" id="hck-typing-tray" role="status" aria-live="polite" hidden></div>
      <footer class="hck-foot">
        <div class="hck-reply" id="hck-reply"><span></span><button id="hck-replycancel" aria-label="إلغاء">✕</button></div>
        <section class="hck-mention-list" id="hck-mentions" hidden role="listbox" aria-label="اختر شخصاً للذكر"></section>
        <section class="hck-saved" id="hck-saved" hidden aria-label="الردود المحفوظة"><div class="hck-saved-head"><b>الردود المحفوظة</b><span>اختر رداً لإرساله</span></div><div id="hck-saved-status" class="hck-saved-status" role="status"></div><div id="hck-saved-list" class="hck-saved-list"></div></section>
        <div class="hck-attach" id="hck-attach" hidden role="group" aria-label="اختيار المرفقات">
          <button type="button" id="hck-open-image-search"><span>⌕</span><div><b>بحث عن صور</b><small>ابحث واختر صورة لإرسالها</small></div></button>
          <button type="button" data-attach="image"><span>▧</span><b>صورة</b></button>
          <button type="button" data-attach="album"><span>▦</span><div><b>ألبوم صور</b><small>تُرسل الصور واحدة تلو الأخرى</small></div></button>
          <button type="button" data-attach="video"><span>▷</span><b>فيديو</b></button>
          <button type="button" data-attach="sound-sticker"><span>♫</span><div><b>ملصق بصوت</b><small>صورة أو فيديو مع صوت حتى 15 ثانية</small></div></button>
          <button type="button" data-attach="document"><span>▤</span><b>ملف</b></button>
        </div><div class="hck-row">
          <div class="hck-compose-box">
            <button type="button" class="hck-compose-tool" id="hck-open-stickers" title="الملصقات" aria-expanded="false" aria-label="فتح الملصقات المحفوظة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9a6 6 0 0 1 6 6v4.5a4 4 0 0 1-1.2 2.8l-3.5 3.5A4 4 0 0 1 13.5 21H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z"/><path d="M14 20v-3a3 3 0 0 1 3-3h3M8 9h.01M15 9h.01M8 13c1.2 1.7 3.8 1.7 5 0"/></svg></button>
            <textarea class="hck-in" id="hck-in" rows="1" dir="auto" placeholder="رسالة" aria-label="اكتب رسالة" title="Enter لسطر جديد، واضغط إرسال لإرسال الرسالة"></textarea>
            <button type="button" class="hck-compose-tool" id="hck-pic" title="المرفقات" aria-label="المرفقات" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5 12.1 20.4a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-9 9a1.9 1.9 0 0 1-2.7-2.7l8.3-8.3"/></svg></button>
            <button type="button" class="hck-compose-tool" id="hck-camera" title="التقاط صورة" aria-label="التقاط صورة بالكاميرا"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h3l1.5-2h7L17 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
          </div>
          <div class="hck-action-slot">
            <button type="button" class="hck-compose-action" id="hck-mic" title="رسالة صوتية" aria-label="فتح استوديو الصوت" aria-expanded="false"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15Zm6-4a1 1 0 0 0-2 0 4 4 0 0 1-8 0 1 1 0 0 0-2 0 6 6 0 0 0 5 5.92V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-3.08A6 6 0 0 0 18 11Z"/></svg></button>
            <button type="button" class="hck-send hck-compose-action" id="hck-send" title="إرسال" aria-label="إرسال الرسالة" hidden><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.6 3.5a1 1 0 0 0-1.02-.06L3.1 11.1a1 1 0 0 0 .1 1.85l7 2.3 2.3 5.65a1 1 0 0 0 1.84.03l6.6-16.3a1 1 0 0 0-.34-1.13ZM12 13.1l-5.1-1.7 10.3-4.8-5.2 6.5Zm1.4 4.4-1.1-2.7 5-6.3-3.9 9Z"/></svg></button>
          </div>
        </div>
        <input type="file" id="hck-file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" style="display:none">
        <div class="hck-note" id="hck-note">🟡 جارٍ الاتصال…</div>
      </footer>
    </div>`;
    document.body.appendChild(bg);
    bg.addEventListener('pointerdown',prepareSendSound,{passive:true});bg.addEventListener('keydown',prepareSendSound);paintSendSoundButton();
    el('hck-send-sound').onclick=()=>{sendSoundEnabled=!sendSoundEnabled;try{localStorage.setItem('hck_send_sound',sendSoundEnabled?'1':'0')}catch{}paintSendSoundButton();if(sendSoundEnabled)prepareSendSound()};
    el('hck-body').addEventListener('scroll', event => {const body=event.currentTarget;if(body.scrollTop<=60 && body.scrollHeight>body.clientHeight+8 && state.archiveHasMore && !state.archiveLoadingOlder)void loadOlder();},{passive:true});
    el('hck-close').onclick = close;
    el('hck-archive-search').onclick = openArchiveSearch;
    // [CHAT-OPTIONS v8.62.0] أزرار الترويسة — ربط مباشر + مستمع على الحاوية
    // حتى لو أُعيد بناء الترويسة أو أُضيف الزر بعد البناء.
    bindHeaderButton('hck-chatopts-btn', () => openChatOptions());
    bindHeaderButton('hck-settings', () => {
      if (state.kind === 'group') openGroupProfile();
      else openChatOptions();
    });
    // [GROUP-PROFILE v8.59.0] الضغط على الاسم أو على الصورة فوق «الهيك» يفتح
    // بروفايل المجموعة وخياراتها (وفي الفردي يفتح إعدادات الشخص).
    el('hck-title').onclick = () => {
      if (state.kind === 'direct') { if (window.ChatsUI && window.ChatsUI.openSettings) window.ChatsUI.openSettings(state.jid,state.sourceNumberId); }
      else openGroupProfile();
    };
    el('hck-av').onclick = () => {
      if (state.kind === 'direct') { if (window.ChatsUI && window.ChatsUI.openSettings) window.ChatsUI.openSettings(state.jid,state.sourceNumberId); }
      else openGroupProfile();
    };
    el('hck-reload').onclick = () => load(true);
    el('hck-test').onclick = () => selftest(true);
    el('hck-replycancel').onclick = () => setReply(null);
    el('hck-send').onclick = send;
    el('hck-open-stickers').onclick = openStickerShelf;
    let attachmentKind='document';
    el('hck-camera').onclick=()=>{attachmentKind='image';const input=el('hck-file');input.accept='image/*';input.multiple=false;input.setAttribute('capture','environment');el('hck-attach').hidden=true;el('hck-pic').setAttribute('aria-expanded','false');input.click()};
    el('hck-pic').onclick = () => {const menu=el('hck-attach');menu.hidden=!menu.hidden;el('hck-pic').setAttribute('aria-expanded',String(!menu.hidden));};
    el('hck-open-image-search').onclick=()=>{el('hck-attach').hidden=true;el('hck-pic').setAttribute('aria-expanded','false');openImageSearch()};
    el('hck-attach').querySelectorAll('[data-attach]').forEach(button=>button.addEventListener('click',()=>{
      attachmentKind=button.dataset.attach;const input=el('hck-file');
      input.removeAttribute('capture');
      input.accept=attachmentKind==='image'||attachmentKind==='album'?'image/*':attachmentKind==='video'?'video/*':attachmentKind==='sound-sticker'?'image/*,video/*':'*/*';input.multiple=attachmentKind==='album';
      el('hck-attach').hidden=true;el('hck-pic').setAttribute('aria-expanded','false');input.click();
    }));
    el('hck-file').onchange = async (event) => {
      const files=Array.from(event.target.files||[]);
      if(attachmentKind==='sound-sticker'){
        if(!files[0])return;const epoch=state.scopeEpoch,input=event.target;input.disabled=true;setNote('⏳ جارٍ تجهيز الملف من الهاتف…','warn');
        try{const copy=await copyPickedStickerFile(files[0]);if(epoch===state.scopeEpoch){setNote('اختر الصوت ومدة الملصق','ok');openStickerEditor(copy)}}
        catch(e){if(epoch===state.scopeEpoch){setNote('❌ '+e.message,'err');toast(e.message)}}
        finally{input.value='';input.disabled=false;}return;
      }
      event.target.value='';
      if(files.length>10){toast('اختر حتى 10 صور في المرة الواحدة');return;}
      const epoch=state.scopeEpoch;
      for(let i=0;i<files.length;i++){if(epoch!==state.scopeEpoch || !(await uploadFile(files[i],attachmentKind==='document'?'document':'')))break;if(i<files.length-1)await new Promise(resolve=>setTimeout(resolve,800));}
    };
    el('hck-mic').onclick = openVoiceDraft;
    wireCurtain();
    // [EMPTY-BUBBLE v8.94.1] مفتاح إظهار الأحداث المخفية
    el('hck-showhidden') && (el('hck-showhidden').onclick = () => {
      state.showSilent = state.showSilent !== true;
      el('hck-showhidden').classList.toggle('on', state.showSilent);
      render(state.messages, true);
    });
    el('hck-in').addEventListener('input', event => {
      const node = el('hck-in');
      if (!node) return;
      node.style.height = 'auto';
      node.style.height = Math.min(120, node.scrollHeight) + 'px';
      // [TYPING v8.63.0] إبلاغ واتساب أنك تكتب ⇒ يظهر «يكتب…» للطرف الآخر
      notifyTyping(String(node.value || '').trim().length > 0);
      if(event.isComposing)scheduleImageCommand(650);else {clearTimeout(imageCommandTimer);if(!activateAiCommand())activateImageCommand();}
      syncComposer();
      updateSavedReplies();void updateMentions();
    });
    // Android input methods can delay or omit the final non-composing input.
    el('hck-in').addEventListener('compositionend',()=>{syncComposer();setTimeout(()=>{if(!activateAiCommand())scheduleImageCommand(0)},0)});
    el('hck-in').addEventListener('change',()=>{syncComposer();scheduleImageCommand(0)});
    el('hck-in').addEventListener('click', ()=>{renderSavedReplies();renderMentions()});
    el('hck-in').addEventListener('keyup', event=>{if(!event.isComposing&&!activateAiCommand())activateImageCommand();syncComposer();renderSavedReplies();renderMentions()});
    el('hck-in').addEventListener('blur', () => notifyTyping(false));
    try {
      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if(el('hck-ai-overlay')){event.preventDefault();event.stopPropagation();closeChatAi();return;}
        if(el('hck-edit-dialog')){event.preventDefault();event.stopPropagation();closeEditDialog();return;}
        if(el('hck-readers')){event.preventDefault();event.stopPropagation();el('hck-readers').remove();return;}
        if(el('hck-image-overlay')){event.preventDefault();event.stopPropagation();closeImageSearch();return;}
        const groupSheet = el('hck-group');
        if (groupSheet?.classList?.contains('open')) { event.preventDefault(); closeGroupSheet(); return; }
        const sheet = el('hck-member');
        if (sheet?.classList?.contains('open')) { event.preventDefault(); closeMemberSheet(); }
        else if (el('hck-bg')) { event.preventDefault(); close(); }
      }, true);
    } catch { }
  }

  // [GROUP-PROFILE v8.59.0] صورة المجموعة (أو الشخص) في الرأس فوق «الهيك».
  // رمز محايد احتياطي عند غياب الصورة أو فشل تحميلها.
  function paintAvatar(isDirect) {
    const avatar = el('hck-av');
    if (!avatar) return;
    const jid = state.jid;
    const sourceNumberId=state.sourceNumberId,epoch=state.scopeEpoch;
    const key = (isDirect ? 'dm:' : 'group:') + sourceNumberId + ':' + jid;
    if (state.avatarKey === key) return;
    state.avatarKey = key;
    avatar.innerHTML = CHAT_AVATAR_ICON;
    const pic = (isDirect ? '/api/wa/chats/pic?jid=' : '/api/wa/chat/group/pic?jid=') + encodeURIComponent(jid) +
      '&sourceNumberId=' + encodeURIComponent(sourceNumberId) + '&token=' + encodeURIComponent(tokenOf()) + '&v=' + Date.now() + (state.phoneNumber ? '&phoneNumber=' + encodeURIComponent(state.phoneNumber) : '');
    if (typeof Image !== 'function') return;
    const image = new Image();
    image.alt = 'بروفايل';
    image.onload = () => { try { if (state.jid === jid && state.scopeEpoch===epoch) { avatar.textContent = ''; avatar.appendChild(image); } } catch { } };
    image.onerror = () => { try { if (state.jid === jid && state.scopeEpoch===epoch) avatar.innerHTML = CHAT_AVATAR_ICON; } catch { } };
    image.src = pic;
  }

  let pickerGeneration=0;
  async function chooseSourceAndOpen(options) {
    try {
      close();const request=++pickerGeneration;
      const result=await api('/api/wa/chat/numbers');
      if(request!==pickerGeneration)return;
      // Only auto-open when there is exactly one verified live number and no
      // number was explicitly selected. Offline saved records are not switches.
      const connected=(result.numbers || []).filter(n=>n.connected===true);
      if(result.autoSelectionSafe!==false && connected.length===1){open({...options,sourceNumberId:connected[0].id});return;}
      const existing=document.getElementById('hck-source-picker');existing?.remove?.();
      const overlay=document.createElement('div');overlay.id='hck-source-picker';
      overlay.style.cssText='position:fixed;inset:0;z-index:10080;background:#000c;display:flex;align-items:center;justify-content:center;padding:20px;direction:rtl';
      const choices=(result.numbers || []).map(n=>`<button data-source="${esc(n.id)}" style="display:block;width:100%;padding:12px;margin:6px 0">${esc(n.label || n.number)} · ${n.connected?'متصل':'غير متصل'}</button>`).join('');
      overlay.innerHTML=`<div style="background:#160912;color:white;padding:18px;border-radius:14px;max-width:420px;width:100%"><b>اختر رقمك لفتح المحادثة</b>${choices || '<p>لا توجد أرقام محفوظة صالحة</p>'}<button data-cancel style="padding:10px">إلغاء</button></div>`;
      document.body.appendChild(overlay);
      overlay.querySelector('[data-cancel]')?.addEventListener('click',()=>overlay.remove());
      overlay.querySelectorAll('[data-source]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.source;overlay.remove();open({...options,sourceNumberId:id});}));
    } catch(error){toast('تعذّر تحميل أرقام الشات: '+error.message);}
  }

  function open(first = {}, nameArg, phoneArg) {
    // [GROUP-CHAT-CONTRACT] يقبل {jid,name,phoneNumber} والشكل الموضعي القديم
    const options = (first && typeof first === 'object') ? first : { jid: first, name: nameArg, phoneNumber: phoneArg };
    const { jid, name, phoneNumber, sourceNumberId } = options;
    const rawJid = String(jid || '');
    const isDirect = /@s\.whatsapp\.net$/i.test(rawJid) || /@lid$/i.test(rawJid);
    if (!isDirect && !rawJid.endsWith('@g.us')) return;
    if(state.jid && (el('hck-in')?.value?.trim() || state.rec || voiceDraft?.raw) && !window.confirm('توجد كتابة أو تسجيل غير مكتمل. هل تريد تغيير المحادثة؟'))return;
    if(!sourceNumberId){void chooseSourceAndOpen(options);return;}
    pickerGeneration+=1;document.getElementById('hck-source-picker')?.remove?.();
    closeChatAi();clearMessageAvatars();el('hck-archive-dialog')?.remove();el('hck-readers')?.remove();closeEditDialog(true);discardVoiceDraft();closeStickerEditor();closeStickerPopup();closeStickerShelf();stopVoice();stopStickerSound();closeStream(true);stopWatchdog();state.scopeEpoch+=1;state.savedReplies=null;state.savedRepliesLoading=false;state.savedRepliesRequest++;state.mentionMembers=null;state.mentionLoading=false;state.mentionSelected=[];state.loading=false;state.sending=false;state.lpBusy=false;
    ensureStyle();
    build();
    closeMemberSheet();
    state.jid = String(jid);
    state.kind = isDirect ? 'direct' : 'group';
    state.name = String(name || jid);
    state.sourceNumberId=String(sourceNumberId);
    state.phoneNumber = ''; // only the server-verified source may populate this
    closeImageSearch();closeAdultImageSearch();state.messages = [];state.archiveHasMore=false;state.archiveLoadingOlder=false;state.searchContext=false;state.presence=null;state.lastPresenceSubscribe=0;typingList=[];if(typingClearTimer)clearTimeout(typingClearTimer);if(state.presenceTimer)clearInterval(state.presenceTimer);
    state.receipts = {};state.groupProfile=null;state.avatarKey='';state.seen.clear();state.groupProfileRequest=(state.groupProfileRequest || 0)+1;
    setReply(null);closeReactionSheet();
    const oldInput=el('hck-in');if(oldInput)oldInput.value='';
    const sendButton=el('hck-send');if(sendButton)sendButton.disabled=false;syncComposer();
    state.filter = '';
    state.cursor = 0;
    state.lastEventAt = Date.now();
    state.pending.clear();
    const title = q('#hck-title b');
    if (title) title.textContent = state.name || 'المحادثة';
    paintTyping();
    if(isDirect){void subscribePresence();state.presenceTimer=setInterval(()=>{paintTyping();if(!document.hidden && Date.now()-state.lastPresenceSubscribe>=45000)void subscribePresence();},10000);}
    paintAvatar(isDirect);
    const settingsBtn = el('hck-settings');
    if (settingsBtn) settingsBtn.style.display = isDirect ? '' : 'none';
    if(el('hck-archive-search'))el('hck-archive-search').style.display=isDirect?'':'none';
    state.filter='';
    setCurtain(false, true);
    el('hck-bg')?.classList?.add?.('open');
    setState('جارٍ الاتصال', '');
    setNote('🟡 جارٍ تحميل السجل…');
    load(true);
    if(!isDirect)void loadGroupMembers();
    connectStream();
    startWatchdog();
    try { document.addEventListener('visibilitychange', () => { if (!document.hidden && state.jid) {catchUp();void subscribePresence();} }); } catch { }
    try { window.addEventListener('online', () => { if (state.jid) {catchUp();void subscribePresence();} }); } catch { }
  }

  function close() {
    pickerGeneration+=1;document.getElementById('hck-source-picker')?.remove?.();
    try { notifyTyping(false); } catch { }
    closeChatAi();clearTimeout(imageCommandTimer);closeImageSearch();closeAdultImageSearch();clearMessageAvatars();closeEditDialog(true);discardVoiceDraft();closeStickerEditor();closeStickerPopup();closeStickerShelf();
    stopVoice();stopStickerSound();
    el('hck-bg')?.remove?.();
    closeMemberSheet();
    closeStream(true);
    stopWatchdog();
    if(state.presenceTimer){clearInterval(state.presenceTimer);state.presenceTimer=null;}state.presence=null;typingList=[];if(typingClearTimer){clearTimeout(typingClearTimer);typingClearTimer=null;}
    state.lpBusy = false;
    try { if (state.rec?.state === 'recording') state.rec.stop(); } catch { }
    state.rec = null;
    state.scopeEpoch+=1;state.savedReplies=null;state.savedRepliesLoading=false;state.savedRepliesRequest++;
    state.jid = '';state.sourceNumberId='';
    state.kind = 'group';state.mentionMembers=null;state.mentionLoading=false;state.mentionSelected=[];
    state.messages = [];
    state.pending.clear();
    state.avatarKey = '';
    state.groupProfile = null;
    state.seen.clear();
    closeReactionSheet();
  }

  window.addEventListener('chat-design-change',()=>{if(el('hck-bg'))render(state.messages,true)});

  window.ChatUI = {
    open, close, load, openMemberSheet, openGroupProfile, openChatOptions,
    react: (message, emoji) => (emoji ? sendReaction(message, emoji) : openReactionSheet(message)),
    setFilter: (value) => { state.filter = String(value || '').toLowerCase(); render(state.messages, true); },
  };
})();
