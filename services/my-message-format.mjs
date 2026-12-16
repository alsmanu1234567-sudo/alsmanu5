// Formatting modes are private to a connected account and a conversation.
// They are intentionally in memory: restart clears modes instead of silently
// editing messages after reconnection.
const modes = new Map();
const COMMANDS = new Map([['/*','bold'],['/>','quote'],['/>*','quote-bold'],['/~','strike']]);
const MAX_MODES = 5000;
const labels = { bold:'عريض', quote:'اقتباس', 'quote-bold':'اقتباس عريض', strike:'يتوسطه خط' };
const scopeKey = (uid, number, jid) => JSON.stringify([String(uid), String(number), String(jid)]);

export function formatMessageLines(text, mode) {
  return String(text).split('\n').map(line=>{
    const cr=line.endsWith('\r')?'\r':''; const content=cr?line.slice(0,-1):line;
    if (!content.trim()) return line;
    if(mode==='bold') return `*${content}*${cr}`;
    if(mode==='quote') return `> ${content}${cr}`;
    if(mode==='quote-bold') return `> *${content}*${cr}`;
    if(mode==='strike') return `~${content}~${cr}`;
    return line;
  }).join('\n');
}
export function clearFormatModes(){modes.clear();}
export async function handleMessageFormat({uid,number,jid,msg,sock}) {
  if(!uid || !number || !jid || !msg?.key?.fromMe || !msg?.key?.id || !sock?.sendMessage) return {handled:false};
  const body=msg.message || {};
  // Do not process media captions, protocol edits, reactions, or bot updates.
  const text=typeof body.conversation==='string' ? body.conversation : body.extendedTextMessage?.text;
  if(typeof text!=='string' || !text.trim()) return {handled:false};
  const key=scopeKey(uid,number,jid), command=text.trim();
  const selected=COMMANDS.get(command);
  if(selected || command==='/تنسيق_ايقاف') {
    const next=selected && modes.get(key)!==selected ? selected : null;
    if(next){modes.delete(key);modes.set(key,next);while(modes.size>MAX_MODES)modes.delete(modes.keys().next().value);}else modes.delete(key);
    const notice=next ? `✅ وضع التنسيق ${labels[next]} مفعّل في هذه المحادثة. أرسل الكود مرة أخرى أو /تنسيق_ايقاف لإيقافه.` : '⏹️ تم إيقاف وضع التنسيق في هذه المحادثة.';
    try { await sock.sendMessage(jid,{text:notice,edit:msg.key}); }
    catch(error){ return {handled:true,action:'mode',mode:next,error}; }
    return {handled:true,action:'mode',mode:next};
  }
  const mode=modes.get(key);
  // Leave command messages to the existing command handlers.
  if(!mode || /^[!/.]/.test(command)) return {handled:false};
  const formatted=formatMessageLines(text,mode);
  try { await sock.sendMessage(jid,{text:formatted,edit:msg.key}); return {handled:true,action:'edited',mode}; }
  catch(error) { return {handled:true,action:'edit-failed',mode,error}; }
}
