import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createOwnerLinkPublisher,ownerLinkPath} from '../../services/owner-web-link.mjs';

test('owner link is updated atomically in bol and cleared when tunnel is gone',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'owner-link-'));
 try {
  const file=ownerLinkPath({projectDir:path.join(root,'project')});
  assert.equal(path.dirname(file),path.join(root,'bol'));
  const logged=[], pub=createOwnerLinkPublisher({file,makeLink:base=>`${base}/webapp?token=${'a'.repeat(48)}`,log:line=>logged.push(line)});
  pub.unavailable();assert.match(fs.readFileSync(file,'utf8'),/غير متاح/);
  const one=pub.publish('https://first.trycloudflare.com');assert.equal(fs.readFileSync(file,'utf8').trim(),one);assert.equal(fs.statSync(file).mode & 0o777,0o600);assert.ok(logged.some(s=>s.includes(one)));
  const two=pub.publish('https://second.trycloudflare.com');assert.notEqual(one,two);assert.equal(fs.readFileSync(file,'utf8').trim(),two);
  assert.throws(()=>pub.publish('https://bad.example.com'));assert.equal(fs.readFileSync(file,'utf8').trim(),two);
  pub.unavailable();assert.doesNotMatch(fs.readFileSync(file,'utf8'),/https:/);
  assert.deepEqual(fs.readdirSync(path.dirname(file)),[path.basename(file)]);
 } finally {fs.rmSync(root,{recursive:true,force:true})}
});

test('startup retains session restoration and schedules without requiring Telegram',()=>{
 const src=fs.readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 const b=src.slice(src.indexOf('async function startBot() {',src.indexOf('var bot = null;')),src.indexOf('// src/app.ts',src.indexOf('var bot = null;')));
 assert.match(b,/await connectDatabase\(\)/);assert.match(b,/if \(!telegramAvailable\)/);assert.match(b,/restoreAllSessions\(\)/);assert.match(b,/startScheduleLoop/);
 assert.doesNotMatch(b.slice(0,b.indexOf('restoreAllSessions()')),/return false;/);
 assert.match(src,/setTunnelClearHook\(\(\) => \{ ownerLink\.unavailable\(\); pagesPublisher\.setOrigin\(null\); \}\)/);
 assert.match(src,/ownerLink\.publish\(url\)/);
});
