import test from 'node:test';
import assert from 'node:assert/strict';
import {createScheduleWebService} from '../../services/schedule-web.mjs';
import {dispatchScheduledReply} from '../../services/scheduled-reply-dispatch.mjs';
import {setDeps,processDueSchedules,recoverInterruptedSchedules} from '../../dist/schedule.mjs';
import {registerWebApp} from '../../dist/webapp.mjs';
import {Script} from 'node:vm';
import {readFileSync} from 'node:fs';
const NOW=Date.parse('2026-12-01T00:00:00Z');
function harness(){const users={'1':{telegramId:'1',scheduledMessages:[]},'2':{telegramId:'2',scheduledMessages:[]}};const replies={'1':[{id:'r',replyType:'image',replyContent:'local:data/auto-reply-media/1/a.png'},{id:'react',replyType:'reaction'}], '2':[{id:'foreign',replyType:'text'}]};const svc=createScheduleWebService({now:()=>NOW,getUser:id=>users[id],saveUser:(id,p)=>Object.assign(users[id],p),getUserNumbers:id=>id==='1'?[{id:'num_one',userId:'1',number:'+249123456789'}]:[{id:'num_two',userId:'2',number:'+249555555555'}],getUserReplies:id=>replies[id]});return {svc,users,replies,getUserNumbers:id=>id==='1'?[{id:'num_one',userId:'1',number:'+249123456789'}]:[{id:'num_two',userId:'2',number:'+249555555555'}]}}
const input={sourceNumber:'249123456789',jid:'249987654321',sendAt:'2026-12-02T10:00',kind:'reply',replyId:'r'};
test('create, edit, pause and delete with ownership checks and explicit sender',()=>{
 const h=harness(),item=h.svc.save('1',input);assert.equal(item.jid,'249987654321@s.whatsapp.net');assert.equal(item.sourceNumber,'249123456789');assert.equal(item.replyId,'r');
 assert.throws(()=>h.svc.save('1',{...input,replyId:'foreign'}),/يخص حسابك/);assert.throws(()=>h.svc.save('1',{...input,sourceNumber:'249555555555'}),/يخص حسابك/);assert.throws(()=>h.svc.remove('2',item.id),/غير موجود/);
 h.svc.pause('1',item.id);assert.equal(h.users['1'].scheduledMessages[0].status,'paused');
 h.svc.save('1',{...input,id:item.id,recurringType:'daily',activate:true});assert.equal(h.users['1'].scheduledMessages[0].status,'pending');assert.equal(h.users['1'].scheduledMessages[0].localHour,10);
 h.svc.remove('1',item.id);assert.equal(h.svc.overview('1').schedules.length,0);
});
test('reaction needs a real message key',()=>{const h=harness();assert.throws(()=>h.svc.save('1',{...input,replyId:'react'}),/معرّف الرسالة/);const j=h.svc.save('1',{...input,replyId:'react',targetMessageId:'MSG12345'});assert.equal(j.targetMessageId,'MSG12345')});
test('due saved reply selects only the explicitly bound user socket and uses the existing rule',async()=>{
 const h=harness(),item=h.svc.save('1',input);item.sendAt=NOW-1;
 const wrong={user:{id:'249555555555@s.whatsapp.net'},sendMessage:async()=>{throw Error('wrong account')}};
 const correct={user:{id:'249123456789:1@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{}};const called=[];
 setDeps({getAllUsers:()=>Object.values(h.users),getUser:id=>h.users[id],saveUser:(id,p)=>Object.assign(h.users[id],p),getUserReplies:id=>h.replies[id],getUserNumbers:h.getUserNumbers,inMemoryDB:{sessions:new Map([['2',wrong],['1_+249123456789',correct]])},sendScheduledReply:async x=>called.push(x)});
 await processDueSchedules({sendMessage:async()=>{}},NOW);assert.equal(called.length,1);assert.equal(called[0].sock,correct);assert.equal(called[0].reply.replyType,'image');assert.equal(item.status,'sent');
});
test('missing saved reply fails visibly instead of sending an empty text',async()=>{
 const h=harness(),item=h.svc.save('1',input);item.sendAt=NOW-1;h.replies['1']=[];let sent=0;
 setDeps({getAllUsers:()=>Object.values(h.users),getUser:id=>h.users[id],saveUser:(id,p)=>Object.assign(h.users[id],p),getUserReplies:id=>h.replies[id],getUserNumbers:h.getUserNumbers,inMemoryDB:{sessions:new Map([['1',{user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{sent++}}]])},sendScheduledReply:async()=>{sent++}});
 await processDueSchedules({sendMessage:async()=>{}},NOW);assert.equal(sent,0);assert.equal(item.status,'failed');assert.match(item.error,/غير موجود/);
});
test('dispatcher reuses the engine, removes fake quotes, preserves real reaction key and fails on no send',async()=>{
 const sent=[];const sock={sendMessage:async (...args)=>{sent.push(args);return {key:{id:'sent'}}}};
 const findDispatcher=()=>async (s,uid,msg,opts)=>{assert.equal(uid,'1');assert.equal(opts.scheduled,true);assert.equal(msg.key.id,'REALID');await s.sendMessage(msg.key.remoteJid,{react:{key:msg.key,text:'👍'}},{quoted:msg})};
 await dispatchScheduledReply({sock,userId:'1',recipient:'1@g.us',reply:{replyType:'reaction'},item:{targetMessageId:'REALID',targetParticipant:'123456@s.whatsapp.net'},findDispatcher});
 assert.equal(sent[0][1].react.key.id,'REALID');assert.equal(sent[0][2].quoted,undefined);
 await assert.rejects(dispatchScheduledReply({sock,userId:'1',recipient:'1@g.us',reply:{replyType:'text'},item:{},findDispatcher:()=>async()=>{}}),/لم يرسل/);
});
test('web app registers guarded schedule routes and valid Arabic page script',()=>{
 const routes={get:new Map(),post:new Map()};registerWebApp({get:(p,...h)=>routes.get.set(p,h),post:(p,...h)=>routes.post.set(p,h)});
 for(const p of ['/api/schedule/save','/api/schedule/delete','/api/schedule/pause'])assert.ok(routes.post.has(p));
 assert.ok(routes.get.has('/api/schedule/overview'));let html='';routes.get.get('/webapp')[0]({}, {setHeader(){},end(v){html=v}});
 assert.match(html,/data-tab="schedule"/);assert.match(html,/schedule-web\.js/);assert.doesNotThrow(()=>new Script(readFileSync(new URL('../../public/schedule-web.js',import.meta.url),'utf8')));
});


test('running jobs are locked and interrupted jobs fail for manual review, not silently resent',async()=>{
 const h=harness(),item=h.svc.save('1',input);item.sendAt=NOW-1;const states=[];
 const sock={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{}};
 setDeps({getAllUsers:()=>Object.values(h.users),getUser:id=>h.users[id],saveUser:(id,p)=>{states.push(p.scheduledMessages[0].status);Object.assign(h.users[id],p)},getUserReplies:id=>h.replies[id],getUserNumbers:h.getUserNumbers,inMemoryDB:{sessions:new Map([['1',sock]])},sendScheduledReply:async()=>{
  assert.equal(h.users['1'].scheduledMessages[0].status,'sending');assert.throws(()=>h.svc.remove('1',item.id),/قيد الإرسال/);
 }});
 await processDueSchedules({sendMessage:async()=>{}},NOW);assert.deepEqual(states,['sending','sent']);
 item.status='sending';recoverInterruptedSchedules();assert.equal(item.status,'failed');assert.match(item.error,/قد تكون الرسالة أُرسلت/);
});

test('schedule routes derive account from token rather than caller-supplied user id',async()=>{
 const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
 const h=harness(),routes={get:new Map(),post:new Map()};registerWebApp({get:(p,...a)=>routes.get.set(p,a),post:(p,...a)=>routes.post.set(p,a)},{scheduleService:h.svc});
 const token=tokenForUser('1'),handler=routes.post.get('/api/schedule/save').at(-1);
 const response={statusCode:200,status(x){this.statusCode=x;return this},json(body){this.body=body;return this}};
 await handler({headers:{'x-webapp-token':token},query:{},body:{...input,uid:'2',userId:'2'}},response);
 assert.equal(response.statusCode,200);assert.equal(h.users['1'].scheduledMessages.length,1);assert.equal(h.users['2'].scheduledMessages.length,0);
});

test('scheduled dispatcher does not limit saved reply type locally',async()=>{
 const types=['text','image','video','audio','document','sticker','button_quick','button_list','button_url','carousel','code','html','poll','contact','location','event','product','album','group_invite','ptv','share_phone','request_phone','gif','voice_note','view_once','audio_once','video_msg','poll_result','ai','rotating','morphing','xo','xo_ultra','xo_multi','ludo'];
 for(const type of types){const sock={sendMessage:async()=>({key:{id:'x'}})};let seen;
  await dispatchScheduledReply({sock,userId:'1',recipient:'123456@s.whatsapp.net',reply:{id:'x',replyType:type},item:{},findDispatcher:()=>async(s,u,m,d)=>{seen=d.reply.replyType;await s.sendMessage(m.key.remoteJid,{text:'simulated'})}});
  assert.equal(seen,type);
 }
});

test('schedule UI submits selected reply and sender using the web app API convention',async()=>{
 const vm=await import('node:vm');const source=readFileSync(new URL('../../public/schedule-web.js',import.meta.url),'utf8');const calls=[];
 const values={'sch-source':'249123456789','sch-jid':'249987654321','sch-time':'2026-12-02T10:00','sch-repeat':'daily','sch-kind':'reply','sch-message':'','sch-reply':'r','sch-target-msg':'','sch-target-person':'','sch-group':''};
 const elements={};for(const [id,value] of Object.entries(values))elements[id]={value,style:{},checked:false};
 for(const id of ['sch-save','sch-text-wrap','sch-reply-wrap','sch-reaction-wrap','sch-target-from-me'])elements[id]={style:{},checked:false,addEventListener(){}};
 const host={innerHTML:'',querySelectorAll:()=>[]};
 const context={window:{scrollTo(){},addEventListener(){}},document:{getElementById:id=>elements[id]||null},TAB:'schedule',esc:x=>String(x),toast(){},confirm:()=>true,Intl,Date,console,api:async(path,body)=>{calls.push({path,body});return path.endsWith('overview')?{schedules:[],replies:[{id:'r',name:'Test',type:'image'}],numbers:[{number:'249123456789'}]}:{ok:true}}};
 vm.createContext(context);new vm.Script(source).runInContext(context);await context.window.ScheduleUI.render(host);assert.match(host.innerHTML,/جدولة الرسائل والردود/);
 await elements['sch-save'].onclick({currentTarget:elements['sch-save']});const sent=calls.find(x=>x.path==='/api/schedule/save');assert.equal(sent.body.replyId,'r');assert.equal(sent.body.sourceNumber,'249123456789');assert.equal(sent.body.kind,'reply');assert.equal(sent.body.method,undefined);
});

test('recurring web job returns to pending with the next Khartoum occurrence',async()=>{
 const h=harness(),item=h.svc.save('1',{...input,recurringType:'daily'});const due=item.sendAt;
 const sock={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{}};
 setDeps({getAllUsers:()=>Object.values(h.users),getUser:id=>h.users[id],saveUser:(id,p)=>Object.assign(h.users[id],p),getUserReplies:id=>h.replies[id],getUserNumbers:h.getUserNumbers,inMemoryDB:{sessions:new Map([['1',sock]])},sendScheduledReply:async()=>{}});
 await processDueSchedules({sendMessage:async()=>{}},due);assert.equal(item.status,'pending');assert.equal(item.sendAt,due+86400000);assert.equal(item.sentCount,1);
});

test('paused drafts and limited recurrence keep correct execution counts',async()=>{
 const h=harness(),draft=h.svc.save('1',{...input,activate:false,label:'تذكير',recurringType:'daily',recurrenceLimit:2});
 assert.equal(draft.status,'paused');assert.equal(draft.label,'تذكير');assert.equal(draft.recurrenceLimit,2);
 const sock={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{}};let sends=0;
 setDeps({getAllUsers:()=>Object.values(h.users),getUser:id=>h.users[id],saveUser:(id,p)=>Object.assign(h.users[id],p),getUserReplies:id=>h.replies[id],getUserNumbers:h.getUserNumbers,inMemoryDB:{sessions:new Map([['1',sock]])},sendScheduledReply:async()=>{sends++}});
 await processDueSchedules({sendMessage:async()=>{}},draft.sendAt);assert.equal(sends,0);
 const active=h.svc.save('1',{...input,id:draft.id,activate:true,label:'تذكير',recurringType:'daily',recurrenceLimit:2});
 await processDueSchedules({sendMessage:async()=>{}},active.sendAt);assert.equal(sends,1);assert.equal(active.status,'pending');assert.equal(active.sentCount,1);
 assert.throws(()=>h.svc.save('1',{...input,id:active.id,recurringType:'daily',recurrenceLimit:1}),/عدد مرات الإرسال/);
 const edited=h.svc.save('1',{...input,id:active.id,recurringType:'daily',recurrenceLimit:2});assert.equal(edited.sentCount,1);
 await processDueSchedules({sendMessage:async()=>{}},edited.sendAt);assert.equal(sends,2);assert.equal(edited.status,'sent');
});

test('Arabic digits are normalized and legacy multi-recipient jobs cannot be silently truncated',()=>{
 const h=harness(),created=h.svc.save('1',{...input,sourceNumber:'٢٤٩١٢٣٤٥٦٧٨٩',jid:'٢٤٩٩٨٧٦٥٤٣٢١',kind:'text',message:'مرحباً'});
 assert.equal(created.sourceNumber,'249123456789');assert.equal(created.jid,'249987654321@s.whatsapp.net');
 const job={id:'old',jid:'249111111111@s.whatsapp.net',recipients:['249111111111@s.whatsapp.net','249222222222@s.whatsapp.net'],status:'paused',message:'old'};h.users['1'].scheduledMessages.push(job);
 h.svc.bindLegacy('1','old','num_one');assert.throws(()=>h.svc.save('1',{...input,id:'old'}),/عدة مستلمين/);assert.equal(h.users['1'].scheduledMessages.find(x=>x.id==='old').recipients.length,2);
});

test('recurrence limit and label validation reject invalid inputs without persisting',()=>{
 const h=harness();assert.throws(()=>h.svc.save('1',{...input,recurringType:'daily',recurrenceLimit:101}),/0 إلى 100/);
 assert.throws(()=>h.svc.save('1',{...input,recurrenceLimit:-1}),/0 إلى 100/);assert.throws(()=>h.svc.save('1',{...input,label:'x'.repeat(101)}),/100/);
 assert.equal(h.users['1'].scheduledMessages.length,0);
});

test('editing preserves legacy template flags and never implicitly reactivates paused jobs',()=>{
 const h=harness();h.users['1'].scheduledMessages.push({id:'legacy',status:'paused',jid:'249987654321@s.whatsapp.net',message:'hi {recipient}',templateVariables:true,customMetadata:'keep',createdAt:123});
 h.svc.bindLegacy('1','legacy','num_one');const edited=h.svc.save('1',{...input,id:'legacy',kind:'text',message:'hi {recipient}'});
 assert.equal(edited.status,'paused');assert.equal(edited.templateVariables,true);assert.equal(edited.customMetadata,'keep');assert.equal(edited.createdAt,123);
 assert.equal(h.svc.save('1',{...input,id:'legacy',activate:true}).status,'pending');
});

test('UI reports successful save when list reload fails and blocks duplicate save',async()=>{
 const vm=await import('node:vm');const source=readFileSync(new URL('../../public/schedule-web.js',import.meta.url),'utf8');let overview=0,posts=0;
 const values={'sch-source':'249123456789','sch-jid':'249987654321','sch-time':'2026-12-02T10:00','sch-repeat':'','sch-kind':'text','sch-message':'hello','sch-reply':'','sch-target-msg':'','sch-target-person':'','sch-group':''};
 const elements={};for(const [id,value] of Object.entries(values))elements[id]={value,style:{},checked:false};
 for(const id of ['sch-save','sch-text-wrap','sch-reply-wrap','sch-reaction-wrap','sch-target-from-me','sch-result','sch-activate'])elements[id]={style:{},checked:false,addEventListener(){}};
 const host={innerHTML:'',querySelectorAll:()=>[]};const context={window:{scrollTo(){},addEventListener(){}},document:{getElementById:id=>elements[id]||null},TAB:'schedule',esc:String,toast(){},confirm:()=>true,Intl,Date,console,api:async(path)=>{if(path.endsWith('overview')){if(++overview>1)throw Error('offline');return {schedules:[],replies:[],numbers:[]}}posts++;return {ok:true}}};
 vm.createContext(context);new vm.Script(source).runInContext(context);await context.window.ScheduleUI.render(host);await elements['sch-save'].onclick({currentTarget:elements['sch-save']});
 assert.equal(posts,1);assert.match(elements['sch-result'].textContent,/تم الحفظ بنجاح/);assert.equal(elements['sch-save'].disabled,true);
});

test('schedule UI refreshes at 50 seconds with health and retry reason without discarding drafts',async()=>{
 const vm=await import('node:vm');const source=readFileSync(new URL('../../public/schedule-web.js',import.meta.url),'utf8');let timer,interval,overview=0;
 const values={'sch-source':'249123456789','sch-jid':'249987654321','sch-time':'2026-12-02T10:00','sch-repeat':'','sch-kind':'text','sch-message':'hello','sch-reply':'','sch-target-msg':'','sch-target-person':'','sch-group':'','sch-search':'','sch-filter':'all'};
 const elements={};for(const [id,value] of Object.entries(values))elements[id]={id,value,style:{},checked:false,addEventListener(){}};
 for(const id of ['sch-save','sch-text-wrap','sch-reply-wrap','sch-reaction-wrap','sch-target-from-me','sch-result','sch-activate'])elements[id]={id,style:{},checked:false,addEventListener(){}};
 let inputHandler;const host={innerHTML:'',querySelectorAll:()=>[],addEventListener:(type,fn)=>{if(type==='input')inputHandler=fn}};
 const context={window:{scrollTo(){},addEventListener(){},setInterval(fn,ms){timer=fn;interval=ms}},document:{activeElement:null,getElementById:id=>elements[id]||null},TAB:'schedule',esc:String,toast(){},confirm:()=>false,Intl,Date,console,api:async()=>{overview++;return {health:{running:true,lastTickFinishedAt:Date.now()},schedules:overview>1?[{id:'p',status:'pending',sendAt:Date.now()+300000,scheduledFor:Date.now()-1,lastError:'رقم الإرسال غير متصل',lastAttemptAt:Date.now(),_retries:1}]:[],replies:[],numbers:[]}}};
 vm.createContext(context);new vm.Script(source).runInContext(context);await context.window.ScheduleUI.render(host);assert.equal(interval,50000);await timer();assert.match(host.innerHTML,/رقم الإرسال غير متصل/);assert.match(host.innerHTML,/آخر محاولة/);assert.match(host.innerHTML,/محرك الجدولة يعمل/);
 inputHandler({target:{id:'sch-message'}});await timer();assert.equal(overview,2);assert.equal(context.window.ScheduleUI.leave(),false);
});

test('chat dispatch supplies a neutral sender label without changing scheduled defaults',async()=>{
 let seen=[];const sock={sendMessage:async()=>({key:{id:'x'}})};
 const findDispatcher=()=>async (selected,uid,msg,diag)=>{seen.push(diag);await selected.sendMessage(msg.key.remoteJid,{text:'ok'})};
 await dispatchScheduledReply({sock,userId:'101',recipient:'123@s.whatsapp.net',reply:{replyType:'text',trigger:'x'},item:{},findDispatcher,senderName:'المستلم',manualChat:true});
 await dispatchScheduledReply({sock,userId:'101',recipient:'123@s.whatsapp.net',reply:{replyType:'text',trigger:'x'},item:{},findDispatcher});
 assert.equal(seen[0].senderName,'المستلم');assert.equal(seen[0].manualChat,true);assert.equal(seen[1].senderName,undefined);assert.equal(seen[1].manualChat,undefined);
});
