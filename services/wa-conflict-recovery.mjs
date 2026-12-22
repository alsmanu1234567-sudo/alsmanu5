// A 401 normally means a login was rejected. Do NOT retry it generally.
// Only the explicit stream-conflict signature on an already connected session
// receives a few cautious attempts; all other 401/403 failures keep their
// existing logout/reauthorization behavior.
const WINDOW_MS = 10 * 60_000;
const RETRY_DELAYS_MS = [15_000, 30_000, 60_000];

export function planConflict401({error, wasEverConnected, history = [], now = Date.now()}) {
  const code=Number(error?.output?.statusCode ?? error?.statusCode ?? 0);
  const explicit=String(error?.message || '').trim() === 'Stream Errored (conflict)';
  if (code !== 401 || !explicit || wasEverConnected !== true) return {handled:false};
  const recent=Array.isArray(history) ? history.filter(t=>Number.isFinite(t) && t<=now && now-t<WINDOW_MS) : [];
  if (recent.length >= RETRY_DELAYS_MS.length) return {handled:true,paused:true,history:recent};
  const next=[...recent,now];
  return {handled:true,paused:false,history:next,delayMs:RETRY_DELAYS_MS[recent.length],attempt:next.length};
}

// Inject scheduling so delayed callbacks cannot revive a cancelled/replaced
// session or interfere with an already established replacement socket.
export function scheduleConflict401({session,error,now=Date.now(),schedule=setTimeout,isCurrent,reconnect,notify=()=>{}}) {
  const plan=planConflict401({error,wasEverConnected:session?.wasEverConnected,history:session?.conflict401History,now});
  if (!plan.handled) return plan;
  session.conflict401History=plan.history;
  if (plan.paused) {
    session.autoReconnectPaused=true;
    session.nextAutoReconnectAt=0;
    try { Promise.resolve(notify()).catch(()=>{}); } catch { }
    return plan;
  }
  session.autoReconnectPaused=false;
  session.nextAutoReconnectAt=now+plan.delayMs;
  const timer=schedule(()=>{
    if (!isCurrent() || session.cancelled || session.autoReconnectPaused || session.sock) return;
    session.nextAutoReconnectAt=0;
    try { Promise.resolve(reconnect()).catch(()=>{}); } catch { }
  },plan.delayMs);
  timer?.unref?.();
  return plan;
}
