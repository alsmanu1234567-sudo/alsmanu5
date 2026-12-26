// Network integration: a real public image download, authenticated HTTP routes, fake WhatsApp socket.
const assert=require('node:assert/strict'),http=require('node:http');
(async()=>{
 const {registerWebApp}=await import('../../dist/webapp.mjs'),{tokenForUser}=await import('../../dist/webapp-auth.mjs'),{newImageSearch}=await import('../../services/chat-image-search.mjs');
 const sent=[],jid='249912345678@s.whatsapp.net',sock={user:{id:'249100000001@s.whatsapp.net'},ws:{readyState:1},sendMessage:async(dest,payload)=>{sent.push({dest,payload});return{key:{id:'sent-test',remoteJid:dest,fromMe:true}}}};
 const resolver={resolve:(uid,id)=>{if(uid!=='101'||id!=='a')throw Error('wrong account');return{uid,numberId:id,phone:'+249100000001',socket:sock}}},routes=new Map();
 registerWebApp({get(p,...h){routes.set('GET '+p,h)},post(p,...h){routes.set('POST '+p,h)},use(){}},{chatNumberResolver:resolver});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local'),handlers=routes.get(req.method+' '+u.pathname);req.query=Object.fromEntries(u.searchParams);res.status=function(n){this.statusCode=n;return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x))};let i=0;const next=e=>{if(e){res.statusCode=500;return res.end('error')}const handler=handlers?.[i++];if(handler)Promise.resolve(handler(req,res,next)).catch(err=>{res.statusCode=500;res.end(err.message)});else if(!handlers){res.statusCode=404;res.end()}};next()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
  const result=await newImageSearch('101','a',jid,'sample',{search:async()=>['https://web.dev/static/articles/prefers-reduced-motion/image/nyan-cat-static.png']});
  const endpoint=`http://127.0.0.1:${server.address().port}/api/wa/chat/image-search/send`,headers={'content-type':'application/json','x-webapp-token':tokenForUser('101')};
  let r=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({jid:'249911111111@s.whatsapp.net',sourceNumberId:'a',searchId:result.searchId,index:0})});assert.notEqual(r.status,200);assert.equal(sent.length,0);
  r=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({jid,sourceNumberId:'a',searchId:result.searchId,index:0})});const out=await r.json();assert.equal(r.status,200,JSON.stringify(out));assert.equal(out.sent,true);assert.equal(sent.length,1);assert.equal(sent[0].dest,jid);assert.ok(Buffer.isBuffer(sent[0].payload.image));assert.equal(sent[0].payload.image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');console.log('PASS authenticated scoped HTTP image send, real PNG download, mocked WhatsApp socket');
 }finally{await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
