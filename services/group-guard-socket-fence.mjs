// Experimental building block for guard cutover; not used by legacy runtime.
// isValid must synchronously re-check owner, number, socket identity and liveness.
export function createGuardSocketFence({socket,isValid,filterEvent=null,allowOperation=null}={}) {
  if(!socket?.ev?.on || typeof isValid!=='function' || (filterEvent!==null && typeof filterEvent!=='function') || (allowOperation!==null && typeof allowOperation!=='function'))throw new TypeError('socket and validator required');
  let active=true;
  const listeners=new Map(), methods=new Map(), overrides=Object.create(null);
  const originalMethod=Symbol.for('arena.guardFence.originalMethod');
  const valid=()=>{if(!active)return false;try{return isValid(socket)===true;}catch{return false;}};
  const assertValid=()=>{if(!valid())throw Error('اتصال رقم الحماية تغيّر أو انقطع');};
  const assertAllowed=(name,args)=>{assertValid();if(allowOperation){let allowed=false;try{allowed=allowOperation(name,args)===true;}catch{}if(!allowed)throw Error('إجراء الحماية خارج النطاق المحدد');}};
  const ev={
    on(event,listener) {
      if(!active)throw Error('Guard socket disposed');
      if(typeof listener!=='function')throw new TypeError('listener required');
      const wrapped=(...args)=>{
        if(!valid())return;
        if(filterEvent){try{args=filterEvent(event,args);}catch{return;}if(!Array.isArray(args))return;}
        return listener(...args);
      };
      const byEvent=listeners.get(event) || new Map();
      const copies=byEvent.get(listener) || [];copies.push(wrapped);byEvent.set(listener,copies);listeners.set(event,byEvent);
      socket.ev.on(event,wrapped);return ev;
    },
    off(event,listener) {
      const byEvent=listeners.get(event),copies=byEvent?.get(listener);
      if(copies?.length) {
        const wrapped=copies.pop();
        if(typeof socket.ev.off==='function')socket.ev.off(event,wrapped);else socket.ev.removeListener?.(event,wrapped);
        if(!copies.length)byEvent.delete(listener);if(!byEvent.size)listeners.delete(event);
      }
      return ev;
    },
  };
  ev.removeListener=ev.off;
  const view=new Proxy(Object.create(null),{
    get(_target,key) {
      if(key==='ev')return ev;
      if(key===Symbol.for('arena.guardFence.assertValid'))return assertValid;
      if(key===Symbol.for('arena.guardFence.assertOperation'))return assertAllowed;
      if(Object.prototype.hasOwnProperty.call(overrides,key))return overrides[key];
      const value=socket[key];
      if(typeof value!=='function')return value;
      const cached=methods.get(key);if(cached?.value===value)return cached.wrapped;
      const wrapped=(...args)=>{assertAllowed(key,args);return value.apply(socket,args);};
      methods.set(key,{value,wrapped});return wrapped;
    },
    set(_target,key,value) {
      // group-guard wraps sendMessage to record its own outgoing messages.
      // Keep its wrapper on this view only, never mutate the real socket.
      if(key!=='sendMessage' || typeof value!=='function')throw Error('Unsupported guard socket mutation');
      if(value===methods.get(key)?.wrapped) {delete overrides[key];return true;}
      const guarded=function(...args){assertAllowed(key,args);return value.apply(this,args);};
      Object.defineProperty(guarded,originalMethod,{value});
      overrides[key]=guarded;return true;
    },
  });
  return Object.freeze({socket:view,dispose(){
    active=false;
    for(const [event,byEvent] of listeners)for(const copies of byEvent.values())for(const wrapped of copies){
      if(typeof socket.ev.off==='function')socket.ev.off(event,wrapped);else socket.ev.removeListener?.(event,wrapped);
    }
    listeners.clear();
  }});
}
