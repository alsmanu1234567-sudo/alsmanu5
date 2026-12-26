// A theme is a visual preference stored only in this browser.
// New themes can be added to this catalog; the interface and chat consume the same tokens.
(() => {
  'use strict';
  const key = 'bot_ui_theme_v1';
  const common = { '--ok':'#99e0bc', '--warn':'#efca86', '--del':'#ffacb1' };
  const catalog = [
    {id:'dark',label:'الداكن',meta:'#171331',preview:['#18142e','#433659','#b8a1ff']},
    {id:'light',label:'الكبدي الدافئ',meta:'#e9e0dd',preview:['#fbf7f6','#e9d6d6','#762c3c']},
    {id:'ocean',label:'أزرق المحيط',meta:'#102233',preview:['#132b3a','#2b5368','#80c9df']},
    {id:'forest',label:'أخضر زمردي',meta:'#102820',preview:['#142b22','#315a41','#9fd7ad']},
    {id:'slate',label:'الفضي الراقي',meta:'#19212b',preview:['#151c25','#354251','#c3d2df'],tokens:{'--bg':'#111820','--card':'#1d2731','--card2':'#293743','--line':'#465868','--txt':'#f0f6fa','--mut':'#b8c8d3','--acc':'#c3d2df','--accD':'#19232c'}},
    {id:'royal',label:'البنفسجي الملكي',meta:'#231632',preview:['#20132d','#4b315b','#d3b4f1'],tokens:{'--bg':'#1b1028','--card':'#291c38','--card2':'#382848','--line':'#5b496d','--txt':'#faf3ff','--mut':'#d0bddb','--acc':'#d3b4f1','--accD':'#2d1b3b'}},
    {id:'rose',label:'الورد المخملي',meta:'#2d1a24',preview:['#2b1823','#613c4c','#efbacb'],tokens:{'--bg':'#24131d','--card':'#34212b','--card2':'#49303c','--line':'#70515e','--txt':'#fff4f7','--mut':'#dec0cb','--acc':'#efbacb','--accD':'#3e1e2b'}},
    {id:'sand',label:'العنبر الذهبي',meta:'#292218',preview:['#282117','#5a4a31','#efd299'],tokens:{'--bg':'#1f1a13','--card':'#30291e','--card2':'#443b2a','--line':'#6a5c43','--txt':'#fff8ea','--mut':'#ddcfb2','--acc':'#efd299','--accD':'#3b2a11'}},
    {id:'navy',label:'أزرق الليل',meta:'#141d36',preview:['#121b34','#2c406b','#b0c5f3'],tokens:{'--bg':'#10182d','--card':'#1a2743','--card2':'#283958','--line':'#475a7a','--txt':'#f2f6ff','--mut':'#c2cfe7','--acc':'#b0c5f3','--accD':'#1d2c4a'}}
  ];
  const tokenKeys = ['--bg','--card','--card2','--line','--txt','--mut','--acc','--accD','--ok','--warn','--del'];
  const byId = new Map(catalog.map(theme => [theme.id, theme]));
  const normalize = value => byId.has(value) ? value : 'dark';
  function readSaved() { try { return normalize(localStorage.getItem(key)); } catch { return 'dark'; } }
  let current = readSaved();
  function updateSurface() {
    const active = document.querySelector('.tabs .tab.act')?.dataset.tab || '';
    document.documentElement.dataset.activeTab = active;
    // Fixed-color legacy pages keep a dark surface in the warm-light theme.
    document.documentElement.dataset.themeSurface = ['settings','replies','groups','channels','chats','schedule','messages','mymsgs','autoJoin'].includes(active) ? 'light' : 'dark';
  }
  function apply(value, persist) {
    current = normalize(value);
    const theme = byId.get(current), root = document.documentElement;
    root.dataset.theme = current;
    root.dataset.palette = theme.tokens ? 'custom' : 'standard';
    for (const name of tokenKeys) root.style.removeProperty(name);
    if (theme.tokens) for (const [name,val] of Object.entries({...common,...theme.tokens})) root.style.setProperty(name,val);
    if (persist) { try { localStorage.setItem(key, current); } catch {} }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.meta);
    window.dispatchEvent(new CustomEvent('app-theme-change', {detail:{theme:current}}));
    return current;
  }
  function watchTabs() {
    updateSurface();
    const tabs = document.querySelector('.tabs');
    if (tabs) new MutationObserver(updateSurface).observe(tabs, {attributes:true,attributeFilter:['class'],subtree:true});
  }
  // The chat design is independent of the site palette and stays on this device.
  const chatKey='bot_chat_design_v1';
  const chatCatalog=[
    {id:'original',label:'الشكل القديم',preview:['#18142e','#433659','#b8a1ff']},
    {id:'modern',label:'الشكل الجديد · فاتح',preview:['#eff5fc','#ffffff','#1969ed']},
    {id:'modern-dark',label:'الشكل الجديد · داكن',preview:['#101b2c','#16243b','#1969ed']},
  ];
  const normalizeChat=value=>chatCatalog.some(theme=>theme.id===value)?value:'original';
  const readChat=()=>{try{return normalizeChat(localStorage.getItem(chatKey))}catch{return 'original'}};
  let chatDesign=readChat();
  function applyChat(value,persist){
    chatDesign=normalizeChat(value);document.documentElement.dataset.chatDesign=chatDesign;
    if(persist)try{localStorage.setItem(chatKey,chatDesign)}catch{}
    window.dispatchEvent(new CustomEvent('chat-design-change',{detail:{design:chatDesign}}));return chatDesign;
  }
  window.ChatDesign={get:()=>chatDesign,set:value=>applyChat(value,true),list:()=>chatCatalog.map(({id,label,preview})=>({id,label,preview:[...preview]}))};
  window.addEventListener('storage',event=>{if(event.key===chatKey || event.key===null)applyChat(readChat(),false)});
  applyChat(chatDesign,false);
  window.AppTheme = { get: () => current, set: value => apply(value, true), list: () => catalog.map(({id,label,preview})=>({id,label,preview:[...preview]})) };
  window.addEventListener('storage', event => { if (event.key === key || event.key === null) apply(readSaved(), false); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchTabs, {once:true}); else watchTabs();
  apply(current, false);
})();
