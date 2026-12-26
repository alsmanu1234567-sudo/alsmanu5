import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatAudioSticker} from '../../services/chat-audio-sticker.mjs';
const baileys={proto:{},prepareWAMessageMedia(){}};
test('preconverted browser sticker skips FFmpeg, checks signatures and respects the session',async()=>{
 let calls=0,converted=0;const api=createChatAudioSticker({baileys,convert:async()=>{converted++;throw Error('must not run')},send:async()=>{calls++;return {ok:true,messageId:'prepared'}}});
 const sticker=Buffer.from('524946460400000057454250','hex'),audio=Buffer.from('OggS....OpusHead test');const args={buffer:sticker,audioBuffer:audio,prepared:true,animated:true,duration:15,ensureSocket:async()=>{}};
 let result=await api(args);assert.equal(result.id,'prepared');assert.equal(result.animated,true);assert.equal(calls,1);assert.equal(converted,0);
 await assert.rejects(api({...args,buffer:Buffer.alloc(16)}),/WebP/);await assert.rejects(api({...args,audioBuffer:Buffer.from('not opus')}),/Opus/);await assert.rejects(api({...args,ensureSocket:async()=>{throw Error('expired')}}),/expired/);assert.equal(calls,1);
});


test('accepts one prepared upload at a time and rejects old raw-video requests',async()=>{
 let release;const blocker=new Promise(r=>release=r);const api=createChatAudioSticker({baileys,send:async()=>{await blocker;return {ok:true,messageId:'done'}}});
 const args={buffer:Buffer.from('524946460400000057454250','hex'),audioBuffer:Buffer.from('OggS....OpusHead test'),prepared:true,duration:15,ensureSocket:async()=>{}};
 const pending=api(args);await assert.rejects(api(args),/انتظر/);release();await pending;await assert.rejects(api({...args,prepared:false}),/حدّث الصفحة/);
});
