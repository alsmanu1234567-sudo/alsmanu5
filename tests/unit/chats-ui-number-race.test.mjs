import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../../public/chats-web.js',import.meta.url),'utf8');
test('explicit local source selection suppresses late list from the previous source',async()=>{
 const node=()=>({style:{},dataset:{},innerHTML:'',textContent:'',value:'',className:'',classList:{add(){},remove(){},contains(){return false}},appendChild(){},remove(){},addEventListener(){},querySelector(){return null},querySelectorAll(){return []}});
 const source=node(),list=node(),view=node();view.querySelector=sel=>sel==='#ch-source'?source:sel==='#ch-list'?list:null;
 const doc={head:node(),body:node(),createElement:()=>node(),getElementById:()=>null};let releaseA;const fetched=[];
 const response=chats=>({ok:true,json:async()=>({chats})});
 const fetch=async url=>{url=String(url);fetched.push(url);if(url.includes('/numbers'))return {ok:true,json:async()=>({numbers:[{id:'num_A',number:'+249100000001'},{id:'num_B',number:'+249100000002'}]})};
  if(url.includes('sourceNumberId=num_A'))return await new Promise(r=>{releaseA=()=>r(response([{jid:'1@s.whatsapp.net',name:'PRIVATE A',number:'1'}]));});
  if(url.includes('sourceNumberId=num_B'))return response([{jid:'1@s.whatsapp.net',name:'PRIVATE B',number:'1'}]);throw Error('unexpected route');};
 const win={dispatchEvent(){}},CustomEvent=class {constructor(type,init){this.type=type;this.detail=init?.detail}},ctx=vm.createContext({window:win,document:doc,CustomEvent,location:{search:''},localStorage:{getItem:()=>''},URLSearchParams,fetch,console,setTimeout,clearTimeout,setInterval,clearInterval});
 vm.runInContext(script,ctx);await win.ChatsUI.render(view);assert.ok(!fetched.some(x=>x.startsWith('/api/wa/chats?')));
 const a=source.onchange({target:{value:'num_A'}});const b=source.onchange({target:{value:'num_B'}});await b;
 assert.match(list.innerHTML,/PRIVATE B/);releaseA();await a;assert.match(list.innerHTML,/PRIVATE B/);assert.doesNotMatch(list.innerHTML,/PRIVATE A/);win.ChatsUI.stopAutoRefresh();
});
