const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../../public/auto-replies.js'),'utf8').replace('window.RepliesUI={render};','window.RepliesUI={render,openEditor};');
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
async function harness({failUploadAt=0,failSaveOnce=false,uploadOutcome=null,realXHR=false,fastStall=false,origin="https://ui.test/",token="test-token"}={}){
 const dom=new JSDOM('<!doctype html><html><body><main id="root"></main><div id="sheetBg"></div><div id="sheet"></div></body></html>',{url:origin,runScripts:'outside-only'});
 const w=dom.window, d=w.document, saved=[], notices=[],uploads=[],revoked=[];let blobN=0;
 const realTimeout=w.setTimeout.bind(w);w.setTimeout=(fn,ms,...args)=>realTimeout(fn,(ms===500||ms===1500)?1:(fastStall&&ms===45000?5:ms),...args);
 w.HTMLMediaElement.prototype.pause=function(){};w.TOKEN=token;w.TAB='replies';w.Q='';w.structuredClone=structuredClone;
 w.esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 w.toast=x=>notices.push(x);w.closeSheet=()=>{};
 w.URL.createObjectURL=()=>`blob:test-${++blobN}`;w.URL.revokeObjectURL=url=>revoked.push(url);
 w.api=async (url,payload)=>{
  if(url==='/api/replies/list')return {replies:[],numbers:[]};
  if(url.startsWith('/api/replies/exclusions'))return {groups:[],blockedChats:[]};
  if(url==='/api/replies/save'){if(failSaveOnce){failSaveOnce=false;throw Error('حفظ تجريبي فشل')}saved.push(payload);return {ok:true}}
  return {};
 };
 class XHR{
  constructor(){this.upload={};this.headers={};this.status=200}
  open(method,url){this.method=method;this.url=url}
  abort(){this.aborted=true}
  setRequestHeader(k,v){this.headers[k]=v}
  send(file){uploads.push({file,headers:this.headers});this.upload.onprogress?.({lengthComputable:true,loaded:1,total:2});queueMicrotask(()=>{
    const attempt=uploads.filter(x=>x.file.name===file.name).length;
    const failure=uploadOutcome?.(file,attempt,uploads.length)||(failUploadAt===uploads.length?{status:500,error:'رفع تجريبي فشل'}:null);
    if(failure?.event==='stall')return;
    if(failure?.event==='network'){this.onerror();return}
    if(failure?.event==='timeout'){this.ontimeout();return}
    if(failure){this.status=failure.status||500;this.responseText=JSON.stringify({error:failure.error||'رفع تجريبي فشل'})}
    else {this.responseText=JSON.stringify({replyContent:'local:/saved/'+file.name})}
    this.onload();
  })}
 }
 if(!realXHR)w.XMLHttpRequest=XHR;w.eval(source);await w.RepliesUI.render(d.getElementById('root'));await tick();
 return {w,d,saved,notices,uploads,revoked,open:rule=>w.RepliesUI.openEditor(rule),close:()=>dom.window.close()};
}
function rule(type,content,other={}){return {id:'r1',trigger:'hello',triggerType:'exact',replyType:type,replyContent:JSON.stringify(content),target:'all',scope:'both',isActive:true,...other}}
function change(w,el){el.dispatchEvent(new w.Event('change',{bubbles:true}))}
function submit(w,d){d.querySelector('#arForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}))}
function files(input,items){Object.defineProperty(input,'files',{configurable:true,value:items})}

test('album multiple selection, saved media, ordering, progress, failed upload and retry',async()=>{
 const h=await harness({failUploadAt:2}),{w,d}=h;
 try{
  h.open(rule('album',{caption:'قديم',items:[{type:'image',ref:'local:/saved/old.jpg',caption:'قديم أ'}, {type:'video',ref:'https://example.org/a.mp4',caption:'قديم ب'}]}));await tick();
  assert.equal(d.querySelectorAll('[data-album-item]').length,2);
  const input=d.querySelector('#arAlbumFiles');assert.equal(input.multiple,true);
  files(input,[new w.File(['a'],'new.jpg',{type:'image/jpeg'}),new w.File(['b'],'new.mp4',{type:'video/mp4'})]);change(w,input);
  assert.equal(d.querySelectorAll('[data-album-item]').length,4);assert.match(d.querySelector('#arAlbumCount').textContent,/4/);
  let rows=d.querySelectorAll('[data-album-item]');assert.ok(rows[2].querySelector('img'));assert.ok(rows[3].querySelector('video'));
  rows[3].querySelector('.al-up').click();rows=d.querySelectorAll('[data-album-item]');assert.equal(rows[2].querySelector('.al-type').value,'video');
  rows[2].querySelector('.al-cap').value='فيديو جديد';submit(w,d);await tick();await tick();await tick();await tick();
  assert.equal(h.uploads.length,3);assert.equal(h.saved.length,1);
  assert.deepEqual(h.uploads.map(x=>x.file.name),['new.mp4','new.jpg','new.jpg']);
  const payload=JSON.parse(h.saved[0].replyContent);assert.deepEqual(payload.items.map(x=>x.ref),['local:/saved/old.jpg','https://example.org/a.mp4','local:/saved/new.mp4','local:/saved/new.jpg']);
  assert.equal(payload.items[0].caption,'قديم أ');assert.equal(payload.items[2].caption,'فيديو جديد');
  assert.equal(h.uploads[0].headers['content-type'],'application/octet-stream');assert.ok(h.revoked.length>=2);
 }finally{h.close()}
});

test('album limit, add link, delete and saved edits keep editor on save error',async()=>{
 const h=await harness({failSaveOnce:true}),{w,d}=h;
 try{
  const original={items:[{type:'image',ref:'https://example.org/a.jpg',caption:'أ'},{type:'image',ref:'https://example.org/b.jpg',caption:'ب'}]};
  h.open(rule('album',original));await tick();
  const picker=d.querySelector('#arAlbumFiles');files(picker,Array.from({length:29},(_,i)=>new w.File(['x'],`${i}.jpg`,{type:'image/jpeg'})));change(w,picker);
  assert.equal(d.querySelectorAll('[data-album-item]').length,2);assert.ok(h.notices.some(x=>x.includes('الحد 30')));
  d.querySelector('#arAddAlbumItem').click();let rows=d.querySelectorAll('[data-album-item]');assert.equal(rows.length,3);
  rows[2].querySelector('.al-url').value='https://example.org/c.jpg';change(w,rows[2].querySelector('.al-url'));
  rows[1].querySelector('.al-remove').click();submit(w,d);await tick();
  assert.equal(h.saved.length,0);assert.equal(d.querySelectorAll('[data-album-item]').length,2);assert.equal(d.querySelector('#arSave').disabled,false);
  submit(w,d);await tick();assert.deepEqual(JSON.parse(h.saved[0].replyContent).items.map(x=>x.ref),['https://example.org/a.jpg','https://example.org/c.jpg']);
 }finally{h.close()}
});

test('button settings and step image survive editing, layout changes and repeated add events',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  const config={text:'اختر',buttonStyle:'stacked',inThreadButtonsLimit:1,dividerIndices:[1,4],listTitle:'قائمة',buttonTitle:'فتح',entries:[{label:'أ',id:'legacy',next:'s1'}],steps:{s1:{title:'خطوة',text:'نص الخطوة',imageRef:'local:/saved/step.jpg',entries:[{label:'رجوع',value:'رد',type:'quick'}]}}};
  h.open(rule('button_quick',config,{imageRef:'local:/saved/head.jpg'}));await tick();
  assert.equal(d.querySelector('input[name="arBtnStyle"]:checked').value,'stacked');assert.ok(d.querySelector('#arReplyImagePreview img'));
  assert.equal(d.querySelector('.br-value').value,'legacy');assert.equal(d.querySelector('.br-next').value,'s1');
  d.querySelector('#arAddRow').click();d.querySelector('#arAddRow').click();assert.equal(d.querySelectorAll('#arTypeFields > .ar-btn-rows [data-btn-row]').length,3);
  const rows=d.querySelectorAll('#arTypeFields > .ar-btn-rows [data-btn-row]');rows[1].querySelector('.br-label').value='ب';rows[2].querySelector('.br-label').value='ج';
  const legacy=d.querySelector('input[name="arBtnKind"][value="template"]');legacy.checked=true;change(w,legacy);
  const modern=d.querySelector('input[name="arBtnKind"][value="modern"]');modern.checked=true;change(w,modern);
  assert.equal(d.querySelector('#arLayoutSummary').textContent,'زر واحد داخل الرسالة · عدد مخصص: 1');
  submit(w,d);await tick();assert.equal(h.saved.length,1);
  const out=JSON.parse(h.saved[0].replyContent);assert.equal(out.buttonStyle,'stacked');assert.equal(out.inThreadButtonsLimit,1);assert.deepEqual(out.dividerIndices,[1,4]);
  assert.equal(out.listTitle,'قائمة');assert.equal(out.buttonTitle,'فتح');assert.equal(out.steps.s1.imageRef,'local:/saved/step.jpg');assert.equal(out.entries[0].value,'legacy');assert.equal(out.entries[0].next,'s1');assert.equal(h.saved[0].imageRef,'local:/saved/head.jpg');
 }finally{h.close()}
});

