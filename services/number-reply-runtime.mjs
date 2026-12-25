// Building block for the reply dispatcher. A real ingress must pass its own
// socket, never a phone number from the message or a browser selection.
// Not yet wired to the production message handler.
export function createNumberReplyRuntime({selectIngressNumber,numberResolver,store}={}) {
  if(typeof selectIngressNumber!=='function' || typeof numberResolver?.resolve!=='function' || typeof store?.read!=='function')
    throw new TypeError('verified reply runtime dependencies required');
  return Object.freeze({
    forSocket(uid,socket) {
      if(typeof uid!=='string' || !/^\d{1,20}$/.test(uid) || !socket || typeof socket.sendMessage!=='function')throw Error('سياق جلسة الردود غير صالح');
      const numberId=selectIngressNumber(uid,socket);
      if(typeof numberId!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(numberId))throw Error('تعذر إثبات رقم الرسالة الواردة');
      const assertCurrent=()=>{
        if(selectIngressNumber(uid,socket)!==numberId)throw Error('اتصال رقم الردود تغيّر أو انقطع');
        const context=numberResolver.resolve(uid,numberId,{requireConnected:true});
        if(!context || String(context.uid)!==uid || context.numberId!==numberId || context.socket!==socket)throw Error('اتصال رقم الردود تغيّر أو انقطع');
        return context;
      };
      assertCurrent();
      const methods=new Map();
      const fenced=new Proxy(socket,{
        get(target,key) {
          const value=Reflect.get(target,key,target);
          if(typeof value!=='function')return value;
          const cached=methods.get(key);if(cached?.original===value)return cached.wrapped;
          const wrapped=(...args)=>{assertCurrent();return Reflect.apply(value,target,args);};
          methods.set(key,{original:value,wrapped});return wrapped;
        },
      });
      return Object.freeze({
        uid,numberId,socket:fenced,assertCurrent,
        list(){assertCurrent();const rows=store.read(uid,numberId);assertCurrent();return rows;},
        find(id){return this.list().find(r=>String(r.id)===String(id)) || null;},
      });
    },
  });
}
