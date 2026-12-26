const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
test('history pages 50 at a time and outgoing sticker audio is scoped to owner and number',async()=>{
 const temp=mkdtempSync(join(tmpdir(),'chat-sticker-http-'));process.env.BOT_EXTERNAL_DEPS_DIR=temp;process.env.DEVELOPER_ID='101';
 const CL=await import('../../dist/lib/chat-log.mjs'),{registerWebApp}=await import('../../dist/webapp.mjs'),auth=await import('../../dist/webapp-auth.mjs');const previous=globalThis.__CHATLOG__;globalThis.__CHATLOG__=CL;
 const sock={sendMessage(){}},jid='123@s.whatsapp.net',resolver={resolve(uid,id){if(uid!=='101'||id!=='n1')throw Error('number not owned');return {numberId:id,phone:'+249100000001',socket:sock,connected:true}}};let sends=0,hold=null,started=null;
 const fake=async({ensureSocket})=>{await ensureSocket();sends++;if(hold){started?.();await hold;}return {id:'sent-sticker',sticker:Buffer.from('sticker-bytes'),audio:Buffer.from('audio-bytes')}};
 const routes=new Map();registerWebApp({get(p,...h){routes.set('GET '+p,h)},post(p,...h){routes.set('POST '+p,h)},use(){}},{chatNumberResolver:resolver,chatAudioSticker:fake});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');req.query=Object.fromEntries(u.searchParams);res.status=function(n){this.statusCode=n;return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x))};const hs=routes.get(req.method+' '+u.pathname);let i=0;const next=e=>{if(e){res.statusCode=500;return res.end('error')}const f=hs?.[i++];if(f)Promise.resolve(f(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')});else if(!hs){res.statusCode=404;res.end()}};next()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`,headers={'x-webapp-token':auth.tokenForUser('101')};
 try{
  for(let i=0;i<60;i++)CL.recordMessage('101',jid,{key:{id:'m'+String(i).padStart(2,'0'),remoteJid:jid,fromMe:false},messageTimestamp:Math.floor(Date.now()/1000)-60+i,pushName:'شخص',message:{conversation:'msg'+i}},{sourceNumberId:'n1'});
  const q=`jid=${encodeURIComponent(jid)}&sourceNumberId=n1`;
  let r=await fetch(base+'/api/wa/chat/messages?'+q+'&limit=50',{headers}),data=await r.json();assert.equal(data.messages.length,50);assert.equal(data.messages[0].id,'m10');assert.equal(data.archiveHasMore,true);
  r=await fetch(base+'/api/wa/chat/messages?'+q+'&limit=50&beforeId=m10',{headers});data=await r.json();assert.equal(data.messages.length,10);assert.equal(data.messages[0].id,'m00');assert.equal(data.archiveHasMore,false);
  r=await fetch(base+'/api/wa/chat/send-sound-sticker?'+q,{method:'POST',headers,body:Buffer.from('fake video')});assert.equal(r.status,200);assert.equal(sends,1);
  r=await fetch(base+'/api/wa/chat/messages?'+q+'&limit=50',{headers});data=await r.json();assert.equal(data.messages.find(x=>x.id==='sent-sticker').hasStickerSound,true);
  r=await fetch(base+'/api/wa/chat/sticker-audio?'+q+'&id=sent-sticker',{headers});assert.equal(r.status,200);assert.equal(await r.text(),'audio-bytes');
  r=await fetch(base+'/api/wa/chat/sticker-audio?'+q+'&id=sent-sticker',{headers:{'x-webapp-token':auth.tokenForUser('202')}});assert.notEqual(r.status,200);
  r=await fetch(base+'/api/wa/chat/send-sound-sticker?'+q,{method:'POST',body:'x'});assert.equal(r.status,401);assert.equal(sends,1);
  let resume;hold=new Promise(resolve=>resume=resolve);const inProgress=new Promise(resolve=>started=resolve);const pending=fetch(base+'/api/wa/chat/send-sound-sticker?'+q,{method:'POST',headers,body:'first'});await inProgress;const busy=await fetch(base+'/api/wa/chat/send-sound-sticker?'+q,{method:'POST',headers,body:'second'});assert.equal(busy.status,429);resume();assert.equal((await pending).status,200);
 }finally{server.closeAllConnections?.();await new Promise(r=>server.close(r));globalThis.__CHATLOG__=previous;rmSync(temp,{recursive:true,force:true})}
});
