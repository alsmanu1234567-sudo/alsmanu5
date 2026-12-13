import * as P from "../../services/reply-poll-result.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const T=(fn,m)=>{let t=false;try{fn()}catch{t=true};A(t,m||"لم يرمِ")};

ta("① 3 خيارات بأصوات", ()=>{
  const c=P.validatePollResult({name:'أي لون؟',options:[{option:'أحمر',votes:10},{option:'أزرق',votes:25},{option:'أخضر',votes:5}]});
  A(c.options.length===3); A(c.totalVotes===40, "total="+c.totalVotes);
});
ta("② خيار واحد ⇒ يرمي", ()=>T(()=>P.validatePollResult({name:'x',options:['a']})));
ta("③ 13 خياراً ⇒ يرمي", ()=>T(()=>P.validatePollResult({name:'x',options:Array.from({length:13},(_,i)=>'o'+i)})));
ta("④ مكرر ⇒ يرمي", ()=>T(()=>P.validatePollResult({name:'x',options:['a','a']})));
ta("⑤ بلا اسم ⇒ يرمي", ()=>T(()=>P.validatePollResult({options:['a','b']})));
ta("⑥ نص بسيط يعمل (votes=0)", ()=>{
  const c=P.validatePollResult({name:'x',options:['أ','ب']});
  A(c.options[0].votes===0); A(c.totalVotes===0);
});
ta("⑦ proto صحيح", ()=>{
  const c=P.validatePollResult({name:'س',options:[{option:'A',votes:3},{option:'B',votes:7}]});
  const k=P.pollResultProto(c);
  A(k.pollResultSnapshotMessage.name==='س');
  A(k.pollResultSnapshotMessage.pollVotes.length===2);
  A(k.pollResultSnapshotMessage.pollVotes[0].option==='A');
  A(k.pollResultSnapshotMessage.pollVotes[0].optionVoteCount===3, "count");
  A(k.pollResultSnapshotMessage.pollVotes[1].optionVoteCount===7);
});
ta("⑧ quiz → pollType:1", ()=>{
  const c=P.validatePollResult({name:'x',options:['أ','ب'],quiz:true});
  A(c.pollType===1);
  A(P.pollResultProto(c).pollResultSnapshotMessage.pollType===1);
});
ta("⑨ عادي → pollType:0", ()=>{
  const c=P.validatePollResult({name:'x',options:['أ','ب']});
  A(c.pollType===0);
});
ta("⑩ fallback فيه أشرطة نسب", ()=>{
  const c=P.validatePollResult({name:'س',options:[{option:'أ',votes:50},{option:'ب',votes:50}]});
  const t=P.pollResultFallback(c);
  A(t.includes('50%'), "النسبة");
  A(t.includes('█'), "الأشرطة");
  A(t.includes('100'), "الإجمالي");
});
ta("⑪ fallback مع صفر أصوات لا يقسم على صفر", ()=>{
  const c=P.validatePollResult({name:'س',options:['أ','ب']});
  const t=P.pollResultFallback(c);
  A(t.includes('0%'), "النسبة");
});
ta("⑫ أصوات سالبة تُقيَّد إلى 0", ()=>{
  A(P.validatePollResult({name:'x',options:[{option:'a',votes:-5},{option:'b',votes:1}]}).options[0].votes===0);
});
ta("⑬ describe", ()=>{
  const d=P.describePollResult({name:'x',options:[{option:'a',votes:1},{option:'b',votes:2}]});
  A(d.ok); A(d.summary.includes('2'));
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
