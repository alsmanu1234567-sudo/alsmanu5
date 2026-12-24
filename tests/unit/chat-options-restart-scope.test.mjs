import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('chat options preserve old unassigned values and separate number scopes across fresh Node processes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'chat-restart-scope-'));const mod=new URL('../../dist/lib/chat-options.mjs',import.meta.url).href;
 const run=code=>{const p=spawnSync(process.execPath,['--input-type=module','-e',`import * as options from ${JSON.stringify(mod)};${code}`],{env:{...process.env,BOT_DATA_DIR:dir},encoding:'utf8'});assert.equal(p.status,0,p.stderr);return p.stdout.trim()};
 try{
  run(`options.patchOptions('101','42@s.whatsapp.net',{incoming:{enabled:true,lang:'fr'}});options.patchOptions('101','42@s.whatsapp.net',{incoming:{enabled:true,lang:'ar'}},{sourceNumberId:'num_A'});options.patchOptions('101','42@s.whatsapp.net',{incoming:{enabled:true,lang:'en'}},{sourceNumberId:'num_B'});`);
  const data=JSON.parse(run(`console.log(JSON.stringify([options.getOptions('101','42@s.whatsapp.net'),options.getOptions('101','42@s.whatsapp.net',{sourceNumberId:'num_A'}),options.getOptions('101','42@s.whatsapp.net',{sourceNumberId:'num_B'}),options.getOptions('202','42@s.whatsapp.net',{sourceNumberId:'num_A'})]))`));
  assert.deepEqual(data.map(x=>x.incoming.lang),['fr','ar','en',null]);assert.equal(data[3].incoming.enabled,false);
 } finally{rmSync(dir,{recursive:true,force:true})}
});