test('type switching does not duplicate rich type click handlers',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  h.open(rule('text','text'));await tick();const type=d.querySelector('#arType');
  for(let i=0;i<3;i++){type.value='poll';change(w,type);d.querySelector('#arAddPollOpt').click();assert.equal(d.querySelectorAll('[data-poll-opt]').length,3);type.value='text';change(w,type)}
  type.value='poll';change(w,type);d.querySelector('#arAddPollOpt').click();assert.equal(d.querySelectorAll('[data-poll-opt]').length,3);d.querySelector('[data-poll-del]').click();assert.equal(d.querySelectorAll('[data-poll-opt]').length,2);
  type.value='album';change(w,type);d.querySelector('#arAddAlbumItem').click();assert.equal(d.querySelectorAll('[data-album-item]').length,1);d.querySelector('.al-remove').click();assert.equal(d.querySelectorAll('[data-album-item]').length,0);
 }finally{h.close()}
});

test('all modern layouts match stored values, and blank rows survive adding steps',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  h.open(rule('button_quick',{text:'choose',entries:[{label:'one',value:'1'}]}));await tick();
  const presets=[...d.querySelectorAll('input[name="arBtnStyle"]')].map(x=>x.value);
  assert.deepEqual(presets,['auto','compact','split','stacked','sheet']);
  d.querySelector('#arAddRow').click();d.querySelector('#arAddStep').click();
  assert.equal(d.querySelectorAll('#arTypeFields > .ar-btn-rows [data-btn-row]').length,2);
  const addedStep=d.querySelector('#arSteps .ar-step');addedStep.querySelector('.st-title').value='new';addedStep.querySelector('.st-title').dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.match(d.querySelector('#arTypeFields > .ar-btn-rows .br-next').textContent,/new/);
  for(let i=0;i<10;i++)d.querySelector('#arAddRow').click();assert.equal(d.querySelectorAll('#arTypeFields > .ar-btn-rows [data-btn-row]').length,10);
  const legacy=d.querySelector('input[name="arBtnKind"][value="template"]');legacy.checked=true;change(w,legacy);d.querySelector('#arAddRow').click();
  assert.equal(d.querySelectorAll('#arTypeFields > .ar-btn-rows [data-btn-row]').length,10);assert.ok(h.notices.some(x=>x.includes('الحد 3')));
 }finally{h.close()}
});

