/* Service worker PWA sistem-pm-fms-mhg: navigasi network-first agar data/versi tidak terkunci cache lama. © 2026 Selamet Efendi MHKN. */
const CACHE_NAME='sistem-pm-fms-mhg-pwa-v1-20261218';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon.svg','./pwa-install.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
 const req=e.request;if(req.method!=='GET')return;const url=new URL(req.url);
 if(url.origin!==self.location.origin||url.searchParams.has('cekversi'))return;
 if(req.mode==='navigate'){e.respondWith(fetch(req,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE_NAME).then(cache=>cache.put('./index.html',c));}return r;}).catch(()=>caches.match('./index.html')));return;}
 e.respondWith(caches.match(req).then(cached=>{const net=fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE_NAME).then(cache=>cache.put(req,c));}return r;}).catch(()=>cached);return cached||net;}));
});
