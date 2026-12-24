import test from 'node:test';import assert from 'node:assert/strict';
import {_resetMemberCard,memberPicture,getMemberCard} from '../../dist/lib/member-card.mjs';
const group='120363000000000001@g.us',member='249999999999@s.whatsapp.net';
function socket(label){return {user:{id:(label==='A'?'249100000001':'249100000002')+'@s.whatsapp.net'},groupMetadata:async()=>({subject:'private '+label,participants:[{id:member,name:'name '+label}]}),profilePictureUrl:async()=>`https://example.invalid/${label}`,fetchStatus:async()=>({status:'status '+label})}}

test('same participant and group produce independent picture and group caches for each socket',async()=>{
 _resetMemberCard();const a=socket('A'),b=socket('B'),old=globalThis.fetch;let calls=0;
 globalThis.fetch=async url=>{calls++;return {ok:true,arrayBuffer:async()=>Buffer.from(String(url).endsWith('/A')?'picture A':'picture B'),headers:{get:()=> 'image/jpeg'}}};
 try{
  const [pa,pb]=await Promise.all([memberPicture(a,group,member),memberPicture(b,group,member)]);assert.equal(pa.buffer.toString(),'picture A');assert.equal(pb.buffer.toString(),'picture B');
  assert.equal((await memberPicture(a,group,member)).buffer.toString(),'picture A');assert.equal(calls,2);
  const ca=await getMemberCard({uid:'101',jid:group,id:member,sock:a}),cb=await getMemberCard({uid:'101',jid:group,id:member,sock:b});
  assert.equal(ca.subject,'private A');assert.equal(cb.subject,'private B');assert.equal(ca.name,'name A');assert.equal(cb.name,'name B');
  const c=socket('B');assert.equal((await memberPicture(c,group,member)).buffer.toString(),'picture B');assert.equal(calls,3);
 }finally{globalThis.fetch=old;_resetMemberCard()}
});

test('LID is not treated as phone number or equal to a PN with matching digits',async()=>{
 const id='249111111111@lid',pn='249111111111@s.whatsapp.net';
 const sock={user:{id:pn},groupMetadata:async()=>({participants:[{id,name:'LID user',admin:'admin'}]}),fetchStatus:async()=>({}),profilePictureUrl:async()=>null};
 const card=await getMemberCard({uid:'101',jid:'group@g.us',id,sock,guard:null});
 assert.equal(card.number,null);assert.equal(card.isMe,false);assert.equal(card.name,'LID user');
});
