const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const theme=fs.readFileSync(path.join(__dirname,'../../public/theme.js'),'utf8');
const settings=fs.readFileSync(path.join(__dirname,'../../public/settings-web.js'),'utf8');
const tick=()=>new Promise(r=>setTimeout(r,5));
function make({saved='',delayOverview=false}={}){
 const dom=new JSDOM('<!doctype html><html><head><meta name="theme-color" content="#171331"></head><body><main id="view"></main></body></html>',{url:'https://site.example/app/',runScripts:'outside-only'});
 const w=dom.window,d=w.document,calls=[];let resolveOverview;
 w.TAB='settings';w.alert=()=>{};w.confirm=()=>true;
 if(saved)w.localStorage.setItem('bot_ui_theme_v1',saved);
 w.fetch=async url=>{const p=String(url);calls.push(p);let data={};
  if(p.endsWith('/overview')){if(delayOverview)await new Promise(resolve=>resolveOverview=resolve);data={counts:{replies:2},githubConfigured:true};}
  else if(p.endsWith('/schedule'))data={enabled:false,kinds:[]};
  else if(p.endsWith('/repos'))data=[{name:'owner/data',private:true,defaultBranch:'main'}];
  return {ok:true,json:async()=>data};
 };
 w.eval(theme);w.eval(settings);w.SettingsUI.render(d.querySelector('#view'));
 return {w,d,calls,release:()=>resolveOverview?.(),close:()=>w.close()};
}
test('settings starts compact, themes persist locally, and backup opens then returns',async()=>{
 const h=make(),{w,d,calls}=h;try{
  assert.equal(calls.length,0);assert.equal(d.querySelector('#bk-repo'),null);
  assert.equal(d.querySelector('[data-theme-choice="dark"]').getAttribute('aria-pressed'),'true');
  d.querySelector('[data-theme-choice="light"]').click();
  assert.equal(d.documentElement.dataset.theme,'light');assert.equal(w.localStorage.getItem('bot_ui_theme_v1'),'light');
  assert.equal(d.querySelector('[data-theme-choice="light"]').getAttribute('aria-pressed'),'true');
  d.querySelector('#settings-open-backup').click();await tick();await tick();
  assert.ok(d.querySelector('#bk-repo'));assert.equal(d.querySelector('#bk-repo').value,'owner/data');assert.ok(d.querySelector('#sc-save'));
  d.querySelector('#settings-back').click();assert.ok(d.querySelector('#settings-open-backup'));assert.equal(d.querySelector('#bk-repo'),null);
  d.querySelector('[data-theme-choice="dark"]').click();assert.equal(w.localStorage.getItem('bot_ui_theme_v1'),'dark');
 }finally{h.close()}
 const restored=make({saved:'light'});try{assert.equal(restored.d.documentElement.dataset.theme,'light');assert.equal(restored.d.querySelector('[data-theme-choice="light"]').getAttribute('aria-pressed'),'true')}finally{restored.close()}
});
test('leaving backup during loading does not bring the screen back or fetch schedules',async()=>{
 const h=make({delayOverview:true}),{d,calls}=h;try{
  d.querySelector('#settings-open-backup').click();await tick();assert.ok(d.querySelector('#settings-back'));
  d.querySelector('#settings-back').click();h.release();await tick();await tick();
  assert.ok(d.querySelector('#settings-open-backup'));assert.equal(d.querySelector('#bk-repo'),null);
  assert.equal(calls.some(x=>x.endsWith('/schedule')),false);
 }finally{h.close()}
});
test('leaving settings for another tab during loading does not overwrite it',async()=>{
 const h=make({delayOverview:true}),{w,d}=h;try{
  d.querySelector('#settings-open-backup').click();await tick();
  w.TAB='replies';d.querySelector('#view').innerHTML='<p id="other-tab">Other tab</p>';
  h.release();await tick();await tick();assert.ok(d.querySelector('#other-tab'));assert.equal(d.querySelector('#bk-repo'),null);
 }finally{h.close()}
});
