import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {renderReplyName} from '../../services/reply-name-mention.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guard-mentions-')); fs.mkdirSync(path.join(dir,'bot-data'));
process.env.BOT_EXTERNAL_DEPS_DIR=dir;
const guard=await import('../../services/group-guard.mjs');
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const group='120363000000000001@g.us', lid='170579491610832@lid';
const cfg={maxWarnings:3,kickOnLimit:false,kickDelaySec:0,cards:{warn1:'',warn2:'',warn3:''},cardImages:false};
test('تحذير نصي يمرّر المنشن في محتوى الرسالة ويحافظ على LID',async()=>{
 const sent=[];const sock={groupMetadata:async()=>({participants:[]}),sendMessage:async(jid,content,options)=>{sent.push({jid,content,options})}};
 await guard.issueWarning({userId:'test1',sock,groupJid:group,memberJid:lid,cfg,reason:'link'});
 assert.equal(sent.length,1);assert.deepEqual(sent[0].content.mentions,[lid]);assert.match(sent[0].content.text,/@170579491610832/);assert.equal(sent[0].options,undefined);
 assert.equal(await guard.resolveMentionJid(sock,group,lid),lid);
});
test('بطاقة تحذير وفشلها يحافظان على المنشن',async()=>{
 const image=path.join(dir,'image.png');fs.writeFileSync(image,'test');const sent=[];
 const sock={groupMetadata:async()=>({participants:[]}),sendMessage:async(jid,content)=>{sent.push(content);if(content.image)throw Error('image failed')}};
 await guard.issueWarning({userId:'test2',sock,groupJid:group,memberJid:lid,cfg:{...cfg,cards:{...cfg.cards,warn1:image},cardImages:true},reason:'link'});
 assert.equal(sent.length,2);assert.deepEqual(sent[0].mentions,[lid]);assert.deepEqual(sent[1].mentions,[lid]);assert.match(sent[1].text,/@170579491610832/);
});
test('متغير الاسم ينتج منشن في القروب ويبقى اسماً في الخاص',async()=>{
 const args={template:'أهلا {name} و {naem} و @nem',senderName:'محمد',senderJid:lid,isGroup:true,resolveMention:async()=>({jid:lid,token:'@170579491610832'})};
 assert.deepEqual(await renderReplyName(args),{text:'أهلا @170579491610832 و @170579491610832 و @170579491610832',mentions:[lid]});
 assert.deepEqual(await renderReplyName({...args,isGroup:false}),{text:'أهلا محمد و محمد و محمد',mentions:[]});
 assert.deepEqual(await renderReplyName({...args,resolveMention:async()=>{throw Error('offline')}}),{text:'أهلا محمد و محمد و محمد',mentions:[]});
});
