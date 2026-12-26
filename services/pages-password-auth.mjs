import { readFileSync, writeFileSync, renameSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest('hex');
const equal = (a,b) => { const x=Buffer.from(hash(a),'hex'), y=Buffer.from(hash(b),'hex'); return timingSafeEqual(x,y); };
export function createPagesPasswordAuth({dir, now=Date.now} = {}) {
  const passwordFile=join(dir,'باسوورد.txt'), sessionFile=join(dir,'web-device-sessions.json');
  let failures=[];
  function password() { try { return readFileSync(passwordFile,'utf8').trim(); } catch { return ''; } }
  function read() { try { const x=JSON.parse(readFileSync(sessionFile,'utf8')); return Array.isArray(x) ? x : []; } catch { return []; } }
  function write(items) {
    mkdirSync(dirname(sessionFile), {recursive:true,mode:0o700});
    const tmp=`${sessionFile}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try { writeFileSync(tmp,JSON.stringify(items),{mode:0o600,flag:'wx'}); renameSync(tmp,sessionFile); } finally { try { unlinkSync(tmp); } catch {} }
  }
  function verifyHash(tokenHash) {
    const p=password(); if (p.length < 12 || typeof tokenHash !== 'string' || !/^[a-f0-9]{64}$/.test(tokenHash)) return false;
    const ph=hash(p);
    return read().some(row => row && equal(row.tokenHash||'',tokenHash) && equal(row.passwordHash||'',ph));
  }
  function verify(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return false;
    return verifyHash(hash(token));
  }
  function login(input) {
    const n=now(); failures=failures.filter(t=>n-t < 5*60_000);
    if (failures.length>=10) return {ok:false,status:429,error:'محاولات كثيرة؛ انتظر خمس دقائق'};
    const p=password();
    if (p.length<12) return {ok:false,status:503,error:'ضع كلمة مرور قوية لا تقل عن 12 حرفاً في bol/باسوورد.txt'};
    if (typeof input !== 'string' || input.length>1024 || !equal(input,p)) { failures.push(n); return {ok:false,status:401,error:'كلمة المرور غير صحيحة'}; }
    failures=[];
    const token=randomBytes(32).toString('hex');
    const items=read().filter(x=>x.passwordHash===hash(p)).slice(-49);
    items.push({tokenHash:hash(token), passwordHash:hash(p), createdAt:n});
    write(items);
    return {ok:true,token};
  }
  return {login,verify,verifyHash,passwordFile};
}