test('carousel add and remove keep selected image files and only add one row per click',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  h.open(rule('carousel',{caption:'x',cards:[{title:'a',body:'a',buttons:[{label:'ok',value:'x',type:'quick_reply'}]},{title:'b',body:'b',buttons:[{label:'ok',value:'x',type:'quick_reply'}]}]}));await tick();
  const first=d.querySelector('.ar-carousel-card');const input=first.querySelector('.cc-image-file');const file=new w.File(['x'],'one.jpg',{type:'image/jpeg'});files(input,[file]);change(w,input);
  d.querySelector('#arAddCard').click();assert.equal(d.querySelectorAll('.ar-carousel-card').length,3);assert.equal(first.querySelector('.cc-image-file').files[0],file);
  first.querySelector('.cc-add-btn').click();first.querySelector('.cc-add-btn').click();assert.equal(first.querySelectorAll('[data-btn-row]').length,3);
  d.querySelectorAll('.ar-carousel-card')[2].querySelector('.cc-remove').click();assert.equal(d.querySelectorAll('.ar-carousel-card').length,2);assert.equal(first.querySelector('.cc-image-file').files[0],file);
 }finally{h.close()}
});

test('accepts a 30-file batch and shows saved local video thumbnail',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  h.open(rule('album',{items:[]}));await tick();const picker=d.querySelector('#arAlbumFiles');
  files(picker,Array.from({length:30},(_,i)=>new w.File(['x'],`photo${i}.jpg`,{type:'image/jpeg'})));change(w,picker);
  assert.equal(d.querySelectorAll('[data-album-item]').length,30);assert.equal(d.querySelector('#arAlbumCount').textContent,'30 / 30');
  d.querySelector('#arAddAlbumItem').click();assert.equal(d.querySelectorAll('[data-album-item]').length,30);
  d.querySelector('#arCancel').click();
  h.open(rule('album',{items:[{type:'video',ref:'local:/saved/old.mp4'},{type:'image',ref:'local:/saved/old.jpg'}]}));await tick();
  assert.match(d.querySelector('[data-album-item] video').getAttribute('src'),/\/api\/replies\/video-preview\?/);
  assert.match(d.querySelectorAll('[data-album-item]')[1].querySelector('img').getAttribute('src'),/\/api\/replies\/image\?/);
 }finally{h.close()}
});

