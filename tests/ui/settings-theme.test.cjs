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
test('all themes persist and reload; unsupported values fall back safely',()=>{
 for(const name of ['dark','light','ocean','forest','slate','royal','rose','sand','navy']){
  const h=make();try{
   h.d.querySelector(`[data-theme-choice="${name}"]`).click();
   assert.equal(h.w.localStorage.getItem('bot_ui_theme_v1'),name);
   assert.equal(h.d.documentElement.dataset.theme,name);
   assert.equal(h.d.querySelector(`[data-theme-choice="${name}"]`).getAttribute('aria-pressed'),'true');
  }finally{h.close()}
  const reloaded=make({saved:name});try{assert.equal(reloaded.d.documentElement.dataset.theme,name);assert.equal(reloaded.d.querySelector(`[data-theme-choice="${name}"]`).getAttribute('aria-pressed'),'true')}finally{reloaded.close()}
 }
 const invalid=make({saved:'invalid'});try{assert.equal(invalid.d.documentElement.dataset.theme,'dark')}finally{invalid.close()}
});
test('theme changes in another tab update the selection and storage unavailability is safe',()=>{
 const h=make();try{
  h.w.localStorage.setItem('bot_ui_theme_v1','forest');
  h.w.dispatchEvent(new h.w.StorageEvent('storage',{key:'bot_ui_theme_v1'}));
  assert.equal(h.d.documentElement.dataset.theme,'forest');
  assert.equal(h.d.querySelector('[data-theme-choice="forest"]').getAttribute('aria-pressed'),'true');
  Object.defineProperty(h.w,'localStorage',{get(){throw Error('blocked')}});
  h.w.AppTheme.set('ocean');assert.equal(h.w.AppTheme.get(),'ocean');assert.equal(h.d.documentElement.dataset.theme,'ocean');
 }finally{h.close()}
});
test('legacy surfaces switch dynamically with the selected tab',async()=>{
 const h=make({saved:'light'});try{
  const tabs=h.d.createElement('div');tabs.className='tabs';tabs.innerHTML='<button class="tab act" data-tab="rules"></button><button class="tab" data-tab="replies"></button>';
  h.d.body.prepend(tabs);
  // Recreate the theme script after inserting the page tabs, as on real page load.
  h.w.eval(theme);await tick();assert.equal(h.d.documentElement.dataset.themeSurface,'dark');
  tabs.children[0].classList.remove('act');tabs.children[1].classList.add('act');await tick();
  assert.equal(h.d.documentElement.dataset.themeSurface,'light');
 }finally{h.close()}
});

test('custom palette tokens update and do not leak into built-in themes',()=>{
 const h=make();try{
  assert.equal(h.w.AppTheme.list().length,9);
  h.w.AppTheme.set('royal');assert.equal(h.d.documentElement.dataset.palette,'custom');
  assert.equal(h.d.documentElement.style.getPropertyValue('--card'),'#291c38');
  h.w.AppTheme.set('rose');assert.equal(h.d.documentElement.style.getPropertyValue('--card'),'#34212b');
  h.w.AppTheme.set('light');assert.equal(h.d.documentElement.dataset.palette,'standard');
  assert.equal(h.d.documentElement.style.getPropertyValue('--card'),'');
 }finally{h.close()}
});
