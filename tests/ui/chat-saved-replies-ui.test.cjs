const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,30));
test('chat Enter is not intercepted and tilde picker sends selected saved reply',async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://site.example/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,calls=[];w.confirm=()=>true;w.alert=()=>{};w.EventSource=function(){throw Error('mock')};
 w.fetch=async(url,opts={})=>{const u=String(url);if(u.startsWith('/api/wa/chat/wait?'))throw Error('mock wait offline');calls.push({u,body:opts.body?JSON.parse(opts.body):null});const d=u.startsWith('/api/wa/chat/saved-replies')?{replies:[{id:'a',name:'ترحيب',type:'text'},{id:'b',name:'صورة',type:'image'}]}:u.startsWith('/api/wa/chat/send-saved-reply')?{sent:true}:{ok:true,messages:[],numbers:[]};return {ok:true,json:async()=>d}};
 try{w.eval(fs.readFileSync(path.join(__dirname,'../../public/group-chat-web.js'),'utf8'));w.ChatUI.open({jid:'249123456789@s.whatsapp.net',sourceNumberId:'num_a'});const d=w.document,input=d.querySelector('#hck-in');
 const enter=new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});input.dispatchEvent(enter);assert.equal(enter.defaultPrevented,false);assert.equal(calls.filter(x=>x.u.startsWith('/api/wa/chat/send?')).length,0);
 input.value='مسودة ~';input.setSelectionRange(input.value.length,input.value.length);input.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();assert.equal(d.querySelector('#hck-saved').hidden,false);assert.equal(d.querySelectorAll('#hck-saved-list button').length,2);
 input.value='مسودة ~صورة';input.setSelectionRange(input.value.length,input.value.length);input.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelectorAll('#hck-saved-list button').length,1);
 input.value='مسودة ';input.setSelectionRange(input.value.length,input.value.length);input.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelector('#hck-saved').hidden,true);
 input.value='مسودة ~';input.setSelectionRange(input.value.length,input.value.length);input.dispatchEvent(new w.Event('input',{bubbles:true}));d.querySelector('#hck-saved-list button').click();await tick();const sent=calls.filter(x=>x.u.startsWith('/api/wa/chat/send-saved-reply'));assert.equal(sent.length,1);assert.equal(sent[0].body.sourceNumberId,'num_a');assert.equal(sent[0].body.id,'a');assert.equal(input.value,'مسودة ');
 }finally{w.ChatUI.close();w.close()}
});
