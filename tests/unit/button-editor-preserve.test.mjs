import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {validateWebReply} from '../../dist/auto-reply-web.mjs';
const source=readFileSync(new URL('../../public/auto-replies.js',import.meta.url),'utf8');

test('layout change only toggles layout panels without reconstructing editor',()=>{
  const start=source.indexOf("    $('arForm').addEventListener('change',ev=>{");
  const end=source.indexOf("    $('arForm').addEventListener('input',refreshPreview);",start);
  assert.ok(start>=0&&end>start);
  const script=source.slice(start,end);
  assert.doesNotMatch(script,/openEditor|innerHTML|arContent/);
  let handler; const note={hidden:false},modern={hidden:true};
  const changes=[]; const label=()=>({classList:{toggle:(...x)=>changes.push(x)}});
  const radios=[{checked:true,closest:label},{checked:false,closest:label}];
  const form={addEventListener(_event,fn){handler=fn},querySelectorAll(){return radios}};
  vm.runInNewContext(script,{$:id=>({arForm:form,arClassicLayoutNote:note,arModernLayoutFields:modern}[id])});
  const existing={body:'unsaved',entries:['first','second'],image:'selected-file'};
  handler({target:{name:'arBtnKind',value:'modern'}});
  assert.equal(note.hidden,true);assert.equal(modern.hidden,false);
  handler({target:{name:'arBtnKind',value:'template'}});
  assert.equal(note.hidden,false);assert.equal(modern.hidden,true);
  assert.deepEqual(existing,{body:'unsaved',entries:['first','second'],image:'selected-file'});
  assert.ok(changes.length);
});

test('horizontal choice survives save and edit save with its button entries',()=>{
  const config={text:'اختر',buttonStyle:'template',entries:[{label:'القائمة',value:'الرد الأول'},{label:'المطور',value:'الرد الثاني'}]};
  const input={trigger:'قائمة',triggerType:'exact',replyType:'button_quick',target:'all',scope:'both',isActive:true,replyContent:JSON.stringify(config)};
  const saved=validateWebReply('test',input,{}); const reopened=JSON.parse(saved.replyContent);
  assert.equal(reopened.buttonStyle,'template');assert.deepEqual(reopened.entries,config.entries);
  const edited=validateWebReply('test',{...saved,replyContent:JSON.stringify({...reopened,text:'اختر من جديد'})},saved);
  assert.equal(JSON.parse(edited.replyContent).buttonStyle,'template');
  assert.deepEqual(JSON.parse(edited.replyContent).entries,config.entries);
});
