const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom'),tick=(ms=30)=>new Promise(r=>setTimeout(r,ms));
for(const root of [path.resolve(__dirname,'../../public'),'/home/user/alsmanu-groups-web'])test('image command handles Arabic IME, reverse slash, paste and attachment button: '+root,async()=>{
 const dom=new JSDOM('<!doctype html><body></body>',{url:'https://ui.example/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,calls=[];
 w.confirm=()=>true;w.BOT_API_URL=x=>x;w.EventSource=function(){this.readyState=1;this.close=()=>{}};w.fetch=async(url,init={})=>{calls.push({url:String(url),init});if(String(url).includes('/wait?'))throw Error('offline');return{ok:true,json:async()=>String(url).includes('/messages?')?{messages:[],group:{connected:true}}:{},blob:async()=>new w.Blob([])}};
 const inputEvent=(v,cursor=v.length,composing=false)=>{const input=w.document.querySelector('#hck-in');input.value=v;input.setSelectionRange(cursor,cursor);input.dispatchEvent(new w.InputEvent('input',{bubbles:true,isComposing:composing}));return input};
 const open=()=>w.document.querySelector('#hck-image-overlay'),close=()=>w.document.querySelector('#hck-img-close').click();
 try{
  w.eval(fs.readFileSync(path.join(root,'group-chat-web.js'),'utf8'));w.ChatUI.open({jid:'123@g.us',sourceNumberId:'n'});await tick();
  let input=inputEvent('/صور',4,true);assert.equal(open(),null);input.dispatchEvent(new w.CompositionEvent('compositionend',{bubbles:true,data:'صور'}));await tick();assert.ok(open());assert.equal(input.value,'');close();
  input=inputEvent('/صور',4,true);await tick(760);assert.ok(open(),'keyboard without final composition event still opens');close();
  inputEvent('صور/');assert.ok(open(),'reversed slash opens');close();
  input=inputEvent('draft /\u200fصور  after',13);assert.ok(open(),'direction mark and trailing whitespace');assert.equal(input.value,'draft   after');close();
  inputEvent('««');assert.equal(open(),null);
  input=inputEvent('/صور',4,true);w.document.querySelector('#hck-send').click();assert.ok(open(),'send click consumes pending IME command');assert.ok(!calls.some(c=>c.url.includes('/chat/send')&&!c.url.includes('typing')));close();
  w.document.querySelector('#hck-pic').click();assert.equal(w.document.querySelector('#hck-attach').hidden,false);w.document.querySelector('#hck-open-image-search').click();assert.ok(open());assert.equal(w.document.querySelector('#hck-attach').hidden,true);close();
  inputEvent('/صور',4,true);w.ChatUI.open({jid:'456@g.us',sourceNumberId:'n'});await tick(720);assert.equal(open(),null,'late IME callback cannot open a different chat');
 }finally{w.ChatUI.close();w.close()}
});
