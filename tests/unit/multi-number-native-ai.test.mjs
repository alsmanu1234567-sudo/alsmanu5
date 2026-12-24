import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Evaluate the same bundled functions that serve the runtime, injecting a fake
// WhatsApp transport instead of connecting real accounts or sending messages.
const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
const section=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b).replaceAll('import("../services/', 'import("'+new URL('../../services/',import.meta.url).href)};
const code=section('async function _metaAiReply(', '// [NATIVE-ONLY]')+section('async function _freeAiReply(', '// [META-MEDIA')+section('async function getAiReply(', 'async function getAiReplyForRule(');
const create=new Function('deps',`with(deps){${code};return getAiReply}`);

test('bundled native fallback uses the receiving socket rather than the account default',async()=>{
 const a={sendMessage:async()=>{}},b={sendMessage:async()=>{}},clients=new WeakMap(),calls=[];let fallbackLookups=0;
 const timeout=Math.max(15000,Number(process.env.META_AI_TIMEOUT_MS)||25000);
 clients.set(b,{__timeoutMs2:timeout,__target:'helper@bot',ask:async()=>{calls.push('b');return 'answer-b'}});
 clients.set(a,{__timeoutMs2:timeout,__target:'helper@bot',ask:async()=>{calls.push('a');return 'answer-a'}});
 const deps={getUser:()=>({}),getNvidiaKey:()=>'',_metaAiState:()=>({}),_metaAiSock:()=>{fallbackLookups++;return a},_ensureAssistantChat:async()=>'helper@bot',_metaAiClients:clients,_freeAiToken:()=>1,_freeAiAlive:()=>true,conversationHistory:new Map(),saveUser(){},logger:{info(){},warn(){},error(){}},_metaAssistantMod:{confirmAssistant(){}},META_AI_DISABLED_MS:1000,META_AI_DISABLED_MAX_MS:8000};
 const fn=create(deps),result=await fn('101','prompt','sender','hi','101_b_chat',{sock:b});
 assert.equal(result,'answer-b');assert.deepEqual(calls,['b']);assert.equal(fallbackLookups,0);
 assert.ok(deps.conversationHistory.has('101_b_chat'));assert.equal(deps.conversationHistory.has('101_a_chat'),false);
});
