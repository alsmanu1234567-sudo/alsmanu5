import test from 'node:test';
import assert from 'node:assert/strict';
import {rememberContactNames,rememberGroupMessageName,resolveGroupMemberName} from '../../services/group-member-names.mjs';
import * as Receipts from '../../dist/lib/receipts.mjs';
test('synced contacts and message push names are socket-scoped and aliases are not invented',()=>{
 const a={},b={};rememberContactNames(a,[{id:'111@lid',name:'أمل'},{id:'222@s.whatsapp.net',notify:'إيمان'},{id:'333@lid',name:'333'}]);
 assert.equal(resolveGroupMemberName(a,{id:'111@lid',name:'عضو'}),'أمل');assert.equal(resolveGroupMemberName(b,{id:'111@lid'}),'عضو');assert.equal(resolveGroupMemberName(a,{id:'333@lid'}),'عضو');
 rememberGroupMessageName(a,{key:{remoteJid:'1@g.us',participant:'444@lid',participantAlt:'249123456789@s.whatsapp.net'},pushName:'سارة'});
 assert.equal(resolveGroupMemberName(a,{id:'249123456789@s.whatsapp.net'}),'سارة');assert.equal(resolveGroupMemberName(a,{id:'444@lid'}),'سارة');assert.equal(resolveGroupMemberName(b,{id:'444@lid'}),'عضو');
});
test('readers expose only explicitly read participants for the right owner, group and number',()=>{
 Receipts._resetReceiptsForTest();const x={uid:'101',jid:'123@g.us',id:'m',sourceNumberId:'one'};
 Receipts.noteStatus({...x,status:3});assert.deepEqual(Receipts.readersFor('101',x.jid,x.id,{sourceNumberId:'one'}),[]);
 Receipts.noteReceipt({...x,receipt:{userJid:'123@lid',readTimestamp:1}});Receipts.noteReceipt({...x,receipt:{userJid:'456@lid',receiptTimestamp:1}});Receipts.noteReceipt({...x,receipt:{readTimestamp:1}});
 assert.deepEqual(Receipts.readersFor('101',x.jid,x.id,{sourceNumberId:'one'}),['123@lid']);assert.equal(Receipts.receiptFor('101',x.jid,x.id,{sourceNumberId:'one'}).read,1);
 assert.equal(Receipts.readersFor('202',x.jid,x.id,{sourceNumberId:'one'}),null);assert.equal(Receipts.readersFor('101',x.jid,x.id,{sourceNumberId:'two'}),null);assert.equal(Receipts.readersFor('101','999@g.us',x.id,{sourceNumberId:'one'}),null);
});

test('contact PN/LID aliases are enriched only when WhatsApp supplies the pair; push names do not overwrite saved names',()=>{
 const a={},b={};rememberContactNames(a,[{id:'123@s.whatsapp.net',name:'اسم محفوظ'}]);
 rememberContactNames(a,[{id:'987@lid',phoneNumber:'123@s.whatsapp.net'}]);
 assert.equal(resolveGroupMemberName(a,{id:'987@lid'}),'اسم محفوظ');
 rememberGroupMessageName(a,{key:{remoteJid:'5@g.us',participant:'987@lid',participantAlt:'123@s.whatsapp.net'},pushName:'اسم آخر'});
 assert.equal(resolveGroupMemberName(a,{id:'987@lid'}),'اسم محفوظ');
 assert.equal(resolveGroupMemberName(b,{id:'987@lid'}),'عضو');
 assert.equal(resolveGroupMemberName(a,{id:'222@lid'}),'عضو');
});

test('group metadata phoneNumber alias resolves saved contact names without treating LID as phone',async()=>{
 const {groupProfile}=await import('../../dist/lib/group-profile.mjs');const sock={user:{id:'111@s.whatsapp.net'},async groupMetadata(){return {id:'123@g.us',participants:[{id:'555@lid',phoneNumber:'249999999999@s.whatsapp.net'},{id:'666@lid'}]}}};
 rememberContactNames(sock,[{id:'249999999999@s.whatsapp.net',name:'ليلى'}]);const profile=await groupProfile({uid:'1',jid:'123@g.us',sock,strictSocket:true});
 assert.equal(profile.members[0].name,'ليلى');assert.ok(profile.members[0].aliases.includes('249999999999@s.whatsapp.net'));assert.equal(profile.members[0].number,'249999999999');assert.equal(profile.members[1].number,null);assert.equal(profile.members[1].name,null);
});
