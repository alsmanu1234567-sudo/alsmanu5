import {guardScopeUrl} from './group-guard-scope.mjs';

// Not wired to the legacy engine: a future cutover must coordinate listeners,
// pending timers, and explicit migration of existing protections.
// Only a resolver that authenticates ownership may be injected.
export function createScopedGuardRegistry({numberResolver,importModule=(url)=>import(url),maxScopes=256}={}) {
  if(typeof numberResolver?.resolve!=='function' || typeof importModule!=='function')throw new TypeError('verified number resolver required');
  if(!Number.isInteger(maxScopes)||maxScopes<1||maxScopes>2048)throw new TypeError('invalid scope limit');
  const entries=new Map();
  return Object.freeze({
    async get(uid,id,{requireConnected=true}={}) {
      const first=numberResolver.resolve(uid,id,{requireConnected});
      if(!first || String(first.uid)!==String(uid) || first.numberId!==id || (requireConnected && !first.socket))throw Error('Invalid number context');
      const key=JSON.stringify([first.uid,first.numberId]);
      let promise=entries.get(key);
      if(!promise) {
        if(entries.size>=maxScopes)throw Error('Guard scope limit reached');
        const url=guardScopeUrl(new URL('./group-guard.mjs',import.meta.url),first.uid,first.numberId);
        promise=Promise.resolve().then(()=>importModule(url));entries.set(key,promise);
        promise.catch(()=>{if(entries.get(key)===promise)entries.delete(key);});
      }
      const engine=await promise;
      const current=numberResolver.resolve(uid,id,{requireConnected});
      if(!current || String(current.uid)!==String(first.uid) || current.numberId!==first.numberId || current.phone!==first.phone || (requireConnected && (!current.socket || current.socket!==first.socket)))throw Error('Number context changed');
      return Object.freeze({engine,context:current});
    },
  });
}
