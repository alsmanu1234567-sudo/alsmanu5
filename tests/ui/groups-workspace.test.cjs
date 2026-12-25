const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../../dist/webapp.mjs'),'utf8');
const render=source.slice(source.indexOf('function renderGroups(v){'),source.indexOf('\nfunction openGroupChat('));
const invitation=source.slice(source.indexOf('function openGroupInviteBox(){'),source.indexOf('\nasync function grAddByInvite'));
function setup(){
 const dom=new JSDOM('<!doctype html><html><body><div id="view"></div></body></html>',{url:'https://site.example',runScripts:'outside-only'}),w=dom.window;
 w.eval(`var ST={numbers:['249912345678'],groups:[{id:'1@g.us',name:'مجموعة <الاختبار>',phoneNumber:'+249912345678',members:0},{id:'2@g.us',name:'الثانية',phoneNumber:'999',members:5}],groupsPinned:[],waConnected:true};var GROUP_FILTER='all',GROUPS_LOADING=false,GROUPS_ERROR='';var calls=[];
 function esc(x){return String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}function filt(x){return x}function lazyPics(){}function refreshGroups(){}function openGroupChat(id){calls.push(['chat',id])}function openGroupDetails(id){calls.push(['details',id])}function toast(){} async function api(path,body){calls.push([path,body]);return {pinned:[body.groupId]}}function render(){renderGroups(document.getElementById('view'))}
 ${render}\n${invitation}\nrender();`);
 return {w,d:w.document,close:()=>w.close()};
}
test('compact group summary keeps counts and connection state',()=>{
 const h=setup();try{const {w,d}=h;const bar=d.querySelector('.gg-hero-compact');assert.ok(bar);assert.match(bar.textContent,/مجموعاتك/);assert.match(bar.textContent,/2/);assert.match(bar.textContent,/1 جاهزة/);assert.match(bar.textContent,/1 تنبيه/);assert.match(bar.textContent,/متصل/);assert.equal(bar.querySelector('h2'),null);w.ST.waConnected=false;w.render();assert.match(d.querySelector('.gg-hero-compact').textContent,/غير متصل/);assert.match(d.querySelector('.gg-hero-compact').textContent,/0 جاهزة/)}finally{h.close()}
});
test('group cards normalize phones, show zero members, and expand accessibly without affecting pin',async()=>{
 const h=setup();try{const {w,d}=h,c=d.querySelector('[data-card="1@g.us"]');assert.ok(c);
  assert.equal(c.querySelector('.gc-name').textContent,'مجموعة <الاختبار>');assert.match(c.querySelector('.gc-count').textContent,/0/);assert.equal(c.querySelector('.gc-phone').textContent,'+249912345678');assert.match(c.querySelector('.gc-status').textContent,/جاهزة/);
  const toggle=c.querySelector('[data-toggle]'),body=c.querySelector('.gc-body');assert.equal(body.hidden,true);toggle.click();assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.equal(body.hidden,false);
  c.querySelector('[data-act="chat"]').click();assert.deepEqual(Array.from(w.calls[0]),['chat','1@g.us']);
  c.querySelector('[data-pin]').click();await new Promise(r=>setTimeout(r,5));assert.equal(d.querySelector('[data-card="1@g.us"] [data-pin]').classList.contains('on'),true);
  d.querySelector('[data-gfilter="attention"]').click();assert.equal(d.querySelectorAll('.gc-card').length,1);assert.equal(d.querySelector('.gc-card').dataset.card,'2@g.us');
 }finally{h.close()}
});
test('add-by-invite is available even without saved groups and formats account options',()=>{
 const h=setup();try{const {w,d}=h;w.ST.groups=[];w.ST.numbers=['+249912345678','249900000000'];w.render();assert.equal(d.querySelectorAll('.gc-card').length,0);d.querySelector('[data-add-group-invite]').click();assert.ok(d.querySelector('#grInviteIn'));assert.deepEqual(Array.from(d.querySelectorAll('#grPhoneSel option'),x=>x.value),['249912345678','249900000000']);}
 finally{h.close()}
});
