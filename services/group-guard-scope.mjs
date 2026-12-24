// Stable internal namespace for guard engine instances. This is not an
// authorization decision: callers must first verify ownership of the number.
export function guardModuleScope(url) {
  const params = new URL(url).searchParams;
  if (!params.has('owner') && !params.has('number')) {
    if ([...params].length) throw new TypeError('Invalid guard scope');
    return null;
  }
  const owner=params.get('owner'), number=params.get('number');
  if (!/^\d{1,20}$/.test(owner || '') || !/^[A-Za-z0-9_-]{1,128}$/.test(number || '') ||
      [...params].length!==2 || params.toString()!==new URLSearchParams({owner,number}).toString()) {
    throw new TypeError('Invalid guard scope');
  }
  return Object.freeze({owner,number});
}

export function assertGuardScopeOwner(scope, uid) {
  if (scope && String(uid)!==scope.owner) throw new Error('Guard scope owner mismatch');
}

export function guardScopeUrl(baseUrl, uid, numberId) {
  const url=new URL(baseUrl);
  if(url.search || url.hash)throw new TypeError('Invalid guard module URL');
  url.search=new URLSearchParams({owner:String(uid),number:String(numberId)}).toString();
  guardModuleScope(url.href);
  return url.href;
}
