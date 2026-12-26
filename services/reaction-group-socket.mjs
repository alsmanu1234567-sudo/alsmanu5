import {verifiedSocketPhone, socketConnected} from './whatsapp-number-context.mjs';

// Select only sockets indexed under this account and authenticated as this PN.
// A live socket for a different number is never a fallback.
export function resolveReactionGroupSocket(uid, phone, {numberSocks, sessions, memorySessions, direct}={}) {
  const owner=String(uid||''), raw=String(phone||'').trim();
  if (!/^\d{1,20}$/.test(owner) || !/^\+?[\d\s()\-]+$/.test(raw)) return null;
  const wanted=raw.replace(/\D/g,''), candidates=new Set();
  if(wanted.length<6 || wanted.length>20)return null;
  const consider=value=>{
    if(value?.cancelled===true)return;
    const sock=value?.sock||value;
    if(sock && typeof sock.groupFetchAllParticipating==='function' && verifiedSocketPhone(sock)===wanted && socketConnected(sock)) candidates.add(sock);
  };
  try{if(typeof direct==='function')consider(direct(owner,raw));}catch{}
  const byOwner=numberSocks?.get?.(owner);
  if(byOwner && typeof byOwner.entries==='function')for(const [key,value] of byOwner.entries()){
    if(String(key).replace(/\D/g,'')===wanted)consider(value);
  }
  for(const map of [sessions,memorySessions]){
    if(!map || typeof map.entries!=='function')continue;
    for(const [key,value] of map.entries()){
      const k=String(key);
      if(k===owner || k===`sess_${owner}` || k.startsWith(`${owner}_`) || k.startsWith(`sess_${owner}_`))consider(value);
    }
  }
  // Multiple different live sockets for the same identity are ambiguous.
  return candidates.size===1 ? candidates.values().next().value : null;
}

// The web mount supplies its own forward module. Keep its scope independent
// from the developer console's similarly named private reference.
export function createReactionGroupProviders({forward,numberSocks,sessions,memorySessions}={}) {
  return {
    resolveGroupSock:(uid,phone)=>resolveReactionGroupSocket(uid,phone,{
      numberSocks,sessions,memorySessions,
      direct:(owner,number)=>forward?.sockForNumber?.(owner,number)
    }),
    getSavedGroups:(uid,phone)=>{
      const wanted=String(phone||'').replace(/\D/g,'');
      return (forward?.userGroups?.(uid,phone)||[]).filter(g=>wanted && String(g?.phoneNumber||'').replace(/\D/g,'')===wanted);
    }
  };
}
