const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/opt/playwright/node_modules/playwright');
const {mkdtempSync,mkdirSync,readFileSync,writeFileSync,statSync,rmSync}=require('fs');
const {tmpdir}=require('os'),path=require('path'),assert=require('assert/strict'),express=require('express');
(async()=>{
 const root=mkdtempSync(path.join(tmpdir(),'pages-bol-e2e-')),bol=path.join(root,'bol');mkdirSync(bol);process.env.BOT_EXTERNAL_DEPS_DIR=bol;
 let server,browser;
 try{
  writeFileSync(path.join(bol,'باسوورد.txt'),'example-old-password-1\n',{mode:0o600});
  const {registerWebApp}=await import('../../dist/webapp.mjs');const app=express();registerWebApp(app,{});
  app.get('/test-account',(_req,res)=>res.type('html').send('<!doctype html><meta charset="utf-8"><main id="root"></main><script src="/settings-web.js"></script>'));
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
  const login=await fetch(base+'/api/webapp/password-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'example-old-password-1'})});const token=(await login.json()).token;assert.ok(token);
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/opt/playwright/browsers/chromium-1247/chrome-linux64/chrome',args:['--no-sandbox']});const page=await browser.newPage();
  await page.addInitScript(token=>{sessionStorage.setItem('fw_token',token);window.MultiServers={selected:'',list:async()=>[],open:()=>{},forgetCurrentToken:()=>{window.__forgot=true}};const t=window.setTimeout;window.setTimeout=(fn,ms,...args)=>ms===1200?1:t(fn,ms,...args)},token);
  await page.goto(base+'/test-account');await page.evaluate(()=>window.SettingsUI.render(document.getElementById('root')));await page.locator('#settings-open-account').click();
  await page.waitForFunction(()=>document.querySelector('#account-name')?.value);
  const paths=await page.locator('#account-storage-paths').innerText();assert.ok(paths.includes(path.join(bol,'اسم-المستخدم.txt')));assert.ok(paths.includes(path.join(bol,'باسوورد.txt')));
  await page.locator('#account-name').fill('اسم اختبار جديد');await page.locator('#account-name-form button').click();await page.getByText(/حُفظ الاسم في ملف السيرفر/).waitFor();
  assert.equal(readFileSync(path.join(bol,'اسم-المستخدم.txt'),'utf8').trim(),'اسم اختبار جديد');
  await page.locator('#account-current').fill('example-old-password-1');await page.locator('#account-new').fill('example-new-password-2');await page.locator('#account-confirm').fill('example-new-password-2');await page.locator('#account-password-form button').click();await page.getByText(/تغيرت كلمة المرور/).waitFor();
  assert.equal(readFileSync(path.join(bol,'باسوورد.txt'),'utf8').trim(),'example-new-password-2');assert.equal(statSync(path.join(bol,'باسوورد.txt')).mode&0o777,0o600);
  const oldLogin=await fetch(base+'/api/webapp/password-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'example-old-password-1'})});assert.equal(oldLogin.status,401);
  const newLogin=await fetch(base+'/api/webapp/password-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'example-new-password-2'})});assert.equal(newLogin.status,200);
  console.log('PASS browser → authenticated API → isolated bol name and password files');await page.close();
 }finally{await browser?.close();if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r))}rmSync(root,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1});
