// Merge one server's public presence into the directory; never include secrets.
// The caller MUST use GitHub's content SHA for compare-and-swap and retry a conflict.
import {validPublishedOrigin} from './pages-address-publisher.mjs';
export function mergeServerDirectory(previous, {id,name,origin,now=Date.now(),ttlMs=5400000}) {
  if(!/^[a-f0-9]{32}$/.test(id)) throw Error('invalid server id');
  if(typeof name!=='string'||!name.trim()||name.length>80||/[\u0000-\u001f\u007f]/.test(name)) throw Error('invalid server name');
  if(origin!==null&&!validPublishedOrigin(origin)) throw Error('invalid server origin');
  if(!Number.isFinite(now)||!Number.isFinite(ttlMs)||ttlMs<=0) throw Error('invalid expiry');
  if(previous!=null&&(typeof previous!=='object'||Array.isArray(previous))) throw Error('invalid directory');
  const rows=previous?.servers;
  if(rows!==undefined&&!Array.isArray(rows)) throw Error('invalid server directory');
  const seen=new Set();
  const servers=(rows||[]).filter(row=>{
    if(!row||typeof row!=='object'||!/^[a-f0-9]{32}$/.test(row.id)||seen.has(row.id)) throw Error('invalid server entry');
    seen.add(row.id);return row.id!==id;
  });
  servers.push({id,name:name.trim(),origin,updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+ttlMs).toISOString()});
  // Preserve legacy fields for older Pages clients during a controlled migration.
  return {...(previous||{}),version:2,servers};
}
