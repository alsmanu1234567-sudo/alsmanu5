import test from 'node:test';
import assert from 'node:assert/strict';
import {createWhatsAppNumberResolver} from '../../services/whatsapp-number-context.mjs';

const phoneA='249100000001',phoneB='249100000002';
const sock=(phone,state=1)=>({user:{id:`${phone}:3@s.whatsapp.net`},ws:{readyState:state},sendMessage(){}});
function setup(){
 const a=sock(phoneA),b=sock(phoneB),other=sock(phoneA);
 const data=new Map([['101',[{id:'a',userId:'101',number:`+${phoneA}`,sessionId:`101_+${phoneA}`},{id:'b',userId:'101',number:`+${phoneB}`,sessionId:`101_+${phoneB}`}]],['202',[{id:'c',userId:'202',number:`+${phoneA}`,sessionId:`202_+${phoneA}`}]]]);
 const sessions=new Map([['101',a],[`101_+${phoneA}`,a],[`101_+${phoneB}`,b],[`202_+${phoneA}`,other]]);
 return {data,sessions,a,b,other,resolver:createWhatsAppNumberResolver({getUserNumbers:id=>data.get(id)||[],sessions})};
}
const errorCode=(fn,code)=>assert.throws(fn,e=>e.code===code);
test('resolves only the selected owned number and never changes legacy active alias',()=>{
 const h=setup(),a=h.resolver.resolve('101','a',{requireConnected:true}),b=h.resolver.resolve('101','b',{requireConnected:true});
 assert.equal(a.socket,h.a);assert.equal(b.socket,h.b);assert.equal(b.phone,`+${phoneB}`);assert.equal(h.sessions.get('101'),h.a);assert.equal(Object.isFrozen(b),true);
});
test('a different user cannot select another user’s internal id or spoof an owner field',()=>{
 const h=setup();errorCode(()=>h.resolver.resolve('202','b',{requireConnected:true}),'NUMBER_NOT_FOUND');
 h.data.get('202').push({id:'forged',userId:'101',number:`+${phoneB}`});errorCode(()=>h.resolver.resolve('202','forged'),'NUMBER_NOT_FOUND');
 errorCode(()=>h.resolver.resolve('','a'),'INVALID_OWNER');errorCode(()=>h.resolver.resolve('101',''),'NUMBER_REQUIRED');
});
test('offline selected number never falls back to active A, and settings can still be read',()=>{
 const h=setup();h.b.ws.readyState=3;
 assert.equal(h.resolver.resolve('101','b').connected,false);assert.equal(h.resolver.resolve('101','b').socket,null);
 errorCode(()=>h.resolver.resolve('101','b',{requireConnected:true}),'NUMBER_OFFLINE');assert.equal(h.sessions.get('101'),h.a);
 h.b.ws.readyState=1;assert.equal(h.resolver.resolve('101','b',{requireConnected:true}).socket,h.b);
});
test('a wrong-number alias and another user’s session cannot satisfy a request',()=>{
 const h=setup();h.sessions.set(`101_+${phoneB}`,h.a);h.data.get('101')[1].sessionId=`202_+${phoneA}`;
 errorCode(()=>h.resolver.resolve('101','b',{requireConnected:true}),'NUMBER_OFFLINE');
 h.sessions.set(`101_+${phoneB}`,{user:{id:`${phoneB}@lid`},ws:{readyState:1},sendMessage(){}});
 errorCode(()=>h.resolver.resolve('101','b',{requireConnected:true}),'NUMBER_OFFLINE');
});
test('legacy own aliases require a verified matching socket identity',()=>{
 const h=setup();h.sessions.delete(`101_+${phoneA}`);assert.equal(h.resolver.resolve('101','a',{requireConnected:true}).socket,h.a);
 h.sessions.set('101',h.b);errorCode(()=>h.resolver.resolve('101','a',{requireConnected:true}),'NUMBER_OFFLINE');
});
test('duplicate ids, duplicate phones and competing live sockets fail closed',()=>{
 const h=setup();h.data.get('101').push({id:'a',number:'+249100000003'});errorCode(()=>h.resolver.resolve('101','a'),'NUMBER_AMBIGUOUS');h.data.get('101').pop();
 h.data.get('101').push({id:'duplicate',number:phoneA});errorCode(()=>h.resolver.resolve('101','a'),'NUMBER_AMBIGUOUS');h.data.get('101').pop();
 h.sessions.set(`sess_101_+${phoneA}`,sock(phoneA));errorCode(()=>h.resolver.resolve('101','a'),'SESSION_AMBIGUOUS');
});
test('unknown connectivity and cancelled wrappers are not considered connected',()=>{
 const h=setup();h.sessions.delete('101');h.sessions.set(`101_+${phoneA}`,{sock:{...h.a,ws:{}},cancelled:false});errorCode(()=>h.resolver.resolve('101','a',{requireConnected:true}),'NUMBER_OFFLINE');
 h.sessions.set(`101_+${phoneA}`,{sock:h.a,cancelled:true});errorCode(()=>h.resolver.resolve('101','a',{requireConnected:true}),'NUMBER_OFFLINE');
});
test('session identity comes from owned record, never a browser supplied session key',()=>{
 const h=setup();h.data.get('101')[1].sessionId=`101_+${phoneA}`;h.sessions.delete(`101_+${phoneB}`);
 errorCode(()=>h.resolver.resolve('101','b',{requireConnected:true}),'NUMBER_OFFLINE');
});


