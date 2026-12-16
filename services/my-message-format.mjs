// Local overrides are scoped to an account and chat, and cleared on restart.
// The optional formatGlobalCode is stored in the linked number's settings.
const modes = new Map();
const MAX_MODES = 5000;
const aliases = {bold:'/*',quote:'/>','quote-bold':'/>*',strike:'/~'};
const randomCodes = ['/*','/>','/>*','/~','/`'];
const scopeKey = (uid, number, jid) => JSON.stringify([String(uid), String(number), String(jid)]);

// Only the documented symbols are accepted: unrelated /commands must continue
// to reach the bot's existing command handlers.
export function parseFormatCode(value) {
  const code=String(value ?? '').trim();
  if(code==='//') return code;
  return /^\/[>*~`]{1,16}$/u.test(code) ? code : null;
}

export function formatMessageLines(text, mode, random=Math.random) {
  const code=parseFormatCode(aliases[mode] || mode);
  if(!code) return String(text);
  return String(text).split('\n').map(line=>{
    const cr=line.endsWith('\r')?'\r':'';
    const content=cr ? line.slice(0,-1) : line;
    if(!content.trim()) return line;
    const chosen=code==='//' ? randomCodes[Math.min(randomCodes.length-1,Math.max(0,Math.floor(random()*randomCodes.length)))] : code;
    const symbols=chosen.slice(1);
    // A quote uses '> ' at its requested position. Other marks surround the
    // text in the same order requested by the user, including the closing side.
    let prefix='', suffix='';
    for(const symbol of symbols){
      if(symbol==='>') prefix+='> ';
      else { prefix+=symbol; suffix+=symbol; }
    }
    return prefix+(suffix ? content.trim() : content)+suffix+cr;
  }).join('\n');
}
export function clearFormatModes(){modes.clear();}
export function clearFormatModesForNumber(uid,number){
  const u=String(uid),n=String(number);
  for(const key of modes.keys()){
    const [savedUser,savedNumber]=JSON.parse(key);
    if(savedUser===u && savedNumber===n) modes.delete(key);
  }
}
export async function handleMessageFormat({uid,number,jid,msg,sock,globalCode=null}) {
  if(!uid || !number || !jid || !msg?.key?.fromMe || !msg?.key?.id || !sock?.sendMessage) return {handled:false};
  const body=msg.message || {};
  // Media captions, protocol edits and reactions are intentionally untouched.
  const text=typeof body.conversation==='string' ? body.conversation : body.extendedTextMessage?.text;
  if(typeof text!=='string' || !text.trim()) return {handled:false};
  const key=scopeKey(uid,number,jid), command=text.trim();
  const selected=parseFormatCode(command), global=parseFormatCode(globalCode);
  if(selected || command==='/تنسيق_ايقاف') {
    const previous=modes.get(key);
    const effective=previous ? previous.mode : global;
    const next=selected && effective!==selected ? selected : null;
    const revision={mode:next, previous, failed:false};
    modes.delete(key);modes.set(key,revision);
    while(modes.size>MAX_MODES)modes.delete(modes.keys().next().value);
    try { await sock.sendMessage(jid,{text:'❤️',edit:msg.key}); }
    catch(error){
      revision.failed=true;
      if(modes.get(key)===revision){
        let fallback=previous;
        while(fallback?.failed) fallback=fallback.previous;
        if(fallback) modes.set(key,fallback); else modes.delete(key);
      }
      return {handled:true,action:'mode-failed',mode:modes.has(key)?modes.get(key).mode:global,error};
    }
    revision.previous=undefined;
    return {handled:true,action:'mode',mode:next};
  }
  const local=modes.get(key), mode=local ? local.mode : global;
  // Other bot commands remain commands rather than being rewritten.
  if(!mode || /^[!/.]/.test(command)) return {handled:false};
  const formatted=formatMessageLines(text,mode);
  try { await sock.sendMessage(jid,{text:formatted,edit:msg.key}); return {handled:true,action:'edited',mode}; }
  catch(error) { return {handled:true,action:'edit-failed',mode,error}; }
}
