const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
test('saved reply group send validates selected number membership and uses engine adapter',async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'chat-saved-group-')),old=process.env.BOT_EXTERNAL_DEPS_DIR;process.env.BOT_EXTERNAL_DEPS_DIR=tmp;
 const dir=path.join(tmp,'bot-data');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'forward-chats.json'),JSON.stringify({groups:[{id:'12345@g.us',name:'مجموعتي',ownerUid:'101',phoneNumber:'+249100000001'},{id:'other@g.us',ownerUid:'101',phoneNumber:'+249100000002'}],channels:[]}));
 let server;try{
  const {registerWebApp}=await import('../../dist/webapp.mjs'),fw=await import('../../dist/forward.mjs'),{tokenForUser}=await import('../../dist/webapp-auth.mjs'),{dispatchScheduledReply}=await import('../../services/scheduled-reply-dispatch.mjs');
  const sent=[],sock={user:{id:'249100000001@s.whatsapp.net'},ws:{readyState:1},sendMessage:async(jid,payload,options)=>{sent.push({jid,payload,options});return {key:{id:'abc'}}}};fw.registerForwardSock('+249100000001',sock,'101');
  const numberResolver={resolve:(uid,id)=>{if(uid!=='101'||id!=='a')throw Error('invalid');return {uid,numberId:id,phone:'+249100000001',socket:sock}}};
  const replyService={list:()=>[{id:'saved',name:'مرحبا',replyType:'text',replyContent:'هلا'}],numbers:()=>[]};let name;
  const sendSavedChatReply=({sock,uid,jid,reply,item})=>dispatchScheduledReply({sock,userId:uid,recipient:jid,reply,item,senderName:'المستلم',findDispatcher:()=>async(s,u,m,diag)=>{name=diag.senderName;await s.sendMessage(m.key.remoteJid,{text:diag.reply.replyContent},{quoted:m})}});
  const routes=new Map();registerWebApp({get(p,...h){routes.set('GET '+p,h)},post(p,...h){routes.set('POST '+p,h)},use(){}},{chatNumberResolver:numberResolver,replyService,sendSavedChatReply});
  server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x'),f=routes.get(req.method+' '+u.pathname);req.query=Object.fromEntries(u.searchParams);res.status=function(n){this.statusCode=n;return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x))};let i=0;const next=e=>{if(e){res.statusCode=500;return res.end('error')}const h=f?.[i++];if(h)Promise.resolve(h(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')});else if(!f){res.statusCode=404;res.end()}};next()});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url=`http://127.0.0.1:${server.address().port}/api/wa/chat/send-saved-reply`,headers={'content-type':'application/json','x-webapp-token':tokenForUser('101')};
  const post=jid=>fetch(url,{method:'POST',headers,body:JSON.stringify({jid,id:'saved',sourceNumberId:'a'})});let r=await post('12345@g.us');assert.equal(r.status,200);assert.equal(name,'المستلم');assert.equal(sent.length,1);assert.equal(sent[0].jid,'12345@g.us');assert.deepEqual(sent[0].options,{});
  r=await post('other@g.us');assert.notEqual(r.status,200);assert.equal(sent.length,1);
 }finally{if(server)await new Promise(r=>server.close(r));if(old===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=old;await fs.rm(tmp,{recursive:true,force:true})}
});
