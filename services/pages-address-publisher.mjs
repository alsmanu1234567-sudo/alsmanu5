// Publish only the public tunnel origin, never bearer credentials or sessions.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = 'alsmanu1234567-sudo/alsmanu-groups-web';
const PATH = 'bot-address.json';
export function validPublishedOrigin(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && /^[a-z0-9-]+\.trycloudflare\.com$/i.test(u.hostname) && !u.port && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash ? u.origin : null;
  } catch { return null; }
}
export function createPagesAddressPublisher({externalDir, fetcher=globalThis.fetch, log=console.log, refreshMs=1_800_000, retryMs=30_000} = {}) {
  const endpoint = `https://api.github.com/repos/${REPO}/contents/${PATH}`;
  let desired = null, timer = null, running = false, generation = 0, stopped = false;
  function credential() {
    try { const token=readFileSync(join(externalDir, 'github-token.txt'), 'utf8').trim(); if (token) return token; } catch {} return String(process.env.PAGES_GITHUB_TOKEN || '').trim();
  }
  function schedule(delay) {
    clearTimeout(timer);
    if (!stopped) { timer = setTimeout(run, delay); timer.unref?.(); }
  }
  async function run() {
    if (running || stopped) return;
    const version = generation, origin = desired, token = credential();
    if (!token) { log('[PAGES] ضع توكن GitHub بصلاحية Contents في bol/github-token.txt لتحديث عنوان السيرفر.'); schedule(retryMs); return; }
    running = true;
    let ok = false;
    try {
      const headers = {Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'alsmanu-pages-publisher'};
      const get = await fetcher(endpoint, {headers,signal:AbortSignal.timeout(20000)});
      if (get.status !== 404 && !get.ok) throw Error(`GitHub HTTP ${get.status}`);
      const previous = get.ok ? await get.json() : null;
      const data = {origin, updatedAt:new Date().toISOString(), expiresAt:new Date(Date.now()+refreshMs*3).toISOString()};
      const body = {message:'Update bot server availability', branch:'main', content:Buffer.from(JSON.stringify(data)+'\n').toString('base64'), ...(previous?.sha ? {sha:previous.sha} : {})};
      const put = await fetcher(endpoint, {method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
      if (!put.ok) throw Error(`GitHub HTTP ${put.status}`);
      ok=true;
      log(origin ? '[PAGES] تم تحديث عنوان السيرفر العام في مستودع الموقع.' : '[PAGES] تم إعلان أن الرابط غير متاح.');
    } catch (error) { log('[PAGES] تعذر تحديث عنوان السيرفر؛ ستُعاد المحاولة. ' + String(error?.message || '').replace(token,'[محجوب]')); }
    finally { running=false; schedule(version !== generation ? 0 : ok ? refreshMs : retryMs); }
  }
  return {
    setOrigin(value) { const next=value ? validPublishedOrigin(value) : null; if (value && !next) throw Error('عنوان النفق غير صالح'); desired=next; generation++; schedule(0); },
    stop() { stopped=true; clearTimeout(timer); },
    runNow:run,
  };
}
