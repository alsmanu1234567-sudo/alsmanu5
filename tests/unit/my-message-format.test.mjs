import test from 'node:test';
import assert from 'node:assert/strict';
import {formatMessageLines,handleMessageFormat,clearFormatModes} from '../../services/my-message-format.mjs';

test('تنسيق كل سطر منفصل مع الحفاظ على الأسطر الفارغة',()=>{
 const input='أول سطر\nثاني سطر\n\nثالث';
 assert.equal(formatMessageLines(input,'bold'),'*أول سطر*\n*ثاني سطر*\n\n*ثالث*');
 assert.equal(formatMessageLines(input,'quote'),'> أول سطر\n> ثاني سطر\n\n> ثالث');
 assert.equal(formatMessageLines(input,'quote-bold'),'> *أول سطر*\n> *ثاني سطر*\n\n> *ثالث*');
 assert.equal(formatMessageLines(input,'strike'),'~أول سطر~\n~ثاني سطر~\n\n~ثالث~');
});
test('تفعيل وتبديل وإيقاف الوضع، وتعديل رسالة المالك نفسها',async()=>{
 clearFormatModes();const sent=[];const sock={sendMessage:async(jid,content)=>{sent.push({jid,content});return {}}};
 const run=(text,over={})=>handleMessageFormat({uid:'user',number:'111@s.whatsapp.net',jid:'chat@g.us',sock,msg:{key:{id:'msg',fromMe:true,remoteJid:'chat@g.us'},message:{conversation:text}},...over});
 assert.equal((await run('/*')).mode,'bold');assert.equal((await run('مرحبا\nيا صديقي')).action,'edited');
 assert.equal(sent.at(-1).content.text,'*مرحبا*\n*يا صديقي*');assert.equal(sent.at(-1).content.edit.id,'msg');
 assert.equal((await run('/>*')).mode,'quote-bold');await run('واحد\nاثنان');assert.equal(sent.at(-1).content.text,'> *واحد*\n> *اثنان*');
 assert.equal((await run('/>*')).mode,null);assert.equal((await run('رسالة')).handled,false);
});
test('عزل المحادثات والأرقام وعدم تعديل الآخرين والأوامر وأحداث التعديل',async()=>{
 clearFormatModes();let calls=0;const sock={sendMessage:async()=>{calls++}};
 const msg=text=>({key:{id:'x',fromMe:true},message:{conversation:text}});
 const ctx={uid:'1',number:'111@s.whatsapp.net',jid:'a@g.us',sock};
 await handleMessageFormat({...ctx,msg:msg('/~')});
 for(const change of [{jid:'b@g.us'},{number:'222@s.whatsapp.net'},{uid:'2'}])assert.equal((await handleMessageFormat({...ctx,...change,msg:msg('hello')})).handled,false);
 assert.equal((await handleMessageFormat({...ctx,msg:{key:{id:'x',fromMe:false},message:{conversation:'hello'}}})).handled,false);
 assert.equal((await handleMessageFormat({...ctx,msg:msg('!sp 5 hi')})).handled,false);
 assert.equal((await handleMessageFormat({...ctx,msg:{key:{id:'x',fromMe:true},message:{protocolMessage:{}}}})).handled,false);
 assert.equal(calls,1);
});
test('إبلاغ صريح عن فشل تعديل واتساب دون الادعاء بالتنفيذ',async()=>{
 clearFormatModes();let n=0;const sock={sendMessage:async()=>{if(n++)throw Error('failed')}};
 const ctx={uid:'1',number:'1',jid:'a',sock};
 const msg=text=>({key:{id:'id',fromMe:true},message:{conversation:text}});
 await handleMessageFormat({...ctx,msg:msg('/>')});const result=await handleMessageFormat({...ctx,msg:msg('نص')});
 assert.equal(result.action,'edit-failed');assert.match(result.error.message,/failed/);
});
