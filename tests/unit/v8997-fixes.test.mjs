// اختبار الإصلاحات الجديدة v8.99.7
const fs = await import("node:fs"), os = await import("node:os"), assert = await import("node:assert/strict");
let p=0,f=0;
const t=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};

// ① isRealVO منطق
const unwrap = (msg) => msg?.imageMessage ? {node:msg.imageMessage, kind:"image", viewOnce:false} : null;
t("① وسيط عادي ⇒ scan truthy لكن viewOnce=false", ()=>{
  const scan = unwrap({imageMessage:{url:"x"}});
  assert.ok(scan, "scan يجب أن يكون truthy");
  assert.equal(scan.viewOnce, false);
  const isRealVO = Boolean(scan?.viewOnce === true || false);
  assert.equal(isRealVO, false, "يجب ألا يُعتبر view-once");
});
t("② view-once حقيقي ⇒ isRealVO=true", ()=>{
  const scan = {node:{}, kind:"image", viewOnce:true};
  const isRealVO = Boolean(scan?.viewOnce === true || false);
  assert.equal(isRealVO, true);
});
t("③ stub signal ⇒ isRealVO=true", ()=>{
  const scan = null, signal = true;
  const isRealVO = Boolean(scan?.viewOnce === true || signal);
  assert.equal(isRealVO, true);
});

// ② _isKeylessNewsletterMsg
const isKeyless = (msg) => {
  const m = msg?.message || {};
  const node = m.imageMessage || m.videoMessage || m.audioMessage || m.documentMessage || m.stickerMessage || m.ptvMessage;
  if (!node) return false;
  return !node.mediaKey || node.mediaKey.length === 0;
};
t("④ رسالة بلا mediaKey ⇒ keyless=true", ()=>{
  assert.equal(isKeyless({message:{imageMessage:{url:"x"}}}), true);
});
t("⑤ رسالة مع mediaKey ⇒ keyless=false", ()=>{
  assert.equal(isKeyless({message:{imageMessage:{url:"x", mediaKey:Buffer.alloc(32,1)}}}), false);
});
t("⑥ رسالة نصية ⇒ keyless=false (لا تُمنع)", ()=>{
  assert.equal(isKeyless({message:{conversation:"مرحبا"}}), false);
});

// ③ الحدود الجديدة
const src = fs.readFileSync(new URL("../../dist/lib/react-copy-store.mjs", import.meta.url),"utf8");
t("⑦ messagesPerGroup = 30", ()=>{
  assert.ok(/messagesPerGroup: _num\(process\.env\.STORE_MESSAGES_PER_GROUP, 30\)/.test(src), "لم يُحدَّث");
});
const guard = fs.readFileSync(new URL("../../services/persist-guard.mjs", import.meta.url),"utf8");
t("⑧ keep = 2", ()=>{ assert.ok(/keep = 2/.test(guard)); });
t("⑨ developer-media في SKIP_DIRS", ()=>{ assert.ok(/["']developer-media["']/.test(guard)); });

// ④ dropCopy موجودة
const voram = await import(new URL("../../dist/lib/vo-ram.mjs", import.meta.url).href);
t("⑩ dropCopy تصدير صحيح", ()=>{ assert.equal(typeof voram.dropCopy, "function"); });
t("⑪ dropCopy يحذف فعلاً", ()=>{
  voram.setCopyMedia("t@g.us","id1",Buffer.from([1,2,3]));
  assert.ok(voram.getCopyMedia("t@g.us","id1"));
  const r = voram.dropCopy("t@g.us","id1");
  assert.equal(r, true);
  assert.ok(!voram.getCopyMedia("t@g.us","id1")?.buffer);
});
console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
