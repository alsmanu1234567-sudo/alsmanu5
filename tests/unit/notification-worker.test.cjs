const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const cases=[['bot','public/service-worker.js','https://example.com/']];if(process.env.PAGES_SW)cases.push(['Pages',process.env.PAGES_SW,'https://example.com/app/']);
for(const [name,file,scope] of cases)test(`${name} worker displays push and opens only the application scope`,async()=>{
 const handlers={},shown=[],opened=[],messages=[];let focused=0;const self={location:{origin:'https://example.com'},registration:{scope,showNotification:async(...args)=>shown.push(args)},clients:{claim:async()=>{},matchAll:async()=>[{url:scope+'index.html',postMessage:m=>messages.push(m),focus:async()=>{focused++;return true}}],openWindow:async url=>opened.push(url)},skipWaiting:async()=>{},addEventListener:(name,fn)=>handlers[name]=fn};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{self,URL,Response,fetch});let wait;
 handlers.push({data:{json:()=>({title:'أحمد',body:'مرحبا',url:'https://evil.example/'})},waitUntil:p=>wait=p});await wait;
 assert.equal(shown[0][0],'أحمد');assert.equal(shown[0][1].body,'مرحبا');assert.match(shown[0][1].icon,/^https:\/\/example\.com\//);assert.equal(shown[0][1].data.kind,'private-chat');
 handlers.notificationclick({notification:{close(){}},waitUntil:p=>wait=p});await wait;assert.equal(focused,1);assert.equal(messages[0].type,'private-chat-notification');assert.equal(opened.length,0);
 self.clients.matchAll=async()=>[];handlers.notificationclick({notification:{close(){}},waitUntil:p=>wait=p});await wait;assert.equal(new URL(opened[0]).origin,'https://example.com');assert.equal(new URL(opened[0]).searchParams.get('section'),'chats');
});
