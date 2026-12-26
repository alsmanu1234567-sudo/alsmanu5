const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom'),{TextDecoder,TextEncoder}=require('node:util');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('chat-list stream uses session token and refreshes on events; leaving closes connection',async()=>{
 const dom=new JSDOM('<main id="view"></main>',{url:'https://site.example/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;w.TextDecoder=TextDecoder;w.sessionStorage.setItem('fw_token','device-session');let calls=0,signal,deliver;
 w.fetch=async(url,init={})=>{
  if(String(url).includes('/numbers'))return {ok:true,json:async()=>({numbers:[{id:'n1',label:'one',connected:true}]})};
  assert.equal(init.headers['x-webapp-token'],'device-session');
  if(String(url).includes('/stream?')){signal=init.signal;return {ok:true,body:{getReader:()=>({read:()=>new Promise(resolve=>{deliver=resolve;signal.addEventListener('abort',()=>resolve({done:true}),{once:true})})})}}}
  calls++;return {ok:true,json:async()=>({chats:[{jid:'123@s.whatsapp.net',name:'شخص'}]})};
 };
 try{
  w.eval(fs.readFileSync(path.join(process.env.UI_ROOT||path.join(__dirname,'../../public'),'chats-web.js'),'utf8'));await w.ChatsUI.render(w.document.querySelector('#view'));
  const sel=w.document.querySelector('#ch-source');sel.value='n1';sel.dispatchEvent(new w.Event('change',{bubbles:true}));await wait(30);assert.ok(signal);assert.equal(calls,1);
  deliver({done:false,value:new TextEncoder().encode('data: {"type":"changed"}\n\n')});await wait(250);assert.equal(calls,2,'stream event refreshes before 12s');
  w.ChatsUI.stopAutoRefresh();assert.equal(signal.aborted,true);
 }finally{w.ChatsUI.stopAutoRefresh();w.close()}
});
