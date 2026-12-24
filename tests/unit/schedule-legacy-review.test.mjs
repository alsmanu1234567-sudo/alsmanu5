import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';import path from 'node:path';
import {setDeps,processDueSchedules,handleScheduleText,handleScheduleCallback} from '../../dist/schedule.mjs';
import {createScheduleWebService} from '../../services/schedule-web.mjs';
import {registerWebApp} from '../../dist/webapp.mjs';
import {tokenForUser} from '../../dist/webapp-auth.mjs';
const A='249100000001',B='249100000002',now=Date.now();
function setup(){
 const users={'101':{telegramId:'101',tier:'mizaj',scheduledMessages:[]},'202':{telegramId:'202',scheduledMessages:[]}},states=new Map(),sent=[];
 const nums={'101':[{id:'num_A',number:'+'+A,userId:'101'},{id:'num_B',number:'+'+B,userId:'101'}],'202':[{id:'num_C',number:'+249100000003',userId:'202'}]};
 const sock=n=>({user:{id:n+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(jid,msg)=>{sent.push({n,jid,msg});return {key:{id:'x'}}}}),a=sock(A),b=sock(B),sessions=new Map([['101',a],['101_+'+A,a],['101_+'+B,b]]);
 const getUser=id=>users[String(id)],saveUser=(id,p)=>Object.assign(users[String(id)],p),getUserNumbers=id=>nums[String(id)]||[],getState=id=>states.get(String(id))||{},setState=(id,state,data)=>states.set(String(id),{state,data}),clearState=id=>states.delete(String(id));
 setDeps({getAllUsers:()=>Object.values(users),getUser,saveUser,getUserNumbers,getState,setState,clearState,inMemoryDB:{sessions},cancelKeyboard:()=>({})});
 const svc=createScheduleWebService({getUser,saveUser,getUserNumbers,getUserReplies:()=>[],now:()=>now});const replies=[];const bot={sendMessage:async(c,t,opts)=>{replies.push({c,t,opts})}};
 const text=(t)=>handleScheduleText(bot,{from:{id:101},chat:{id:101},text:t});const callback=d=>handleScheduleCallback(bot,101,'101',d);
 return {users,nums,sent,a,b,states,svc,bot,text,callback,replies};
}
const legacy=(id,extra={})=>({id,status:'pending',jid:'249999999999@s.whatsapp.net',message:'legacy',sendAt:now-1,...extra});

test('all pending legacy jobs stop, regardless of stored phone and future time',async()=>{
 const h=setup(),items=[legacy('none'),legacy('number',{sourceNumber:B}),legacy('future',{sendAt:now+86400000})];h.users['101'].scheduledMessages.push(...items);
 await processDueSchedules(null,now);assert.deepEqual(h.sent,[]);for(const job of items){assert.equal(job.status,'paused');assert.match(job.lastError,/حدد رقم الإرسال/);assert.equal(job.sourceNumberId,undefined)}assert.equal(items[1].sourceNumber,B);
 await h.callback('schedule_resume_none');assert.equal(items[0].status,'paused');assert.match(h.replies.at(-1).t,/حدد رقم الإرسال/);
});

test('explicit review binds only one owned legacy job without changing payload or activating',async()=>{
 const h=setup(),job=legacy('multi',{sourceNumber:A,recipients:['1@s.whatsapp.net','2@s.whatsapp.net'],custom:'keep'});h.users['101'].scheduledMessages.push(job);
 assert.throws(()=>h.svc.bindLegacy('202','multi','num_C'),/غير موجود/);assert.throws(()=>h.svc.bindLegacy('101','multi','num_C'),/يخص حسابك/);
 const reviewed=h.svc.bindLegacy('101','multi','num_B');assert.equal(reviewed.status,'paused');assert.equal(reviewed.sourceNumberId,'num_B');assert.equal(reviewed.sourceNumber,B);assert.deepEqual(reviewed.recipients,job.recipients);assert.equal(reviewed.custom,'keep');assert.equal(reviewed.senderBindingReview.previousSourceNumber,A);assert.equal(reviewed.senderBindingReview.previousStatus,'pending');
 assert.throws(()=>h.svc.bindLegacy('101','multi','num_A'),/بالفعل/);await processDueSchedules(null,now);assert.deepEqual(h.sent,[]);
});

test('authenticated bind API rejects another user and does not trust supplied uid',async()=>{
 const h=setup(),job=legacy('protected');h.users['101'].scheduledMessages.push(job);const routes={post:new Map(),get:new Map()};registerWebApp({get:(p,...v)=>routes.get.set(p,v),post:(p,...v)=>routes.post.set(p,v)},{scheduleService:h.svc});
 const handler=routes.post.get('/api/schedule/bind-legacy').at(-1);const call=async(uid,body)=>{const res={statusCode:200,status(n){this.statusCode=n;return this},json(v){this.body=v;return this}};await handler({headers:{'x-webapp-token':tokenForUser(uid)},query:{},body},res);return res};
 let res=await call('202',{uid:'101',id:'protected',numberId:'num_C'});assert.notEqual(res.statusCode,200);assert.equal(job.sourceNumberId,undefined);
 res=await call('101',{uid:'202',id:'protected',numberId:'num_B'});assert.equal(res.statusCode,200);assert.equal(h.users['101'].scheduledMessages[0].status,'paused');
});

test('Telegram quick and recurring flows demand an explicit owned sender, including templates',async()=>{
 const h=setup();await h.callback('schedule_quick_5m');await h.text('249999999999');await h.text('hello');assert.equal(h.users['101'].scheduledMessages.length,0);assert.match(h.replies.at(-1).t,/اختر رقم الإرسال/);
 await h.text('249100000003');assert.equal(h.users['101'].scheduledMessages.length,0);await h.text(B);let job=h.users['101'].scheduledMessages[0];assert.equal(job.sourceNumberId,'num_B');assert.equal(job.sourceNumber,B);
 await h.callback('schedule_recurring');await h.text('249999999999');await h.callback('schedule_rec_daily');await h.text('2h');await h.text('2');await h.text('repeat');assert.equal(h.users['101'].scheduledMessages.length,1);await h.text(A);job=h.users['101'].scheduledMessages[1];assert.equal(job.sourceNumberId,'num_A');assert.equal(job.recurringType,'daily');
 h.users['101'].scheduleTemplates=[{id:'t1',name:'one',message:'template'}];await h.callback('schedule_quick_5m');await h.text('249999999999');await h.callback('schedule_template_use_t1');assert.equal(h.users['101'].scheduledMessages.length,2);await h.text(B);assert.equal(h.users['101'].scheduledMessages[2].sourceNumberId,'num_B');
});

test('Telegram chosen number B stays bound through execution, offline, deletion and restart',async()=>{
 const h=setup();await h.callback('schedule_quick_5m');await h.text('249999999999');await h.text('hello');await h.text(B);const job=h.users['101'].scheduledMessages[0];job.sendAt=now-1;h.b.ws.isOpen=false;await processDueSchedules(null,now);assert.equal(job.status,'pending');assert.deepEqual(h.sent,[]);
 const dir=mkdtempSync(path.join(os.tmpdir(),'wa-sched-'));try{const file=path.join(dir,'state.json');writeFileSync(file,JSON.stringify({user:h.users['101'],nums:h.nums['101']}));const script=`import{readFileSync,writeFileSync}from'node:fs';import{setDeps,processDueSchedules}from'./dist/schedule.mjs';const f=process.argv[1],s=JSON.parse(readFileSync(f)),sent=[];const mk=p=>({user:{id:p+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>sent.push(p)}),a=mk('${A}'),b=mk('${B}');setDeps({getAllUsers:()=>[s.user],getUser:()=>s.user,saveUser:(_u,p)=>Object.assign(s.user,p),getUserNumbers:()=>s.nums,inMemoryDB:{sessions:new Map([['101',a],['101_+${B}',b]])}});await processDueSchedules(null,${now+300001});writeFileSync(f,JSON.stringify({...s,sent}));`;const out=spawnSync(process.execPath,['--input-type=module','-e',script,file],{cwd:process.cwd(),encoding:'utf8'});assert.equal(out.status,0,out.stderr);const result=JSON.parse(readFileSync(file));assert.deepEqual(result.sent,[B]);assert.equal(result.user.scheduledMessages[0].sourceNumberId,'num_B');}finally{rmSync(dir,{recursive:true,force:true})}
 h.nums['101'].pop();job.sendAt=now;await processDueSchedules(null,now);assert.equal(job.status,'failed');assert.deepEqual(h.sent,[]);
});
