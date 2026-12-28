import test from 'node:test';
import assert from 'node:assert/strict';
import {createGroupListDelta} from '../../services/group-list-delta.mjs';
import {noteGroupMembership,groupMembershipEpoch,groupMembershipChanges,resetGroupMembershipForTest} from '../../services/group-membership-events.mjs';

test('full baseline, unchanged no rows, precise add/update/remove; source and socket isolated',()=>{
 const sync=createGroupListDelta(),socket={},other={},common={uid:'1',sourceNumberId:'n',socket};
 const a={jid:'1@g.us',name:'one',observed:[]},b={jid:'2@g.us',name:'two',observed:[]};
 const first=sync({...common,rows:[a,b]});assert.equal(first.mode,'full');assert.equal(first.groups.length,2);
 const same=sync({...common,rows:[a,b],knownVersion:first.version});assert.deepEqual(same.changes,[]);assert.deepEqual(same.removed,[]);
 const changed=sync({...common,rows:[{...a,name:'new'},{jid:'3@g.us',name:'three',observed:[]}],knownVersion:first.version});assert.equal(changed.mode,'delta');assert.deepEqual(changed.removed,['2@g.us']);assert.deepEqual(changed.changes.map(x=>x.jid),['1@g.us','3@g.us']);
 assert.equal(sync({...common,sourceNumberId:'other',rows:[a],knownVersion:changed.version}).mode,'full');
 assert.equal(sync({...common,socket:other,rows:[a],knownVersion:changed.version}).mode,'full');
 assert.throws(()=>sync({...common,rows:[a,a]}),/غير مكتملة/);
});

test('kick requires an explicit self removal event and a distinguishable author',()=>{
 resetGroupMembershipForTest();const socket={user:{id:'249111111111:1@s.whatsapp.net',lid:'999999@lid'}},base={uid:'1',sourceNumberId:'n',socket};
 assert.equal(noteGroupMembership({...base,event:{id:'1@g.us',action:'remove',author:'249222222222@s.whatsapp.net',participants:[{phoneNumber:'249111111111@s.whatsapp.net'}]}}),true);
 assert.equal(groupMembershipChanges('1','n')['1@g.us'].reason,'kicked');assert.equal(groupMembershipEpoch('1','n'),1);assert.deepEqual(groupMembershipChanges('1','other'),{});
 noteGroupMembership({...base,event:{id:'2@g.us',action:'remove',author:'249111111111@s.whatsapp.net',participants:['999999@lid']}});assert.equal(groupMembershipChanges('1','n')['2@g.us'].reason,'left');
 noteGroupMembership({...base,event:{id:'3@g.us',action:'remove',participants:['999999@lid']}});assert.equal(groupMembershipChanges('1','n')['3@g.us'].reason,'unknown');
 assert.equal(noteGroupMembership({...base,event:{id:'4@g.us',action:'remove',author:'249222222222@s.whatsapp.net',participants:['333333@lid']}}),false);assert.equal(groupMembershipChanges('1','n')['4@g.us'],undefined);
 noteGroupMembership({...base,event:{id:'1@g.us',action:'add',participants:['999999@lid']}});assert.equal(groupMembershipChanges('1','n')['1@g.us'],undefined);
});
