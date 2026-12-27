import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const temp=mkdtempSync(join(tmpdir(),'wa-chat-names-'));process.env.BOT_DATA_DIR=temp;
const {bindGroupNameScope,rememberContactNames,rememberGroupMessageName,resolveGroupMemberName,persistGroupNameScope,flushGroupNameScope}=await import('../../services/group-member-names.mjs');
const sock=(phone)=>({user:{id:phone+'@s.whatsapp.net'}});
test('persists names only in verified owner/number/phone scope; saved names win',()=>{try{
 let a=sock('249100000001');assert.equal(bindGroupNameScope(a,'100','n1'),true);
 rememberGroupMessageName(a,{key:{remoteJid:'1@g.us',participant:'1@lid'},pushName:'ليلى'});rememberContactNames(a,[{id:'1@lid',name:'ليلى المحفوظة'}]);rememberGroupMessageName(a,{key:{remoteJid:'1@g.us',participant:'1@lid'},pushName:'اسم لاحق'});
 persistGroupNameScope(a);flushGroupNameScope(a);const files=readdirSync(join(temp,'chat-member-names-v1'));assert.equal(files.length,1);assert.match(readFileSync(join(temp,'chat-member-names-v1',files[0]),'utf8'),/ليلى المحفوظة/);
 const restored=sock('249100000001');assert.equal(bindGroupNameScope(restored,'100','n1'),true);assert.equal(resolveGroupMemberName(restored,{id:'1@lid'}),'ليلى المحفوظة');
 const otherOwner=sock('249100000001');bindGroupNameScope(otherOwner,'101','n1');assert.equal(resolveGroupMemberName(otherOwner,{id:'1@lid'}),'عضو');
 const otherPhone=sock('249100000002');bindGroupNameScope(otherPhone,'100','n1');assert.equal(resolveGroupMemberName(otherPhone,{id:'1@lid'}),'عضو');
 assert.equal(bindGroupNameScope(restored,'101','n1'),false);assert.equal(bindGroupNameScope({user:{id:'123@lid'}},'100','n1'),false);
 }finally{rmSync(temp,{recursive:true,force:true})}});
