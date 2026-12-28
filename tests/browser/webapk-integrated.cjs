const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');const {chromium}=require('/opt/playwright/node_modules/playwright');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'webapk-integrated-'));process.env.BOT_EXTERNAL_DEPS_DIR=root;process.env.BOT_DATA_DIR=path.join(root,'bot-data');process.env.BOT_BASE_DIR=root;process.env.DEVELOPER_ID='101';fs.mkdirSync(process.env.BOT_DATA_DIR,{recursive:true});
 const bot=path.resolve(__dirname,'../..'),pages='/home/user/alsmanu-groups-web',uid='101',phone='249100000001',otherPhone='249100000002',group='120363000000000001@g.us';
 const load=p=>import(pathToFileURL(path.join(bot,p)).href);
 const [{createWhatsAppNumberResolver},{registerWebApp},CL,auth]=await Promise.all([load('services/whatsapp-number-context.mjs'),load('dist/webapp.mjs'),load('dist/lib/chat-log.mjs'),load('dist/webapp-auth.mjs')]);
 const express=require(path.join(bot,'node_modules/express'));
 const sent=[];const sock=n=>({user:{id:n+'@s.whatsapp.net'},ws:{isOpen:true},sendMessage:async(jid,msg)=>{sent.push({jid,text:msg.text});return {key:{id:'sent'+sent.length}}},groupFetchAllParticipating:async()=>({[group]:{id:group,subject:'مجموعة التكامل'}}),groupMetadata:async()=>({id:group,subject:'مجموعة التكامل',participants:[]})});
 const a=sock(phone),b=sock(otherPhone),sessions=new Map([[uid,a],[uid+'_+'+phone,a]]),numbers=[{id:'one',number:'+'+phone},{id:'two',number:'+'+otherPhone}];
 const resolver=createWhatsAppNumberResolver({getUserNumbers:id=>id===uid?numbers:[],sessions});globalThis.__CHATLOG__=CL;
 const app=express();app.get('/api/fw/overview',(_q,r)=>r.json({numbers:['+'+phone],rules:[],groups:[],channels:[],waConnected:true}));registerWebApp(app,{chatNumberResolver:resolver});app.use(express.static(pages));
 const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s))});const browser=await chromium.launch({headless:true,executablePath:'/opt/playwright/browsers/chromium-1247/chrome-linux64/chrome',args:['--no-sandbox']});
 try{
  const token=auth.tokenForUser(uid);CL._resetChatLog();CL.recordMessage(uid,group,{key:{id:'MESSAGE1',remoteJid:group,fromMe:false,participant:'249199999999@s.whatsapp.net'},message:{conversation:'رسالة حقيقية من السجل'},messageTimestamp:Math.floor(Date.now()/1000)},{sourceNumberId:'one'});
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(t=>{sessionStorage.setItem('fw_token',t);window.BOT_API_URL=x=>x;window.MULTI_SERVER_ACTIVE=true},token);
  await page.route('**/bridge-multi.js*',r=>r.fulfill({contentType:'application/javascript',body:''}));await page.route('**/bridge.js*',r=>r.fulfill({contentType:'application/javascript',body:''}));
  // The bot serves its own legacy copies at these paths; the WebAPK uses Pages assets.
  for(const name of ['nav-shell.js','chats-web.js','group-chat-web.js','settings-web.js','nav-shell.css'])await page.route('**/'+name+'*',r=>r.fulfill({contentType:name.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(path.join(pages,name))}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html?section=groups');await page.getByText('مجموعة التكامل').waitFor({timeout:12000});await page.getByText('رسالة حقيقية من السجل').waitFor();
  await page.waitForFunction(async()=>{const account=SingleAccountContext.snapshot();return account&&(await LocalChatStore.readMessages(account,'120363000000000001@g.us')).some(m=>m.id==='MESSAGE1')});
  CL.recordMessage(uid,group,{key:{id:'MENTION1',remoteJid:group,fromMe:false,participant:'249199999999@s.whatsapp.net'},message:{extendedTextMessage:{text:'تنبيه @'+phone,contextInfo:{mentionedJid:[phone+'@s.whatsapp.net']}}},messageTimestamp:Math.floor(Date.now()/1000)},{sourceNumberId:'one'});
  await page.evaluate(()=>GroupChatList.render(document.getElementById('view'),true));await page.locator('.gl-status span[title="ذكر منذ آخر فتح"]').waitFor();assert.equal(await page.locator('.gl-status span[title="رسائل رُصدت منذ آخر فتح"]').innerText(),'1');
  await page.locator('.gl-row').click();await page.locator('#hck-bg').waitFor();await page.locator('#hck-body').getByText('رسالة حقيقية من السجل').waitFor();
  await page.waitForFunction(async()=>{const account=SingleAccountContext.snapshot();return account&&(await LocalChatStore.readMessages(account,'120363000000000001@g.us')).some(m=>m.id==='MESSAGE1')});
  // Real HTTP route with a simulated socket: >500 settled sends, no chat summary.
  await page.locator('#hck-in').fill('/sp');await page.locator('[data-text]').fill('بحبك');await page.locator('[data-count]').fill('501');await page.locator('[data-speed]').selectOption('12');await page.locator('#hck-sp-overlay [type=submit]').click();await page.locator('[data-yes]').click();await page.locator('[data-heading]').getByText('انتهت العملية').waitFor({timeout:30000});assert.equal(sent.length,501);assert.ok(sent.every(x=>x.jid===group&&x.text==='بحبك'));await page.locator('[data-close]').click();
  const badGroup=await page.evaluate(async()=>{const r=await fetch('/api/wa/chat/spam',{method:'POST',headers:{'content-type':'application/json','x-webapp-token':sessionStorage.getItem('fw_token')},body:JSON.stringify({jid:'120363000000000099@g.us',sourceNumberId:'one',text:'x',count:1})});return r.status});assert.notEqual(badGroup,200);assert.equal(sent.length,501,'non-member group must not receive messages');
  sessions.set(uid+'_+'+otherPhone,b);
  CL.recordMessage(uid,group,{key:{id:'AFTER_SECOND',remoteJid:group,fromMe:false,participant:'249199999999@s.whatsapp.net'},message:{conversation:'يجب ألا تصل بعد الرقم الثاني'},messageTimestamp:Math.floor(Date.now()/1000)},{sourceNumberId:'one'});
  await page.waitForTimeout(250);assert.equal(await page.getByText('يجب ألا تصل بعد الرقم الثاني').count(),0);
  const spFence=await page.evaluate(async()=>{const r=await fetch('/api/wa/chat/spam',{method:'POST',headers:{'content-type':'application/json','x-webapp-token':sessionStorage.getItem('fw_token')},body:JSON.stringify({jid:'120363000000000001@g.us',sourceNumberId:'one',text:'x',count:1})});return {status:r.status,body:await r.json()}});assert.equal(spFence.status,409);assert.equal(spFence.body.code,'SINGLE_ACCOUNT_BLOCKED');assert.equal(sent.length,501);
  const fence=await page.evaluate(async()=>{const r=await fetch('/api/wa/chat/messages?jid='+encodeURIComponent('120363000000000001@g.us')+'&sourceNumberId=one',{headers:{'x-webapp-token':sessionStorage.getItem('fw_token')}});return {status:r.status,body:await r.json()}});
  assert.equal(fence.status,409);assert.equal(fence.body.code,'SINGLE_ACCOUNT_BLOCKED');try{await page.locator('#hck-bg').waitFor({state:'detached',timeout:8000});}catch(e){console.log('snapshot',await page.evaluate(()=>SingleAccountContext.snapshot()),'errors',errors);throw e;}await page.getByText(/توقف عرض المجموعات/).waitFor();assert.equal(sessions.get(uid+'_+'+otherPhone),b);
  sessions.delete(uid+'_+'+otherPhone);await page.evaluate(()=>SingleAccountContext.refresh());await page.getByText('مجموعة التكامل').waitFor();assert.deepEqual(errors,[]);
  console.log('PASS real bot HTTP + WebAPK browser: 501 simulated sends, membership, scope fence, IndexedDB, recovery');
 }finally{await browser.close();server.closeAllConnections?.();await new Promise(r=>server.close(r));delete globalThis.__CHATLOG__;fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
