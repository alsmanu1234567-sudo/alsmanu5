// Conservative chunks for sequential WhatsApp text sends. Rejoining preserves
// every character; split on grapheme boundaries whenever possible.
export function splitReplyText(value,maxUnits=3500){
  const text=String(value??'');if(!Number.isInteger(maxUnits)||maxUnits<2)throw Error('invalid chunk size');
  if(!text)return [];
  const parts=[];let offset=0;
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  while(offset<text.length){
    if(text.length-offset<=maxUnits){parts.push(text.slice(offset));break;}
    let length=0;
    // Segment bounded windows instead of the whole input; this avoids large
    // allocations and quadratic work on long replies.
    const sample=text.slice(offset,offset+maxUnits+64);
    if(segmenter){for(const part of segmenter.segment(sample)){const end=part.index+part.segment.length;if(end>maxUnits)break;length=end;}}
    else {for(const point of sample){if(length+point.length>maxUnits)break;length+=point.length;}}
    if(!length){length=maxUnits;if(/[\uD800-\uDBFF]/.test(text[offset+length-1]))length--;}
    parts.push(text.slice(offset,offset+length));offset+=length;
  }
  return parts;
}
export async function sendLongReplyText(sock,jid,text,{onSent=null,maxUnits=3500}={}){
  const chunks=splitReplyText(text,maxUnits),sent=[];
  for(const chunk of chunks){const message=await sock.sendMessage(jid,{text:chunk});sent.push(message);if(onSent)onSent(message)}
  return sent;
}
