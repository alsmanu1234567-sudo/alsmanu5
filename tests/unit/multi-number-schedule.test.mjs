import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createScheduleWebService} from '../../services/schedule-web.mjs';
import {setDeps,processDueSchedules} from '../../dist/schedule.mjs';

const NOW=Date.parse('2026-12-01T00:00:00Z'),A='249100000001',B='249100000002';
function harness(){
 const user={telegramId:'101',scheduledMessages:[]},numbers=[{id:'num_A',userId:'101',number:`+${A}`},{id:'num_B',userId:'101',number:`+${B}`}],sent=[];
 const make=phone=>({user:{id:`${phone}:1@s.whatsapp.net`},ws:{isOpen:true},async sendMessage(jid,msg){sent.push({phone,jid,msg})}});
 const a=make(A),b=make(B),sessions=new Map([['101',a],[`101_+${A}`,a],[`101_+${B}`,b]]);
 const getUser=id=>id==='101'?user:null,saveUser=(id,patch)=>Object.assign(getUser(id),patch),getUserNumbers=id=>id==='101'?numbers:[],getUserReplies=()=>[];
 const service=createScheduleWebService({getUser,saveUser,getUserNumbers,getUserReplies,now:()=>NOW});
 setDeps({getAllUsers:()=>[user],getUser,saveUser,getUserNumbers,getUserReplies,inMemoryDB:{sessions}});
 const save=(extra={})=>service.save('101',{sourceNumber:B,jid:'249999999999',sendAt:'2026-12-02T10:00',kind:'text',message:'hello',...extra});
 return {user,numbers,sent,a,b,sessions,service,save};
}

