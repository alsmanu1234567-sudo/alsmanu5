import test from 'node:test';
import assert from 'node:assert/strict';
import {previewReplyMatch} from '../../services/reply-match-preview.mjs';
const rule=(id,extra={})=>({id,trigger:'hello',triggerType:'exact',isActive:true,target:'all',scope:'both',...extra});
const now=new Date('2026-07-06T12:00:00Z');
const run=(replies,options={})=>previewReplyMatch({replies,db:{},uid:'123',text:'hello',now,...options});
test('orders matching replies and does not mutate counters or rules',()=>{const db={},replies=[rule('off',{isActive:false}),rule('x'),rule('y')],before=JSON.stringify(replies);const r=run(replies,{db});assert.equal(r.result.id,'x');assert.equal(r.result.certain,true);assert.equal(JSON.stringify(replies),before);assert.deepEqual(db,{})});
test('identifies scope, exceptions, target, schedules and limits without sending',()=>{
 const db={[`reply_daily_daily_${now.toDateString()}`]:1};
 const replies=[rule('scope',{scope:'private'}),rule('excluded',{excludeGroups:['123@g.us']}),rule('blocked',{blockedChats:['123@g.us']}),rule('target',{target:'self'}),rule('lang',{langFilter:'arabic'}),rule('daily',{dailyLimit:1}),rule('ok')];
 const out=run(replies,{kind:'group',chat:'123@g.us',sender:'987@s.whatsapp.net',db});
 assert.equal(out.result.id,'ok');assert.deepEqual(out.rows.slice(0,6).map(x=>x.status),Array(6).fill('skipped'));assert.match(out.rows[5].reason,/اليومي/);
});
test('per-person and global counters are read only and scoped to request',()=>{
 const db={['reply_pu_a_987@s.whatsapp.net']:{count:1,resetAt:now.getTime()+1000}};
 const r=run([rule('a',{perUserLimit:1}),rule('b')],{chat:'987@s.whatsapp.net',db});assert.equal(r.result.id,'b');assert.match(r.rows[0].reason,/الشخص/);assert.equal(db['reply_pu_a_987@s.whatsapp.net'].count,1);
 const blocked=run([rule('a')],{db:{[`greply_123_${now.toDateString()}`]:3},globalLimit:3});assert.equal(blocked.result,null);assert.match(blocked.rows[0].reason,/العام/);
});
test('missing details and regex do not produce a false certain winner',()=>{
 let r=run([rule('a',{triggerType:'regex',trigger:'(a+)+$'}),rule('b')]);assert.equal(r.result.id,'b');assert.equal(r.result.certain,false);assert.equal(r.rows[0].status,'unknown');
 r=run([rule('a',{perUserLimit:1}),rule('b')]);assert.equal(r.result.certain,false);assert.match(r.rows[0].reason,/معرّف/);
 r=run([rule('a',{blockedChats:['123@s.whatsapp.net']})],{kind:'group',chat:'234@g.us'});assert.equal(r.result,null);assert.equal(r.uncertain,true);
});
test('paused and invalid requests are reported',()=>{assert.match(run([rule('a')],{paused:true}).rows[0].reason,/موقوف/);assert.throws(()=>run([],{kind:'group',chat:'123@s.whatsapp.net'}),/لا يطابق/);assert.throws(()=>run([],{text:'x'.repeat(4001)}),/4000/)});
