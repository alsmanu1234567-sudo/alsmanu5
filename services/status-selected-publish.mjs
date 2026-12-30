// Explicit, one-time Status recipients. No phone privacy settings are changed.
const MAX=20*1024*1024;
export async function publishSelectedStatus({socket,phone,verifyIdentity,input}={}) {
 if(!socket || typeof socket.sendMessage!=='function' || !/^\d{6,20}$/.test(String(phone||'')) || typeof verifyIdentity!=='function')throw Error('تعذر التحقق من الرقم المتصل');
 const numbers=input?.numbers;
 if(!Array.isArray(numbers)||numbers.length>500)throw Error('حدد حتى 500 رقم بصيغة دولية');
 const ids=[];
 for(const raw of numbers){
  const val=String(raw||'').trim();
  if(!/^\+?\d{7,20}$/.test(val))throw Error('اكتب كل رقم دولياً مع رمز الدولة، مثل +249...');
  ids.push(val.replace(/^\+/, '')+'@s.whatsapp.net');
 }
 const recipientList=[...new Set([String(phone)+'@s.whatsapp.net',...ids])];
 const kind=String(input?.type||'');let content,opts={broadcast:true,statusJidList:recipientList};
 if(kind==='text'){
  const text=String(input?.text||'').trim();if(!text||text.length>700)throw Error('أدخل نصاً حتى 700 حرف');content={text};
  if(input?.color){if(!/^#[0-9a-fA-F]{6}$/.test(input.color))throw Error('لون الحالة غير صالح');opts.backgroundColor=input.color;opts.font=2;}
 }else if(kind==='image'||kind==='video'){
  const encoded=String(input?.data||'');if(!encoded||encoded.length>Math.ceil(MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('الملف غير صالح أو أكبر من 20 ميغابايت');
  const buffer=Buffer.from(encoded,'base64');if(buffer.length<12||buffer.length>MAX)throw Error('الملف غير صالح أو أكبر من 20 ميغابايت');
  const image=(buffer[0]===255&&buffer[1]===216&&buffer[2]===255)||buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP');
  const video=buffer.toString('ascii',4,8)==='ftyp';if(kind==='image'&&!image)throw Error('استخدم صورة JPEG أو PNG أو WebP');if(kind==='video'&&!video)throw Error('استخدم فيديو MP4 متوافقاً');
  const caption=String(input?.caption||'').trim();if(caption.length>700)throw Error('التعليق أطول من 700 حرف');content={[kind]:buffer,caption};if(kind==='video')content.mimetype='video/mp4';
 }else throw Error('نوع الحالة غير مدعوم');
 verifyIdentity();
 // A returned message key is not proof that WhatsApp accepted or displayed it.
 // Never retry automatically if the transport result is uncertain.
 const sent=await socket.sendMessage('status@broadcast',content,opts);
 return {ok:true,messageId:sent?.key?.id||null,requestedRecipients:recipientList.length-1,visibilityConfirmed:false};
}
