// Bounded, owner-scoped replay protection for retrying a single media upload.
// This does not cache file bytes or response data across process restarts.
import { createHash } from 'node:crypto';

export function createReplyUploadCache({ now = Date.now, ttl = 30 * 60_000, maxEntries = 1000 } = {}) {
  const entries = new Map();
  function fail(message, status) { const e = Error(message); e.status = status; return e; }
  async function run(uid, id, data, upload) {
    if (!id) return upload(); // backwards-compatible clients
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw fail('معرّف الرفع غير صالح', 400);
    if (!Buffer.isBuffer(data.buffer)) throw fail('بيانات الرفع غير صالحة', 400);
    const key = JSON.stringify([String(uid), id.toLowerCase()]);
    const meta = JSON.stringify([String(data.type||''),String(data.mime||''),String(data.name||'')]);
    const signature = createHash('sha256').update(meta).update(data.buffer).digest('hex');
    const time = now();
    for (const [k,v] of entries) if (v.done && time - v.at >= ttl) entries.delete(k);
    const prior = entries.get(key);
    if (prior) {
      if (prior.signature !== signature) throw fail('معرّف الرفع استُخدم لملف مختلف؛ أعد اختيار الملف', 409);
      return prior.promise;
    }
    if (entries.size >= maxEntries) {
      const old = [...entries].find(([,v])=>v.done);
      if (old) entries.delete(old[0]); else throw fail('عمليات الرفع مشغولة، حاول مجدداً', 503);
    }
    const item = { signature, at: time, done: false, promise: null };
    item.promise = Promise.resolve().then(upload).then(result => { item.done=true;item.at=now();return result; }, error => { if(entries.get(key)===item)entries.delete(key);throw error; });
    entries.set(key, item);
    return item.promise;
  }
  return { run };
}
