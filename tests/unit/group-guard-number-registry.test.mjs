import test from 'node:test';import assert from 'node:assert/strict';import {createScopedGuardRegistry} from '../../services/group-guard-registry.mjs';
test('registry verifies ownership and live socket again after async load',async()=>{
 const sock={},engine={tag:'A'},records={num_A:{uid:'101',numberId:'num_A',phone:'+249100000001',socket:sock}};let release,imports=0;
 const resolver={resolve:(uid,id)=>{const x=records[id];if(!x || x.uid!==uid)throw Error('not owned');return {...x};}};
 const registry=createScopedGuardRegistry({numberResolver:resolver,importModule:async url=>{imports++;assert.match(url,/owner=101&number=num_A/);return await new Promise(r=>{release=()=>r(engine);});}});
 await assert.rejects(()=>registry.get('202','num_A'),/not owned/);
 const pending=registry.get('101','num_A');await Promise.resolve();records.num_A.socket={};release();await assert.rejects(()=>pending,/context changed/);
 const resolved=await registry.get('101','num_A');assert.equal(resolved.engine,engine);assert.equal(resolved.context.socket,records.num_A.socket);assert.equal(imports,1);
});
test('registry limits scoped engines and checks canonical ids before loading',async()=>{
 const resolver={resolve:(uid,id)=>({uid,numberId:id,phone:'+249100000001',socket:{}})};let imports=0;
 const reg=createScopedGuardRegistry({numberResolver:resolver,maxScopes:1,importModule:async()=>{imports++;return {};}});
 // Simulate stable verified sockets rather than fabricating a fresh one on every resolve.
 const sock={};resolver.resolve=(uid,id)=>({uid,numberId:id,phone:'+249100000001',socket:sock});
 await reg.get('101','num_A');await assert.rejects(()=>reg.get('101','num_B'),/limit/);assert.equal(imports,1);
 const fresh=createScopedGuardRegistry({numberResolver:resolver,importModule:async()=>{throw Error('must not load');}});
 await assert.rejects(()=>fresh.get('101','../bad'),/scope/);
});
