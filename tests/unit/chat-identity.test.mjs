import test from 'node:test';import assert from 'node:assert/strict';import {resolveKnownLidPhones,coalesceEmptyAliases} from '../../services/chat-identity.mjs';
test('only an explicit socket mapping links a hidden id to a phone',async()=>{
 const id='123456789012345@lid',pn='249100000001';const rows=[{jid:id,isLid:true,number:null,name:'جهة اتصال',count:2,preview:'hi',lastTs:20},{jid:pn+'@s.whatsapp.net',number:pn,isLid:false,name:'سارة',customName:'سارة',count:0,preview:'',lastTs:0},{jid:'249100000002@lid',isLid:true,number:null,name:'مجهول',count:1}];
 const sock={signalRepository:{lidMapping:{getPNsForLIDs:async()=>[{lid:id,pn:pn+'@s.whatsapp.net'},{lid:'249100000002@lid',pn:'249100000002@lid'}]}}};const phones=await resolveKnownLidPhones(sock,rows);assert.deepEqual([...phones],[[id,pn]]);const merged=coalesceEmptyAliases(rows,phones);assert.equal(merged.length,2);const card=merged.find(x=>x.jid===id);assert.equal(card.name,'سارة');assert.equal(card.number,pn);assert.equal(card.preview,'hi');assert.equal(merged.find(x=>x.jid==='249100000002@lid').number,null);
 assert.equal(coalesceEmptyAliases(rows,new Map()).length,3,'numeric coincidence must not cause a merge');
});
test('nonempty histories remain separate instead of silently hiding messages',()=>{
 const rows=[{jid:'1@lid',isLid:true,count:3,preview:'a'},{jid:'249100000001@s.whatsapp.net',isLid:false,number:'249100000001',count:2,preview:'b'}];const out=coalesceEmptyAliases(rows,new Map([['1@lid','249100000001']]));assert.equal(out.length,2);assert.deepEqual(out.map(x=>x.preview).sort(),['a','b']);
});
test('mapping failures do not guess identity',async()=>{const rows=[{jid:'123@lid'}];assert.equal((await resolveKnownLidPhones({signalRepository:{lidMapping:{getPNForLID:async()=>{throw Error('offline')}}}},rows)).size,0)});
test('hiding an empty alias does not resurrect it through the other alias',()=>{
 const rows=[{jid:'1@lid',isLid:true,count:3,preview:'a',_hidden:true,_contactAt:20},{jid:'249100000001@s.whatsapp.net',number:'249100000001',count:0,_hidden:false,_contactAt:10}];assert.equal(coalesceEmptyAliases(rows,new Map([['1@lid','249100000001']])).length,0);
 rows[1]._contactAt=30;assert.equal(coalesceEmptyAliases(rows,new Map([['1@lid','249100000001']])).length,1);
});
