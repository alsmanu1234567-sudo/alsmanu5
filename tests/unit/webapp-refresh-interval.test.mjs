import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {registerWebApp} from '../../dist/webapp.mjs';

test('general web app refresh is 50 seconds and schedule drafts survive it',()=>{
 const routes=new Map();registerWebApp({get:(p,...h)=>routes.set(p,h),post:()=>{}});
 let html='';routes.get('/webapp')[0]({}, {setHeader(){},end(s){html=s}});
 assert.match(html,/setInterval\(\(\)=>\{if\(!document\.hidden\)load\(\)\}, 50000\)/);
 const load=html.slice(html.indexOf('async function load(){'),html.indexOf('// ─── بحث موحّد'));
 assert.match(load,/TAB === "schedule"/);
 assert.match(load,/else if \(TAB === "schedule"\)/);
 const inline=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!/\bsrc\s*=/.test(m[1])&&m[2].trim());
 assert.doesNotThrow(()=>new Script(inline.at(-1)[2]));
});