test('new web schedule binds server-owned stable id and dispatches via the correct number',async()=>{
 const h=harness(),item=h.save();assert.equal(item.sourceNumberId,'num_B');item.sendAt=NOW-1;
 await processDueSchedules(null,NOW);assert.equal(item.status,'sent');assert.deepEqual(h.sent.map(x=>x.phone),[B]);
});
test('unknown, ambiguous, spoofed and owner-mismatched number identifiers are rejected',()=>{
 const h=harness();assert.throws(()=>h.save({sourceNumberId:'num_A'}),/لا يطابق/);
 assert.throws(()=>h.service.save('202',{sourceNumber:B,jid:'249999999999',sendAt:'2026-12-02T10:00',message:'hi'}));
 h.numbers.push({id:'other',userId:'101',number:`+${B}`});assert.throws(()=>h.save(),/فريداً/);
 h.numbers.pop();h.numbers[1].userId='202';assert.throws(()=>h.save(),/يخص حسابك/);
});
test('when B is offline, a bound task waits instead of sending from active A',async()=>{
 const h=harness(),item=h.save();item.sendAt=NOW-1;h.b.ws.isOpen=false;
 await processDueSchedules(null,NOW);assert.deepEqual(h.sent,[]);assert.equal(item.status,'pending');assert.match(item.lastError,/غير متصل/);
 h.b.ws.isOpen=true;await processDueSchedules(null,NOW+300000);assert.deepEqual(h.sent.map(x=>x.phone),[B]);assert.equal(item.status,'sent');
});
test('ownership removal or phone rebinding prevents dispatch even when another socket is active',async()=>{
 const h=harness(),item=h.save();item.sendAt=NOW-1;h.numbers[1].number=`+${A}`;
 await processDueSchedules(null,NOW);assert.deepEqual(h.sent,[]);assert.equal(item.status,'failed');
});
test('a multi-recipient task rechecks its bound socket between sends',async()=>{
 const h=harness(),item=h.save();item.sendAt=NOW-1;item.recipients=['249900000001@s.whatsapp.net','249900000002@s.whatsapp.net'];
 h.b.sendMessage=async(jid,msg)=>{h.sent.push({phone:B,jid,msg});h.b.ws.isOpen=false};
 await processDueSchedules(null,NOW);assert.deepEqual(h.sent.map(x=>x.phone),[B]);assert.equal(item.status,'failed');assert.deepEqual(item.deliveredRecipients,['249900000001@s.whatsapp.net']);
});
test('the saved sender id survives a fresh Node process and still resolves B',()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'multi-schedule-restart-')),file=path.join(dir,'state.json');
 try{
  const saveScript=`import {writeFileSync} from 'node:fs';import {createScheduleWebService} from './services/schedule-web.mjs';const user={telegramId:'101',scheduledMessages:[]};const nums=[{id:'num_A',userId:'101',number:'+${A}'},{id:'num_B',userId:'101',number:'+${B}'}];const svc=createScheduleWebService({getUser:()=>user,saveUser:(_u,p)=>Object.assign(user,p),getUserNumbers:()=>nums,getUserReplies:()=>[],now:()=>${NOW}});svc.save('101',{sourceNumber:'${B}',jid:'249999999999',sendAt:'2026-12-02T10:00',kind:'text',message:'restart'});writeFileSync(process.argv[1],JSON.stringify({user,nums}));`;
  const saved=spawnSync(process.execPath,['--input-type=module','-e',saveScript,file],{cwd:process.cwd(),encoding:'utf8'});assert.equal(saved.status,0,saved.stderr);
  const reloadScript=`import {readFileSync,writeFileSync} from 'node:fs';import {setDeps,processDueSchedules} from './dist/schedule.mjs';const file=process.argv[1],state=JSON.parse(readFileSync(file));const sent=[];const sock=p=>({user:{id:p+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>sent.push(p)});const a=sock('${A}'),b=sock('${B}');state.user.scheduledMessages[0].sendAt=${NOW-1};setDeps({getAllUsers:()=>[state.user],getUser:()=>state.user,saveUser:(_u,p)=>Object.assign(state.user,p),getUserNumbers:()=>state.nums,inMemoryDB:{sessions:new Map([['101',a],['101_+${B}',b]])}});await processDueSchedules(null,${NOW});writeFileSync(file,JSON.stringify({...state,sent}));`;
  const restarted=spawnSync(process.execPath,['--input-type=module','-e',reloadScript,file],{cwd:process.cwd(),encoding:'utf8'});assert.equal(restarted.status,0,restarted.stderr);
  const result=JSON.parse(readFileSync(file));assert.equal(result.user.scheduledMessages[0].sourceNumberId,'num_B');assert.equal(result.user.scheduledMessages[0].status,'sent');assert.deepEqual(result.sent,[B]);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('legacy task is not silently rebound until a user explicitly saves its sender',()=>{
 const h=harness(),legacy={id:'legacy',status:'paused',message:'old',jid:'249999999999@s.whatsapp.net',sendAt:NOW+1};h.user.scheduledMessages.push(legacy);
 h.service.overview('101');assert.equal(legacy.sourceNumberId,undefined);assert.equal(legacy.sourceNumber,undefined);
 assert.throws(()=>h.save({id:'legacy'}),/ربط الرقم/);const edited=h.service.bindLegacy('101','legacy','num_B');assert.equal(edited.sourceNumberId,'num_B');assert.equal(edited.sourceNumber,B);assert.equal(edited.status,'paused');assert.equal(h.user.scheduledMessages.length,1);
});

test('legacy source-number tasks do not mistake a LID for a PN or use a closed socket',async()=>{
 const h=harness(),legacy={id:'legacy',status:'pending',sourceNumber:B,message:'old',jid:'249999999999@s.whatsapp.net',sendAt:NOW-1};h.user.scheduledMessages.push(legacy);
 h.b.user.id=`${B}@lid`;await processDueSchedules(null,NOW);assert.equal(h.sent.length,0);assert.equal(legacy.status,'paused');assert.match(legacy.lastError,/حدد رقم/);assert.equal(legacy.sourceNumberId,undefined);
});