test('re-resolving after a socket is replaced returns the current matching session',()=>{
 const h=setup(),old=h.resolver.resolve('101','b',{requireConnected:true}),replacement=sock(phoneB);
 h.b.ws.readyState=3;h.sessions.set(`101_+${phoneB}`,replacement);
 const next=h.resolver.resolve('101','b',{requireConnected:true});assert.equal(old.socket,h.b);assert.equal(next.socket,replacement);
});

test('phone identity accepts explicit PN fields but never derives a phone from LID',async()=>{
 const {verifiedSocketPhone,ownedNumberForSocket}=await import('../../services/whatsapp-number-context.mjs');
 const h=setup(),lid={user:{id:'991122334455@lid',pn:`${phoneB}:2@s.whatsapp.net`},sendMessage(){}};
 assert.equal(verifiedSocketPhone(lid),phoneB);assert.equal(ownedNumberForSocket(h.data.get('101'),lid,'101').id,'b');
 assert.equal(verifiedSocketPhone({user:{id:`${phoneB}@lid`}}),null);
 assert.equal(verifiedSocketPhone({user:{id:`${phoneB}@hosted.lid`}}),null);
 assert.equal(verifiedSocketPhone({user:{id:`${phoneA}@s.whatsapp.net`,phoneNumber:`${phoneB}@s.whatsapp.net`}}),null);
 assert.equal(verifiedSocketPhone({user:{id:`${phoneB}@lid`,phoneNumber:`${phoneB}@s.whatsapp.net`}}),phoneB);
 h.sessions.set(`101_+${phoneB}`,{...lid,ws:{readyState:1}});assert.equal(h.resolver.resolve('101','b',{requireConnected:true}).socket.user.id,'991122334455@lid');
});

test('automatic number selection is disabled when another number has competing sockets',()=>{
 const h=setup();h.b.ws.readyState=3;assert.equal(h.resolver.autoSelectionSafe('101'),true);
 h.b.ws.readyState=1;h.sessions.set(`sess_101_+${phoneB}`,sock(phoneB));
 assert.equal(h.resolver.autoSelectionSafe('101'),false);
});

test('single-account verification refuses unknown, hidden, unregistered, and connecting owner sockets',()=>{
 const h=setup();assert.equal(h.resolver.singleAccountVerified('101'),true);
 const unknown={user:{id:'opaque@lid'},ws:{readyState:1},sendMessage(){}};
 h.sessions.set('101_unknown',unknown);assert.equal(h.resolver.singleAccountVerified('101'),false);
 h.sessions.set('101_unknown',sock('249100000099'));assert.equal(h.resolver.singleAccountVerified('101'),false);
 h.sessions.set('101_unknown',{...sock('249100000099'),ws:{readyState:0}});assert.equal(h.resolver.singleAccountVerified('101'),false);
 h.sessions.set('101_unknown',{...sock('249100000099'),ws:{readyState:3}});assert.equal(h.resolver.singleAccountVerified('101'),true);
 h.sessions.delete('101_unknown');h.data.get('101')[1].hiddenFromNumberUi=true;assert.equal(h.resolver.singleAccountVerified('101'),false);
});
