import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('!sp keeps server logs and error handling without sending completion summaries',()=>{
  const source=readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');
  const start=source.indexOf('// PATCH_MYMSGS_APPLIED_v2');
  const end=source.indexOf('// ─── تاق الكل',start);
  assert.ok(start>=0&&end>start);
  const section=source.slice(start,end);
  assert.match(section,/\[SP-NAMED\] burst finished/);
  assert.match(section,/\[SP-FAST\] burst finished/);
  assert.doesNotMatch(section,/text: `✅ «\$\{_hit\.name\}»/);
  assert.doesNotMatch(section,/\$\{sent\}\/\$\{spCount\}/);
  assert.match(section,/تعذّر تكرار الرد/);
});
