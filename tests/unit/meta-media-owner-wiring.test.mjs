import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
test('Meta image generation and editing pass their owner into scoped recovery',()=>{
 const start=source.indexOf('async function _metaImagineImage('),end=source.indexOf('// [AI-HEALTH]',start);assert.ok(start>=0&&end>start);
 const media=source.slice(start,end);const functions=media.split('async function _metaEditImage(');assert.equal(functions.length,2);
 for(const fn of functions){assert.match(fn,/userId:\s*String\(userId\)/);assert.match(fn,/_ensureAssistantChat\(userId, sock/);}
});
