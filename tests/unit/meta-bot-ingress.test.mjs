import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {observeMetaBotIngress} from '../../services/ai/meta-bot-ingress.mjs';
const target='867051314767696@bot',uid='101';
test('passively recognizes only the owner phone copy to a bot; cleanup removes listener',()=>{
 const ws=new EventEmitter(),sock={ws,user:{id:'249100000001:3@s.whatsapp.net',lid:'991234567890@lid'}},notes=[];
 const stop=observeMetaBotIngress({sock,uid,isOwned:(u,s)=>u===uid&&s===sock,note:(...args)=>notes.push(args)});
 const emit=(from,recipient,tag='message')=>ws.emit('CB:message',{tag,attrs:{from,recipient}});
 emit('249100000001:8@s.whatsapp.net',target);emit('991234567890:2@lid',target);
 assert.equal(notes.length,2);assert.deepEqual(notes[0],[uid,target,'','phone-copy']);
 emit('249100000002@s.whatsapp.net',target);emit('249100000001@lid',target);emit('249100000001@s.whatsapp.net','person@s.whatsapp.net');emit('249100000001@s.whatsapp.net',target,'receipt');
 assert.equal(notes.length,2);stop();emit('249100000001@s.whatsapp.net',target);assert.equal(notes.length,2);assert.equal(ws.listenerCount('CB:message'),0);
});
test('no observations from another owner, missing identity, or malformed stanzas',()=>{
 const ws=new EventEmitter(),sock={ws,user:{id:'249100000001@s.whatsapp.net'}},notes=[];
 const stop=observeMetaBotIngress({sock,uid,isOwned:()=>false,note:(...args)=>notes.push(args)});
 ws.emit('CB:message',{tag:'message',attrs:{from:sock.user.id,recipient:target}});ws.emit('CB:message',null);
 assert.equal(notes.length,0);stop();assert.equal(ws.listenerCount('CB:message'),0);
});

test('an observed unknown bot is not promoted to a trusted Meta target',async()=>{
 const {mkdtempSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const temp=mkdtempSync(join(tmpdir(),'native-discovery-'));process.env.BOT_DATA_DIR=temp;
 const asst=await import('../../dist/lib/meta-assistant.mjs');asst._resetMetaAssistantCache();
 try{
  const ws=new EventEmitter(),sock={ws,user:{id:'249100000001@s.whatsapp.net'}};
  const stop=observeMetaBotIngress({sock,uid,isOwned:()=>true,note:asst.noteBotJid});
  const emit=recipient=>ws.emit('CB:message',{tag:'message',attrs:{from:sock.user.id,recipient}});
  emit('attacker@bot');assert.deepEqual(asst.trustedAssistantCandidates(uid),[]);
  emit(target);assert.deepEqual(asst.trustedAssistantCandidates(uid).map(c=>c.jid),[target]);
  stop();
 }finally{asst._resetMetaAssistantCache();rmSync(temp,{recursive:true,force:true})}
});
