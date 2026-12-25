import fs from 'node:fs';
import path from 'node:path';
// New pairing may clear an abandoned, unregistered attempt, never a completed
// or unreadable session (including symlinks), nor a live socket.
export function mayStartFreshPairing(root, key, live) {
  if (live && (live.wasEverConnected || live.state === 'connected' || live.connState === 'open')) return false;
  const dir = path.join(root,key);
  try {
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    const credsPath = path.join(dir,'creds.json');
    let st;
    try { st = fs.lstatSync(credsPath); } catch (e) { return e.code === 'ENOENT'; }
    if (!st.isFile() || st.isSymbolicLink()) return false;
    const creds = JSON.parse(fs.readFileSync(credsPath,'utf8'));
    return creds?.registered === false && !creds?.me?.id;
  } catch (e) { return e.code === 'ENOENT'; }
}
