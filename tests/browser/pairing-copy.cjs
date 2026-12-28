const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/opt/playwright/node_modules/playwright');
const fs=require('fs'),http=require('http'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const server=http.createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end('<!doctype html><html dir="rtl"><head></head><body><main id="root"></main></body></html>')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/opt/playwright/browsers/chromium-1247/chrome-linux64/chrome',args:['--no-sandbox']});
 try{for(const variant of ['bot','pages'])for(const view of ['session','mymsgs']){
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(()=>{
   window.__code='ABCD-1234';window.__copied='';window.__mode='ok';window.__pairState='code';window.toast=()=>{};
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.__mode!=='ok')throw Error('denied');window.__copied=text}}});
   document.execCommand=command=>{if(command!=='copy'||window.__mode==='fail')return false;window.__copied=document.activeElement.value;return true};
   window.fetch=async url=>{const u=String(url);let data={};
    if(u.includes('/api/session/pair-android/status'))data={state:window.__pairState,code:window.__code,phone:'249123456789'};
    else if(u.includes('/api/session/pair-android')||u.includes('/api/my-msgs/pair'))data={sessKey:'test-session',state:'pending'};
    else if(u.includes('/api/session/list'))data={sessions:[]};
    else if(u.includes('/api/my-msgs/overview'))data={numbers:[{number:'249123456789'}],features:[]};
    return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
   };
  });
  const root=variant==='bot'?path.resolve(__dirname,'../../public'):'/home/user/alsmanu-groups-web';
  await page.addScriptTag({content:fs.readFileSync(path.join(root,view==='session'?'groups-guard-web.js':'my-msgs-web.js'),'utf8')});
  if(view==='session'){
   await page.evaluate(()=>window.SessionUI.render(document.getElementById('root')));
   await page.locator('#ssAndroidPhone').fill('249123456789');await page.locator('#ssAndroidPair').click();
  }else{
   await page.evaluate(()=>window.MyMsgsUI.render(document.getElementById('root')));
   await page.locator('#mm-pair-phone').waitFor({state:'attached'});await page.locator('#mm-pair-phone').evaluate(el=>{for(let d=el.closest('details');d;d=d.parentElement?.closest('details'))d.open=true});
   await page.locator('#mm-pair-phone').fill('249123456789');await page.locator('#mm-pair').click();
  }
  const button=page.locator('[data-pairing-code]'),status=page.locator('[data-pairing-copy-status]');
  await button.waitFor();assert.equal(await button.inputValue(),'ABCD-1234');await button.click();
  await page.waitForFunction(()=>window.__copied==='ABCD-1234');assert.match(await status.textContent(),/تم نسخ/);
  await page.waitForTimeout(1200);assert.match(await status.textContent(),/تم نسخ/,'polling must not reset confirmation');
  await page.evaluate(()=>{window.__mode='fallback';window.__copied=''});await page.locator('[data-pairing-copy]').click();
  assert.equal(await page.evaluate(()=>window.__copied),'ABCD-1234');
  await page.evaluate(()=>{window.__mode='fail'});await button.click();assert.match(await status.textContent(),/تعذّر النسخ/);await page.waitForFunction(()=>{const el=document.querySelector('[data-pairing-code]');return el&&el.selectionStart===0&&el.selectionEnd===el.value.length});
  await page.evaluate(()=>{window.__code='WXYZ-9876';window.__mode='ok'});
  await page.waitForFunction(()=>document.querySelector('[data-pairing-code]')?.value==='WXYZ-9876');
  await button.click();assert.equal(await page.evaluate(()=>window.__copied),'WXYZ-9876');
  await page.evaluate(()=>{window.__pairState='connected'});await page.waitForFunction(()=>!document.querySelector('[data-pairing-code]'));
  console.log('PASS pairing copy',variant,view);await page.close();
 }}finally{await browser.close();server.closeAllConnections?.();await new Promise(r=>server.close(r))}
})().catch(error=>{console.error(error);process.exitCode=1});
