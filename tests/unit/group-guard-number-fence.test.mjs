import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {createGuardSocketFence} from '../../services/group-guard-socket-fence.mjs';
test('guard fence filters old events, revalidates effects, and never changes the original socket',async()=>{
 let valid=true;const calls=[];const raw={ev:new EventEmitter(),user:{id:'249100000001@s.whatsapp.net'},sendMessage(jid,msg){calls.push([this,jid,msg]);return Promise.resolve({});},groupParticipantsUpdate(){calls.push(['remove']);return Promise.resolve([]);}};
 const original=raw.sendMessage,fence=createGuardSocketFence({socket:raw,isValid:s=>s===raw && valid}),sock=fence.socket;let events=0;
 const listener=()=>events++;sock.ev.on('messages.upsert',listener);raw.ev.emit('messages.upsert');assert.equal(events,1);
 const wrappedOriginal=sock.sendMessage;sock.sendMessage=async function(...args){return wrappedOriginal.call(this,...args)};
 await sock.sendMessage('g@g.us',{text:'x'});assert.equal(calls[0][0],raw);assert.equal(raw.sendMessage,original);
 valid=false;raw.ev.emit('messages.upsert');assert.equal(events,1);assert.throws(()=>sock.sendMessage('g@g.us',{}),/تغيّر/);
 assert.throws(()=>sock.groupParticipantsUpdate('g@g.us',[],'remove'),/تغيّر/);assert.equal(calls.length,1);
 valid=true;sock.ev.off('messages.upsert',listener);raw.ev.emit('messages.upsert');assert.equal(events,1);
 sock.ev.on('messages.upsert',listener);fence.dispose();raw.ev.emit('messages.upsert');assert.equal(events,1);assert.equal(raw.ev.listenerCount('messages.upsert'),0);
 assert.throws(()=>sock.sendMessage('g@g.us',{}),/تغيّر/);
});
test('validation errors fail closed and unsupported socket mutations are rejected',()=>{
 const raw={ev:new EventEmitter(),sendMessage:async()=>{throw Error('must not send')}};
 const fence=createGuardSocketFence({socket:raw,isValid:()=>{throw Error('unknown')}});
 assert.throws(()=>fence.socket.sendMessage('g@g.us',{}),/تغيّر/);assert.throws(()=>{fence.socket.user={};},/Unsupported/);fence.dispose();
});