test('preview is hidden, interactive button steps work and policy round trips',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  const long='نص طويل 🙂 '.repeat(300);h.open(rule('button_quick',{text:'اختر',entries:[{label:'فتح',value:long,next:'s1'}],steps:{s1:{title:'خطوة',text:'داخل',entries:[{label:'إجابة',value:long}]}}},{dailyLimit:4,perUserLimit:2,perUserWindowHours:4,deleteAfterSec:30,scheduleDays:[1],scheduleTimeZone:'UTC'}));await tick();
  const p=d.querySelector('#arPreview'),toggle=d.querySelector('#arPreviewToggle');assert.equal(p.hidden,true);toggle.click();assert.equal(p.hidden,false);assert.match(p.textContent,/لا إرسال/);
  p.querySelector('[data-pv="entry"]').click();assert.match(p.textContent,/داخل/);p.querySelector('[data-pv="entry"]').click();assert.match(p.textContent,/نص طويل/);
  toggle.click();assert.equal(p.hidden,true);toggle.click();assert.match(p.textContent,/اختر/);
  assert.equal(d.querySelector('.br-value').value,long);assert.equal(d.querySelector('#arDaily').value,'4');assert.equal(d.querySelector('#arWindow').value,'4');
  submit(w,d);await tick();assert.equal(h.saved.length,1);assert.equal(h.saved[0].deleteAfterSec,'30');assert.equal(h.saved[0].scheduleTimeZone,'UTC');assert.deepEqual(Array.from(h.saved[0].scheduleDays),[1]);assert.equal(JSON.parse(h.saved[0].replyContent).entries[0].value,long);
 }finally{h.close()}
});
test('album preview navigates, video is kept during live update, and preview blob is revoked',async()=>{
 const h=await harness(),{w,d}=h;
 try{
  h.open(rule('album',{caption:'أ',items:[{type:'image',ref:'https://example.org/a.jpg'},{type:'video',ref:'https://example.org/b.mp4'}]}));await tick();
  d.querySelector('#arPreviewToggle').click();assert.ok(d.querySelector('#arPreview img'));d.querySelector('[data-pv="album-next"]').click();let vid=d.querySelector('#arPreview video');assert.ok(vid);
  let cap=d.querySelector('#arAlbumCaption');cap.value='جديد';cap.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelector('#arPreview video'),vid);assert.match(d.querySelector('#arPreview').textContent,/جديد/);
  d.querySelector('#arCancel').click();h.open(rule('video_msg',{ref:'',caption:'x'}));await tick();const f=d.querySelector('#arVidFile');files(f,[new w.File(['x'],'x.mp4',{type:'video/mp4'})]);change(w,f);d.querySelector('#arPreviewToggle').click();const url=d.querySelector('#arPreview video').getAttribute('src');d.querySelector('#arPreviewToggle').click();assert.ok(h.revoked.includes(url));
 }finally{h.close()}
});
test('every selectable type opens its preview without exceptions',async()=>{
 const h=await harness(),{w,d}=h;let errors=[];w.addEventListener('error',ev=>errors.push(ev.error||ev.message));
 try{h.open(rule('text','hello'));await tick();d.querySelector('#arPreviewToggle').click();const select=d.querySelector('#arType');for(const opt of select.options){select.value=opt.value;change(w,select);assert.equal(d.querySelector('#arPreview').hidden,false, opt.value);assert.match(d.querySelector('#arPreview').textContent,/لا إرسال/,opt.value)}assert.deepEqual(errors,[])}finally{h.close()}
});


