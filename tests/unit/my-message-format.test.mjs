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
 assert.equal((await run('/*')).mode,'/*');assert.equal((await run('مرحبا\nيا صديقي')).action,'edited');
 assert.equal(sent.at(-1).content.text,'*مرحبا*\n*يا صديقي*');assert.equal(sent.at(-1).content.edit.id,'msg');
 assert.equal((await run('/>*')).mode,'/>*');await run('واحد\nاثنان');assert.equal(sent.at(-1).content.text,'> *واحد*\n> *اثنان*');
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

test('كل الأوضاع تعدّل الرسالة الأصلية، وتحافظ على فواصل CRLF والأسطر الفارغة',async()=>{
 const variants=[['/*','*أول*\r\n\r\n*ثاني*'],['/>','> أول\r\n\r\n> ثاني'],['/>*','> *أول*\r\n\r\n> *ثاني*'],['/~','~أول~\r\n\r\n~ثاني~']];
 for(const [command,expected] of variants){
  clearFormatModes();const sent=[];const sock={sendMessage:async(jid,content)=>sent.push({jid,content})};
  const make=(id,text)=>({key:{id,fromMe:true,remoteJid:'a@g.us'},message:{extendedTextMessage:{text}}});
  const context={uid:'1',number:'111',jid:'a@g.us',sock};
  await handleMessageFormat({...context,msg:make('command',command)});
  const original=make('original','أول\r\n\r\nثاني');
  assert.equal((await handleMessageFormat({...context,msg:original})).action,'edited');
  assert.deepEqual(sent.at(-1),{jid:'a@g.us',content:{text:expected,edit:original.key}});
 }
});

test('لا يتغير الوضع إذا فشل تعديل رسالة تفعيله أو إيقافه',async()=>{
 clearFormatModes();let fail=true;const sent=[];
 const sock={sendMessage:async(jid,content)=>{if(fail)throw Error('edit failed');sent.push(content)}};
 const ctx={uid:'1',number:'1',jid:'chat',sock};
 const run=text=>handleMessageFormat({...ctx,msg:{key:{id:'msg',fromMe:true},message:{conversation:text}}});
 assert.equal((await run('/*')).action,'mode-failed');
 assert.equal((await run('لا تنسق')).handled,false);
 fail=false;await run('/*');fail=true;
 assert.equal((await run('/تنسيق_ايقاف')).action,'mode-failed');
 fail=false;assert.equal((await run('ما زال عريض')).action,'edited');
 assert.equal(sent.at(-1).text,'*ما زال عريض*');
});

test('فشل أمر قديم لا يتراجع عن وضع جديد وصله بعده',async()=>{
 clearFormatModes();let rejectFirst;let first=true;
 const sock={sendMessage:async()=>{if(first){first=false;return new Promise((_,reject)=>{rejectFirst=reject})}}};
 const ctx={uid:'1',number:'1',jid:'chat',sock};
 const run=text=>handleMessageFormat({...ctx,msg:{key:{id:'msg',fromMe:true},message:{conversation:text}}});
 const old=run('/*');await run('/>');rejectFirst(Error('failed'));await old;
 assert.equal((await run('نص')).mode,'/>');
});

test('عند فشل أمرين متداخلين لا يُستعاد وضع أمر فاشل',async()=>{
 clearFormatModes();const rejects=[];
 const sock={sendMessage:()=>new Promise((_,reject)=>rejects.push(reject))};
 const ctx={uid:'1',number:'1',jid:'chat',sock};
 const run=text=>handleMessageFormat({...ctx,msg:{key:{id:'msg',fromMe:true},message:{conversation:text}}});
 const first=run('/*'),second=run('/>');rejects[0](Error('first'));await first;rejects[1](Error('second'));await second;
 assert.equal((await run('نص')).handled,false);
});

test('علامات النجمة والخط ملاصقة للنص حتى عند وجود مسافات زائدة',()=>{
 const input='  أول سطر  \n\tثاني\t';
 assert.equal(formatMessageLines(input,'bold'),'*أول سطر*\n*ثاني*');
 assert.equal(formatMessageLines(input,'quote-bold'),'> *أول سطر*\n> *ثاني*');
 assert.equal(formatMessageLines(input,'strike'),'~أول سطر~\n~ثاني~');
 assert.equal(formatMessageLines(input,'quote'),'>   أول سطر  \n> \tثاني\t');
});

test('تعديل الكود نفسه إلى قلب بدون إرسال رسالة تأكيد جديدة',async()=>{
 clearFormatModes();const sent=[];const sock={sendMessage:async(jid,content)=>sent.push({jid,content})};
 const command={key:{id:'cmd',fromMe:true},message:{conversation:'/>*~'}};
 const ctx={uid:'1',number:'111',jid:'a',sock};
 const result=await handleMessageFormat({...ctx,msg:command});
 assert.equal(result.mode,'/>*~');assert.deepEqual(sent,[{jid:'a',content:{text:'❤️',edit:command.key}}]);
 const message={key:{id:'txt',fromMe:true},message:{conversation:'تست\nسطر'}};
 await handleMessageFormat({...ctx,msg:message});
 assert.equal(sent.at(-1).content.text,'> *~تست*~\n> *~سطر*~');
});

test('الرمز الخلفي والتركيبات والعشوائي لكل سطر',()=>{
 assert.equal(formatMessageLines('نص','/`'),'`نص`');
 assert.equal(formatMessageLines('نص','/*~`'),'*~`نص*~`');
 let i=0;const values=[0,.22,.44,.66,.9];
 assert.equal(formatMessageLines('أ\nب\nج\nد\nه','//',()=>values[i++]),'*أ*\n> ب\n> *ج*\n~د~\n`ه`');
});

test('الوضع العام يشمل المحادثات مع إمكانية تغييره أو إيقافه محلياً',async()=>{
 clearFormatModes();const sent=[];const sock={sendMessage:async(j,c)=>sent.push({j,c})};
 const ctx={uid:'1',number:'111',jid:'first',sock,globalCode:'/*'};
 const msg=(id,text)=>({key:{id,fromMe:true},message:{conversation:text}});
 await handleMessageFormat({...ctx,msg:msg('a','أول')});assert.equal(sent.at(-1).c.text,'*أول*');
 await handleMessageFormat({...ctx,jid:'second',msg:msg('b','ثاني')});assert.equal(sent.at(-1).c.text,'*ثاني*');
 await handleMessageFormat({...ctx,msg:msg('c','/~')});
 await handleMessageFormat({...ctx,msg:msg('d','محلي')});assert.equal(sent.at(-1).c.text,'~محلي~');
 await handleMessageFormat({...ctx,msg:msg('e','/تنسيق_ايقاف')});
 assert.equal((await handleMessageFormat({...ctx,msg:msg('f','بدون')})).handled,false);
 await handleMessageFormat({...ctx,jid:'second',msg:msg('g','ثابت')});assert.equal(sent.at(-1).c.text,'*ثابت*');
});

test('الأكواد غير المعروفة لا تستهلك أوامر البوت',async()=>{
 clearFormatModes();const sock={sendMessage:async()=>{throw Error('should not send')}};
 for(const text of ['/help','/مساعدة','/> test','/a','/']){
   const result=await handleMessageFormat({uid:'1',number:'1',jid:'a',sock,msg:{key:{id:'1',fromMe:true},message:{conversation:text}}});
   assert.equal(result.handled,false,text);
 }
});
