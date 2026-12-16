import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setDeps,handleMyMsgsCallback,handleMyMsgsTextInput,getMyMsgsSettingsForNumber} from '../../dist/my-msgs.mjs';
import {handleMessageFormat,clearFormatModes} from '../../services/my-message-format.mjs';

function setup(){
 const user={telegramId:'1',whatsappNumbers:[{number:'111',settings:{}}]};let state={};
 setDeps({getUser:()=>user,saveUser:(_id,patch)=>Object.assign(user,patch),init_state:()=>{},state_exports:{setState:(_id,s,data)=>{state={state:s,data}},clearState:()=>{state={}}}});
 const sent=[];const bot={sendMessage:async(...args)=>sent.push(args)};
 return {user,bot,sent,get state(){return state}};
}
test('القسم يحفظ اختيار الرقم مع إيقافه وتنظيف اختيارات المحادثات',async()=>{
 clearFormatModes();const t=setup();
 await handleMyMsgsCallback(t.bot,123,'1','mymsgs_show_format');
 assert.match(t.sent.at(-1)[1],/التنسيق العام/);assert.ok(t.sent.at(-1)[2].reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='mymsgs_format_set_random'));
 const wa=[];const sock={sendMessage:async(j,c)=>wa.push(c)};
 const msg=text=>({key:{id:'x',fromMe:true},message:{conversation:text}});
 await handleMessageFormat({uid:'1',number:'111',jid:'chat',sock,msg:msg('/~')});
 await handleMyMsgsCallback(t.bot,123,'1','mymsgs_format_set_bold');
 const s=getMyMsgsSettingsForNumber(t.user,'111');assert.equal(s.formatGlobalCode,'/*');
 await handleMessageFormat({uid:'1',number:'111',jid:'chat',sock,msg:msg('نص'),globalCode:s.formatGlobalCode});assert.equal(wa.at(-1).text,'*نص*');
 await handleMyMsgsCallback(t.bot,123,'1','mymsgs_format_set_off');assert.equal(getMyMsgsSettingsForNumber(t.user,'111').formatGlobalCode,null);
});
test('القسم يقبل تركيباً مخصصاً ويرفض الإدخال الخاطئ',async()=>{
 const t=setup();await handleMyMsgsCallback(t.bot,123,'1','mymsgs_format_custom');assert.equal(t.state.state,'mymsgs_format_input');
 await handleMyMsgsTextInput(t.bot,123,'1','/hello',t.state);assert.equal(t.state.state,'mymsgs_format_input');
 await handleMyMsgsTextInput(t.bot,123,'1','/>*~',t.state);
 assert.equal(getMyMsgsSettingsForNumber(t.user,'111').formatGlobalCode,'/>*~');assert.deepEqual(t.state,{});
});
test('ربط التنسيق بإعدادات رقم السوكت لا برقم آخر',async()=>{
 const source=await readFile(new URL('../../dist/index.mjs',import.meta.url),'utf8');
 assert.match(source,/resolveMyMsgsSocketNumber\(user2, activeSock\)/);
 assert.match(source,/globalCode:formatGlobalCode/);
});
