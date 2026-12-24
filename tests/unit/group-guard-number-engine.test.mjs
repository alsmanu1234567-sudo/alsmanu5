import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {guardScopeUrl,guardModuleScope} from '../../services/group-guard-scope.mjs';import {createGuardSocketFence} from '../../services/group-guard-socket-fence.mjs';import {createGroupGuardRouteFilters} from '../../services/group-guard-route-filters.mjs';
const root=mkdtempSync(path.join(tmpdir(),'guard-number-engine-'));mkdirSync(path.join(root,'bot-data'),{recursive:true});
process.env.BOT_EXTERNAL_DEPS_DIR=root;
const guardUrl=new URL('../../services/group-guard.mjs',import.meta.url),deputyUrl=new URL('../../dist/lib/deputy-admins.mjs',import.meta.url);
const a=await import(guardScopeUrl(guardUrl,'101','num_A'));
const b=await import(guardScopeUrl(guardUrl,'101','num_B'));
const c=await import(guardScopeUrl(guardUrl,'202','num_A'));
const legacy=await import(guardUrl.href);
const deputyA=await import(guardScopeUrl(deputyUrl,'101','num_A'));
const deputyB=await import(guardScopeUrl(deputyUrl,'101','num_B'));
const group='120363000000000999@g.us',member='249100000001@s.whatsapp.net';
const delay=(ms)=>new Promise(r=>setTimeout(r,ms));
test.after(async()=>{await delay(500);rmSync(root,{recursive:true,force:true});});
test('guard scopes are canonical and reject mismatched users',()=>{
 assert.throws(()=>guardScopeUrl(guardUrl,'../101','num_A'));assert.throws(()=>guardScopeUrl(guardUrl,'101','../x'));
 assert.throws(()=>guardModuleScope(guardUrl.href+'?number=num_A&owner=101'));
 assert.throws(()=>a.getGroupConfig('202',group),/owner mismatch/);assert.throws(()=>a.attachGroupGuard({userId:'202',sock:{}}),/owner mismatch/);
 assert.throws(()=>deputyA.listDeputies('202',group),/owner mismatch/);
});
test('settings, flood windows, warnings, deputy permissions and message memory remain independent',async()=>{
 legacy.updateGroupConfig('101',group,{enabled:true,words:['legacy']});
 assert.equal(a.getGroupConfig('101',group).enabled,false);assert.equal(b.getGroupConfig('101',group).enabled,false);
 a.updateGroupConfig('101',group,{enabled:true,linkGuard:true,cardImages:false,kickOnLimit:false,words:['A']});
 b.updateGroupConfig('101',group,{enabled:false,words:['B']});
 assert.deepEqual(a.getGroupConfig('101',group).words,['A']);assert.deepEqual(b.getGroupConfig('101',group).words,['B']);
 assert.equal(c.getGroupConfig('202',group).enabled,false);assert.deepEqual(legacy.getGroupConfig('101',group).words,['legacy']);
 assert.equal(a.trackFlood(group,member,12),1);assert.equal(a.trackFlood(group,member,12),2);assert.equal(b.trackFlood(group,member,12),1);
 deputyA.addDeputy('101',group,member,{name:'A'});assert.equal(deputyA.listDeputies('101',group).length,1);assert.equal(deputyB.listDeputies('101',group).length,0);
 const makeSock=()=>({ev:new EventEmitter(),user:{id:'249100000000@s.whatsapp.net'},sent:[],groupMetadata:async()=>({participants:[{id:member}]}),async sendMessage(jid,payload){this.sent.push({jid,payload});return {key:{id:'out'+this.sent.length,remoteJid:jid}};}});
 const sa=makeSock(),sb=makeSock();a.attachGroupGuard({userId:'101',sock:sa});b.attachGroupGuard({userId:'101',sock:sb});
 const m={key:{id:'same-id',remoteJid:group,participant:member},message:{conversation:'https://example.com/a'},messageTimestamp:Math.floor(Date.now()/1000)};
 sa.ev.emit('messages.upsert',{type:'notify',messages:[m]});sb.ev.emit('messages.upsert',{type:'notify',messages:[m]});await delay(160);
 assert.ok(sa.sent.some(x=>x.payload.delete?.id==='same-id'));assert.equal(sb.sent.length,0);
 assert.equal(a.warningCount('101',group,member),1);assert.equal(b.warningCount('101',group,member),0);
 assert.equal(a.recentMessagesFor(group).some(x=>x.id==='same-id'),true);assert.equal(b.recentMessagesFor(group).some(x=>x.id==='same-id'),true);
 a.markMessagesDeleted(group,['only-a']);assert.equal(b.recentMessagesFor(group).some(x=>x.id==='only-a'),false);
 a.detachGroupGuard({userId:'101',sock:sa});b.detachGroupGuard({userId:'101',sock:sb});
});
test('fenced guard attach/detach restores local wrapper and drops stale actions',async()=>{
 let valid=true,release;const sent=[];const raw={ev:new EventEmitter(),user:{id:'249100000000@s.whatsapp.net'},
  groupMetadata:()=>new Promise(r=>{release=r;}),async sendMessage(jid,payload){sent.push(payload);return {key:{id:'out',remoteJid:jid}};}};
 const originalRaw=raw.sendMessage,fence=createGuardSocketFence({socket:raw,isValid:()=>valid}),sock=fence.socket,originalView=sock.sendMessage;
 a.attachGroupGuard({userId:'101',sock});assert.notEqual(sock.sendMessage,originalView);assert.equal(raw.sendMessage,originalRaw);
 a.detachGroupGuard({userId:'101',sock});assert.equal(sock.sendMessage,originalView);a.attachGroupGuard({userId:'101',sock});
 const message={key:{id:'stale',remoteJid:group,participant:member},message:{conversation:'https://example.com'}};
 const priorWarnings=a.warningCount('101',group,member);
 const action=a.handleModeration({userId:'101',sock,message,cfg:a.getGroupConfig('101',group)}).catch(()=>null);
 valid=false;release({participants:[{id:member}]});await action;assert.equal(sent.length,0);assert.equal(a.warningCount('101',group,member),priorWarnings);
 a.detachGroupGuard({userId:'101',sock});fence.dispose();assert.equal(raw.ev.listenerCount('messages.upsert'),0);
});
test('no warning is persisted if the selected socket changes while deletion is in flight',async()=>{
 const group2='120363000000000113@g.us';let valid=true,release,started;const reached=new Promise(r=>{started=r;});const calls=[];
 const raw={ev:new EventEmitter(),user:{id:'249100000000@s.whatsapp.net'},groupMetadata:async()=>({participants:[{id:member}]}),
  sendMessage:async(jid,payload)=>{calls.push(payload);if(payload.delete){started();return new Promise(r=>{release=()=>r({key:{id:'delete'}});});}return {key:{id:'other'}};}};
 const fence=createGuardSocketFence({socket:raw,isValid:()=>valid});
 const cfg=a.updateGroupConfig('101',group2,{enabled:true,linkGuard:true,cardImages:false,kickOnLimit:false});
 const msg={key:{id:'race-delete',remoteJid:group2,participant:member},message:{conversation:'https://example.com'}};
 const result=a.handleModeration({userId:'101',sock:fence.socket,message:msg,cfg}).catch(()=>null);
 await reached;valid=false;release();await result;
 assert.equal(a.warningCount('101',group2,member),0);assert.equal(calls.filter(x=>!x.delete).length,0);fence.dispose();
});
test('a pending kick does not run or write a failure after its socket becomes stale',async()=>{
 const group2='120363000000000114@g.us';let valid=true;const updates=[],sent=[];
 const raw={ev:new EventEmitter(),user:{id:'249100000000@s.whatsapp.net'},groupMetadata:async()=>({participants:[{id:member}]}),
  async sendMessage(jid,payload){sent.push(payload);return {key:{id:'ok'}};},async groupParticipantsUpdate(...args){updates.push(args);return [{status:'200'}];}};
 const fence=createGuardSocketFence({socket:raw,isValid:()=>valid});
 const cfg=a.updateGroupConfig('101',group2,{enabled:true,linkGuard:false,cardImages:false,kickOnLimit:true,maxWarnings:1,kickDelaySec:1});
 await a.issueWarning({userId:'101',sock:fence.socket,groupJid:group2,memberJid:member,cfg,reason:'manual',delayKick:true});
 const before=a.listAudit('101',group2).length;valid=false;await delay(1150);
 assert.equal(updates.length,0);assert.equal(a.listAudit('101',group2).length,before);fence.dispose();
});
test('a delayed kick is cancelled when group routing changes even if socket remains live',async()=>{
 const group2='120363000000000115@g.us';let mode='fresh';const updates=[];
 const raw={ev:new EventEmitter(),user:{id:'249100000000@s.whatsapp.net'},groupMetadata:async()=>({participants:[{id:member}]}),
  async sendMessage(){return {key:{id:'ok'}};},async groupParticipantsUpdate(...args){updates.push(args);return [{status:'200'}];}};
 const filters=createGroupGuardRouteFilters({getMode:()=>mode,mode:'fresh'}),fence=createGuardSocketFence({socket:raw,isValid:()=>true,...filters});
 const cfg=a.updateGroupConfig('101',group2,{enabled:true,linkGuard:false,cardImages:false,kickOnLimit:true,maxWarnings:1,kickDelaySec:1});
 await a.issueWarning({userId:'101',sock:fence.socket,groupJid:group2,memberJid:member,cfg,reason:'manual',delayKick:true});
 const before=a.listAudit('101',group2).length;mode='legacy';await delay(1150);
 assert.equal(updates.length,0);assert.equal(a.listAudit('101',group2).length,before);fence.dispose();
});
test('persisted message key histories stay scoped to the originating number',async()=>{
 const dummy={};
 for(const [engine,uid,id] of [[a,'101','history-A'],[b,'101','history-B']]) {
  engine.updateGroupConfig(uid,group,{enabled:true});
  await engine.handleModeration({userId:uid,sock:dummy,cfg:{enabled:true},message:{key:{id,remoteJid:group,fromMe:true},message:{conversation:'recorded'}}});
  assert.equal(engine.flushGuardHistory(uid,group),true);
 }
 assert.equal(a.recentMessagesFor(group).some(row=>row.id==='history-B'),false);
 assert.equal(b.recentMessagesFor(group).some(row=>row.id==='history-A'),false);
});
test('guard scope data and deputy settings survive a fresh Node process without reading legacy data',async()=>{
 await delay(400);
 const script=`import {guardScopeUrl} from ${JSON.stringify(new URL('../../services/group-guard-scope.mjs',import.meta.url).href)};\n`+
 `import {EventEmitter} from 'node:events';const base=${JSON.stringify(guardUrl.href)};const a=await import(guardScopeUrl(base,'101','num_A'));const b=await import(guardScopeUrl(base,'101','num_B'));const legacy=await import(base);const deputy=await import(guardScopeUrl(${JSON.stringify(deputyUrl.href)},'101','num_A'));`+
 `for(const engine of [a,b]){const sock={ev:new EventEmitter(),async sendMessage(){return {}}};engine.attachGroupGuard({userId:'101',sock});sock.ev.emit('messages.upsert',{type:'notify',messages:[{key:{remoteJid:${JSON.stringify(group)},id:'boot',fromMe:true},message:{conversation:'boot'}}]});engine.detachGroupGuard({userId:'101',sock});}`+
 `console.log(JSON.stringify([a.getGroupConfig('101',${JSON.stringify(group)}).words,b.getGroupConfig('101',${JSON.stringify(group)}).words,legacy.getGroupConfig('101',${JSON.stringify(group)}).words,a.warningCount('101',${JSON.stringify(group)},${JSON.stringify(member)}),deputy.listDeputies('101',${JSON.stringify(group)}).length,a.recentMessagesFor(${JSON.stringify(group)}).some(x=>x.id==='history-A'),a.recentMessagesFor(${JSON.stringify(group)}).some(x=>x.id==='history-B'),b.recentMessagesFor(${JSON.stringify(group)}).some(x=>x.id==='history-B')]));`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,BOT_EXTERNAL_DEPS_DIR:root},encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);assert.deepEqual(JSON.parse(child.stdout.trim()),[['A'],['B'],['legacy'],1,1,true,false,true]);
});

