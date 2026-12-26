const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,30));
test('chat heading uses a themed non-emoji icon and keeps source selection and add working',async()=>{
 const dom=new JSDOM('<!doctype html><html><body><main id="view"></main></body></html>',{url:'https://site.example/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;
 w.fetch=async(url)=>({ok:true,json:async()=>String(url).includes('/numbers')?{numbers:[{id:'num_a',label:'+249123456789',connected:true}]}:{chats:[{jid:'123@s.whatsapp.net',name:'شخص',number:'123'}]}});
 try{
  w.eval(fs.readFileSync(path.join(__dirname,'../../public/chats-web.js'),'utf8'));await w.ChatsUI.render(w.document.querySelector('#view'));const d=w.document;
  assert.ok(d.querySelector('.ch-head .ch-emblem svg'));assert.doesNotMatch(d.querySelector('.ch-head').textContent,/💀|☠/);assert.equal(d.querySelector('#ch-source').getAttribute('dir'),'ltr');
  d.querySelector('#ch-source').value='num_a';d.querySelector('#ch-source').dispatchEvent(new w.Event('change',{bubbles:true}));await tick();assert.match(d.querySelector('.ch-head small').textContent,/1 محادثة/);
  d.querySelector('#ch-add').click();assert.ok(d.querySelector('#ch-sheet').classList.contains('open'));d.querySelector('#ch-cancel-add').click();assert.equal(d.querySelector('#ch-sheet').classList.contains('open'),false);
 }finally{w.ChatsUI.stopAutoRefresh();w.close()}
});
