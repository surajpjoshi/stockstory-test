/* Stock Story PWA and foreground notification worker.
   Never cache the market snapshot or data feeds; show a clear offline page on navigation failure. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
const offline='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#192637"><title>Stock Story — offline</title><style>body{background:#f3f5f8;color:#192637;font:16px system-ui,sans-serif;margin:0;padding:32px;display:grid;min-height:80vh;place-items:center}main{max-width:440px}h1{font-size:28px}button{background:#087c61;color:white;border:0;border-radius:8px;padding:12px 20px;font:600 15px system-ui}</style><main><h1>Stock Story</h1><p>You are offline. Connect to the internet to load the latest market data and alerts.</p><button onclick="location.reload()">Try again</button></main></html>';
self.addEventListener("fetch",e=>{
 if(e.request.mode!=="navigate"||e.request.method!=="GET")return;
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const path=u.pathname.slice(scope.pathname.length);
 if(!["","index.html","nse-monitor.html"].includes(path))return;
 e.respondWith(fetch(e.request,{cache:"no-cache"}).catch(()=>new Response(offline,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})));
});
self.addEventListener("notificationclick",e=>{
 e.notification.close();
 const target=new URL("./#alerts",self.registration.scope).href;
 e.waitUntil((async()=>{for(const c of await self.clients.matchAll({type:"window",includeUncontrolled:true})){if(c.url.startsWith(self.registration.scope)){await c.navigate(target);return c.focus()}}return self.clients.openWindow(target)})());
});
