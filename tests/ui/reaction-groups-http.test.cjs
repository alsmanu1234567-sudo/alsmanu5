const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
test('authenticated reaction picker route uses the production scoped providers for live, saved and denied numbers',async()=>{
 const {registerWebApp}=await import('../../dist/webapp.mjs');
 const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
 const {createMyMsgsWebService}=await import('../../dist/my-msgs-web.mjs');
 const {createReactionGroupProviders}=await import('../../services/reaction-group-socket.mjs');
 const owner='101',a='+249100000001',b='+249100000002';
 const sock={user:{id:a.slice(1)+'@s.whatsapp.net'},ws:{readyState:1},groupFetchAllParticipating:async()=>({'111@g.us':{id:'111@g.us',subject:'أولى'}})};
 const forward={sockForNumber:(id,p)=>id===owner&&p===a?sock:null,userGroups:()=>[{id:'222@g.us',phoneNumber:b},{id:'333@g.us',phoneNumber:a},{id:'444@g.us'}]};
 const providers=createReactionGroupProviders({forward,numberSocks:new Map(),sessions:new Map(),memorySessions:new Map()});
 const svc=createMyMsgsWebService({getUser:id=>id===owner?{whatsappNumbers:[{number:a},{number:b}]}:{whatsappNumbers:[]},inMemoryDB:{sessions:new Map()},...providers});
 const routes=new Map();registerWebApp({get(path,...handlers){routes.set(path,handlers)},post(){},use(){}},{myMsgsService:svc});
 const middleware=routes.get('/api/my-msgs/groups');assert.ok(middleware);
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://x');req.query=Object.fromEntries(url.searchParams);res.status=function(code){this.statusCode=code;return this};res.json=function(data){this.setHeader('content-type','application/json');this.end(JSON.stringify(data))};let i=0;const next=err=>{if(err){res.statusCode=500;return res.end('error')}const fn=middleware[i++];if(fn)Promise.resolve(fn(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')})};next()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const url=`http://127.0.0.1:${server.address().port}/api/my-msgs/groups?phone=`,headers={'x-webapp-token':tokenForUser(owner)};
  let r=await fetch(url+encodeURIComponent(a),{headers}),out=await r.json();assert.equal(r.status,200);assert.equal(out.scoped,true);assert.deepEqual(out.groups.map(x=>x.id),['111@g.us']);
  r=await fetch(url+encodeURIComponent(b),{headers});out=await r.json();assert.equal(r.status,200);assert.equal(out.fetched,false);assert.deepEqual(out.groups.map(x=>x.id),['222@g.us']);
  r=await fetch(url+encodeURIComponent('+249100000003'),{headers});assert.notEqual(r.status,200);
  r=await fetch(url+encodeURIComponent(a));assert.equal(r.status,401);
 }finally{await new Promise(r=>server.close(r))}
});