test('failed file is retried automatically, later files proceed, and already uploaded files are not repeated',async()=>{
 const h=await harness({uploadOutcome:(file,n)=>file.name==='b.jpg'&&n===1?{event:'network'}:null}),{w,d}=h;
 try{
  h.open(rule('album',{items:[]}));await tick();const picker=d.querySelector('#arAlbumFiles');
  files(picker,['a.jpg','b.jpg','c.jpg','d.jpg'].map(name=>new w.File(['x'],name,{type:'image/jpeg'})));change(w,picker);
  submit(w,d);await tick();await tick();await tick();await tick();
  assert.deepEqual(h.uploads.map(x=>x.file.name),['a.jpg','b.jpg','c.jpg','d.jpg','b.jpg']);assert.equal(h.saved.length,1);
  assert.deepEqual(JSON.parse(h.saved[0].replyContent).items.map(x=>x.ref),['local:/saved/a.jpg','local:/saved/b.jpg','local:/saved/c.jpg','local:/saved/d.jpg']);
 }finally{h.close()}
});

test('permanent upload failure preserves file names and subsequent save only retries missing files',async()=>{
 const h=await harness({uploadOutcome:(file,n)=>file.name==='b.jpg'&&n===1?{status:400,error:'صيغة غير صالحة'}:null}),{w,d}=h;
 try{
  h.open(rule('album',{items:[]}));await tick();const picker=d.querySelector('#arAlbumFiles');
  files(picker,['a.jpg','b.jpg','c.jpg'].map(name=>new w.File(['x'],name,{type:'image/jpeg'})));change(w,picker);submit(w,d);await tick();await tick();
  assert.deepEqual(h.uploads.map(x=>x.file.name),['a.jpg','b.jpg','c.jpg']);assert.equal(h.saved.length,0);
  const rows=d.querySelectorAll('[data-album-item]');assert.match(rows[1].querySelector('.al-upload-status').textContent,/b.jpg.*صيغة غير صالحة/);
  assert.equal(rows[1]._albumFile.name,'b.jpg');assert.equal(rows[0]._albumFile,null);assert.equal(rows[2]._albumFile,null);
  assert.match(d.querySelector('#arAlbumProgress').textContent,/b.jpg/);assert.equal(d.querySelector('#arSave').disabled,false);
  submit(w,d);await tick();await tick();assert.deepEqual(h.uploads.map(x=>x.file.name),['a.jpg','b.jpg','c.jpg','b.jpg']);assert.equal(h.saved.length,1);
  assert.deepEqual(JSON.parse(h.saved[0].replyContent).items.map(x=>x.ref),['local:/saved/a.jpg','local:/saved/b.jpg','local:/saved/c.jpg']);
 }finally{h.close()}
});

test('repeated timeouts are bounded, keep pending file and retry only it on next save',async()=>{
 const h=await harness({uploadOutcome:(file,n)=>file.name==='stuck.jpg'&&n<=3?{event:'timeout'}:null}),{w,d}=h;
 try{
  h.open(rule('album',{items:[]}));await tick();const picker=d.querySelector('#arAlbumFiles');
  files(picker,['stuck.jpg','ok.jpg'].map(name=>new w.File(['x'],name,{type:'image/jpeg'})));change(w,picker);submit(w,d);
  for(let i=0;i<8;i++)await tick();
  assert.deepEqual(h.uploads.map(x=>x.file.name),['stuck.jpg','ok.jpg','stuck.jpg','stuck.jpg']);assert.equal(h.saved.length,0);
  assert.match(d.querySelector('.al-upload-status').textContent,/stuck.jpg.*مهلة/);assert.match(d.querySelector('#arAlbumProgress').textContent,/حفظ/);
  submit(w,d);await tick();await tick();assert.deepEqual(h.uploads.map(x=>x.file.name),['stuck.jpg','ok.jpg','stuck.jpg','stuck.jpg','stuck.jpg']);assert.equal(h.saved.length,1);
 }finally{h.close()}
});

