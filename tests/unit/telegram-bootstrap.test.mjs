import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {prepareTelegramTokenEnvironment} from '../../bootstrap/telegram-token.mjs';
import {DEFAULT_TELEGRAM_TOKEN} from '../../services/default-telegram-token.mjs';
const tok=c=>'123456789:'+c.repeat(35);
function fixture(){const dir=mkdtempSync(join(tmpdir(),'tg-bootstrap-')),baseDir=join(dir,'project'),externalDir=join(dir,'bol');mkdirSync(join(baseDir,'data'),{recursive:true});mkdirSync(join(externalDir,'bot-data'),{recursive:true});return {dir,baseDir,externalDir}}

test('bootstrap chooses external file without project symlink and passes it to a child process',()=>{
 const f=fixture();try{
  writeFileSync(join(f.externalDir,'bot-data','telegram_token.json'),JSON.stringify({token:tok('A')}));const env={PATH:process.env.PATH};const result=prepareTelegramTokenEnvironment({...f,env,fallback:tok('B')});assert.equal(result.source,'file');assert.equal(result.path,join(f.externalDir,'bot-data','telegram_token.json'));assert.equal(env.TELEGRAM_BOT_TOKEN,tok('A'));
  const run=spawnSync(process.execPath,['-e',`process.exit(process.env.TELEGRAM_BOT_TOKEN === ${JSON.stringify(tok('A'))} ? 0 : 2)`],{env});assert.equal(run.status,0);
 }finally{rmSync(f.dir,{recursive:true,force:true})}
});

test('bootstrap prioritizes configured data store and existing tokens over fallback, then uses fallback',()=>{
 const f=fixture();try{
  const custom=join(f.dir,'custom');mkdirSync(custom);const files=[join(custom,'telegram_token.json'),join(f.externalDir,'bot-data','telegram_token.json'),join(f.baseDir,'data','telegram_token.json')];
  files.forEach((p,i)=>writeFileSync(p,JSON.stringify({token:tok(String.fromCharCode(65+i))})));const env={BOT_EXTERNAL_DATA_DIR:custom,TELEGRAM_BOT_TOKEN:tok('D')};
  for(let i=0;i<files.length;i++){const result=prepareTelegramTokenEnvironment({...f,env,fallback:tok('E')});assert.equal(result.path,files[i]);assert.equal(env.TELEGRAM_BOT_TOKEN,tok(String.fromCharCode(65+i)));rmSync(files[i]);}
  env.TELEGRAM_BOT_TOKEN=tok('D');assert.equal(prepareTelegramTokenEnvironment({...f,env,fallback:tok('E')}).source,'environment');assert.equal(env.TELEGRAM_BOT_TOKEN,tok('D'));
  delete env.TELEGRAM_BOT_TOKEN;assert.equal(prepareTelegramTokenEnvironment({...f,env,fallback:tok('E')}).source,'fallback');assert.equal(env.TELEGRAM_BOT_TOKEN,tok('E'));
  env.TELEGRAM_BOT_TOKEN='invalid';assert.equal(prepareTelegramTokenEnvironment({...f,env}).source,'missing');assert.equal(DEFAULT_TELEGRAM_TOKEN,'');assert.equal('TELEGRAM_BOT_TOKEN' in env,false);
 }finally{rmSync(f.dir,{recursive:true,force:true})}
});

test('invalid files and values are never exposed and no invalid token is passed onward',()=>{
 const f=fixture();try{
  writeFileSync(join(f.externalDir,'bot-data','telegram_token.json'),'{"token":"private contents" broken');const env={TELEGRAM_BOT_TOKEN:'bad'};assert.equal(prepareTelegramTokenEnvironment({...f,env,fallback:''}).source,'missing');assert.equal('TELEGRAM_BOT_TOKEN' in env,false);
 }finally{rmSync(f.dir,{recursive:true,force:true})}
});
