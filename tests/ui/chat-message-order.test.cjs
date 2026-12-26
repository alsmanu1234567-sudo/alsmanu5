const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');const tick=()=>new Promise(r=>setTimeout(r,30));
for(const root of [path.join(__dirname,'../../public'),...(fs.existsSync('/home/user/alsmanu-groups-web/group-chat-web.js')?['/home/user/alsmanu-groups-web']:[])])test('archive and live messages remain chronological in '+root,async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://ui.test/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;let stream,resolveInitial;const initial=new Promise(r=>resolveInitial=r);w.BOT_API_URL=x=>x;
 w.EventSource=function(){stream=this;this.readyState=1;this.close=()=>{}};w.HTMLMediaElement.prototype.pause=function(){};w.HTMLMediaElement.prototype.load=function(){};
 const jid='123@s.whatsapp.net',base=Math.floor(Date.now()/1000)-100,make=(id,sec,text,order)=>({id,jid,type:'text',text,ts:sec*1000,messageOrder:order,fromMe:false});
 w.fetch=async url=>{const u=String(url);if(u.includes('/messages?'))return {ok:true,json:()=>initial};if(u.includes('/wait?'))throw Error('offline');return {ok:true,json:async()=>({})}};
 const ids=()=>[...w.document.querySelectorAll('.hck-msg')].map(x=>x.dataset.id);
 try{w.eval(fs.readFileSync(path.join(root,'group-chat-web.js'),'utf8'));w.ChatUI.open({jid,sourceNumberId:'a'});await tick();assert.ok(stream);
  stream.onmessage({data:JSON.stringify({type:'message',seq:1,message:make('live',base+30,'new live',300)})});
  stream.onmessage({data:JSON.stringify({type:'update',seq:2,message:make('dup',base+20,'fresh live update',200)})});
  resolveInitial({messages:[make('dup',base+20,'stale archive',200),{...make('old',base,'old',100),ts:base},make('middle',base+10,'middle',150)],group:{connected:true},cursor:0});await tick();
  assert.deepEqual(ids(),['old','middle','dup','live']);assert.match(w.document.querySelector('[data-id="dup"]').textContent,/fresh live update/);
  stream.onmessage({data:JSON.stringify({type:'message',seq:3,message:make('arrived-late',base+5,'delayed event',120)})});
  assert.deepEqual(ids(),['old','arrived-late','middle','dup','live']);
  stream.onmessage({data:JSON.stringify({type:'message',seq:4,message:make('z',base+40,'first',400)})});
  stream.onmessage({data:JSON.stringify({type:'message',seq:5,message:make('a',base+40,'second',401)})});
  assert.deepEqual(ids(),['old','arrived-late','middle','dup','live','z','a']);
  stream.onmessage({data:JSON.stringify({type:'update',seq:6,message:make('old',base,'updated old',100)})});assert.deepEqual(ids(),['old','arrived-late','middle','dup','live','z','a']);
 }finally{w.ChatUI.close();w.close()}
});

test('send confirmation and earlier live event show one message only',async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://ui.test/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;let stream,finish;w.BOT_API_URL=x=>x;w.EventSource=function(){stream=this;this.readyState=1;this.close=()=>{}};w.HTMLMediaElement.prototype.pause=function(){};w.HTMLMediaElement.prototype.load=function(){};
 const jid='123@s.whatsapp.net',message={id:'sent-1',jid,type:'text',fromMe:true,text:'نفس الرسالة',ts:Date.now(),messageOrder:10},sent=new Promise(r=>finish=r);
 w.fetch=async url=>{const u=String(url);if(u.includes('/chat/send'))return {ok:true,json:()=>sent};if(u.includes('/messages?'))return {ok:true,json:async()=>({messages:[],group:{connected:true},cursor:0})};if(u.includes('/wait?'))throw Error('offline');return {ok:true,json:async()=>({})}};
 try{w.eval(fs.readFileSync(path.join(__dirname,'../../public/group-chat-web.js'),'utf8'));w.ChatUI.open({jid,sourceNumberId:'a'});await tick();w.document.querySelector('#hck-in').value=message.text;w.document.querySelector('#hck-send').click();await tick();stream.onmessage({data:JSON.stringify({type:'message',seq:1,message})});finish({message});await tick();const rows=[...w.document.querySelectorAll('.hck-msg')];assert.equal(rows.filter(x=>x.dataset.id==='sent-1').length,1);assert.equal(rows.length,1)}finally{w.ChatUI.close();w.close()}
});
