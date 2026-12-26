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
