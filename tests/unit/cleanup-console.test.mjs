import { overview, purge, targetIds } from "../../services/developer/cleanup.mjs";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
let p=0,f=0;
const t=(n,fn)=>{try{fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};
const ta=async(n,fn)=>{try{await fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};

const root = mkdtempSync(join(tmpdir(),"cleanup-"));
// نحاكي بنية الإنتاج
mkdirSync(join(root,"data","persist-backups"),{recursive:true});
mkdirSync(join(root,"bot-data","developer-media"),{recursive:true});
// 3 نسخ احتياطية
for(let i=0;i<3;i++) writeFileSync(join(root,"data","persist-backups",`snapshot-2026-12-1${i}T00-00-00.snap.gz`), Buffer.alloc(100000, i));
// ملف لا يطابق النمط — يجب ألا يُحسب
writeFileSync(join(root,"data","persist-backups","README.txt"), "لا تحذفني");
// 5 وسائط مطوّر
for(let i=0;i<5;i++) writeFileSync(join(root,"bot-data","developer-media",`${i}.bin`), Buffer.alloc(50000, i));

await ta("① overview يرى النسخ الثلاث", async ()=>{
  const o = await overview({root});
  const b = o.targets.find(x=>x.id==="backups");
  A(b.files===3, "files="+b.files);
  A(b.keepLatest===1);
  A(b.freeableFiles===2, "freeable="+b.freeableFiles);  // يبقي 1
});
await ta("② README.txt غير محسوب", async ()=>{
  const o = await overview({root});
  const b = o.targets.find(x=>x.id==="backups");
  A(b.files===3, "يجب أن يستثني README");
});
await ta("③ dev-media: 5 ملفات كلها قابلة", async ()=>{
  const o = await overview({root});
  const d = o.targets.find(x=>x.id==="dev-media");
  A(d.files===5); A(d.freeableFiles===5);
});
await ta("④ purge بلا تأكيد يرمي", async ()=>{
  let threw=false;
  try { await purge({ids:["backups"],confirmation:"",root}); } catch(e){ threw=/حذف/.test(e.message) }
  A(threw,"لم يرم");
});
await ta("⑤ purge بكلمة خاطئة يرمي", async ()=>{
  let threw=false;
  try { await purge({ids:["backups"],confirmation:"delete",root}); } catch(e){ threw=true }
  A(threw);
});
await ta("⑥ purge يحذف ويُبقي الأحدث", async ()=>{
  const r = await purge({ids:["backups"],confirmation:"حذف",root});
  A(r.freedFiles===2, "حذف="+r.freedFiles);
  const rest = readdirSync(join(root,"data","persist-backups"));
  A(rest.filter(n=>n.endsWith(".snap.gz")).length===1, "يجب أن يبقى 1");
  A(rest.includes("README.txt"), "README يجب أن يبقى");
});
await ta("⑦ purge dev-media يحذف الكل", async ()=>{
  const r = await purge({ids:["dev-media"],confirmation:"حذف",root});
  A(r.freedFiles===5);
  A(readdirSync(join(root,"bot-data","developer-media")).length===0);
});
await ta("⑧ overview بعد الحذف = صفر قابل للتحرير", async ()=>{
  const o = await overview({root});
  A(o.freeableFiles===0, "freeable="+o.freeableFiles);
});
await ta("⑨ targetIds يعيد 3", async ()=>{ A(targetIds().length===3) });
await ta("⑩ هدف غير موجود يُرفض", async ()=>{
  let threw=false;
  try{ await purge({ids:["wa-sessions"],confirmation:"حذف",root}) }catch(e){threw=true}
  A(threw,"يجب رفض هدف غير معروف");
});
console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
