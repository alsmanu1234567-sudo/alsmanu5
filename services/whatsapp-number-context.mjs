// Foundation for per-number isolation. This module has no storage or global
// selection; scoped consumers explicitly inject it while legacy paths require audit.
// Callers must pass the identity obtained from server-side authentication.

function fail(code, message, status=400) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  throw error;
}

function ownerId(value) {
  const uid = typeof value === 'string' ? value : (typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : '');
  if (!/^\d{1,20}$/.test(uid)) fail('INVALID_OWNER', 'هوية الحساب المصادق عليه غير صالحة', 401);
  return uid;
}

function numberId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    fail('NUMBER_REQUIRED', 'اختر رقماً مرتبطاً بحسابك');
  }
  return value;
}

function phoneDigits(value) {
  const phone = typeof value === 'string' ? value.trim() : '';
  if (!/^\+?\d{6,20}$/.test(phone)) return null;
  return phone.replace(/^\+/, '');
}

// Baileys exposes authState.creds.me as sock.user. In 7.2.1 the Contact
// type permits a PN-form phoneNumber while id can be LID; deployments also
// use pn/jid. Only accept explicit PN JIDs. LIDs are never decoded as phones.
export function verifiedSocketPhone(sock) {
  const user=sock?.user || {};
  const phones=new Set();
  for (const value of [user.id,user.pn,user.phoneNumber,user.jid]) {
    if(typeof value!=='string')continue;
    const match=/^(\d{6,20})(?::\d+)?@s\.whatsapp\.net$/.exec(value.trim());
    if(match)phones.add(match[1]);
  }
  // Conflicting PN claims cannot identify the socket safely.
  return phones.size===1 ? [...phones][0] : null;
}

// For an incoming event use its actual socket, not the browser's selection.
// Returns null on unknown identity, duplicate records or conflicting PN claims.
export function ownedNumberForSocket(numbers,sock,uidValue) {
  let uid;try{uid=ownerId(uidValue)}catch{return null}
  const phone=verifiedSocketPhone(sock);
  if(!phone || !Array.isArray(numbers))return null;
  const found=numbers.filter(n=>n && phoneDigits(n.number)===phone);
  if(found.length!==1)return null;
  const n=found[0];
  if(n.userId!=null && String(n.userId)!==uid)return null;
  if(typeof n.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(n.id))return null;
  if(numbers.filter(x=>x?.id===n.id).length!==1)return null;
  return n;
}

export function socketConnected(sock) {
  // Unknown is not connected. Avoid selecting another number if this socket's
  // liveness cannot be determined. Callers may supply a proven runtime check.
  if (sock?.ws?.readyState != null) return sock.ws.readyState === 1;
  return sock?.ws?.isOpen === true;
}

/** Resolve an owned number id and, when requested, its verified live socket.
 * This never mutates the active number, writes data, scans other owners, or
 * falls back to the first connected session.
 */
