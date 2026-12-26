const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('direct chat header never presents an LID as a number and displays only reported presence',async()=>{
 const dom=new JSDOM('<!doctype html><body></body>',{url:'https://site.example/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;let es,post;w.BOT_API_URL=x=>x;w.EventSource=function(){es=this;this.close=()=>{}};
 w.fetch=async(url,opts={})=>{const u=String(url);if(u.includes('/presence')){post=JSON.parse(opts.body);return{ok:true,json:async()=>({presence:null,available:true})}}if(u.includes('/wait?'))throw Error('mock');return {ok:true,json:async()=>u.includes('/messages?')?{messages:[],group:{connected:true}}:{ok:true,messages:[]}}};
 try{w.eval(fs.readFileSync(path.join(process.env.UI_ROOT||path.join(__dirname,'../../public'),'group-chat-web.js'),'utf8'));w.ChatUI.open({jid:'123456@lid',sourceNumberId:'n1'});await wait(40);const sub=w.document.querySelector('#hck-sub');assert.match(sub.textContent,/غير متاحة/);assert.doesNotMatch(sub.textContent,/123456|@lid/);assert.equal(post.jid,'123456@lid');assert.equal(post.sourceNumberId,'n1');
 es.onmessage({data:JSON.stringify({type:'presence',presence:{status:'available',lastSeen:null,at:Date.now()}})});assert.match(sub.textContent,/متصل الآن/);
 es.onmessage({data:JSON.stringify({type:'presence',presence:{status:'unavailable',lastSeen:Date.now()-60000,at:Date.now()+1}})});assert.match(sub.textContent,/آخر ظهور/);
 es.onmessage({data:JSON.stringify({type:'presence',presence:{status:'unavailable',lastSeen:null,at:Date.now()+2}})});assert.match(sub.textContent,/غير متاحة/);
 }finally{w.ChatUI.close();w.close()}
});
