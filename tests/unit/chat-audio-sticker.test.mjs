import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatAudioSticker} from '../../services/chat-audio-sticker.mjs';
const video=Buffer.concat([Buffer.from([0,0,0,16]),Buffer.from('ftyp'),Buffer.alloc(20)]);
const baileys={proto:{},prepareWAMessageMedia(){}};
test('audio sticker conversion requires a video with sound, checks the session before sending and limits parallel work',async()=>{
 let release,checks=0,sends=0,received;
 const convert=()=>new Promise(r=>release=r);
 const create=createChatAudioSticker({baileys,convert,send:async args=>{sends++;received=args;return {ok:true,messageId:'msg1'}}});
 const task=create({buffer:video,sock:{},jid:'123@s.whatsapp.net',ensureSocket:async()=>{checks++}});
 await assert.rejects(create({buffer:video,sock:{},jid:'123@s.whatsapp.net',ensureSocket:async()=>{}}),/انتظر/);
 release({buffer:Buffer.from('webp'),audioBuffer:Buffer.from('opus'),audioSeconds:3});
 const result=await task;assert.equal(result.id,'msg1');assert.equal(sends,1);assert.equal(checks,1);assert.equal(received.converter.audioSeconds,3);assert.equal((await received.converter.toWebp(result.sticker)).animated,true);
 await assert.rejects(create({buffer:Buffer.from('not a video!'),ensureSocket:async()=>{}}),/فيديو/);
 const silent=createChatAudioSticker({baileys,convert:async()=>({buffer:Buffer.from('x')}),send:async()=>{throw Error('must not send')}});
 await assert.rejects(silent({buffer:video,ensureSocket:async()=>{}}),/صوت/);
 const changed=createChatAudioSticker({baileys,convert:async()=>({buffer:Buffer.from('x'),audioBuffer:Buffer.from('y')}),send:async()=>{throw Error('must not send')}});
 await assert.rejects(changed({buffer:video,ensureSocket:async()=>{throw Error('connection changed')}}),/connection changed/);
});
