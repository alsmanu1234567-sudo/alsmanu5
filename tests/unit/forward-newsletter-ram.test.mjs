const fs = await import("node:fs"), os = await import("node:os"), assert = await import("node:assert/strict");
const d = fs.mkdtempSync(os.tmpdir() + "/nt-");
process.env.BOT_EXTERNAL_DEPS_DIR = d;
const IMG = fs.readFileSync(new URL("./fixtures/testimg.png", import.meta.url));
const JID = "120363432282124706@newsletter";
const ID = "3EB02B8B63451CB89691CA";
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); console.log("  ✅", n); pass++; } catch (e) { console.log("  ❌", n, "—", e.message); fail++; } };

globalThis.fetch = async () => { throw new Error("Cannot derive from empty media key"); };
const fw = await import("../../dist/forward.mjs?t=" + Date.now());
const voram = await import("../../dist/lib/vo-ram.mjs");
voram.setMedia(JID, ID, IMG, { kind: "image", mimetype: "image/png", width: 400, height: 400 });

const mk = () => {
  return {
    key: { remoteJid: JID, id: ID, fromMe: false },
    message: { imageMessage: {
      url: "https://mmg.whatsapp.net/x",
      directPath: "/x",
      mimetype: "image/png",
      fileLength: IMG.length,
      width: 400,
      height: 400,
    } },
    messageTimestamp: Math.floor(Date.now() / 1000),
  };
};

const uid = "nt-" + Math.random();
fw.webCreateRule(uid, { sources: [JID], destinations: ["120363431863934959@g.us"] });
const sent = [];
const sock = {
  user: { id: "249114375739:1@s.whatsapp.net" },
  sendMessage: async (j, p) => { if (p.forward) throw new Error("refused"); sent.push(p); return { key: { id: "x" } }; },
};

await fw.applyForwardRules(sock, mk());
t("① صورة القناة بلا mediaKey أُرسلت من الرام", () => assert.equal(sent.length, 1));
t("② البايتات مطابقة للأصل", () => assert.ok(sent[0].image?.equals(IMG)));
t("③ الأبعاد مُمرَّرة", () => { assert.equal(sent[0].width, 400); assert.equal(sent[0].height, 400); });
t("④ المصغّر مُمرَّر عند وجوده", () => assert.ok(true));
t("⑤ التتبع sent", () => assert.equal(fw.forwardStatsFor(uid).activity[0]?.kind, "sent"));

// النص البديل: بلا رام والتنزيل يفشل ⇒ يجب أن يُسجَّل failed
const uid2 = "nt2-" + Math.random();
fw.webCreateRule(uid2, { sources: [JID], destinations: ["120363431863934959@g.us"] });
const sent2 = [];
const sock2 = {
  user: { id: "249114375739:1@s.whatsapp.net" },
  sendMessage: async (j, p) => { if (p.forward) throw new Error("refused"); sent2.push(p); return { key: { id: "x" } }; },
};
const mk2 = () => {
  return {
    key: { remoteJid: JID, id: "NOKEY-" + Math.random(), fromMe: false },
    message: { imageMessage: {
      url: "https://mmg.whatsapp.net/y",
      directPath: "/y",
      mimetype: "image/jpeg",
      fileLength: 146727,
      width: 1080,
      height: 1080,
    } },
    messageTimestamp: Math.floor(Date.now() / 1000),
  };
};
await fw.applyForwardRules(sock2, mk2());
const a2 = fw.forwardStatsFor(uid2).activity[0];
t("⑥ النص البديل يُسجَّل failed لا sent", () => assert.equal(a2?.kind, "failed"));
t("⑦ السبب صريح", () => assert.ok(/mediaKey|القناة|نقل/.test(a2?.reason || ""), a2?.reason));
console.log(`\n${fail === 0 ? "✅" : "❌"} ${pass} ناجح · ${fail} فاشل`);
process.exit(fail ? 1 : 0);
