// Bounded backoff: respond quickly to transient errors, respect server retry hints.
export function publishRetryMs(failures, baseMs = 5000, status = 0, retryAfter = '') {
 const count=Math.max(1,Number(failures)||1),base=Math.max(1,Number(baseMs)||5000);
 let ms=Math.min(60000,base*2**Math.min(8,count-1));
 if(status===401||status===403||status===429)ms=Math.max(ms,60000);
 if(retryAfter){const n=Number(retryAfter);const requested=Number.isFinite(n)?n*1000:Date.parse(retryAfter)-Date.now();if(Number.isFinite(requested)&&requested>0)ms=Math.max(ms,Math.min(requested,2147483647));}
 return ms;
}

export function githubRetryAfter(headers){
 const hint=headers?.get?.('retry-after');if(hint)return hint;
 if(headers?.get?.('x-ratelimit-remaining')==='0'){
  const reset=Number(headers.get('x-ratelimit-reset'));
  if(Number.isFinite(reset)&&reset>0)return String(Math.max(0,Math.ceil(reset-Date.now()/1000)));
 }
 return '';
}
