const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const src=file=>fs.readFileSync(path.join(__dirname,'../../public',file),'utf8');
const tick=()=>new Promise(r=>setTimeout(r,15));
test('message features and Truecaller stay folded but their controls still work',async()=>{
 const dom=new JSDOM('<!doctype html><html><body><div id="view"></div></body></html>',{url:'https://site.example/',runScripts:'outside-only'});
 const w=dom.window,calls=[];w.toast=()=>{};w.confirm=()=>true;
 w.fetch=async(url,opts={})=>{calls.push({url:String(url),body:opts.body?JSON.parse(opts.body):null});let d={};
 if(String(url).startsWith('/api/my-msgs/overview'))d={numbers:[{number:'123'}],features:[{id:'one',name:'ميزة تجريبية',help:'مساعدة',command:'/old',enabled:true}],customCodes:[]};
 if(String(url)==='/api/my-msgs/truecaller')d={status:{linked:false}};
 return {ok:true,json:async()=>d};};
 try{w.eval(src('number-info-web.js'));w.eval(src('my-msgs-web.js'));w.MyMsgsUI.render(w.document.querySelector('#view'));await tick();await tick();
  const d=w.document,feature=d.querySelector('#mm-cmd-0').closest('details');assert.ok(feature);assert.equal(feature.open,false);
  const tc=d.querySelector('#ni-tc-fold');assert.ok(tc);assert.equal(tc.open,false);assert.equal(calls.some(c=>c.url==='/api/my-msgs/truecaller'),false);
  feature.open=true;d.querySelector('#mm-cmd-0').value='/new';d.querySelector('[data-feature="0"]').click();await tick();await tick();
  assert.deepEqual(calls.find(c=>c.url==='/api/my-msgs/feature').body,{phone:'123',id:'one',command:'/new',enabled:true});
  const tc2=d.querySelector('#ni-tc-fold');tc2.open=true;tc2.dispatchEvent(new w.Event('toggle'));await tick();assert.ok(d.querySelector('#ni-tc-selftest'));
 }finally{w.close()}
});

test('reaction copy group picker searches and saves the selected number-scoped IDs',async()=>{
 const dom=new JSDOM('<!doctype html><html><body><div id="view"></div></body></html>',{url:'https://site.example/',runScripts:'outside-only'});
 const w=dom.window,calls=[];w.toast=()=>{};
 w.fetch=async(url,opts={})=>{let u=String(url);calls.push({url:u,body:opts.body?JSON.parse(opts.body):null});let d={};
  if(u.startsWith('/api/my-msgs/overview'))d={numbers:[{number:'123'}],features:[],customCodes:[],reactCopy:{enabled:true,emoji:'📌'}};
  else if(u.startsWith('/api/my-msgs/groups?'))d={groups:[{id:'111@g.us',subject:'مجموعة الأصدقاء'},{id:'222@g.us',subject:'مجموعة العمل'}],fetched:true,scoped:true,phone:'123'};
  return {ok:true,json:async()=>d};};
 try{w.eval(src('my-msgs-web.js'));w.MyMsgsUI.render(w.document.querySelector('#view'));await tick();await tick();
  const d=w.document;d.querySelector('#mm-rc-from').closest('details').open=true;
  assert.equal(d.querySelector('#mm-rc-from').type,'hidden');
  d.querySelector('#mm-rc-from-pick').click();await tick();assert.equal(d.querySelectorAll('#mm-rc-from-list button').length,2);
  const search=d.querySelector('#mm-rc-from-search');search.value='الأصدقاء';search.dispatchEvent(new w.Event('input'));
  assert.equal(d.querySelectorAll('#mm-rc-from-list button').length,1);d.querySelector('#mm-rc-from-list button').click();
  assert.equal(d.querySelector('#mm-rc-from').value,'111@g.us');assert.match(d.querySelector('#mm-rc-from-selected').textContent,/الأصدقاء/);
  d.querySelector('#mm-rc-to-pick').click();await tick();d.querySelector('#mm-rc-to-list [data-group-id="222@g.us"]').click();
  d.querySelector('#mm-rc-save').click();await tick();
  const call=calls.find(c=>c.url==='/api/my-msgs/react-copy');assert.equal(call.body.phone,'123');assert.equal(call.body.from,'111@g.us');assert.equal(call.body.to,'222@g.us');
  assert.ok(calls.filter(c=>c.url.startsWith('/api/my-msgs/groups?')).every(c=>c.url.endsWith('phone=123')));
 }finally{w.close()}
});

test('picker rejects an old unscoped bot response instead of showing another number groups',async()=>{
 const dom=new JSDOM('<!doctype html><html><body><div id="view"></div></body></html>',{url:'https://site.example/',runScripts:'outside-only'}),w=dom.window;w.toast=()=>{};
 w.fetch=async url=>({ok:true,json:async()=>String(url).startsWith('/api/my-msgs/overview')?{numbers:[{number:'123'}],features:[],customCodes:[],reactCopy:{to:'saved@g.us'}}:String(url).startsWith('/api/my-msgs/groups?')?{groups:[{id:'other@g.us',subject:'Wrong account'}]}:{}});
 try{w.eval(src('my-msgs-web.js'));w.MyMsgsUI.render(w.document.querySelector('#view'));await tick();await tick();
  w.document.querySelector('#mm-rc-to-pick').click();await tick();assert.match(w.document.querySelector('#mm-rc-to-status').textContent,/حدّث البوت/);
  assert.equal(w.document.querySelector('#mm-rc-to-list').textContent,'');assert.equal(w.document.querySelector('#mm-rc-to').value,'saved@g.us');
 }finally{w.close()}
});
