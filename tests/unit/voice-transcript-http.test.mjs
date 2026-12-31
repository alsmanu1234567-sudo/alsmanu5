import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'transcript-test-'));process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=root;process.env.DEVELOPER_ID='111';process.env.WEBAPP_OPEN='false';
const {default:express}=await import('express');const log=await import('../../dist/lib/chat-log.mjs');const media=await import('../../dist/lib/chat-media-scope.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');const {registerWebApp}=await import('../../dist/webapp.mjs');const {createPrivateChatArchive}=await import('../../services/private-chat-archive.mjs');
const docs=new Map();let ver=0,failPut=false,uploads=0;const realFetch=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{if(String(url).startsWith('https://freetts.org/')){uploads++;return new Response(JSON.stringify({transcript:'هذا نص صوتي'}),{headers:{'content-type':'application/json'}})}return realFetch(url,opts)};
const github={async fetch(path,opts={}){if(path==='/user')return {login:'tester'};if(path==='/repos/tester/shat')return {private:true,full_name:'tester/shat'};const m=path.match(/^\/repos\/tester\/shat\/contents\/(.+)$/);if(!m)throw Error('unexpected path');const old=docs.get(m[1]);if(opts.method==='PUT'){if(failPut)throw Error('network');const x=JSON.parse(opts.body);if((old?.sha||'')!==(x.sha||''))throw Error('conflict');docs.set(m[1],{content:x.content,sha:'v'+ ++ver});return {}}if(!old)throw Error('Not Found');return {type:'file',encoding:'base64',size:Buffer.from(old.content,'base64').length,...old}}};
const resolver={resolve(uid,id){if(uid!=='111'||!['a','b'].includes(id))throw Error('invalid scope');return {numberId:id,connected:false}},list(){return [{id:'a'},{id:'b'}]}};
const archive=createPrivateChatArchive({root:join(root,'archive'),owner:'111',log,numberResolver:resolver,github,intervalMs:999999});const app=express();registerWebApp(app,{privateChatArchive:archive,chatNumberResolver:resolver});const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port,owner=tokenForUser('111'),other=tokenForUser('222');
async function req(path,token=owner,body){let r=await realFetch(base+path,{method:body?'POST':'GET',headers:{'x-webapp-token':token,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}}
function voice(jid,id,source='a',viewOnce=false){log.recordMessage('111',jid,{key:{remoteJid:jid,id},message:{audioMessage:{mimetype:'audio/ogg',fileLength:12,seconds:2,ptt:true,viewOnce}},messageTimestamp:Math.floor(Date.now()/1000)},{sourceNumberId:source});media.putChatMedia('111',source,jid,id,Buffer.from('exampleaudio'))}
test('transcription is authenticated, scoped, locally persisted, synced and recovered; no WhatsApp sends',async()=>{try{
 await archive.setEnabled(true);let jid='123@s.whatsapp.net';voice(jid,'same','a');voice(jid,'same','b');
 assert.equal((await req('/api/wa/chat/transcript',other,{jid,id:'same',sourceNumberId:'a'})).status,403);
 assert.notEqual((await req('/api/wa/chat/transcript',owner,{jid,id:'same',sourceNumberId:'foreign'})).status,200);
 assert.notEqual((await req('/api/wa/chat/transcript',owner,{jid,id:'missing',sourceNumberId:'a'})).status,200);assert.equal(uploads,0);
 failPut=true;let r=await req('/api/wa/chat/transcript',owner,{jid,id:'same',sourceNumberId:'a'});assert.equal(r.status,200);assert.equal(r.data.text,'هذا نص صوتي');assert.equal(r.data.savedToGithub,false);assert.equal(uploads,1);assert.equal(archive.isPending('a',jid),true);
 let b=await req('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=b');assert.equal(b.data.messages[0].transcript,undefined);
 failPut=false;r=await req('/api/wa/chat/transcript',owner,{jid,id:'same',sourceNumberId:'a'});assert.equal(r.data.savedToGithub,true);assert.equal(uploads,1);
 log.recordMessage('111',jid,{key:{remoteJid:jid,id:'same'},message:{audioMessage:{mimetype:'audio/ogg',fileLength:12,seconds:2,ptt:true}}},{sourceNumberId:'a'});await archive.runSync();
 assert.equal(log.getMessage('111',jid,'same',{sourceNumberId:'a'}).transcript,'هذا نص صوتي');
 const group='123@g.us';voice(group,'group');r=await req('/api/wa/chat/transcript',owner,{jid:group,id:'group',sourceNumberId:'a'});assert.equal(r.data.savedToGithub,true);assert.equal(uploads,2);
 voice(jid,'once','a',true);assert.notEqual((await req('/api/wa/chat/transcript',owner,{jid,id:'once',sourceNumberId:'a'})).status,200);assert.equal(uploads,2);
 // Display duration is untrusted metadata; inspect the actual file before exceeding the limit.
 const fixture=readFileSync(new URL('../fixtures/voice-5-seconds.ogg',import.meta.url));
 function withDuration(id,buffer,seconds){log.recordMessage('111',jid,{key:{remoteJid:jid,id},message:{audioMessage:{mimetype:'audio/ogg',fileLength:buffer.length,seconds,ptt:true}}},{sourceNumberId:'a'});media.putChatMedia('111','a',jid,id,buffer)}
 withDuration('display300',fixture,300);r=await req('/api/wa/chat/transcript',owner,{jid,id:'display300',sourceNumberId:'a'});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(uploads,3);
 withDuration('unknown300',Buffer.from('not audio'),300);r=await req('/api/wa/chat/transcript',owner,{jid,id:'unknown300',sourceNumberId:'a'});assert.notEqual(r.status,200);assert.equal(uploads,3);
 const size=281*8000*2,wav=Buffer.alloc(size+44);wav.write('RIFF',0);wav.writeUInt32LE(size+36,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(size,40);
 withDuration('long300',wav,300);r=await req('/api/wa/chat/transcript',owner,{jid,id:'long300',sourceNumberId:'a'});assert.notEqual(r.status,200);assert.equal(uploads,3);

 await archive.clearLocal();log._resetChatLog();
 const restored=await req('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=a');assert.equal(restored.data.messages.find(x=>x.id==='same').transcript,'هذا نص صوتي');
 const restoredGroup=await req('/api/wa/chat/messages?jid=123%40g.us&sourceNumberId=a');assert.equal(restoredGroup.data.messages.find(x=>x.id==='group').transcript,'هذا نص صوتي');
 assert.equal((await req('/api/wa/chat/messages?jid=123%40s.whatsapp.net&sourceNumberId=b')).data.messages.find(x=>x.id==='same')?.transcript,undefined);
 }finally{globalThis.fetch=realFetch;archive.close();await new Promise(r=>{server.close(r);server.closeAllConnections?.()});rmSync(root,{recursive:true,force:true});log._resetChatLog();media._resetChatMediaForTest()}});
