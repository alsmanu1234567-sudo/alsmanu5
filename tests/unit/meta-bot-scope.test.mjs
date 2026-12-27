import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,statSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const temp=mkdtempSync(join(tmpdir(),'meta-scope-'));process.env.BOT_DATA_DIR=temp;
const {rememberScopedBotPrompt,findScopedBotPrompt,metaBotScope}=await import('../../services/ai/meta-bot-scope.mjs');const store=await import('../../services/ai/meta-bot-store.mjs');
const a={user:{id:'249100000001@s.whatsapp.net'}},b={user:{id:'249100000002@s.whatsapp.net'}},target='123@bot',key={id:'prompt',remoteJid:target,fromMe:true};
test('bot recovery is restricted by owner, verified number and outgoing bot target',()=>{try{
 assert.equal(rememberScopedBotPrompt('101',a,{key,message:{messageContextInfo:{messageSecret:Buffer.alloc(32,5)}}},target),true);
 assert.ok(findScopedBotPrompt('101',a,key));assert.equal(findScopedBotPrompt('102',a,key),undefined);assert.equal(findScopedBotPrompt('101',b,key),undefined);assert.equal(findScopedBotPrompt('101',a,{...key,fromMe:false}),undefined);assert.equal(findScopedBotPrompt('101',a,{...key,remoteJid:'123@s.whatsapp.net'}),undefined);assert.equal(metaBotScope('101',{user:{id:'123@lid'}}),null);
 assert.equal(store.flushBotMessageSecrets(),true);assert.equal(statSync(join(temp,'meta-bot-secrets.json')).mode & 0o777,0o600);store._resetBotMessageStore();assert.ok(findScopedBotPrompt('101',a,key));assert.equal(findScopedBotPrompt('101',b,key),undefined);
 }finally{store._resetBotMessageStore();rmSync(temp,{recursive:true,force:true})}});
test('runtime passes each authenticated owner to the installed socket message lookup',async()=>{
 const {readFile}=await import('node:fs/promises');const code=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const start=code.indexOf('function makeBaileysSocket(authState, version, userId) {'),end=code.indexOf('\nasync function sendQrToTelegram',start);assert.ok(start>=0&&end>start);
 let seen=[];const factory=new Function('installedBaileys','baileysLogger','findScopedBotPrompt','process',code.slice(start,end)+';return makeBaileysSocket;')({makeWASocket:opts=>({opts,user:a.user}),Browsers:{}},{},(uid,sock,k)=>{seen.push({uid,sock,k});return 'found'},{env:{}});
 const sock=factory({creds:{}},undefined,'101');assert.equal(await sock.opts.getMessage(key),'found');assert.equal(seen[0].uid,'101');assert.equal(seen[0].sock,sock);
 for(const call of ['makeBaileysSocket(authState, _vq, userId)','makeBaileysSocket(authState2, undefined, userId)','makeBaileysSocket(authState, _v, userId)'])assert.ok(code.includes(call));
});
