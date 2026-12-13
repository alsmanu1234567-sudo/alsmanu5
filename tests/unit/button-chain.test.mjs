import { sendTemplateAutoReply, formatInteractiveFallback, makeInteractiveMessage } from "../../services/auto-reply-interactive.mjs";
let p=0,f=0;
const ta=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};

// ═══ محاكاة sock يرفض كل قوالب الأزرار (لا إقرار) ═══
function fakeSock({ ack=true } = {}) {
  const listeners = {};
  return {
    user: { id: '249000000000:1@s.whatsapp.net' },
    sent: [],
    ev: {
      on: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
      off: (ev, fn) => { listeners[ev] = (listeners[ev]||[]).filter(x=>x!==fn); },
    },
    relayMessage: async (jid, msg, opts) => {
      // الخادم يرفض صامتاً — لكن relayMessage تعود بنجاح
      if (ack) setTimeout(() => {
        for (const fn of (listeners['messages.update']||[])) {
          fn([{ key: { id: opts.messageId }, update: { status: 1 } }]);
        }
      }, 10);
      return undefined;
    },
    sendMessage: async (jid, payload) => { this.sent && 0; return undefined; },
  };
}

const lib = { generateWAMessageFromContent: (jid, content, opts) => ({ key: { id: 'MSG_' + Math.random().toString(36).slice(2) }, message: content }) };
const rule = { replyType:'button_quick', replyContent: JSON.stringify({text:'اختر',buttonStyle:'template',entries:[{label:'نعم',id:'y'},{label:'لا',id:'n'}]}) };

// ═══ ① الخادم يقبل ═══
await ta("① خادم يقبل ⇒ ينجح بإقرار", async ()=>{
  const sock = fakeSock({ack:true});
  const r = await sendTemplateAutoReply(sock, '249111@s.whatsapp.net', rule, { baileys: lib, ackTimeout: 400 });
  A(r.sent===true); A(r.acked===true, "acked");
  A(r.buttons===2);
});

// ═══ ② الخادم يرفض ⇒ يرمي (وهذا يفعّل البديل) ═══
await ta("② خادم يرفض ⇒ يرمي بلا إقرار", async ()=>{
  const sock = fakeSock({ack:false});
  let threw=false;
  try { await sendTemplateAutoReply(sock, '249111@s.whatsapp.net', rule, { baileys: lib, ackTimeout: 300 }); }
  catch(e){ threw=true; A(e.message.includes('إقرار'), e.message.slice(0,80)); }
  A(threw, "لم يرمِ — سبب الصفر ردود!");
});

// ═══ ③ البديل النصي يعمل دائماً ═══
ta("③ البديل النصي غير فارغ", ()=>{
  const t = formatInteractiveFallback(rule);
  A(t.includes('اختر'), "بلا نص");
  A(t.length > 5, "فارغ");
});

// ═══ ④ modern لا يزال يعمل ═══
ta("④ modern ⇒ useTemplate=false", ()=>{
  const r={replyType:'button_quick',replyContent:JSON.stringify({text:'x',entries:[{label:'أ',id:'1'}]})};
  A(makeInteractiveMessage(r,{}).useTemplate===false);
});

// ═══ ⑤ الورقة أُعيدت ═══
ta("⑤ bottom_sheet أُعيد (messageParams)", ()=>{
  const r={replyType:'button_quick',replyContent:JSON.stringify({text:'x',buttonStyle:'compact',entries:[{label:'أ',id:'1'}]})};
  const m=makeInteractiveMessage(r,{});
  A(m.messageParams && m.messageParams.includes('in_thread_buttons_limit'), "messageParams="+m.messageParams);
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
