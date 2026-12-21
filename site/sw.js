// The asset digest changes whenever the editor or lessons change.
const prefix='lexora-preview-'+self.registration.scope;
const cacheName=prefix+'@DIGEST@';
const pages=['./','./index.html','./Lexora.html'].map(name=>new URL(name,self.registration.scope).href);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(pages.map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))));
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!pages.includes(event.request.url))return;
  event.respondWith(fetch(event.request,{cache:'no-cache'}).then(async response=>{
    if(response.ok)await (await caches.open(cacheName)).put(event.request,response.clone());
    return response;
  }).catch(()=>caches.match(event.request)));
});
