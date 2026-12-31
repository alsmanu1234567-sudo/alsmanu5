import test from 'node:test';import assert from 'node:assert/strict';
import {validateWebReply} from '../../dist/auto-reply-web.mjs';import {matchesAutoReplyRule,matchesReplyTarget} from '../../services/auto-reply-routing.mjs';import * as CL from '../../dist/lib/chat-log.mjs';

test('not_me is saved and matches only incoming messages while all/self retain behavior',()=>{
 const rule=validateWebReply('42',{target:'not_me',trigger:'hi',replyType:'text',replyContent:'hello',scope:'both'});assert.equal(rule.target,'not_me');
 for(const jid of ['100@s.whatsapp.net','123@g.us']){const incoming={key:{remoteJid:jid,fromMe:false}},own={key:{remoteJid:jid,fromMe:true}};assert.equal(matchesAutoReplyRule(rule,incoming,'hi'),true);assert.equal(matchesAutoReplyRule(rule,own,'hi'),false);assert.equal(matchesReplyTarget({target:'all'},own),true);assert.equal(matchesReplyTarget({target:'self'},own),true)}
 assert.equal(matchesReplyTarget(rule,{key:{remoteJid:'123@g.us'}}),false);assert.throws(()=>validateWebReply('42',{...rule,target:'invalid'}));
});

test('quote and mention use current scoped socket identities and known quoted messages',()=>{
 CL._resetChatLog();const uid='42',jid='123@g.us',sourceNumberId='a',scope={sourceNumberId},sock={user:{id:'249100000001:2@s.whatsapp.net',lid:'987654@lid'}};
 function put(id,fromMe,ctx={},socket=sock){CL.recordMessage(uid,jid,{key:{id,remoteJid:jid,fromMe,participant:'900@s.whatsapp.net'},message:{extendedTextMessage:{text:'hello',contextInfo:ctx}}},{sock:socket,sourceNumberId})}
 let events=[];const on=e=>events.push(e);CL.chatEvents.on('entry',on);
 try{put('mine',true);put('other',false);put('replyMine',false,{stanzaId:'mine',participant:'249100000001@s.whatsapp.net'});put('replyOther',false,{stanzaId:'other',participant:'900@s.whatsapp.net'});put('replySpoof',false,{stanzaId:'other',participant:'249100000001@s.whatsapp.net'});put('replyUnloaded',false,{stanzaId:'old',participant:'987654@lid'});put('mention',false,{mentionedJid:['987654@lid']});put('notMention',false,{mentionedJid:['222@lid']});put('mineMention',true,{mentionedJid:['987654@lid']});
 const by=Object.fromEntries(CL.listMessages(uid,jid,80,scope).map(x=>[x.id,x]));assert.equal(by.replyMine.replyToMe,true);assert.equal(by.replyOther.replyToMe,false);assert.equal(by.replySpoof.replyToMe,false);assert.equal(by.replyUnloaded.replyToMe,true);assert.equal(by.mention.mentionedMe,true);assert.equal(by.notMention.mentionedMe,false);assert.equal(by.mineMention.mentionedMe,false);assert.equal(events.find(x=>x.entry.id==='mention').entry.mentionedMe,true);
 const otherSock={user:{id:'249100000002@s.whatsapp.net'}};CL.recordMessage(uid,jid,{key:{id:'separate',remoteJid:jid,fromMe:false},message:{extendedTextMessage:{text:'hello',contextInfo:{mentionedJid:['987654@lid']}}}},{sock:otherSock,sourceNumberId:'b'});assert.equal(CL.listMessages(uid,jid,80,{sourceNumberId:'b'})[0].mentionedMe,false);
 }finally{CL.chatEvents.off('entry',on);CL._resetChatLog()}
});
