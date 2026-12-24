import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {createGuardSocketFence} from '../../services/group-guard-socket-fence.mjs';import {createGroupGuardRouteFilters} from '../../services/group-guard-route-filters.mjs';
test('per-group routing avoids duplicate events and blocks delayed actions after mode switch',async()=>{
 const sent=[],raw={ev:new EventEmitter(),sendMessage:async(jid,payload)=>{sent.push({jid,payload});return {};}},states=new Map([['1@g.us','legacy'],['2@g.us','fresh']]);
 const filters=mode=>createGroupGuardRouteFilters({mode,getMode:jid=>states.get(jid)});
 const old=createGuardSocketFence({socket:raw,isValid:()=>true,...filters('legacy')}),fresh=createGuardSocketFence({socket:raw,isValid:()=>true,...filters('fresh')});
 const seenOld=[],seenFresh=[];old.socket.ev.on('messages.upsert',x=>seenOld.push(...x.messages));fresh.socket.ev.on('messages.upsert',x=>seenFresh.push(...x.messages));
 raw.ev.emit('messages.upsert',{type:'notify',messages:[{key:{remoteJid:'1@g.us',id:'A'}},{key:{remoteJid:'2@g.us',id:'B'}}]});
 assert.deepEqual(seenOld.map(x=>x.key.id),['A']);assert.deepEqual(seenFresh.map(x=>x.key.id),['B']);
 await old.socket.sendMessage('1@g.us',{text:'old'});await fresh.socket.sendMessage('2@g.us',{text:'fresh'});
 states.set('1@g.us','fresh');assert.throws(()=>old.socket.sendMessage('1@g.us',{text:'stale'}),/خارج النطاق/);
 await fresh.socket.sendMessage('1@g.us',{text:'new'});assert.equal(sent.length,3);
 assert.throws(()=>fresh.socket.sendMessage('3@g.us',{text:'unknown'}),/خارج النطاق/);
 old.dispose();fresh.dispose();assert.equal(raw.ev.listenerCount('messages.upsert'),0);
});
test('unrecognized modes, events and operations fail closed',()=>{
 const f=createGroupGuardRouteFilters({mode:'fresh',getMode:()=>{throw Error('damaged state');}});
 assert.equal(f.filterEvent('messages.upsert',[{messages:[{key:{remoteJid:'1@g.us'}}]}]),null);
 assert.equal(f.filterEvent('other',[{}]),null);assert.equal(f.allowOperation('sendMessage',['1@g.us']),false);
 assert.equal(f.allowOperation('unknownMutation',['1@g.us']),false);
});
