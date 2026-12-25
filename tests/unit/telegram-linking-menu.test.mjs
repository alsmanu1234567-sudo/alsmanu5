import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {sessionExportMenu,sessionExportPick,importTelegramSession} from '../../services/telegram-session-menu.mjs';
import {mayStartFreshPairing} from '../../services/pairing-session-guard.mjs';
import {createZip} from '../../services/zip-lite.mjs';
import * as linking from '../../dist/handlers/linking-handler.mjs';
import * as docs from '../../dist/handlers/document-handler.mjs';

const mk = () => fs.mkdtempSync(path.join(os.tmpdir(),'tg-link-'));
const put=(root,key,value='{}')=>{fs.mkdirSync(path.join(root,key));fs.writeFileSync(path.join(root,key,'creds.json'),value)};
const bot=()=>({messages:[],async sendMessage(...args){this.messages.push(args)}});

test('export selection is owned, private, and stable after directory changes',async()=>{
 const root=mk(), b=bot();try {
  put(root,'101_A');put(root,'101_B');put(root,'202_C');
  await sessionExportMenu({bot:b,chatId:101,uid:'101',root});
  const rows=b.messages[0][2].reply_markup.inline_keyboard, selected=rows[1][0].callback_data;
  assert.equal(rows.length,3);assert.ok(Buffer.byteLength(selected)<=64);
  fs.rmSync(path.join(root,'101_A'),{recursive:true});
  let sent=[];await sessionExportPick({bot:b,chatId:101,uid:'101',root,data:selected,send:k=>sent.push(k)});assert.deepEqual(sent,['101_B']);
  await sessionExportPick({bot:b,chatId:202,uid:'202',root,data:selected,send:k=>sent.push(k)});
  await sessionExportPick({bot:b,chatId:-1,uid:'101',root,data:selected,send:k=>sent.push(k)});
  fs.rmSync(path.join(root,'101_B'),{recursive:true});
  await sessionExportPick({bot:b,chatId:101,uid:'101',root,data:selected,send:k=>sent.push(k)});
  assert.deepEqual(sent,['101_B']);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('private import creates a new session only and preserves existing data',async()=>{
 const root=mk(),b=bot();try {
  put(root,'101_249100000001','KEEP');const zip=id=>createZip([{name:'creds.json',data:JSON.stringify({me:{id:id+'@s.whatsapp.net'}})}]);
  assert.equal((await importTelegramSession({bot:b,chatId:101,uid:'101',root,buffer:zip('249100000001')})).ok,false);
  assert.equal((await importTelegramSession({bot:b,chatId:-1,uid:'101',root,buffer:zip('249100000002')})).ok,false);
  assert.equal((await importTelegramSession({bot:b,chatId:101,uid:'101',root,buffer:zip('249100000002')})).ok,true);
  assert.equal(fs.readFileSync(path.join(root,'101_249100000001','creds.json'),'utf8'),'KEEP');
  assert.equal((await importTelegramSession({bot:b,chatId:101,uid:'101',root,buffer:zip('249100000002')})).ok,false);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('pairing never clears registered, unreadable or live sessions',()=>{
 const root=mk();try{
  assert.equal(mayStartFreshPairing(root,'101_new',null),true);
  put(root,'101_old',JSON.stringify({registered:true,me:{id:'123'}}));
  put(root,'101_failed',JSON.stringify({registered:false}));put(root,'101_bad','bad');
  assert.equal(mayStartFreshPairing(root,'101_old',null),false);
  assert.equal(mayStartFreshPairing(root,'101_failed',null),true);
  assert.equal(mayStartFreshPairing(root,'101_failed',{connState:'open'}),false);
  assert.equal(mayStartFreshPairing(root,'101_bad',null),false);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('linking callbacks and commands require private chat; selected callback is routed',async()=>{
 const b=bot(), calls=[];linking.setDeps({handleLinkingCallback:async (...x)=>calls.push(x),handleLinkNumber:async()=>calls.push('number')});
 const data='session_export_pick_1234';
 assert.equal(await linking.handleCallback(b,{data,from:{id:101},message:{chat:{id:-123}}}),true);assert.equal(calls.length,0);
 assert.equal(await linking.handleCallback(b,{data,from:{id:101},message:{chat:{id:101}}}),true);assert.equal(calls[0][3],data);
 await linking.handleText(b,{text:'/link_number',from:{id:101},chat:{id:-1}});assert.equal(calls.length,1);
});

test('document imports only on explicit request in private and clears state only on success',async()=>{
 let state='',calls=0,clears=0,downloads=0;const b=bot();b.getFileLink=async()=>{downloads++;return 'https://example.invalid/file'};
 docs.setDeps({_getState:()=>({getState:()=>({state}),clearState:()=>clears++}),_sessionImport:async()=>{calls++;return {ok:calls>1}}});
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response(createZip([{name:'creds.json',data:'{}'}]));
 const msg=chat=>({from:{id:101},chat:{id:chat},document:{file_id:'x',file_name:'file.zip'}});
 try{
  await docs.handleDocument(b,msg(101));assert.equal(downloads,0);
  state='awaiting_session_import';await docs.handleDocument(b,msg(-1));assert.equal(downloads,0);
  await docs.handleDocument(b,msg(101));assert.equal(calls,1);assert.equal(clears,0);
  await docs.handleDocument(b,msg(101));assert.equal(calls,2);assert.equal(clears,1);
 }finally{globalThis.fetch=original}
});
