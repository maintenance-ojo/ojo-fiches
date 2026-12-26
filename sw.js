/* Service worker — Fiche de poste OJO Industriel Settat
   Réseau d'abord pour la page : une nouvelle version arrive dès qu'il y a du réseau.
   Cache ensuite : le technicien travaille sans connexion après la première ouverture. */
const VERSION = "ojo-v81";
const CACHE = "ojo-fiches-" + VERSION;
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png", "./Guide_technicien_OJO.pdf", "./Guide_magasin_OJO.pdf"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for(const u of FILES){
      try{ await c.add(new Request(u, { cache: "reload" })); }catch(err){ /* un fichier absent ne bloque pas l'installation */ }
    }
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function tell(source){
  try{
    const c = await caches.open(CACHE);
    await c.put("./_src", new Response(source, { headers: { "Content-Type": "text/plain" } }));
  }catch(e){}
  try{
    const list = await self.clients.matchAll({ type: "window" });
    list.forEach(cl => { try{ cl.postMessage({ type: "ojo-source", source: source }); }catch(e){} });
  }catch(e){}
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if(req.method !== "GET") return;
  let url;
  try{ url = new URL(req.url); }catch(err){ return; }
  if(url.origin !== self.location.origin) return;

  if(url.pathname && url.pathname.indexOf("arrets.json") >= 0) return;   /* toujours frais */
  if(url.pathname && url.pathname.indexOf("version.json") >= 0) return;  /* la version, toujours fraiche */
  if(url.pathname && url.pathname.indexOf("/fiches/") >= 0) return;     /* fiches des telephones : toujours fraiches */

  if(req.mode === "navigate"){
    e.respondWith((async () => {
      try{
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 4000);
        const fresh = await fetch(req, { signal: ctrl.signal, cache: "no-store" });
        clearTimeout(t);
        if(fresh && fresh.ok){
          const c = await caches.open(CACHE);
          c.put("./index.html", fresh.clone());
        }
        tell("network");
        return fresh;
      }catch(err){
        const c = await caches.open(CACHE);
        const hit = (await c.match("./index.html")) || (await c.match("./"));
        tell(hit ? "cache" : "hors-ligne");
        return hit || new Response(
          "<!doctype html><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>" +
          "<body style='font-family:Arial,Helvetica,sans-serif;padding:24px;line-height:1.5'>" +
          "<h1 style='font-size:18px'>Hors ligne</h1>" +
          "<p>L'application n'a pas encore été enregistrée sur ce téléphone. Ouvrez-la une première fois avec Internet.</p></body>",
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if(hit) return hit;
    try{
      const r = await fetch(req);
      if(r && r.ok && r.type === "basic") c.put(req, r.clone());
      return r;
    }catch(err){ return new Response("", { status: 504 }); }
  })());
});
