const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
test('chat saved replies require owner and selected session, constrain destination and never retry',async()=>{
 const {registerWebApp}=await import('../../dist/webapp.mjs');const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
 const calls=[],owner='101',jid='249123456789@s.whatsapp.net',sock={sendMessage:async(j,p)=>{calls.push([j,p]);return {key:{id:'m1'}}}};let mode='ok',current=sock;
 const resolver={resolve:(uid,id,{requireConnected})=>{if(uid!==owner||id!=='num_a')throw Error('الرقم ليس لهذا الحساب');if(requireConnected&&!current)throw Error('غير متصل');return {uid,numberId:id,socket:current,phone:'+249100000001'}}};
 const replyService={list:uid=>uid===owner?[{id:'r1',name:'ترحيب',replyType:'text',replyContent:'مرحبا'},{id:'r2',name:'تفاعل',replyType:'reaction'}]:[],numbers:()=>[]};
 let invocations=0;const sendSavedChatReply=async({sock,jid,reply})=>{invocations++;if(mode==='wrong')await sock.sendMessage('249999999999@s.whatsapp.net',{text:'wrong'});else if(mode==='stale'){current={};await sock.sendMessage(jid,{text:'stale'})}else await sock.sendMessage(jid,{text:reply.replyContent});return {sent:1}};
 const routes=new Map();registerWebApp({get(p,...h){routes.set('GET '+p,h)},post(p,...h){routes.set('POST '+p,h)},use(){}},{chatNumberResolver:resolver,replyService,sendSavedChatReply});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x'),fn=routes.get(req.method+' '+u.pathname);req.query=Object.fromEntries(u.searchParams);res.status=function(n){this.statusCode=n;return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x))};let i=0;const next=e=>{if(e){res.statusCode=500;return res.end('error')}const f=fn?.[i++];if(f)Promise.resolve(f(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')});else if(!fn){res.statusCode=404;res.end()}};next()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base=`http://127.0.0.1:${server.address().port}`,headers={'content-type':'application/json','x-webapp-token':tokenForUser(owner)},post=data=>fetch(base+'/api/wa/chat/send-saved-reply',{method:'POST',headers,body:JSON.stringify(data)});let r=await fetch(base+'/api/wa/chat/saved-replies?sourceNumberId=num_a',{headers}),out=await r.json();assert.equal(r.status,200);assert.deepEqual(out.replies,[{id:'r1',name:'ترحيب',type:'text'},{id:'r2',name:'تفاعل',type:'reaction'}]);assert.equal(JSON.stringify(out).includes('مرحبا'),false);
  r=await post({jid,id:'r1',sourceNumberId:'num_a'});out=await r.json();assert.equal(r.status,200);assert.equal(out.sent,true);assert.equal(calls.length,1);assert.equal(invocations,1);
  r=await post({jid,id:'other',sourceNumberId:'num_a'});assert.notEqual(r.status,200);r=await post({jid,id:'r1',sourceNumberId:'num_b'});assert.notEqual(r.status,200);r=await post({jid,id:'r2',sourceNumberId:'num_a'});assert.notEqual(r.status,200);assert.equal(invocations,1);
  mode='wrong';r=await post({jid,id:'r1',sourceNumberId:'num_a'});assert.notEqual(r.status,200);assert.equal(calls.length,1);
  mode='stale';r=await post({jid,id:'r1',sourceNumberId:'num_a'});assert.notEqual(r.status,200);assert.equal(calls.length,1);
  r=await fetch(base+'/api/wa/chat/saved-replies?sourceNumberId=num_a');assert.equal(r.status,401);
 }finally{await new Promise(r=>server.close(r))}
});
