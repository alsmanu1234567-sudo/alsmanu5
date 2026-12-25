const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
test('lost HTTP response retries same upload identity without storing a second file',async()=>{
 const http=require('node:http'),os=require('node:os'),fsp=require('node:fs/promises');
 const tmp=await fsp.mkdtemp(path.join(os.tmpdir(),'reply-retry-http-')),before=process.cwd(),old=process.env.BOT_EXTERNAL_DEPS_DIR;let server;
 try{
  process.env.BOT_EXTERNAL_DEPS_DIR=tmp;process.chdir(tmp);
  const {registerWebApp}=await import('../../dist/webapp.mjs'),{tokenForUser}=await import('../../dist/webapp-auth.mjs'),{createAutoReplyWebService}=await import('../../dist/auto-reply-web.mjs');
  const svc=createAutoReplyWebService({});let writes=0,drop=true;const replyService={...svc,async upload(uid,data){writes++;return svc.upload(uid,data)}};
  const routes=new Map();registerWebApp({get(){},post(route,...handlers){routes.set(route,handlers)},use(){}},{replyService});const middleware=routes.get('/api/replies/upload');
  server=http.createServer((req,res)=>{req.query={};res.status=function(code){this.statusCode=code;return this};res.json=function(data){if(drop){drop=false;this.destroy();return}this.setHeader('content-type','application/json');this.end(JSON.stringify(data))};let i=0;const next=error=>{if(error){res.statusCode=500;return res.end('error')}const fn=middleware[i++];if(fn)Promise.resolve(fn(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')})};next()});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/api/replies/upload`,token=tokenForUser('reply-owner');
  const headers={'content-type':'application/octet-stream','x-webapp-token':token,'x-reply-media-type':'image','x-reply-media-mime':'image/jpeg','x-reply-media-name':'one.jpg','x-reply-upload-id':'01234567-89ab-4cde-8fab-0123456789ab'};
  await assert.rejects(()=>fetch(url,{method:'POST',headers,body:Buffer.from('actual image bytes')}));
  const response=await fetch(url,{method:'POST',headers,body:Buffer.from('actual image bytes')});assert.equal(response.status,200);const result=await response.json();assert.equal(writes,1);
  assert.equal(await fsp.readFile(result.replyContent.slice(6),'utf8'),'actual image bytes');assert.equal((await fsp.readdir(path.dirname(result.replyContent.slice(6)))).length,1);
  const conflict=await fetch(url,{method:'POST',headers,body:Buffer.from('different image')});assert.equal(conflict.status,409);assert.equal(writes,1);
 }finally{if(server)await new Promise(r=>server.close(r));process.chdir(before);if(old===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=old;await fsp.rm(tmp,{recursive:true,force:true})}
});
