// Observe only our own phone's copies addressed to a bot. Some Baileys
// versions file these as self-chat, so the normal chat event cannot discover
// the recipient. This observer never modifies routing, sends or receipts.
function ownJid(value) {
  if(typeof value!=='string')return '';
  const match=/^([0-9]{6,20})(?::[0-9]{1,5})?@(s\.whatsapp\.net|lid)$/i.exec(value.trim());
  return match ? `${match[1]}@${match[2].toLowerCase()}` : '';
}
export function observeMetaBotIngress({sock,uid,isOwned,note}={}) {
  if(!sock?.ws?.on || !/^\d{1,20}$/.test(String(uid||'')) || typeof isOwned!=='function' || typeof note!=='function')return ()=>{};
  const ws=sock.ws;
  function onMessage(node) {
    try {
      if(node?.tag!=='message' || !isOwned(String(uid),sock))return;
      const from=ownJid(node?.attrs?.from);
      const own=[sock?.user?.id,sock?.user?.lid,sock?.user?.pn,sock?.user?.jid].map(ownJid).filter(Boolean);
      const target=String(node?.attrs?.recipient||'').trim();
      if(!from || !own.includes(from) || !/^[a-z0-9._-]+@bot$/i.test(target))return;
      note(String(uid),target,'','phone-copy');
    } catch { /* passive diagnostics must never affect message delivery */ }
  }
  ws.on('CB:message',onMessage);
  return ()=>{try { if(typeof ws.off==='function')ws.off('CB:message',onMessage);else ws.removeListener?.('CB:message',onMessage); } catch {}};
}
