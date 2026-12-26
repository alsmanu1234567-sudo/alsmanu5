import test from 'node:test';import assert from 'node:assert/strict';import {createChatPresence} from '../../services/chat-presence.mjs';
test('presence uses only actual WhatsApp values, expires online status and never crosses owners or numbers',()=>{
 let t=1700000000000;const s=createChatPresence({now:()=>t}),event={uid:'101',sourceNumberId:'n1',jid:'123@lid',participant:'123@lid',status:'available'};
 assert.equal(s.get('101','n1','123@lid'),null);assert.equal(s.note({...event,participant:'other@lid'}),null);
 assert.equal(s.note(event).status,'available');assert.equal(s.get('101','n2','123@lid'),null);assert.equal(s.get('102','n1','123@lid'),null);
 t+=61000;assert.equal(s.get('101','n1','123@lid').status,'unknown');
 const seen=Math.floor((t-30000)/1000);s.note({...event,status:'unavailable',lastSeen:seen});assert.equal(s.get('101','n1','123@lid').lastSeen,seen*1000);
 s.note({...event,status:'unavailable',lastSeen:'deny'});assert.equal(s.get('101','n1','123@lid').lastSeen,null);
 assert.equal(s.maySubscribe('101','n1','123@lid'),true);assert.equal(s.maySubscribe('101','n1','123@lid'),false);t+=30001;assert.equal(s.maySubscribe('101','n1','123@lid'),true);
});
