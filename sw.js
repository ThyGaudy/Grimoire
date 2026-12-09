// Grimoire : s'ouvre tout de suite avec la copie gardée sur le téléphone,
// vérifie en arrière-plan s'il existe une nouvelle version, et prévient la page si oui.
const CACHE = "grimoire-v3";
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
// une réponse « redirigée » ne peut pas servir une page : on la recopie
const clean = async res => res.redirected
  ? new Response(await res.blob(), {status: res.status, statusText: res.statusText, headers: res.headers})
  : res;
// la page vient parfois tout juste de s'ouvrir : on la prévient plusieurs fois pendant quelques secondes
async function tellPages(){
  for (let i = 0; i < 8; i++) {
    const list = await self.clients.matchAll({type: "window", includeUncontrolled: true});
    list.forEach(c => c.postMessage({type: "grimoire-update"}));
    await new Promise(r => setTimeout(r, 700));
  }
}
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  if (!same && !FONTS.test(req.url)) return;

  if (same && req.mode === "navigate") {
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match("./");
      const fresh = fetch(new Request("./", {cache: "no-store"})).then(async res => {
        if (!res || !res.ok) return null;
        res = await clean(res);
        const text = await res.clone().text();
        const prev = hit ? await cache.match("./") : null; // copie à part : « hit » est déjà parti vers la page
        const old = prev ? await prev.text() : null;
        await cache.put("./", res.clone());
        if (old !== null && old !== text) await tellPages();
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(fresh); return hit; }
      return (await fresh) || fetch(req);
    }));
    return;
  }

  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req);
    const fresh = fetch(req, same ? {cache: "no-store"} : undefined).then(res => {
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
      return res;
    }).catch(() => hit);
    if (hit) { e.waitUntil(fresh); return hit; }
    return fresh;
  }));
});
