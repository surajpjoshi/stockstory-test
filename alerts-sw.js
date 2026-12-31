/* No background delivery or cache interception: only displays notifications requested by an open page. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick",e=>{
 e.notification.close();
 const target=new URL("./#alerts",self.registration.scope).href;
 e.waitUntil((async()=>{for(const c of await self.clients.matchAll({type:"window",includeUncontrolled:true})){if(c.url.startsWith(self.registration.scope)){await c.navigate(target);return c.focus()}}return self.clients.openWindow(target)})());
});
