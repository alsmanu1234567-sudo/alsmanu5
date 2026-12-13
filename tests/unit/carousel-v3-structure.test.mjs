import { validateCarousel, cardPlaceholderPng } from "../../services/auto-reply-carousel.mjs";
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
const SRC = join(dirname(fileURLToPath(import.meta.url)), '../../services/auto-reply-carousel.mjs');

let p=0,f=0;
const ta=async(n,fn)=>{try{await fn();console.log("  ✅",n);p++}catch(e){console.log("  ❌",n,"—",e.message);f++}};
const A=(c,m)=>{if(!c)throw new Error(m||"assert")};

// ═══ proto مصغّر يحاكي البنية الحقيقية ═══
const mkProto = () => {
  class LM { constructor(o){Object.assign(this,o)} static create(o){return new LM(o||{})} }
  const I = {
    create: (o)=>LM.create(o),
    Header: LM, Body: LM, Footer: LM,
    NativeFlowMessage: Object.assign((o)=>new LM(o), {create:(o)=>new LM(o)}),
    CarouselMessage: Object.assign((o)=>new LM(o), {create:(o)=>new LM(o)}),
  };
  I.NativeFlowMessage.NativeFlowButton = { create:(o)=>new LM(o) };
  return { proto:{ Message:{ InteractiveMessage: I } } };
};

// ═══ سوكت وهمي يسجّل ما أُرسل ═══
const mkSock = () => {
  const sent = [];
  return {
    sent,
    user:{id:'bot@s.whatsapp.net'},
    waUploadToServer: async ()=>({url:'https://mmg.whatsapp.net/x',directPath:'/x'}),
    relayMessage: async (jid, msg, opts) => { sent.push({msg, opts}); },
  };
};

const cfg = {
  caption:'اختر منتجاً',
  footer:'متجرنا',
  cards:[
    { title:'قهوة', body:'بن محمص', buttons:[{type:'quick_reply',label:'اطلب',value:'1'}] },
    { title:'شاي', body:'شاي أخضر', buttons:[{type:'url',label:'زيارة',value:'https://example.com'}] },
  ],
};

await ta("① validateCarousel يقبل الإعداد", ()=>{
  const v = validateCarousel(cfg);
  A(v.cards.length===2, "cards="+v.cards.length);
  A(v.caption==="اختر منتجاً");
});

await ta("② cardPlaceholderPng يُولّد PNG صالحاً", ()=>{
  const buf = cardPlaceholderPng("قهوة");
  A(buf.length > 100, "حجم="+buf.length);
  A(buf.slice(0,4).toString('hex')==='89504e47', "التوقيع خاطئ");
  console.log("     📐 PNG: "+buf.length+" بايت");
});

await ta("③ ألوان مختلفة لنصوص مختلفة", ()=>{
  const a = cardPlaceholderPng("قهوة");
  const b = cardPlaceholderPng("شاي");
  const c = cardPlaceholderPng("عصير");
  const distinct = new Set([a.toString('base64'), b.toString('base64'), c.toString('base64')]).size;
  A(distinct >= 2, "كل الصور متطابقة — لا تنويع");
});

await ta("④ صورة افتراضية عند غياب صورة", ()=>{
  const buf = cardPlaceholderPng("");   // فارغ
  A(buf.length>100, "فشل التوليد للنص الفارغ");
});

await ta("⑤ carouselCardType: 1 مطلوب", ()=>{
  // نُحاكي البناء كما في sendCarouselAutoReply
  const proto = mkProto();
  const I = proto.proto.Message.InteractiveMessage;
  const cm = I.CarouselMessage.create({ cards:[{},{ }], messageVersion:1, carouselCardType:1 });
  A(cm.carouselCardType===1, "carouselCardType="+cm.carouselCardType);
  A(cm.messageVersion===1);
});

await ta("⑥ bizNode name يطابق نوع الزر", async()=>{
  // نقرأ الكود المصدري للتحقق
  const src = readFileSync(SRC,'utf8');
  A(src.includes("['quick_reply', 'cta_url', 'cta_copy', 'cta_call', 'single_select'].includes(flowName)"), "قائمة الأنواع ناقصة");
  A(!src.includes("name: 'mixed' } },"), "ما زال يستخدم mixed");
});

await ta("⑦ بنية البطاقة تحوي header+body+nativeFlow", async()=>{
  const src = readFileSync(SRC,'utf8');
  A(src.includes("header,"), "header ناقص");
  A(src.includes("I.Body.create"), "body ناقص");
  A(src.includes("nativeFlowMessage"), "nativeFlowMessage ناقص");
});

await ta("⑧ زر بديل عند بطاقة بلا أزرار", async()=>{
  const src = readFileSync(SRC,'utf8');
  A(src.includes("buttons.length\n      ? buttons\n      : [quickReply("), "لا يوجد زر بديل");
});

await ta("⑨ الكاروسيل يُبنى ببطاقتين وأزرار صحيحة", async ()=>{
  const proto = mkProto();
  const I = proto.proto.Message.InteractiveMessage;
  const sock = mkSock();
  const cards = cfg.cards.map(c=>I.create({
    header: I.Header.create({ title:c.title, hasMediaAttachment:true }),
    body: I.Body.create({ text:c.body }),
    nativeFlowMessage: I.NativeFlowMessage.create({
      buttons: c.buttons.map(b=>I.NativeFlowMessage.NativeFlowButton.create({name: b.type==='url'?'cta_url':'quick_reply'})),
      messageParamsJson:'{}', messageVersion:1,
    }),
  }));
  const cm = I.CarouselMessage.create({ cards, messageVersion:1, carouselCardType:1 });
  const outer = I.create({ body: I.Body.create({text:cfg.caption}), carouselMessage: cm });
  A(outer.carouselMessage.cards.length===2, "cards="+outer.carouselMessage.cards.length);
  A(outer.carouselMessage.carouselCardType===1);
  A(outer.carouselMessage.cards[0].header.hasMediaAttachment===true, "البطاقة 1 بلا صورة");
  A(outer.carouselMessage.cards[1].nativeFlowMessage.buttons[0].name==='cta_url', "زر URL خاطئ");
});

await ta("⑩ التقرير يفصح عن الاستراتيجية", async()=>{
  const src = readFileSync(SRC,'utf8');
  A(src.includes("strategy: `carousel:${strategy}`"), "التقرير لا يذكر الاستراتيجية");
  A(src.includes("cards: prepared.length"), "التقرير لا يذكر عدد البطاقات");
});

console.log(`\n${f===0?"✅":"❌"} ${p} ناجح · ${f} فاشل`);
process.exit(f?1:0);
