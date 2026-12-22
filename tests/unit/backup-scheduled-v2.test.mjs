import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackupService} from '../../services/developer/backup-service.mjs';

test('complete backup preserves schedule and referenced replies, restoration pauses pending without duplicates',()=>{
 const job={id:'job-1',jid:'123456789@s.whatsapp.net',sourceNumber:'123456789',replyId:'reply-1',kind:'reply',sendAt:1900000000000,status:'pending',recurringType:'daily',localHour:8,localMinute:10};
 const users={'1':{telegramId:'1',scheduledMessages:[job]}};let replies={'1':[{id:'reply-1',replyType:'text',replyContent:'hello'}]};
 const svc=createBackupService({getAllUsers:()=>Object.values(users),getUser:id=>users[id],saveUser:(id,patch)=>{users[id]={...users[id],...patch}},getReplies:id=>replies[id],setReplies:(id,list)=>{replies[id]=list}});
 const result=svc.snapshot('dev',{areas:['scheduled']});assert.ok(result.areas.includes('replies'));
 assert.deepEqual(result.snapshot.users['1'].scheduled,[job]);assert.equal(result.snapshot.users['1'].replies[0].id,'reply-1');
 users['1'].scheduledMessages=[];replies['1']=[];
 const report=svc.restore('dev',{snapshot:result.snapshot,mode:'replace'});assert.deepEqual(report.errors,[]);
 assert.equal(users['1'].scheduledMessages[0].status,'paused');assert.equal(users['1'].scheduledMessages[0].jid,job.jid);assert.equal(users['1'].scheduledMessages[0].replyId,job.replyId);assert.equal(replies['1'][0].replyContent,'hello');
 svc.restore('dev',{snapshot:result.snapshot,mode:'merge'});assert.equal(users['1'].scheduledMessages.length,1);
});
