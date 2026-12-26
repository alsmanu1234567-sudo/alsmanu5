const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
test('push APIs authenticate, subscribe per device, and startup events notify only the right private owner',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'push-http-'));process.env.BOT_EXTERNAL_DEPS_DIR=dir;process.env.DEVELOPER_ID='101';
 const {registerWebApp}=await import('../../dist/webapp.mjs'),auth=await import('../../dist/webapp-auth.mjs'),{createPrivatePushNotifications}=await import('../../services/private-push-notifications.mjs');
 const emitter=new EventEmitter(),previous=globalThis.__CHATLOG__;globalThis.__CHATLOG__={chatEvents:emitter};
 const sent=[],adapter={generateVAPIDKeys:()=>({publicKey:'A'.repeat(87),privateKey:'B'.repeat(43)}),sendNotification:async(sub,payload)=>sent.push({sub,payload:JSON.parse(payload)})};
 const resolver={resolve(uid,id){if((uid!=='101'&&uid!=='202')||id!=='n1')throw Error('not owned');return {numberId:id,connected:true}}};
 const push=createPrivatePushNotifications({root:path.join(dir,'push'),numberResolver:resolver,tokenHashValid:auth.isTokenHashValidForUser,pushAdapter:adapter});
 const routes=new Map();registerWebApp({get(p,...h){routes.set('GET '+p,h)},post(p,...h){routes.set('POST '+p,h)},use(){}},{chatNumberResolver:resolver,privatePushNotifications:push});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');req.query=Object.fromEntries(u.searchParams);res.status=function(n){this.statusCode=n;return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x))};const handlers=routes.get(req.method+' '+u.pathname);let i=0;const next=e=>{if(e){res.statusCode=500;return res.end('error')}const f=handlers?.[i++];if(f)Promise.resolve(f(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')});else if(!handlers){res.statusCode=404;res.end()}};next()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`,token=auth.tokenForUser('101'),other=auth.tokenForUser('202'),sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}};
 const post=(route,data,t=token)=>fetch(base+'/api/settings/notifications/'+route,{method:'POST',headers:{'content-type':'application/json','x-webapp-token':t},body:JSON.stringify(data)});
 const abort=new AbortController();
 try{
  let r=await fetch(base+'/api/settings/notifications/key');assert.equal(r.status,401);r=await fetch(base+'/api/settings/notifications/key',{headers:{'x-webapp-token':token}});assert.equal((await r.json()).publicKey,'A'.repeat(87));
  r=await post('subscribe',{subscription:sub});assert.equal(r.status,200);r=await post('status',{endpoint:sub.endpoint});assert.equal((await r.json()).enabled,true);r=await post('status',{endpoint:sub.endpoint},other);assert.equal((await r.json()).enabled,false);r=await post('subscribe',{subscription:sub},other);assert.notEqual(r.status,200);
  r=await fetch(base+'/api/wa/chats/stream?sourceNumberId=n1',{headers:{'x-webapp-token':token},signal:abort.signal});assert.equal(r.status,200);const reader=r.body.getReader(),dec=new TextDecoder();let data='';while(!data.includes('"hello"')){const x=await reader.read();data+=dec.decode(x.value||new Uint8Array())}
  const event=(uid,jid,id)=>emitter.emit('entry',{uid,sourceNumberId:'n1',jid,entry:{id,fromMe:false,name:'شخص',text:'مرحبا',type:'text',ts:Date.now(),silent:false}});
  event('202','111@s.whatsapp.net','other');event('101','222@g.us','group');event('101','123@s.whatsapp.net','mine');
  data='';while(!data.includes('"changed"')){const x=await reader.read();data+=dec.decode(x.value||new Uint8Array())}
  await new Promise(resolve=>setTimeout(resolve,50));assert.equal(sent.length,1);assert.equal(sent[0].payload.body,'مرحبا');assert.equal(sent[0].payload.title,'شخص');
  r=await post('unsubscribe',{endpoint:sub.endpoint});assert.equal(r.status,200);event('101','123@s.whatsapp.net','next');await new Promise(resolve=>setTimeout(resolve,30));assert.equal(sent.length,1);
  abort.abort();
 }finally{abort.abort();server.closeAllConnections?.();await new Promise(r=>server.close(r));globalThis.__CHATLOG__=previous;fs.rmSync(dir,{recursive:true,force:true})}
});
