import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReplyPolicy,matchesReplySchedule,matchesReplyLanguage} from '../../services/auto-reply-policy.mjs';
import {splitReplyText,sendLongReplyText} from '../../services/auto-reply-long-text.mjs';
import {validateWebReply} from '../../dist/auto-reply-web.mjs';
import {makeInteractiveMessage,resolveInteractiveAction,templateEntriesForRule} from '../../services/auto-reply-interactive.mjs';
import {buildClassicButtons} from '../../services/classic-buttons-experiment.mjs';

test('night schedule follows start day in chosen zone including endpoints',()=>{
 const r=normalizeReplyPolicy({scheduleDays:[1],scheduleFrom:'23:00',scheduleTo:'02:00',scheduleTimeZone:'Africa/Khartoum'});
 assert.equal(matchesReplySchedule(r,new Date('2026-12-14T21:00:00Z')),true);
 assert.equal(matchesReplySchedule(r,new Date('2026-12-15T00:00:00Z')),true);
 assert.equal(matchesReplySchedule(r,new Date('2026-12-15T00:01:00Z')),false);
 assert.equal(matchesReplySchedule(r,new Date('2026-12-15T21:00:00Z')),false);
 assert.equal(matchesReplySchedule({...r,scheduleDays:[]},new Date('2026-12-15T21:00:00Z')),true);
 assert.throws(()=>normalizeReplyPolicy({scheduleTimeZone:'No/such_zone'}));
 assert.throws(()=>normalizeReplyPolicy({scheduleFrom:'23:00'}));
 assert.throws(()=>normalizeReplyPolicy({perUserWindowHours:0}));
 assert.throws(()=>normalizeReplyPolicy({deleteAfterSec:86401}));
});
test('languages allow only the chosen script, ignore symbols, reject mixed',()=>{
 assert.equal(matchesReplyLanguage('arabic','أهلاً 123 !'),true);
 assert.equal(matchesReplyLanguage('english','Hello 123 !'),true);
 for(const f of ['arabic','english']){assert.equal(matchesReplyLanguage(f,'hello مرحبا'),false);assert.equal(matchesReplyLanguage(f,'123!'),false)}
 assert.equal(matchesReplyLanguage('', 'hello مرحبا'),true);
});
test('policy fields and very long quick values survive web validation and resolution for root and step',()=>{
 const value=' نص 🙂 طويل\n'.repeat(12000)+' END ';
 const cfg={text:'اختيار',buttonStyle:'template',entries:[{label:'أ',type:'quick',value,next:'s1'}],steps:{s1:{text:'خطوة',entries:[{label:'ب',type:'quick',value}]}}};
 const r={id:'r1',...validateWebReply('u',{id:'r1',trigger:'test',replyType:'button_quick',replyContent:JSON.stringify(cfg),target:'all',scope:'both',dailyLimit:3,perUserLimit:2,perUserWindowHours:5,deleteAfterSec:120,scheduleDays:[1,3],scheduleTimeZone:'UTC',langFilter:'english'})};
 assert.equal(JSON.parse(r.replyContent).entries[0].value,value);assert.equal(resolveInteractiveAction(r,0).answer,value);assert.equal(resolveInteractiveAction(r,0,'s1').answer,value);
 assert.equal(r.perUserWindowHours,5);assert.equal(r.deleteAfterSec,120);assert.deepEqual(r.scheduleDays,[1,3]);
 assert.equal(templateEntriesForRule(r,cfg.entries)[0].value,'arbtn:r1:0');
 assert.equal(buildClassicButtons(r).buttonsMessage.buttons[0].buttonId,'arbtn:r1:0');
 assert.ok(JSON.stringify(makeInteractiveMessage(r)).includes('arbtn:r1:0'));
 assert.ok(JSON.stringify(makeInteractiveMessage(r,{stepKey:'s1'})).includes('arstep:r1:s1:0'));
 assert.throws(()=>validateWebReply('u',{...r,replyContent:JSON.stringify({...cfg,entries:[{label:'x'.repeat(25),value}]})}));
});
test('long text is preserved, sequential, deletion callback and send errors propagate',async()=>{
 const text='اختبار🙂👨‍👩‍👧‍👦\n'.repeat(12000)+'الختام'; const chunks=splitReplyText(text);
 assert.equal(chunks.join(''),text);assert(chunks.every(c=>c.length<=3500));
 assert(chunks.every(c=>!/[\uD800-\uDBFF]$/.test(c)));
 const sent=[], deleted=[];await sendLongReplyText({async sendMessage(jid,payload){sent.push(payload.text);return {id:sent.length}}},'jid',text,{onSent:m=>deleted.push(m.id)});
 assert.deepEqual(sent,chunks);assert.equal(deleted.length,chunks.length);
 let attempts=0;await assert.rejects(sendLongReplyText({async sendMessage(){if(++attempts===2)throw Error('failed');return {id:1}}},'jid',text),/failed/);assert.equal(attempts,2);
});

