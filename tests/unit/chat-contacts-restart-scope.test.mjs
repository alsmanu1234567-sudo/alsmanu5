import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('contacts remain independent across process restart without claiming legacy data',()=>{
 const dir=mkdtempSync(join(tmpdir(),'chat-contacts-scope-'));const mod=new URL('../../dist/lib/contacts.mjs',import.meta.url).href;
 const run=code=>{const p=spawnSync(process.execPath,['--input-type=module','-e',`import * as c from ${JSON.stringify(mod)};${code}`],{env:{...process.env,BOT_DATA_DIR:dir},encoding:'utf8'});assert.equal(p.status,0,p.stderr);return p.stdout.trim()};
 try {
  run(`c.setName('101','44@s.whatsapp.net','legacy');c.setName('101','44@s.whatsapp.net','Alice',{sourceNumberId:'num_A'});c.setName('101','44@s.whatsapp.net','Bob',{sourceNumberId:'num_B'});c.hideChat('101','44@s.whatsapp.net',true,{sourceNumberId:'num_A'});`);
  const data=JSON.parse(run(`console.log(JSON.stringify([c.getContact('101','44@s.whatsapp.net'),c.getContact('101','44@s.whatsapp.net',{sourceNumberId:'num_A'}),c.getContact('101','44@s.whatsapp.net',{sourceNumberId:'num_B'}),c.getContact('202','44@s.whatsapp.net',{sourceNumberId:'num_A'})]))`));
  assert.deepEqual(data.map(x=>x?.name||null),['legacy','Alice','Bob',null]);assert.equal(data[1].hidden,true);assert.equal(data[2].hidden,false);
 } finally{rmSync(dir,{recursive:true,force:true})}
});
