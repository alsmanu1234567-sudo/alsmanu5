import test from 'node:test';import assert from 'node:assert/strict';import {chatTruecallerLookup} from '../../services/chat-truecaller.mjs';
const client={resolveTruecallerSession(uid){return {state:{token:'test'},resolvedFrom:uid,fallback:false}},async truecallerSearch(uid,number){return {ok:true,found:true,name:'Test',number}}};
test('lookup uses only the selected socket verified mapping, never digits from LID',async()=>{
 let seen='';const c={...client,async truecallerSearch(uid,number){seen=number;return {ok:true,found:true,name:'اسم'}}};const message={participant:'123456789@lid'};
 await assert.rejects(chatTruecallerLookup({uid:'111',jid:'1@g.us',message,socket:{},client:c}),/غير متاح/);assert.equal(seen,'');
 const socket={signalRepository:{lidMapping:{async getPNForLID(){return '249912345678@s.whatsapp.net'}}}};
 assert.deepEqual(await chatTruecallerLookup({uid:'111',jid:'1@g.us',message,socket,client:c}),{found:true,name:'اسم'});assert.equal(seen,'249912345678');
 await assert.rejects(chatTruecallerLookup({uid:'111',jid:'1@g.us',message:{fromMe:true},socket,client}),/مستلمة/);
});
test('no lookup with a different user session or unknown sender',async()=>{let calls=0;const c={resolveTruecallerSession:()=>({state:{token:'x'},fallback:true,resolvedFrom:'222'}),truecallerSearch:()=>{calls++}};await assert.rejects(chatTruecallerLookup({uid:'111',jid:'249912345678@s.whatsapp.net',message:{},socket:{},client:c}),/اربط/);assert.equal(calls,0);await assert.rejects(chatTruecallerLookup({uid:'111',jid:'1@g.us',message:{participant:'1@g.us'},socket:{},client}),/غير متاح/)});