test('scheduled deletion sends the returned key once, and zero disables it',async()=>{
 const {readFile}=await import('node:fs/promises');const vm=await import('node:vm');
 const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const start=source.indexOf('const _replyDeleteTimers = new Set();'),end=source.indexOf('\nfunction persistReplies()',start);
 assert(start>0&&end>start);let callback,delay;const ctx={Set,setTimeout:(fn,ms)=>{callback=fn;delay=ms;return {unref(){}}}};vm.runInNewContext(source.slice(start,end)+'\nthis.scheduleReplyDelete=scheduleReplyDelete;this.scheduleRelayedReplyDelete=scheduleRelayedReplyDelete;',ctx);
 const sends=[],sock={async sendMessage(jid,content){sends.push({jid,content})}};
 assert.equal(ctx.scheduleReplyDelete(sock,'chat',{key:{id:'abc'}},0),null);
 ctx.scheduleRelayedReplyDelete(sock,'chat',{messageId:'abc'},3);assert.equal(delay,3000);await callback();assert.equal(sends.length,1);assert.equal(sends[0].content.delete.id,'abc');assert.equal(sends[0].content.delete.remoteJid,'chat');assert.equal(sends[0].content.delete.fromMe,true);
});

test('legacy template URL entries without a type retain their URL',()=>{
 const input={text:'Link',buttonStyle:'template',entries:[{label:'Site',value:'https://example.org/'}]};
 assert.equal(templateEntriesForRule({id:'r',replyType:'button_url'},input.entries)[0].value,'https://example.org/');
 assert.doesNotThrow(()=>validateWebReply('u',{trigger:'go',replyType:'button_url',replyContent:JSON.stringify(input),target:'all',scope:'both'}));
});

test('dispatcher limits count per day and person and expire the person window',async()=>{
 const {readFile}=await import('node:fs/promises');const vm=await import('node:vm');const src=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const a=src.indexOf('        const replyDailyKey = `reply_daily_'),b=src.indexOf('\n        }\n        replyTrace(\'send-start\'',a);assert(a>0&&b>a);
 const body=src.slice(a,b);const code=`(async function(reply,senderJid){for(let once=0;once<1;once++){${body}\n return true;}return false;})`;
 let now=10000000;class FakeDate extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
 const store={};const ctx={Date:FakeDate,Number,Math,inMemoryDB:store,replyTrace(){},_generalSettings(){},typingSettings(){return {enabled:false}},getUser(){return{}},replyCutoff(){return 0},userId:'u'};
 const run=vm.runInNewContext(code,ctx);const r={id:'r',perUserLimit:2,perUserWindowHours:2,dailyLimit:3};
 assert.equal(await run(r,'a'),true);assert.equal(await run(r,'a'),true);assert.equal(await run(r,'a'),false);assert.equal(await run(r,'b'),true);assert.equal(await run(r,'b'),false);
 now+=86400000;assert.equal(await run(r,'a'),true);assert.equal(await run(r,'a'),true);assert.equal(await run(r,'a'),false);
});
