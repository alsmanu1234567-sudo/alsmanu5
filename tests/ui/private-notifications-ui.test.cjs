const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,40));
test('notification permission, device subscribe, test and unsubscribe are explicitly controlled',async()=>{
 const dom=new JSDOM('<!doctype html><html><body><main id="view"></main></body></html>',{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,calls=[];let current=null,remote=false,requested=0,unsubscribed=0;
 Object.defineProperty(w,'isSecureContext',{value:true});w.PushManager=function(){};w.Notification={permission:'default',requestPermission(){requested++;this.permission='granted';return Promise.resolve('granted')}};
 const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fake',options:{},toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}}},async unsubscribe(){unsubscribed++;current=null;return true}};
 const registration={pushManager:{async getSubscription(){return current},async subscribe(opts){assert.equal(opts.userVisibleOnly,true);current=subscription;return current}},async update(){}};
 Object.defineProperty(w.navigator,'serviceWorker',{value:{async getRegistration(){return registration},async register(){return registration},ready:Promise.resolve(registration)}});
 w.fetch=async(url,opts={})=>{const endpoint=String(url).split('/').pop();calls.push({endpoint,opts});let body={};if(endpoint==='key')body={publicKey:'A'.repeat(87)};else if(endpoint==='subscribe'){remote=true;body={enabled:true}}else if(endpoint==='unsubscribe'){remote=false;body={enabled:false}}else if(endpoint==='status')body={enabled:remote};else if(endpoint==='test')body={sent:true};return {ok:true,json:async()=>body}};
 try{
  w.eval(fs.readFileSync(path.join(process.env.UI_ROOT||path.join(__dirname,'../../public'),'settings-web.js'),'utf8'));w.SettingsUI.render(w.document.querySelector('#view'));await tick();const d=w.document;
  assert.equal(requested,0,'permission must not be requested while rendering');assert.equal(d.querySelector('#settings-notification-toggle').disabled,false);assert.match(d.querySelector('#settings-notification-status').textContent,/متوقفة/);
  d.querySelector('#settings-notification-toggle').click();assert.equal(requested,1,'permission request starts during user gesture');await tick();assert.equal(remote,true);assert.equal(d.querySelector('#settings-notification-toggle').getAttribute('aria-pressed'),'true');assert.equal(d.querySelector('#settings-notification-test').hidden,false);
  d.querySelector('#settings-notification-test').click();await tick();assert.ok(calls.some(x=>x.endpoint==='test'));
  d.querySelector('#settings-notification-toggle').click();await tick();assert.equal(remote,false);assert.equal(unsubscribed,1);assert.equal(d.querySelector('#settings-notification-toggle').getAttribute('aria-pressed'),'false');
 }finally{w.close()}
});
