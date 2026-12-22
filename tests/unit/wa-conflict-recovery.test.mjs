import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planConflict401,scheduleConflict401} from '../../services/wa-conflict-recovery.mjs';
const conflict={message:'Stream Errored (conflict)',output:{statusCode:401}};
test('only explicit 401 conflict for an established session is eligible',()=>{
 for (const e of [{message:'Stream Errored (conflict)',output:{statusCode:403}},{message:'logged out',output:{statusCode:401}},{message:'connection lost',output:{statusCode:401}},{message:'conflict',output:{statusCode:401}}]) assert.equal(planConflict401({error:e,wasEverConnected:true}).handled,false);
 assert.equal(planConflict401({error:conflict,wasEverConnected:false}).handled,false);
 assert.equal(planConflict401({error:conflict,wasEverConnected:true,now:1000}).handled,true);
});
test('three attempts are spaced and a fourth conflict stops; successful flapping cannot reset history',()=>{
 let history=[];const t=1_000_000;
 for(const [i,expected] of [15000,30000,60000].entries()){
  const p=planConflict401({error:conflict,wasEverConnected:true,history,now:t+i*30_000});
  assert.equal(p.delayMs,expected);assert.equal(p.attempt,i+1);history=p.history;
 }
 assert.equal(planConflict401({error:conflict,wasEverConnected:true,history,now:t+90000}).paused,true);
 assert.equal(planConflict401({error:conflict,wasEverConnected:true,history,now:t+11*60_000}).attempt,1);
});
test('delayed retry cannot revive replaced, cancelled or already connected sessions',()=>{
 for(const mode of ['replaced','cancelled','connected','current']){
  const session={wasEverConnected:true};let task,ran=0;
  scheduleConflict401({session,error:conflict,now:100,schedule:(fn,ms)=>{task=fn;assert.equal(ms,15000)},isCurrent:()=>mode!=='replaced',reconnect:()=>ran++});
  if(mode==='cancelled') session.cancelled=true;
  if(mode==='connected') session.sock={};
  task();assert.equal(ran,mode==='current'?1:0);
 }
});
test('at cap no callback is scheduled and an actionable notification is sent',()=>{
 const session={wasEverConnected:true,conflict401History:[1000,2000,3000]};let scheduled=0,notified=0;
 const p=scheduleConflict401({session,error:conflict,now:4000,schedule:()=>scheduled++,isCurrent:()=>true,reconnect:()=>{},notify:()=>notified++});
 assert.equal(p.paused,true);assert.equal(session.autoReconnectPaused,true);assert.equal(scheduled,0);assert.equal(notified,1);
});
test('both close paths check explicit conflict before logout, and supervisor respects pause',()=>{
 const src=readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 for (const marker of ['QR connection closed','Pairing connection closed']){
  const block=src.slice(src.indexOf(marker),src.indexOf(marker)+900);
  assert.ok(block.indexOf('_handleConflict401')>=0);assert.ok(block.indexOf('_handleConflict401')<block.indexOf('if (statusCode ==='));
 }
 assert.match(src,/st0\.autoReconnectPaused \|\| Number\(st0\.nextAutoReconnectAt/);
});