test('corrupt scoped guard configuration is an error, not silently unprotected defaults',async()=>{
 const badPath=path.join(root,'bot-data','group-guard','scoped','101','num_BAD');
 const {mkdirSync,writeFileSync,readFileSync}=await import('node:fs');mkdirSync(badPath,{recursive:true});
 const file=path.join(badPath,'101.json');writeFileSync(file,'{bad');
 const bad=await import(guardScopeUrl(guardUrl,'101','num_BAD'));
 assert.throws(()=>bad.getGroupConfig('101',group),/تعذر قراءة حالة الحماية المعزولة/);
 assert.equal(readFileSync(file,'utf8'),'{bad');
});

test('well-formed but malformed or foreign scoped state is rejected',async()=>{
 const {mkdirSync,writeFileSync}=await import('node:fs');
 for(const [number,value] of [['num_BAD_SHAPE',{userId:'101',groups:[]}],['num_BAD_OWNER',{userId:'202',groups:{}}],['num_BAD_GROUP',{userId:'101',groups:{[group]:null}}]]) {
  const dest=path.join(root,'bot-data','group-guard','scoped','101',number);mkdirSync(dest,{recursive:true});writeFileSync(path.join(dest,'101.json'),JSON.stringify(value));
  const engine=await import(guardScopeUrl(guardUrl,'101',number));assert.throws(()=>engine.getGroupConfig('101',group),/تعذر قراءة حالة الحماية المعزولة/);
 }
});

