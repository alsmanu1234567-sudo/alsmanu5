const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,30));
test('voice playback survives redraw, controls stay scoped, and curtain follows a drag not a tap',async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://site.example/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,calls=[];w.EventSource=function(){this.readyState=1;this.close=()=>{}};
 const proto=w.HTMLMediaElement.prototype;Object.defineProperties(proto,{paused:{configurable:true,get(){return this._paused!==false}},ended:{configurable:true,get(){return false}},duration:{configurable:true,get(){return 4}},currentTime:{configurable:true,get(){return this._position||0},set(v){this._position=v;this.dispatchEvent(new w.Event('timeupdate'))}}});
 const audio=[];const create=w.document.createElement.bind(w.document);w.document.createElement=function(tag,...rest){const e=create(tag,...rest);if(String(tag).toLowerCase()==='audio')audio.push(e);return e};
 proto.play=function(){this._paused=false;this.dispatchEvent(new w.Event('play'));this.dispatchEvent(new w.Event('playing'));return Promise.resolve()};proto.pause=function(){this._paused=true;this.dispatchEvent(new w.Event('pause'))};proto.load=function(){};
 const messages=['one','two'].map((id,i)=>({id,jid:'123@s.whatsapp.net',type:'ptt',hasMedia:true,seconds:4,mimetype:'audio/ogg',fromMe:i===0,ts:Date.now()+i}));
 w.fetch=async(url,opts={})=>{const u=String(url);calls.push(u);if(u.includes('/wait?'))throw Error('mock');return {ok:true,json:async()=>u.includes('/messages?')?{messages,group:{connected:true},cursor:0}:{ok:true,messages:[],numbers:[]}}};
 try{
  w.eval(fs.readFileSync(path.join(__dirname,'../../public/group-chat-web.js'),'utf8'));w.ChatUI.open({jid:'123@s.whatsapp.net',sourceNumberId:'num_a'});await tick();const d=w.document;
  assert.equal(d.querySelectorAll('.hck-voice').length,2);assert.equal(d.querySelectorAll('audio[controls]').length,0);assert.equal(audio.length,0);
  d.querySelector('.hck-voice-play').click();await tick();assert.equal(audio.length,1);assert.equal(audio[0].paused,false);assert.match(audio[0].src,/sourceNumberId=num_a/);assert.match(audio[0].src,/id=one/);
  audio[0].currentTime=1;w.ChatUI.setFilter('');assert.equal(audio.length,1);assert.equal(audio[0].paused,false);assert.equal(d.querySelector('.hck-voice').classList.contains('is-playing'),true);
  const seek=d.querySelector('.hck-voice-seek');seek.value='500';seek.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(audio[0].currentTime,2);
  d.querySelector('.hck-voice-speed').click();assert.equal(audio[0].playbackRate,1.5);d.querySelector('.hck-voice-mute').click();assert.equal(audio[0].muted,true);d.querySelector('.hck-voice-mute').click();assert.equal(audio[0].muted,false);assert.equal(d.querySelector('#hck-reply').classList.contains('on'),false);
  d.querySelectorAll('.hck-voice-play')[1].click();await tick();assert.match(audio[0].src,/id=two/);assert.equal(d.querySelectorAll('.hck-voice.is-playing').length,1);
  const handle=d.querySelector('#hck-curtain-handle'),clip=d.querySelector('#hck-curtain-clip');Object.defineProperty(clip,'scrollHeight',{configurable:true,value:60});handle.setPointerCapture=()=>{};handle.releasePointerCapture=()=>{};
  const pointer=(name,y)=>{const e=new w.MouseEvent(name,{bubbles:true,clientY:y});Object.defineProperties(e,{isPrimary:{value:true},pointerId:{value:1},pointerType:{value:'touch'}});handle.dispatchEvent(e)};
  handle.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1}));assert.equal(handle.getAttribute('aria-expanded'),'false');
  pointer('pointerdown',100);pointer('pointermove',120);assert.equal(clip.style.height,'20px');pointer('pointermove',160);pointer('pointerup',160);assert.equal(handle.getAttribute('aria-expanded'),'true');assert.equal(clip.getAttribute('aria-hidden'),'false');
  pointer('pointerdown',160);pointer('pointermove',100);pointer('pointerup',100);assert.equal(handle.getAttribute('aria-expanded'),'false');
  handle.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:0}));assert.equal(handle.getAttribute('aria-expanded'),'true');
  w.ChatUI.close();assert.equal(audio[0].paused,true);
 }finally{w.ChatUI.close();w.close()}
});
