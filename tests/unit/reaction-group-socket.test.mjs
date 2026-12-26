import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveReactionGroupSocket as resolve} from '../../services/reaction-group-socket.mjs';
const uid='101',a='249100000001',b='249100000002';
const socket=pn=>({user:{id:pn+'@s.whatsapp.net'},ws:{readyState:1},groupFetchAllParticipating:async()=>({})});
test('uses the selected PN even if another socket is the active alias; never scans another owner',()=>{
 const one=socket(a),two=socket(b),other=socket(b);
 const sessions=new Map([[uid,one],[uid+'_sessB',{sock:two}],['202_x',other]]);
 assert.equal(resolve(uid,'+'+b,{sessions}),two);
 assert.equal(resolve(uid,'+249 100 000 002',{sessions}),two);
 assert.equal(resolve('303','+'+b,{sessions}),null);
 assert.equal(resolve(uid,'+'+b,{direct:()=>one,sessions}),two);
 two.ws.readyState=3;assert.equal(resolve(uid,'+'+b,{sessions}),null);
});
test('rejects LID, conflicting identity, closed and ambiguous live sockets',()=>{
 const one=socket(b),two=socket(b),numberSocks=new Map([[uid,new Map([['+'+b,one]])]]);
 assert.equal(resolve(uid,b,{numberSocks}),one);
 one.user.pn=a+'@s.whatsapp.net';assert.equal(resolve(uid,b,{numberSocks}),null);delete one.user.pn;
 assert.equal(resolve(uid,b,{numberSocks,sessions:new Map([[uid+'_another',two]])}),null);
 one.user.id=b+'@lid';assert.equal(resolve(uid,b,{numberSocks}),null);
});

test('web mount provider fetches live groups or strictly scoped saved groups',async()=>{
 const {createReactionGroupProviders}=await import('../../services/reaction-group-socket.mjs');
 const {createMyMsgsWebService}=await import('../../dist/my-msgs-web.mjs');
 const live=socket(a);live.groupFetchAllParticipating=async()=>({'111@g.us':{id:'111@g.us',subject:'live A'}});
 const calls=[];const providers=createReactionGroupProviders({
  forward:{sockForNumber:(owner,phone)=>{calls.push([owner,phone]);return phone==='+'+a?live:null},userGroups:()=>[
   {id:'222@g.us',phoneNumber:'+'+b,name:'saved B'},{id:'wrong@g.us',phoneNumber:'+'+a},{id:'unscoped@g.us'}]},
  sessions:new Map()
 });
 const svc=createMyMsgsWebService({getUser:id=>id===uid?{whatsappNumbers:[{number:'+'+a},{number:'+'+b}]}:null,inMemoryDB:{sessions:new Map()},...providers});
 assert.deepEqual((await svc.groups(uid,'+'+a)).groups.map(x=>x.id),['111@g.us']);
 const offline=await svc.groups(uid,'+'+b);assert.deepEqual(offline.groups.map(x=>x.id),['222@g.us']);assert.match(offline.warning,/غير متصل/);
 assert.deepEqual(calls,[[uid,'+'+a],[uid,'+'+b]]);
 await assert.rejects(()=>svc.groups(uid,'+249100000003'),/غير مرتبط/);
});

test('production web mount binds its own forward module, not developer-console scope',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const start=source.indexOf('const { createMyMsgsWebService } = await import("./my-msgs-web.mjs")');
 const end=source.indexOf('setForwardSessionResolver, setForwardGroupsProvider } = _reactionForward',start);
 assert.ok(start>0 && end>start);const mount=source.slice(start,end);
 assert.match(mount,/const _reactionForward = await import\("\.\/forward\.mjs"\)/);
 assert.match(mount,/\.\.\._reactionGroups/);assert.doesNotMatch(mount,/_fwModRef/);
});
