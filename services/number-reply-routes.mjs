import {readImageRef,openVideoPreview,openAudioPreview,videoPreviewRange} from './reply-media.mjs';

// Separate staged endpoints. Responses explicitly say that dispatch is not yet
// connected; do not expose them as an active reply editor until cutover.
export function registerNumberReplyRoutes(app,{guard,parseJson,parseReplyUpload,numberReplyService,numberResolver}={}) {
  if(typeof guard!=='function' || typeof parseJson!=='function' || typeof parseReplyUpload!=='function')throw TypeError('reply routes require auth and parsers');
  const available=()=>{if(typeof numberReplyService?.forNumber!=='function'||typeof numberResolver?.resolve!=='function'){const e=Error('خدمة عزل الردود غير جاهزة');e.status=503;throw e;}};
  const idFrom=req=>{
    const values=[req.query?.sourceNumberId,req.body?.sourceNumberId,req.headers?.['x-source-number-id']].filter(v=>v!==undefined && v!==null);
    if(!values.length || values.some(v=>typeof v!=='string'||!v) || values.some(v=>v!==values[0]))throw Error('اختر رقم ردود واحداً يطابق الطلب');
    return values[0];
  };
  const scoped=(uid,req)=>{available();const id=idFrom(req);const ctx=numberResolver.resolve(String(uid),id,{requireConnected:false});if(!ctx||String(ctx.uid)!==String(uid)||ctx.numberId!==id)throw Error('الرقم لا يخص الحساب');return {id,service:numberReplyService.forNumber(String(uid),id)};};
  const metadata={dispatchActive:false,notice:'الردود النطاقية قيد التجهيز ولا تعمل على واتساب بعد'};
  const staged=handler=>guard(async(uid,req,res)=>{res.setHeader('X-Reply-Dispatch-Active','false');return handler(uid,req,res);});
  app.get('/api/replies/scoped/numbers',staged(async uid=>{available();return {numbers:numberResolver.list(String(uid)),...metadata};}));
  app.get('/api/replies/scoped/list',staged(async(uid,req)=>{const {id,service}=scoped(uid,req);return {sourceNumberId:id,replies:service.list(uid),...metadata};}));
  app.post('/api/replies/scoped/save',parseJson,staged(async(uid,req)=>{const {id,service}=scoped(uid,req);return {sourceNumberId:id,reply:service.save(uid,req.body||{}),...metadata};}));
  app.post('/api/replies/scoped/delete',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.delete(uid,req.body?.id);}));
  app.post('/api/replies/scoped/toggle',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.toggle(uid,req.body?.id,req.body?.enabled);}));
  app.post('/api/replies/scoped/all',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.all(uid,req.body?.enabled);}));
  app.post('/api/replies/scoped/duplicate',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.duplicate(uid,req.body?.id);}));
  app.post('/api/replies/scoped/import',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.import(uid,req.body?.replies);}));
  app.post('/api/replies/scoped/bulk',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.bulk(uid,req.body||{});}));
  app.get('/api/replies/scoped/exclusions',staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.exclusions(uid,req.query?.id);}));
  app.post('/api/replies/scoped/exclusions',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.setExclusions(uid,req.body?.id,req.body?.chats);}));
  app.post('/api/replies/scoped/exclusions/add',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.addExclusion(uid,req.body?.id,req.body?.chat);}));
  app.post('/api/replies/scoped/exclusions/remove',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.removeExclusion(uid,req.body?.id,req.body?.chat);}));
  app.get('/api/replies/scoped/settings',staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.getSettings(uid);}));
  app.post('/api/replies/scoped/settings',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.saveSettings(uid,req.body||{});}));
  app.post('/api/replies/scoped/pause',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.pause(uid,req.body?.minutes,req.body?.reason);}));
  app.post('/api/replies/scoped/match-preview',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.previewMatch(uid,req.body||{});}));
  app.get('/api/replies/scoped/export',staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.exportJSON(uid);}));
  app.get('/api/replies/scoped/typing',staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.typing(uid);}));
  app.post('/api/replies/scoped/typing',parseJson,staged(async(uid,req)=>{const {service}=scoped(uid,req);return service.saveTyping(uid,req.body||{});}));
  app.post('/api/replies/scoped/upload',parseReplyUpload,parseJson,staged(async(uid,req)=>{
    const {id,service}=scoped(uid,req);let data=req.body||{};
    if(Buffer.isBuffer(req.body)){let name='file';try{name=decodeURIComponent(String(req.headers['x-reply-media-name']||'file'));}catch{}data={name,buffer:req.body,type:String(req.headers['x-reply-media-type']||''),mime:String(req.headers['x-reply-media-mime']||'')};}
    const result=await service.upload(uid,data);scoped(uid,req);return {...result,sourceNumberId:id,...metadata};
  }));
  app.get('/api/replies/scoped/image',staged(async(uid,req,res)=>{
    const {id}=scoped(uid,req),image=await readImageRef(uid,req.query?.ref||'',id);scoped(uid,req);
    if(!image)throw Error('لا توجد صورة بهذا المرجع');res.setHeader('Content-Type',image.mimetype);res.setHeader('Cache-Control','private, no-store');res.end(image.buffer);
  }));
  for(const kind of ['video','audio'])app.get(`/api/replies/scoped/${kind}-preview`,staged(async(uid,req,res)=>{
    const {id}=scoped(uid,req),file=await (kind==='video'?openVideoPreview:openAudioPreview)(uid,req.query?.ref||'',id);
    try{scoped(uid,req);}catch(e){await file.fd.close();throw e;}
    const range=videoPreviewRange(req.headers.range,file.size);if(!range){await file.fd.close();res.status(416);res.setHeader('Content-Range',`bytes */${file.size}`);res.end();return;}
    res.setHeader('Content-Type',file.mimetype);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','private, no-store');res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Length',range.end-range.start+1);
    if(range.partial){res.status(206);res.setHeader('Content-Range',`bytes ${range.start}-${range.end}/${file.size}`);}
    const stream=file.fd.createReadStream({start:range.start,end:range.end,autoClose:true});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
  }));
}
