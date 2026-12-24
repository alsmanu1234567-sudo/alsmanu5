import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createScheduleWebService} from '../../services/schedule-web.mjs';
import {createBackupService} from '../../services/developer/backup-service.mjs';
import {setDeps,processDueSchedules} from '../../dist/schedule.mjs';

test('scheduled image reply survives simulated GitHub push/pull, pauses, can be reviewed and dispatched',async()=>{
 const previous=process.cwd(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'scheduled-roundtrip-'));process.chdir(tmp);
 try {
  const uid='1',now=Date.parse('2026-12-01T00:00:00Z'),root=path.join(tmp,'data','auto-reply-media',uid);fs.mkdirSync(root,{recursive:true});const image=Buffer.from('sample image bytes'),file=path.join(root,'photo.png');fs.writeFileSync(file,image);
  const users={[uid]:{telegramId:uid,scheduledMessages:[]}},replies={[uid]:[{id:'photo',replyType:'image',replyContent:'local:'+file}]};
  const getUser=id=>users[id],saveUser=(id,patch)=>Object.assign(users[id],patch),getUserReplies=id=>replies[id]||[],setReplies=(id,list)=>{replies[id]=list},getUserNumbers=()=>[{id:'num_one',userId:uid,number:'+249123456789'}];
  const web=createScheduleWebService({getUser,saveUser,getUserReplies,getUserNumbers,now:()=>now});
  const job=web.save(uid,{sourceNumber:'249123456789',jid:'249987654321',sendAt:'2026-12-02T10:00',kind:'reply',replyId:'photo'});
  let stored;const github={fetch:async(url,opts={})=>{
    if(url==='/repos/owner/private')return {private:true,default_branch:'main'};
    if(opts.method==='PUT'){stored=Buffer.from(JSON.parse(opts.body).content,'base64');return {content:{sha:'a'.repeat(40)}}}
    if(!stored)throw Error('404 Not Found');return {type:'file',encoding:'base64',content:stored.toString('base64'),size:stored.length,sha:'a'.repeat(40)};
  }};
  const backup=createBackupService({getAllUsers:()=>Object.values(users),getUser,saveUser,getReplies:getUserReplies,setReplies,github});
  const result=await backup.githubPush('dev',{repo:'owner/private',path:'backups/jobs.json',areas:['scheduled']});assert.equal(result.media.files,1);assert.ok(result.areas.includes('replies'));
  fs.rmSync(root,{recursive:true});users[uid].scheduledMessages=[];replies[uid]=[];
  const restored=await backup.githubPull('dev',{repo:'owner/private',path:'backups/jobs.json',mode:'replace'});assert.deepEqual(restored.restored.errors,[]);
  assert.equal(users[uid].scheduledMessages[0].status,'paused');assert.equal(users[uid].scheduledMessages[0].replyId,'photo');assert.deepEqual(fs.readFileSync(replies[uid][0].replyContent.slice(6)),image);
  web.save(uid,{id:job.id,activate:true,sourceNumber:'249123456789',jid:'249987654321',sendAt:'2026-12-02T11:00',kind:'reply',replyId:'photo'});
  const socket={user:{id:'249123456789@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async()=>{}};const sent=[];
  setDeps({getAllUsers:()=>Object.values(users),getUser,saveUser,getUserReplies,getUserNumbers,inMemoryDB:{sessions:new Map([[uid,socket]])},sendScheduledReply:async data=>{sent.push({recipient:data.recipient,bytes:fs.readFileSync(data.reply.replyContent.slice(6))})}});
  await processDueSchedules({sendMessage:async()=>{}},users[uid].scheduledMessages[0].sendAt);
  assert.equal(users[uid].scheduledMessages[0].status,'sent');assert.deepEqual(sent,[{recipient:'249987654321@s.whatsapp.net',bytes:image}]);
 }finally{process.chdir(previous);fs.rmSync(tmp,{recursive:true,force:true});}
});
