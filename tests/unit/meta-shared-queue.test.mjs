import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {createMetaAiClient} from '../../services/ai/meta-ai-provider.mjs';import {imagine} from '../../services/ai/meta-media.mjs';
const target='867051314767696@bot';
test('text and media share one queue and do not consume each other’s response',async()=>{
 const ev=new EventEmitter(),events=[];const sock={ev,user:{id:'249100000001@s.whatsapp.net'},sendMessage:async(jid,content)=>{
  events.push(content.text);const media=content.text==='draw';
  setTimeout(()=>ev.emit('messages.upsert',{messages:[{key:{remoteJid:jid,id:media?'img':'txt',fromMe:false},message:media?{imageMessage:{mimetype:'image/jpeg'}}:{conversation:'Text answer.'}}]}),10);
  return {key:{id:'p'+events.length,remoteJid:jid,fromMe:true},message:{messageContextInfo:{messageSecret:Buffer.alloc(32,1)}}};
 }};
 const text=createMetaAiClient({sock,jids:[target],timeoutMs:1400}).ask('ask');
 const image=imagine({sock,jids:[target],userId:'101',prompt:'draw',timeoutMs:1400,download:async()=>Buffer.from('image')});
 await new Promise(r=>setTimeout(r,60));assert.deepEqual(events,['ask']);
 const [t,i]=await Promise.all([text,image]);assert.equal(t,'Text answer.');assert.equal(i.buffer.toString(),'image');assert.deepEqual(events,['ask','draw']);
});
