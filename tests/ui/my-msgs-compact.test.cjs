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
