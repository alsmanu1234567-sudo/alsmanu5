import { mkdirSync, writeFileSync, renameSync, unlinkSync, chmodSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

// The link is a bearer credential; never publish it as a static asset or commit it.
export function ownerLinkPath({externalDir, projectDir} = {}) {
  const dir = String(externalDir || '').trim() || join(dirname(resolve(projectDir || process.cwd())), 'bol');
  return join(resolve(dir), 'رابط الويب اب الحالي.txt');
}
export function createOwnerLinkPublisher({file, makeLink, log = console.log}) {
  function write(text) {
    mkdirSync(dirname(file), {recursive:true,mode:0o700});
    const tmp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      writeFileSync(tmp,text,{encoding:'utf8',mode:0o600,flag:'wx'});
      renameSync(tmp,file);chmodSync(file,0o600);
    } finally { try { unlinkSync(tmp); } catch {} }
  }
  return {
    unavailable() { write('الرابط غير متاح حالياً. تتم محاولة إنشائه تلقائياً؛ راجع هذا الملف لاحقاً.\n'); },
    publish(base) {
      const url = makeLink(base);
      if (!url || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/webapp\?token=[a-f0-9]{48}$/i.test(url)) throw Error('رابط الويب غير صالح أو غير موثق');
      write(url+'\n');
      log(`[WEBAPP] رابطك الخاص (لا تشاركه): ${url}`);
      log(`[WEBAPP] حُفظ الرابط في: ${file}`);
      return url;
    }
  };
}