export function createWhatsAppNumberResolver({getUserNumbers, sessions, isConnected=socketConnected}={}) {
  if (typeof getUserNumbers !== 'function' || !sessions || typeof sessions.get !== 'function' || typeof isConnected !== 'function') {
    throw new TypeError('getUserNumbers, sessions and isConnected are required');
  }

  function resolve(uidValue, idValue, {requireConnected=false}={}) {
    const uid=ownerId(uidValue), id=numberId(idValue);
    const numbers=getUserNumbers(uid);
    if (!Array.isArray(numbers)) fail('NUMBERS_UNAVAILABLE', 'تعذر قراءة أرقام الحساب', 503);
    const matches=numbers.filter(n => n && n.id === id);
    if (!matches.length) fail('NUMBER_NOT_FOUND', 'الرقم غير موجود في حسابك', 404);
    if (matches.length !== 1) fail('NUMBER_AMBIGUOUS', 'معرّف الرقم مكرر؛ تحقق من بيانات الحساب', 409);
    const record=matches[0];
    if (record.hiddenFromNumberUi === true || (record.userId != null && String(record.userId) !== uid)) fail('NUMBER_NOT_FOUND', 'الرقم غير موجود في حسابك', 404);
    const phone=phoneDigits(record.number);
    if (!phone) fail('NUMBER_INVALID', 'رقم الهاتف المحفوظ غير صالح', 409);
    if (numbers.filter(n => n && phoneDigits(n.number) === phone).length !== 1) {
      fail('NUMBER_AMBIGUOUS', 'رقم الهاتف مكرر؛ تحقق من بيانات الحساب', 409);
    }

    // The registry currently holds user+phone aliases and sess_<sessionId>.
    // Legacy single-number aliases are considered only after checking the
    // socket's actual WhatsApp identity against the owned phone below.
    const keys=new Set([`${uid}_+${phone}`, `${uid}_${phone}`, uid, `sess_${uid}`]);
    const sessionId=typeof record.sessionId === 'string' ? record.sessionId : '';
    if (sessionId === uid || sessionId.startsWith(`${uid}_`)) {
      keys.add(sessionId);
      keys.add(`sess_${sessionId}`);
    }
    const live=new Set();
    for (const key of keys) {
      const entry=sessions.get(key), sock=entry?.sock || entry;
      if (!sock || typeof sock.sendMessage !== 'function' || verifiedSocketPhone(sock) !== phone) continue;
      if (entry?.cancelled === true) continue;
      let connected=false;
      try { connected=isConnected(sock, entry) === true; } catch { connected=false; }
      if (connected) live.add(sock);
    }
    if (live.size > 1) fail('SESSION_AMBIGUOUS', 'توجد أكثر من جلسة متصلة لهذا الرقم؛ أعد الاتصال', 409);
    const sock=live.values().next().value || null;
    if (requireConnected && !sock) fail('NUMBER_OFFLINE', 'الرقم المحدد غير متصل؛ لم يُستخدم رقم آخر', 409);
    return Object.freeze({uid, numberId:id, phone:`+${phone}`, connected:!!sock, socket:sock});
  }
  function list(uidValue) {
    const uid=ownerId(uidValue),records=getUserNumbers(uid);
    if(!Array.isArray(records))fail('NUMBERS_UNAVAILABLE','تعذر قراءة أرقام الحساب',503);
    const result=[];
    for(const record of records) {
      try {
        const ctx=resolve(uid,record?.id,{requireConnected:false});
        result.push({id:ctx.numberId,number:ctx.phone,label:String(record.label || ctx.phone).slice(0,100),connected:ctx.connected});
      } catch { /* malformed and ambiguous records cannot be safely selected */ }
    }
    return result;
  }
  function autoSelectionSafe(uidValue) {
    const uid=ownerId(uidValue), records=getUserNumbers(uid);
    if(!Array.isArray(records)) return false;
    for(const record of records) {
      if(record?.hiddenFromNumberUi===true)continue;
      try { resolve(uid,record?.id); }
      catch(error) { if(error?.code==='SESSION_AMBIGUOUS' || error?.code==='NUMBER_AMBIGUOUS') return false; }
    }
    return true;
  }
  // A single-account UI must not infer safety from list(): list deliberately
  // omits malformed or ambiguous entries. Inspect all owner-scoped aliases,
  // including sockets whose identity cannot be resolved to a number.
  function singleAccountVerified(uidValue) {
    const uid=ownerId(uidValue),records=getUserNumbers(uid);
    if(!Array.isArray(records)||typeof sessions.entries!=='function')return false;
    if(!autoSelectionSafe(uid))return false;
    const visible=list(uid),live=new Set();
    for(const [rawKey,entry] of sessions.entries()) {
      const key=String(rawKey),ownerKey=key.startsWith('sess_')?key.slice(5):key;
      if(ownerKey!==uid&&!ownerKey.startsWith(uid+'_'))continue;
      const sock=entry?.sock || entry;
      if(entry?.cancelled===true || !sock || typeof sock.sendMessage!=='function')continue;
      let connected;try{connected=isConnected(sock,entry)===true}catch{return false;}
      if(!connected){
        // An explicitly closed socket is safe to ignore; connecting/unknown
        // state is not evidence that there is no second connected number.
        if(sock.ws?.readyState===3 || (sock.ws?.isClosed===true))continue;
        return false;
      }
      const phone=verifiedSocketPhone(sock);
      if(!phone)return false;
      const matches=records.filter(r=>r?.hiddenFromNumberUi!==true&&phoneDigits(r?.number)===phone);
      if(matches.length!==1 || !visible.some(v=>v.id===matches[0].id&&v.connected))return false;
      live.add(sock);
    }
    return live.size===visible.filter(n=>n.connected).length;
  }
  return Object.freeze({resolve,list,autoSelectionSafe,singleAccountVerified});
}

/** Strict identity of an ingress socket. The socket must be the uniquely
 * registered live socket of the owned PN; unknown or stale sockets never
 * acquire a legacy chat scope. */
export function createIngressNumberSelector({getUserNumbers,sessions,isConnected=socketConnected}={}) {
  const resolver=createWhatsAppNumberResolver({getUserNumbers,sessions,isConnected});
  return (uid,sock)=>{
    try {
      const record=ownedNumberForSocket(getUserNumbers(String(uid)),sock,String(uid));
      if(!record)return null;
      const found=resolver.resolve(String(uid),record.id,{requireConnected:true});
      return found.socket===sock?record.id:null;
    } catch { return null; }
  };
}
