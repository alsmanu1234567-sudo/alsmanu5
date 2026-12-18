import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guard-contact-'));fs.mkdirSync(path.join(dir,'bot-data'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;
const g=await import('../../services/group-guard.mjs');
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const group='987654321@g.us', member='111222333444555@lid';
function sock(options={}){
 const calls=[];const s={ev:new EventEmitter(),user:{id:'999@s.whatsapp.net'},
 groupMetadata:async()=>{if(options.unknown)throw Error('offline');return {participants:[{id:member,admin:options.admin?'admin':null}]};},
 groupParticipantsUpdate:async(...a)=>{calls.push({kick:a});return [{status:options.kickFail?'403':'200'}]},
 sendMessage:async(jid,payload)=>{calls.push(payload);return {key:{remoteJid:jid,id:'own-'+calls.length,fromMe:true},message:{conversation:payload.text||'out'}}}};
 return {s,calls};
}
const message=(id,content)=>({key:{id,remoteJid:group,participant:member,fromMe:false},message:content});
test('بطاقة مفردة أو مجموعة بطاقات تُحذف ويُطرد المرسل، والنص الرقمي لا',async()=>{
 for(const content of [{contactMessage:{vcard:'BEGIN:VCARD'}},{ephemeralMessage:{message:{contactsArrayMessage:{contacts:[{}]}}}}]){
  const {s,calls}=sock(), cfg={...g.getGroupConfig('ct',group),enabled:true,contactGuard:true,linkGuard:false};
  const result=await g.handleModeration({userId:'ct',sock:s,message:message('id'+Math.random(),content),cfg});
  assert.equal(result.deleteRequested,true);assert.equal(result.kicked,true);assert.equal(calls.filter(c=>c.delete).length,1);assert.equal(calls.filter(c=>c.kick).length,1);
 }
 const {s,calls}=sock();const cfg={...g.getGroupConfig('ct',group),enabled:true,contactGuard:true,linkGuard:false};
 assert.equal((await g.handleModeration({userId:'ct',sock:s,message:message('text',{conversation:'9949'}),cfg})).handled,false);assert.equal(calls.length,0);
});
test('لا يتخذ إجراء ضد المشرف أو عندما يتعذر التحقق منه',async()=>{
 for(const opts of [{admin:true},{unknown:true}]){
  const {s,calls}=sock(opts),cfg={...g.getGroupConfig('ct',group),enabled:true,contactGuard:true,linkGuard:false};
  await g.handleModeration({userId:'ct',sock:s,message:message('m'+Math.random(),{contactMessage:{vcard:'BEGIN:VCARD'}}),cfg});
  assert.equal(calls.filter(c=>c.kick||c.delete).length,0);
 }
});
test('رفض الطرد لا يحسب نجاحاً',async()=>{
 const {s,calls}=sock({kickFail:true}),cfg={...g.getGroupConfig('ct',group),enabled:true,contactGuard:true,linkGuard:false};
 const result=await g.handleModeration({userId:'ct',sock:s,message:message('failed',{contactMessage:{vcard:'x'}}),cfg});
 assert.equal(result.kicked,false);assert.equal(result.deleteRequested,true);assert.ok(calls.some(c=>c.text?.includes('تعذر الطرد')));
});
test('حفظ سجل مفاتيح الرسائل المفعلة فقط واستعادته في عملية جديدة',async()=>{
 const uid='history-test', {s}=sock();g.updateGroupConfig(uid,group,{enabled:true,linkGuard:false});g.attachGroupGuard({userId:uid,sock:s});
 s.ev.emit('messages.upsert',{type:'notify',messages:[message('persisted',{conversation:'private-content-never-write'})]});
 assert.equal(g.flushGuardHistory(uid,group),true);g.detachGroupGuard({userId:uid,sock:s});
 const folder=path.join(dir,'bot-data','group-guard','message-keys',uid);const file=path.join(folder,fs.readdirSync(folder)[0]);
 assert.doesNotMatch(fs.readFileSync(file,'utf8'),/private-content-never-write/);
 const mod=new URL('../../services/group-guard.mjs',import.meta.url).href;
 const script=`import {EventEmitter} from 'node:events';const g=await import(${JSON.stringify(mod)});const sock={ev:new EventEmitter(),user:{id:'999@s.whatsapp.net'},sendMessage:async()=>({}),groupMetadata:async()=>({participants:[]})};g.attachGroupGuard({userId:'history-test',sock});sock.ev.emit('messages.upsert',{type:'notify',messages:[{key:{id:'new',remoteJid:'987654321@g.us',fromMe:true},message:{conversation:'new'}}]});console.log(JSON.stringify(g.recentMessagesFor('987654321@g.us').map(x=>x.id)));g.detachGroupGuard({userId:'history-test',sock});`;
 const stdout=execFileSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,BOT_EXTERNAL_DEPS_DIR:dir},encoding:'utf8'});
 assert.match(stdout,/persisted/);
});
test('الأزرار والأوامر قابلة للتفعيل وتظهر في لوحة الحماية',async()=>{
 const uid='settings';const saved=g.updateGroupConfig(uid,group,{contactGuard:true});assert.equal(saved.contactGuard,true);assert.equal(g.exportGuardSettings(uid)[group].contactGuard,true);
 assert.equal(g.parseCommand('.منع الارقام').key,'contacts-off');assert.equal(g.parseCommand('.تفعيل الارقام').key,'contacts-on');
 const ui=fs.readFileSync(new URL('../../public/groups-guard-web.js',import.meta.url),'utf8');assert.match(ui,/contactGuard/);
 const web=fs.readFileSync(new URL('../../dist/webapp.mjs',import.meta.url),'utf8');assert.match(web,/"contactGuard"/);
});
test('المستمع المباشر يعالج روابط متزامنة من قروب محمي دون طابور الردود',async()=>{
 const uid='burst',id='333123@g.us', {s,calls}=sock();
 s.groupMetadata=async()=>({participants:[{id:member}]});
 g.updateGroupConfig(uid,id,{enabled:true,linkGuard:true,kickOnLimit:false,maxWarnings:20,cardImages:false});
 g.attachGroupGuard({userId:uid,sock:s});
 const messages=Array.from({length:12},(_,n)=>({key:{id:'burst-'+n,remoteJid:id,participant:member},message:{conversation:'https://example.com/'+n}}));
 s.ev.emit('messages.upsert',{type:'notify',messages});
 for(let n=0;n<50&&calls.filter(c=>c.delete).length<12;n++)await new Promise(r=>setTimeout(r,20));
 assert.equal(calls.filter(c=>c.delete).length,12);g.detachGroupGuard({userId:uid,sock:s});
});
