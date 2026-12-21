// A relay call only writes to the socket: it proves neither server acceptance
// nor rendering. Missing an acknowledgement must never by itself cause a retry.
const active = new WeakMap();
function stateFor(ev) {
  let state = active.get(ev);
  if (state) return state;
  const pending = new Map();
  const notify = (id, value) => {
    for (const finish of [...(pending.get(id) || [])]) finish(value);
  };
  const update = rows => {
    for (const row of Array.isArray(rows) ? rows : [rows]) {
      const id = row?.key?.id, status = row?.update?.status;
      if (!id) continue;
      if (status === 0 || status === 'ERROR') notify(id, {status:'rejected',code:String(row?.update?.messageStubParameters?.[0] || '').slice(0,40)});
      else if ((typeof status === 'number' && status >= 2) || ['SERVER_ACK','DELIVERY_ACK','READ','PLAYED'].includes(status)) notify(id,{status:'accepted'});
    }
  };
  const receipt = rows => {
    for (const row of Array.isArray(rows) ? rows : [rows]) if (row?.key?.id && row.receipt) notify(row.key.id,{status:'accepted'});
  };
  state = {pending, update, receipt};
  active.set(ev,state);
  ev.on('messages.update', update);
  ev.on('message-receipt.update', receipt);
  return state;
}
export function observeRelayAck(sock, messageId, timeoutMs = 1800) {
  const ev = sock?.ev;
  if (!ev?.on || typeof ev.off !== 'function' || !messageId) return {result:Promise.resolve({status:'unknown'}),cancel(){}};
  const state = stateFor(ev);
  let finish, timer;
  const result = new Promise(resolve => {
    let done = false;
    finish = value => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const bucket = state.pending.get(messageId);
      bucket?.delete(finish);
      if (!bucket?.size) state.pending.delete(messageId);
      if (!state.pending.size) {
        ev.off('messages.update',state.update);
        ev.off('message-receipt.update',state.receipt);
        active.delete(ev);
      }
      resolve(value);
    };
    let bucket = state.pending.get(messageId);
    if (!bucket) state.pending.set(messageId,bucket=new Set());
    bucket.add(finish);
    timer = setTimeout(() => finish({status:'unknown'}), Math.max(0,Number(timeoutMs)||0));
  });
  return {result,cancel:()=>finish({status:'cancelled'})};
}
