// Ordering is scoped by callers; never compare or combine messages from different chats/numbers.
// Old archives can contain epoch seconds, newer ones use epoch milliseconds.
export function chatTimestamp(value) {
  let n=Number(value);
  if(!Number.isFinite(n) && typeof value==='string' && /^\d{4}-\d\d-\d\d[T ]/.test(value))n=Date.parse(value);
  if(!Number.isFinite(n)||n<=0)return 0;
  return n<100000000000?n*1000:n;
}
export function compareChatMessages(a,b){
  const diff=chatTimestamp(a?.ts)-chatTimestamp(b?.ts);if(diff)return diff;
  // For equal timestamps use the observed order when available. Legacy records
  // without an order keep their existing stable archive order (not random IDs).
  const ao=Number(a?.messageOrder),bo=Number(b?.messageOrder);
  return (Number.isFinite(ao)&&ao>0?ao:0)-(Number.isFinite(bo)&&bo>0?bo:0);
}
