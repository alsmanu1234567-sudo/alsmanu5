import test from 'node:test';
import assert from 'node:assert/strict';
import {createAiWebService} from '../../dist/ai-web.mjs';
import {createWhatsAppNumberResolver} from '../../services/whatsapp-number-context.mjs';
const uid='101', a='249100000001', b='249100000002';
function setup(){
 const numbers=[{id:'a',number:'+'+a,sessionId:uid+'_'+a},{id:'b',number:'+'+b,sessionId:uid+'_'+b}];
 const sock=phone=>({user:{id:phone+'@s.whatsapp.net'},ws:{readyState:1},sendMessage:async()=>{}});
 const A=sock(a),B=sock(b);B.ws.readyState=3;
 const sessions=new Map([[uid,B],[uid+'_'+a,A],[uid+'_'+b,B]]),calls=[];
 const ai={getNvidiaKey:()=>'',getUserSelectedModel:()=>'',getAiReply:async(...args)=>{calls.push(args);return 'reply'}};
 const getUserNumbers=id=>id===uid?numbers:[];
 const svc=createAiWebService({getUser:()=>({}),saveUser:()=>{},getUserNumbers,updateNumber:(id,key,patch)=>{const n=getUserNumbers(id).find(x=>x.id===key);if(!n)return false;Object.assign(n,patch);return true},ai,clearMemory:()=>0,inMemoryDB:{sessions}});
 const resolver=createWhatsAppNumberResolver({getUserNumbers,sessions});return {svc,numbers,A,B,calls,resolver};
}
test('AI tests resolve the sole verified live account instead of a stale default',async()=>{
 const h=setup();await h.svc.test(uid,'hello');assert.equal(h.calls[0][5].sock,h.A);
 await assert.rejects(()=>h.svc.test(uid,'hello','b'),/غير متصل/);assert.equal(h.calls.length,1);
 h.B.ws.readyState=1;await assert.rejects(()=>h.svc.test(uid,'hello'),/اختر رقم/);
 await h.svc.test(uid,'hello','b');assert.equal(h.calls.at(-1)[5].sock,h.B);
 await assert.rejects(()=>h.svc.test(uid,'hello','foreign'),/غير موجود/);
});
test('hiding an offline number preserves settings, refuses active and cannot cross owners',()=>{
 const h=setup();h.numbers[1].aiPrompt='keep settings';
 assert.throws(()=>h.svc.hideOfflineNumber(uid,'a'),/متصل/);
 assert.throws(()=>h.svc.hideOfflineNumber('202','b'),/غير موجود/);
 h.svc.hideOfflineNumber(uid,'b');assert.equal(h.numbers[1].aiPrompt,'keep settings');
 assert.deepEqual(h.resolver.list(uid).map(x=>x.id),['a']);assert.deepEqual(h.svc.overview(uid).numbers.map(x=>x.id),['a']);
 assert.throws(()=>h.resolver.resolve(uid,'b'),/غير موجود/);
 h.numbers[1].hiddenFromNumberUi=false;assert.equal(h.resolver.list(uid).length,2);
});

test('bundled legacy AI socket selector ignores stale aliases and never guesses among live numbers',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const a0=source.indexOf('function _metaAiSock(userId) {'),b0=source.indexOf('// [FREE-AI-RACE',a0);assert.ok(a0>=0&&b0>a0);
 const factory=new Function('inMemoryDB','getUserNumbers','createWhatsAppNumberResolver',source.slice(a0,b0)+';return _metaAiSock');
 const h=setup(),sessions=new Map([[uid,h.B],[uid+'_'+a,h.A],[uid+'_'+b,h.B]]);
 const pick=factory({sessions},id=>id===uid?h.numbers:[],createWhatsAppNumberResolver);
 assert.equal(pick(uid),h.A);h.B.ws.readyState=1;assert.equal(pick(uid),h.B);
 sessions.set(uid,{sendMessage(){},ws:{readyState:3}});assert.equal(pick(uid),null);
});
