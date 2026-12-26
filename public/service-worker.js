// Cache only explicitly named public font files; never cache API data or credentials.
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method === 'GET' && url.origin === scope.origin && url.pathname.startsWith(scope.pathname+'fonts/') && /^[a-z0-9-]+\.woff2$/.test(url.pathname.slice((scope.pathname+'fonts/').length)) && !url.search) {
    event.respondWith((async()=>{const cache=await caches.open('app-fonts-v1');const hit=await cache.match(request);if(hit)return hit;const response=await fetch(request);if(response.ok)await cache.put(request,response.clone());return response;})());return;
  }
  if (request.mode !== 'navigate') return;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>غير متصل</title><body style="font-family:system-ui;background:#171331;color:white;padding:2rem;line-height:1.8"><h1>مافي اتصال بالإنترنت</h1><p>اتصل بالإنترنت وافتح التطبيق مجدداً. البوت يحتاج إلى أن يكون شغالاً أيضاً.</p></body></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});

// Push payloads are supplied by the authenticated bot through the browser's
// push service. Never include credentials or message text in navigation URLs.
self.addEventListener('push', event => {
  let data={};
  try { data=event.data?.json() || {}; } catch { data={}; }
  const title=String(data.title || 'رسالة خاصة جديدة').slice(0,80);
  const body=String(data.body || 'وصلتك رسالة جديدة').slice(0,180);
  const icon=new URL('push-icon.png',self.registration.scope).href;
  event.waitUntil(self.registration.showNotification(title,{
    body,dir:'auto',lang:'ar',icon,badge:icon,vibrate:[120,60,120],
    data:{kind:'private-chat'},
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async()=>{
    const scope=new URL(self.registration.scope);
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>{try{const u=new URL(client.url);return u.origin===scope.origin && u.pathname.startsWith(scope.pathname)}catch{return false}});
    if(existing){try{existing.postMessage({type:'private-chat-notification'});return await existing.focus()}catch{}}
    return self.clients.openWindow(new URL('./webapp?section=chats',scope).href);
  })());
});
