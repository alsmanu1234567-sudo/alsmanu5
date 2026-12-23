import test from 'node:test';
import * as fs from 'node:fs';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Script,createContext} from 'node:vm';
import {DEFAULT_TELEGRAM_TOKEN} from '../../services/default-telegram-token.mjs';
const src=readFileSync(new URL('../../dist/index.mjs',import.meta.url),'utf8');
const begin=src.indexOf('const _TG_TOKEN_RE =');
const end=src.indexOf('async function _writeTelegramToken(',begin);
assert.ok(begin>=0&&end>begin);
function load({project,external,extra,envToken}={}) {
 const scans=[];
 const env={};if(external)env.BOT_EXTERNAL_DEPS_DIR=external;if(extra)env.BOT_EXTERNAL_DATA_DIR=extra;if(envToken)env.TELEGRAM_BOT_TOKEN=envToken;
 const context=createContext({process:{env,stderr:{write:s=>scans.push(s)}},BOT_ROOT:project,__botRootJoin:join,__botRootResolve:resolve,DEFAULT_TELEGRAM_TOKEN,__testFs:fs});
 new Script(src.slice(begin,end).replace('await import("fs")','__testFs')+'\nglobalThis.api={_TG_TOKEN_CANDIDATES,_readTelegramToken,_selectTelegramToken};').runInContext(context);
 return {...context.api,scans};
}
const token=(char)=>'123456789:'+char.repeat(35);

test('actual reader loads token from external bot-data even without project symlink',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'telegram-external-')),project=join(dir,'project'),external=join(dir,'bol');try{
 mkdirSync(project,{recursive:true});mkdirSync(join(external,'bot-data'),{recursive:true});writeFileSync(join(external,'bot-data','telegram_token.json'),JSON.stringify({token:token('A'),updatedAt:'2026-12-11T00:00:00.000Z'}));
 const api=load({project,external});const result=await api._readTelegramToken();assert.equal(result.token,token('A'));assert.equal(result.from,join(external,'bot-data','telegram_token.json'));assert.ok(api.scans.every(s=>!s.includes(token('A'))));
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('configured external data precedes bol, project, environment and requested fallback',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'telegram-order-')),project=join(dir,'project'),external=join(dir,'bol'),extra=join(dir,'custom');try{
 for(const d of [join(project,'data'),join(project,'bot-data'),join(external,'bot-data'),extra])mkdirSync(d,{recursive:true});
 const paths=[join(extra,'telegram_token.json'),join(external,'bot-data','telegram_token.json'),join(project,'bot-data','telegram_token.json'),join(project,'data','telegram_token.json'),join(project,'data','telegram_token.json.bak')];
 for(let i=0;i<paths.length;i++)writeFileSync(paths[i],JSON.stringify({token:token(String.fromCharCode(65+i))}));
 const api=load({project,external,extra});for(let i=0;i<paths.length;i++){const result=await api._readTelegramToken();assert.equal(result.from,paths[i]);assert.equal(result.token,token(String.fromCharCode(65+i)));rmSync(paths[i]);}
 assert.equal(api._selectTelegramToken('',token('Z')),token('Z'));assert.equal(api._selectTelegramToken('','')===DEFAULT_TELEGRAM_TOKEN,true);assert.equal(api._selectTelegramToken('bad','invalid')===DEFAULT_TELEGRAM_TOKEN,true);assert.match(DEFAULT_TELEGRAM_TOKEN,/^\d{8,12}:[\w-]{35,}$/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('malformed external JSON is not logged with its contents and older valid file still works',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'telegram-damaged-')),project=join(dir,'project'),external=join(dir,'bol');try{
 mkdirSync(join(external,'bot-data'),{recursive:true});mkdirSync(join(project,'data'),{recursive:true});writeFileSync(join(external,'bot-data','telegram_token.json'),'{ "token": "sensitive-value" broken');writeFileSync(join(project,'data','telegram_token.json'),JSON.stringify({token:token('Q')}));
 const api=load({project,external});assert.equal((await api._readTelegramToken()).token,token('Q'));assert.equal(api.scans.join('').includes('sensitive-value'),false);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