test('daily reports select a socket allowed for that group rather than the last socket',async()=>{
 const engine=await import(guardScopeUrl(guardUrl,'101','num_REPORT')),group2='120363000000000116@g.us',sent=[];
 const make=label=>({ev:new EventEmitter(),async sendMessage(jid,payload){sent.push({label,jid,payload});return {key:{id:label,remoteJid:jid}};}});
 const b=make('allowed'),a=make('blocked'),oldFilter=createGroupGuardRouteFilters({mode:'legacy',getMode:()=> 'legacy'}),blockedFilter=createGroupGuardRouteFilters({mode:'legacy',getMode:()=> 'fresh'});
 const fenceB=createGuardSocketFence({socket:b,isValid:()=>true,...oldFilter}),fenceA=createGuardSocketFence({socket:a,isValid:()=>true,...blockedFilter});
 engine.attachGroupGuard({userId:'101',sock:fenceB.socket});engine.attachGroupGuard({userId:'101',sock:fenceA.socket});
 engine.updateGroupConfig('101',group2,{enabled:true,dailyReport:true,dailyReportHour:new Date().getHours()});
 await engine.runDailyReports();assert.deepEqual(sent.map(x=>x.label),['allowed']);assert.equal(sent[0].jid,group2);
 engine.detachGroupGuard({userId:'101',sock:fenceA.socket});engine.detachGroupGuard({userId:'101',sock:fenceB.socket});fenceA.dispose();fenceB.dispose();
});

test('overlapping reports do not send twice and stale completion cannot mark a new mode as reported',async()=>{
 const engine=await import(guardScopeUrl(guardUrl,'101','num_REPORT_RACE')),jid='120363000000000117@g.us';
 let mode='fresh',release,started;const entered=new Promise(resolve=>{started=resolve;});let sends=0;
 const raw={ev:new EventEmitter(),sendMessage:async()=>{sends++;started();return new Promise(resolve=>{release=resolve;});}};
 const filters=createGroupGuardRouteFilters({mode:'fresh',getMode:()=>mode}),fence=createGuardSocketFence({socket:raw,isValid:()=>true,...filters});
 engine.attachGroupGuard({userId:'101',sock:fence.socket});engine.updateGroupConfig('101',jid,{enabled:true,dailyReport:true,dailyReportHour:new Date().getHours()});
 const first=engine.runDailyReports();await entered;await engine.runDailyReports();assert.equal(sends,1);
 mode='legacy';release({key:{id:'report'}});await first;
 assert.equal(engine.getGuardStats('101',jid).reportDay,undefined);
 engine.detachGroupGuard({userId:'101',sock:fence.socket});fence.dispose();
});
