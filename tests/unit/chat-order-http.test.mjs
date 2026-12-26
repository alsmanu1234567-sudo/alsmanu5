import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'chat-order-http-'));process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;process.env.DEVELOPER_ID='111';process.env.WEBAPP_OPEN='false';
const {default:express}=await import('express');const log=await import('../../dist/lib/chat-log.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
const jid='123@s.whatsapp.net',now=Math.floor(Date.now()/1000),scope={sourceNumberId:'a'};
const msg=(id,text,ts)=>({key:{remoteJid:jid,id},message:{conversation:text},messageTimestamp:ts});
let unblock=null,entered=null;const readStarted=new Promise(r=>entered=r),gate=new Promise(r=>unblock=r);
const archived=[{id:'old-z',ts:(now-20),text:'old first'},{id:'old-a',ts:(now-20)*1000,text:'old second'},{id:'dup',ts:(now-15)*1000,text:'archive old version'},{id:'mid',ts:(now-10)*1000,text:'middle'}].map(message=>({message:{...message,jid,sourceNumberId:'a',type:'text'},media:null}));
const archive={async read(source,j){if(source!=='a'||j!==jid)return {records:[],warning:''};entered();await gate;return {records:archived,warning:''}}};
const resolver={resolve(uid,id){if(uid!=='111'||!['a','b'].includes(id))throw Error('invalid scope');return {numberId:id,connected:false}},list(){return [{id:'a'},{id:'b'}]}};
const app=express();registerWebApp(app,{privateChatArchive:archive,chatNumberResolver:resolver});const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port,token=tokenForUser('111');
const get=async url=>{const r=await fetch(base+url,{headers:{'x-webapp-token':token}});return {status:r.status,data:await r.json()}};
test('archive and live merge chronologically even if a live message arrives during GitHub read',async()=>{try{
 log.recordMessage('111',jid,msg('dup','live update',now-15),scope);log.recordMessage('111',jid,msg('new-z','new one',now),scope);log.recordMessage('111',jid,msg('new-a','new two',now),scope);
 const pending=get('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=10');await readStarted;
 log.recordMessage('111',jid,msg('new-later','arrived during restore',now+1),scope);unblock();const r=await pending;assert.equal(r.status,200);
 assert.deepEqual(r.data.messages.map(x=>x.id),['old-z','old-a','dup','mid','new-z','new-a','new-later']);assert.equal(r.data.messages.find(x=>x.id==='dup').text,'live update');assert.equal(r.data.messages[0].ts,(now-20)*1000);
 const b=await get('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=b');assert.deepEqual(b.data.messages,[]);
 const since=await get('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&since='+((now-1)*1000));assert.deepEqual(since.data.messages.map(x=>x.id),['new-z','new-a','new-later']);
 // Paginate mixed, out-of-order archive data without losing or duplicating messages.
 for(let i=21;i>=0;i--)archived.push({message:{id:'history-'+i,jid,sourceNumberId:'a',type:'text',ts:(now-100-i)*1000,text:'history'},media:null});
 let page=await get('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=10'),all=[];
 while(true){all=[...page.data.messages,...all];if(!page.data.archiveHasMore)break;const before=page.data.messages[0].id;page=await get('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=10&beforeId='+encodeURIComponent(before));assert.equal(page.status,200)}
 assert.equal(all.length,29);assert.equal(new Set(all.map(x=>x.id)).size,29);assert.ok(all.every((m,i)=>i===0||all[i-1].ts<=m.ts));assert.equal(all.at(-1).id,'new-later');
 }finally{unblock();await new Promise(r=>{server.close(r);server.closeAllConnections?.()});rmSync(root,{recursive:true,force:true});log._resetChatLog()}});