test('if saving the rule fails after upload, next save uses stored references without uploading again',async()=>{
 const h=await harness({failSaveOnce:true}),{w,d}=h;
 try{
  h.open(rule('album',{items:[]}));await tick();const picker=d.querySelector('#arAlbumFiles');files(picker,['a.jpg','b.jpg'].map(name=>new w.File(['x'],name,{type:'image/jpeg'})));change(w,picker);
  submit(w,d);await tick();await tick();assert.equal(h.saved.length,0);assert.equal(h.uploads.length,2);
  submit(w,d);await tick();await tick();assert.equal(h.uploads.length,2);assert.equal(h.saved.length,1);
 }finally{h.close()}
});


test('real HTTP uploads resume failed item through authenticated reply upload route',async()=>{
 const http=require('node:http'),os=require('node:os'),fsp=require('node:fs/promises');
 const tmp=await fsp.mkdtemp(path.join(os.tmpdir(),'album-http-')),before=process.cwd(),oldEnv=process.env.BOT_EXTERNAL_DEPS_DIR;
 let server,h;
 try{
  process.env.BOT_EXTERNAL_DEPS_DIR=tmp;process.chdir(tmp);
  const {registerWebApp}=await import('../../dist/webapp.mjs');
  const {tokenForUser}=await import('../../dist/webapp-auth.mjs');
  const {createAutoReplyWebService,validateWebReply}=await import('../../dist/auto-reply-web.mjs');
  const svc=createAutoReplyWebService({}),seen=[];
  const replyService={...svc,async upload(uid,data){seen.push(data.name);if(data.name==='b.jpg'&&seen.filter(x=>x==='b.jpg').length===1){const err=Error('مشكلة مؤقتة في الخادم');err.status=503;throw err}return svc.upload(uid,data)}};
  const routes=new Map();registerWebApp({get(){},post(route,...handlers){routes.set(route,handlers)},use(){}},{replyService});
  const middleware=routes.get('/api/replies/upload');assert.equal(middleware.length,3);
  server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');req.query=Object.fromEntries(u.searchParams);res.status=function(code){this.statusCode=code;return this};res.json=function(data){this.setHeader('content-type','application/json');this.end(JSON.stringify(data))};let i=0;const next=err=>{if(err){res.statusCode=500;return res.end('error')}const fn=middleware[i++];if(fn)Promise.resolve(fn(req,res,next)).catch(()=>{res.statusCode=500;res.end('error')})};next()});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}/`,token=tokenForUser('album-owner');
  h=await harness({realXHR:true,origin,token});const {w,d}=h;h.open(rule('album',{items:[]}));await tick();
  const picker=d.querySelector('#arAlbumFiles');files(picker,[new w.File(['first'],'a.jpg',{type:'image/jpeg'}),new w.File(['second'],'b.jpg',{type:'image/jpeg'}),new w.File(['third'],'c.jpg',{type:'image/jpeg'})]);change(w,picker);submit(w,d);
  for(let i=0;i<200&&h.saved.length===0;i++)await tick();
  assert.deepEqual(seen,['a.jpg','b.jpg','c.jpg','b.jpg']);assert.equal(h.saved.length,1);
  const validated=validateWebReply('album-owner',h.saved[0]),items=JSON.parse(validated.replyContent).items;
  assert.deepEqual(await Promise.all(items.map(x=>fsp.readFile(x.ref.slice(6),'utf8'))),['first','second','third']);
 }finally{h?.close();if(server)await new Promise(resolve=>server.close(resolve));process.chdir(before);if(oldEnv===undefined)delete process.env.BOT_EXTERNAL_DEPS_DIR;else process.env.BOT_EXTERNAL_DEPS_DIR=oldEnv;await fsp.rm(tmp,{recursive:true,force:true})}
});


test('stalled upload is aborted and retries without reuploading successful files',async()=>{
 const h=await harness({fastStall:true,uploadOutcome:(file,attempt)=>file.name==='stuck.jpg'&&attempt===1?{event:'stall'}:null}),{w,d}=h;
 try{
  h.open(rule('album',{items:[]}));await tick();const picker=d.querySelector('#arAlbumFiles');
  files(picker,[new w.File(['a'],'good.jpg',{type:'image/jpeg'}),new w.File(['b'],'stuck.jpg',{type:'image/jpeg'})]);change(w,picker);submit(w,d);
  for(let i=0;i<30&&h.saved.length===0;i++)await tick();
  assert.deepEqual(h.uploads.map(x=>x.file.name),['good.jpg','stuck.jpg','stuck.jpg']);assert.equal(h.saved.length,1);
 }finally{h.close()}
});
