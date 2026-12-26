import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'archive-http-test-'));process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;process.env.DEVELOPER_ID='111';process.env.WEBAPP_ALLOW_ANON_OWNER='false';
const Contacts=await import('../../dist/lib/contacts.mjs');const {default:express}=await import('express');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const log=await import('../../dist/lib/chat-log.mjs');const {createPrivateChatArchive}=await import('../../services/private-chat-archive.mjs');
const docs=new Map();let version=0;
const github={async fetch(path,opts={}){if(path==='/user')return {login:'tester'};if(path==='/repos/tester/shat')return {private:true,full_name:'tester/shat',default_branch:'main'};if(path.endsWith('/git/trees/main?recursive=1'))return {tree:[...docs].map(([path,x])=>({type:'blob',path,sha:x.sha}))};const pathMatch=path.match(/^\/repos\/tester\/shat\/contents\/(.+)$/);if(!pathMatch)throw Error('unexpected GitHub path');let file=pathMatch[1],old=docs.get(file);if(opts.method==='PUT'){const d=JSON.parse(opts.body);if((old?.sha||'')!==(d.sha||''))throw Error('conflict');docs.set(file,{content:d.content,sha:'v'+ ++version});return {}}if(opts.method==='DELETE'){docs.delete(file);return {}}if(!old)throw Error('Not Found');return {type:'file',encoding:'base64',size:Buffer.from(old.content,'base64').length,...old}}};
const resolver={resolve(uid,id){if(!['111','222'].includes(uid)||!['a','b'].includes(id))throw Error('invalid scope');return {uid,numberId:id,phone:'+249111111111',connected:false,socket:null}},list(){return [{id:'a'},{id:'b'}]}};
const archive=createPrivateChatArchive({root:join(root,'archive'),owner:'111',log,numberResolver:resolver,github,intervalMs:999999});const app=express();registerWebApp(app,{privateChatArchive:archive,chatNumberResolver:resolver});const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port;const owner=tokenForUser('111'),other=tokenForUser('222');
async function request(path,token,body){const r=await fetch(url+path,{method:body?'POST':'GET',headers:{...(token?{'x-webapp-token':token}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}}
try{
 assert.equal((await request('/api/settings/chat-archive')).status,401);assert.equal((await request('/api/settings/chat-archive',other)).status,403);assert.equal((await request('/api/settings/chat-archive',owner)).status,200);
 assert.equal((await request('/api/settings/chat-archive/enabled',other,{enabled:true})).status,403);
 Contacts.upsertContact('111','249100000008@s.whatsapp.net',{name:'قبل التفعيل',manual:true},{sourceNumberId:'a'});
 const activated=await request('/api/settings/chat-archive/enabled',owner,{enabled:true});assert.equal(activated.status,200);assert.equal(activated.data.contactsSaved,1);
 for(let i=0;i<180;i++){const jid='123@s.whatsapp.net';log.recordMessage('111',jid,{key:{remoteJid:jid,id:'m'+String(i).padStart(3,'0')},message:{conversation:'message '+i},messageTimestamp:Math.floor(Date.now()/1000)+i},{sourceNumberId:'a'});}
 log.recordMessage('111','123@g.us',{key:{id:'group'},message:{conversation:'group'},messageTimestamp:Math.floor(Date.now()/1000)},{sourceNumberId:'a'});
 const one=await request('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=150',owner);assert.equal(one.status,200);assert.equal(one.data.messages.length,150);assert.equal(one.data.archiveHasMore,true);assert.equal(one.data.messages[0].id,'m030');
 const older=await request('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=150&beforeId=m030',owner);assert.equal(older.data.messages.length,30);assert.equal(older.data.archiveHasMore,false);assert.equal(older.data.messages[0].id,'m000');
 const scope=await request('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=b&limit=150',owner);assert.equal(scope.data.messages.length,0);
 const guest=await request('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=150',other);assert.equal(guest.data.messages.length,0);
 const bad=await request('/api/settings/chat-archive/clear',owner,{target:'everything'});assert.equal(bad.status,400);assert.equal((await request('/api/settings/chat-archive/clear',other,{target:'local'})).status,403);
 const added=await request('/api/wa/chats/add',owner,{sourceNumberId:'a',phone:'249100000007',name:'جهة محفوظة'});assert.equal(added.status,200);
 await archive.runSync();assert.equal(docs.size,3);const clear=await request('/api/settings/chat-archive/clear',owner,{target:'local'});assert.equal(clear.status,200);assert.ok(log.chatsOf('111',{sourceNumberId:'a'}).includes('123@g.us'));const refetch=await request('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a&limit=150',owner);assert.equal(refetch.data.messages.length,150);
 // Simulate a real restart where volatile message RAM and the local contact book are gone.
 log._resetChatLog();Contacts._resetContactsForTest();
 const restored=await request('/api/wa/chats?sourceNumberId=a',owner);assert.equal(restored.status,200);assert.equal(restored.data.archiveWarning,'');
 assert.equal(restored.data.chats.find(c=>c.jid==='123@s.whatsapp.net')?.preview,'message 179');
 const manual=restored.data.chats.find(c=>c.jid==='249100000007@s.whatsapp.net');assert.ok(manual);assert.equal(manual.name,'جهة محفوظة');assert.equal(manual.count,0);
 assert.equal((await request('/api/wa/chats?sourceNumberId=b',owner)).data.chats.length,0);
 assert.equal((await request('/api/wa/chats?sourceNumberId=a',other)).data.chats.length,0);
 const fresh=createPrivateChatArchive({root:join(root,'archive'),owner:'111',log,numberResolver:resolver,github,intervalMs:999999});try{const fromGithub=await fresh.list('a');assert.equal(fromGithub.chats.length,3);assert.equal(fromGithub.chats.find(x=>x.jid==='249100000008@s.whatsapp.net')?.contact.name,'قبل التفعيل');assert.equal(fromGithub.chats.find(x=>x.jid==='249100000007@s.whatsapp.net')?.contact.name,'جهة محفوظة');}finally{fresh.close()}
 const hidden=await request('/api/wa/chats/hide',owner,{sourceNumberId:'a',jid:'249100000007@s.whatsapp.net',hidden:true});assert.equal(hidden.status,200);await archive.runSync();assert.equal((await request('/api/wa/chats?sourceNumberId=a',owner)).data.chats.some(c=>c.jid==='249100000007@s.whatsapp.net'),false);

 const cloud=await request('/api/settings/chat-archive/clear',owner,{target:'github'});assert.equal(cloud.status,200);assert.equal(docs.size,0);assert.equal(archive.status().enabled,false);
 console.log('PASS archive HTTP authentication, scoped pagination, owner/number/group isolation, independent cleanup and GitHub reread');
}finally{archive.close();await new Promise(r=>server.close(r));rmSync(root,{recursive:true,force:true});log._resetChatLog()}
