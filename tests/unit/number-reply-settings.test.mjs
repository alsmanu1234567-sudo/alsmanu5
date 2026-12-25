import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {createNumberReplyStore} from '../../services/number-reply-store.mjs';import {createNumberReplySettings} from '../../services/number-reply-settings.mjs';
function fixture(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'number-reply-settings-'));const resolver={resolve:(uid,id)=>({uid,numberId:id})},store=createNumberReplyStore({root,numberResolver:resolver});let now=Date.now();return {root,store,settings:createNumberReplySettings({store,now:()=>now}),advance:n=>now+=n,close:()=>fs.rmSync(root,{recursive:true,force:true})}}
test('number-specific settings persist alongside rules without either overwriting the other',()=>{const x=fixture();try{
 x.store.replace('101','num_A',[{id:'a',replyContent:'A'}]);x.settings.save('101','num_A',{defaultFooter:'A footer',dailyGlobalLimit:1});
 x.settings.save('101','num_B',{defaultFooter:'B footer'});x.store.replace('101','num_A',[{id:'b',replyContent:'edited A'}]);
 assert.equal(x.settings.get('101','num_A').defaultFooter,'A footer');assert.equal(x.settings.get('101','num_B').defaultFooter,'B footer');assert.equal(x.settings.get('202','num_A').defaultFooter,'');assert.equal(x.store.read('101','num_A')[0].replyContent,'edited A');
 x.settings.pause('101','num_A',1,'test');assert.equal(x.settings.isPaused('101','num_A'),true);assert.equal(x.settings.isPaused('101','num_B'),false);x.advance(61e3);assert.equal(x.settings.isPaused('101','num_A'),false);
 assert.equal(x.settings.noteReply('101','num_A'),1);assert.equal(x.settings.replyCount('101','num_A'),1);assert.equal(x.settings.replyCount('101','num_B'),0);
 const storeUrl=new URL('../../services/number-reply-store.mjs',import.meta.url).href,settingsUrl=new URL('../../services/number-reply-settings.mjs',import.meta.url).href;
 const script=`import {createNumberReplyStore} from ${JSON.stringify(storeUrl)};import {createNumberReplySettings} from ${JSON.stringify(settingsUrl)};const store=createNumberReplyStore({root:process.argv[1],numberResolver:{resolve:(uid,numberId)=>({uid,numberId})}});const s=createNumberReplySettings({store});console.log(JSON.stringify([s.get('101','num_A').defaultFooter,store.read('101','num_A')[0].replyContent,s.replyCount('101','num_A')]));`;
 const p=spawnSync(process.execPath,['--input-type=module','-e',script,x.root],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);assert.deepEqual(JSON.parse(p.stdout.trim()),['A footer','edited A',0]);
 }finally{x.close()}});
test('invalid settings do not replace persisted rules or settings',()=>{const x=fixture();try{
 x.store.replace('101','num_A',[{id:'a'}]);x.settings.save('101','num_A',{defaultFooter:'ok'});
 assert.throws(()=>x.settings.save('101','num_A',{dailyGlobalLimit:-1}));assert.equal(x.settings.get('101','num_A').defaultFooter,'ok');assert.equal(x.store.read('101','num_A')[0].id,'a');
 const f=path.join(x.root,'101','num_A','replies.json'),doc=JSON.parse(fs.readFileSync(f));doc.settings=[];fs.writeFileSync(f,JSON.stringify(doc));assert.throws(()=>x.settings.get('101','num_A'),/نطاق/);assert.throws(()=>x.store.replace('101','num_A',[]),/نطاق/);
 }finally{x.close()}});
