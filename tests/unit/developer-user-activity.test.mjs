import test from 'node:test';
import assert from 'node:assert/strict';
import {createUserActivity} from '../../services/developer/user-activity.mjs';
function setup(){
 const users=[{telegramId:'1',whatsappNumbers:[{number:'249123456789',status:'active',sessionId:'secret'}],lastSeen:'2026-01-01'}];
 const replies=[{id:'r1',name:'اهلا',trigger:'مرحبا',replyType:'text',replyContent:'الرد',isActive:true,privateToken:'secret'}];
 let paused=false,reconnected=false;const rules=[{id:'f1',enabled:true}];
 const svc=createUserActivity({getAllUsers:()=>users,getReplies:()=>replies,setReplies:(_id,rs)=>replies.splice(0,replies.length,...rs),getForwardStats:()=>({rules,total:{sent:2,failed:0,skipped:0}}),updateForward:(_uid,id,p)=>{rules.find(r=>r.id===id).enabled=p.enabled},isPaused:()=>paused,setPaused:(_id,p)=>paused=p,reconnect:async()=>{reconnected=true},numberState:()=> 'open'});
 return {svc,replies,rules,get paused(){return paused},get reconnected(){return reconnected}};
}
test('تفاصيل حقيقية دون أسرار الجلسة',()=>{const {svc}=setup();const d=svc.detail('1');assert.equal(d.replies[0].content,'الرد');assert.equal(d.numbers[0].connection,'open');assert.ok(!JSON.stringify(d).includes('secret'));assert.throws(()=>svc.detail('2'));});
test('تفعيل وإيقاف رد وقاعدة وإيقاف مؤقت وإعادة اتصال',async()=>{const x=setup();await x.svc.action({id:'1',action:'reply',replyId:'r1',enabled:false});assert.equal(x.replies[0].isActive,false);await x.svc.action({id:'1',action:'forward',ruleId:'f1',enabled:false});assert.equal(x.rules[0].enabled,false);await x.svc.action({id:'1',action:'processing',paused:true});assert.equal(x.paused,true);await x.svc.action({id:'1',action:'reconnect'});assert.equal(x.reconnected,true);});
test('رفض معرّفات وحالات غير صالحة',async()=>{const {svc}=setup();await assert.rejects(svc.action({id:'1',action:'reply',replyId:'other',enabled:true}));await assert.rejects(svc.action({id:'1',action:'forward',ruleId:'other',enabled:true}));await assert.rejects(svc.action({id:'1',action:'processing',paused:'false'}));await assert.rejects(svc.action({id:'2',action:'reconnect'}));});
