const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,30));
test('voice studio previews before sending, changes presets, and cancels without sending',async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://site.example/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,calls=[],tracks=[];w.EventSource=function(){this.readyState=1;this.close=()=>{}};
 w.URL.createObjectURL=()=> 'blob:voice-preview';w.URL.revokeObjectURL=()=>{};
 const stream={getTracks:()=>[{stop(){tracks.push('stop')}}]};
 Object.defineProperty(w.navigator,'mediaDevices',{value:{getUserMedia:async()=>stream}});
 w.MediaRecorder=class {static isTypeSupported(){return true} constructor(){this.state='inactive';this.mimeType='audio/webm'} start(){this.state='recording'} pause(){this.state='paused'} resume(){this.state='recording'} stop(){this.state='inactive';this.ondataavailable({data:new w.Blob([new Uint8Array(1200)])});this.onstop()}};
 w.fetch=async(url,opts={})=>{const u=String(url);calls.push({u,opts});if(u.includes('/wait?'))throw Error('mock');if(u.includes('/voice-effect?'))return {ok:true,blob:async()=>new w.Blob([new Uint8Array(1500)],{type:u.includes('format=opus')?'audio/ogg; codecs=opus':'audio/wav'})};return {ok:true,json:async()=>u.includes('/messages?')?{messages:[],group:{connected:true},cursor:0}:{ok:true,messages:[],numbers:[]}}};
 try{
  w.eval(fs.readFileSync(path.join(__dirname,'../../public/group-chat-web.js'),'utf8'));w.ChatUI.open({jid:'123@s.whatsapp.net',sourceNumberId:'num_a'});await tick();const d=w.document;
  d.querySelector('#hck-mic').click();assert.equal(d.querySelectorAll('[data-voice-choice]').length,6);assert.equal(d.querySelector('[data-voice-choice=natural]').getAttribute('aria-pressed'),'true');
  d.querySelector('[data-voice-choice=hacker]').click();d.querySelector('[data-voice-start]').click();await tick();assert.match(d.querySelector('.hck-vdraft-live-top b').textContent,/التسجيل/);
  assert.equal(d.querySelector('.hck-vdraft-live').hidden,false);assert.equal(d.querySelectorAll('.hck-vdraft-wave i').length,34);assert.equal(d.querySelector('[data-voice-send]').hidden,false);
  d.querySelector('[data-voice-pause]').click();assert.match(d.querySelector('[data-voice-pause]').textContent,/متابعة/);assert.match(d.querySelector('.hck-vdraft-status').textContent,/متابعة/);
  d.querySelector('[data-voice-pause]').click();assert.match(d.querySelector('[data-voice-pause]').textContent,/إيقاف/);
  d.querySelector('[data-voice-review]').click();await tick();assert.equal(d.querySelector('[data-voice-send]').hidden,false);assert.equal(calls.filter(x=>x.u.includes('/send-media?')).length,0);assert.ok(calls.some(x=>x.u.includes('effect=hacker')&&x.u.includes('sourceNumberId=num_a')));
  d.querySelector('[data-voice-choice=funny]').click();await tick();assert.ok(calls.some(x=>x.u.includes('effect=funny')));d.querySelector('[data-voice-cancel]').click();assert.equal(d.querySelector('#hck-voice-panel'),null);assert.equal(calls.filter(x=>x.u.includes('/send-media?')).length,0);assert.ok(tracks.length>0);
  d.querySelector('#hck-mic').click();d.querySelector('[data-voice-start]').click();await tick();d.querySelector('[data-voice-send]').click();await tick();assert.equal(calls.filter(x=>x.u.includes('/send-media?')).length,1);assert.ok(calls.some(x=>x.u.includes('format=opus')));assert.equal(d.querySelector('#hck-voice-panel'),null);
 }finally{w.ChatUI.close();w.close()}
});
