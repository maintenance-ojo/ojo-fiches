/* Service worker — Fiche de poste OJO Industriel Settat
 Réseau d'abord pour la page : une nouvelle version arrive dès qu'il y a du réseau.
 Cache ensuite : le technicien travaille sans connexion après la première ouverture.
 v132 : entrée « Schémas L1 & L2 » dans l'application (schémas électrique, mécanique, graissage).
 v153 : entrée « Convoyeur bouteilles L2 » (fiche par moteur : réf., adresse automate, disjoncteur).
 v154 : une seule entrée « Schéma du convoyeur » (pack et bouteilles L2).
 v127 : le repli sur le cache ne concerne QUE la page de l'application. Les autres
 pages du site (schéma des convoyeurs, guides) ne sont jamais remplacées par l'app. */
const VERSION = "ojo-v154";
const CACHE = "ojo-fiches-" + VERSION;
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png", "./Guide_technicien_OJO.pdf", "./Guide_magasin_OJO.pdf"];

const BASE = (() => { try{ return new URL(self.registration.scope).pathname; }catch(e){ return "/"; } })();
const estPageApp = p => (p === BASE) || (p === BASE + "index.html") || (p === "/index.html" && BASE === "/");

self.addEventListener("install", e => {
 e.waitUntil((async () => {
 const c = await caches.open(CACHE);
 for(const u of FILES){
 try{ await c.add(new Request(u, { cache: "reload" })); }catch(err){ /* un fichier absent ne bloque pas l'installation */ }
 }
 self.skipWaiting();
 })());
});

/* le bouton « Recharger » de l'application demande au service worker en attente
   de prendre la main tout de suite, au lieu d'attendre la fermeture des onglets */
self.addEventListener("message", e => {
 if(e.data && e.data.type === "skip-waiting"){ try{ self.skipWaiting(); }catch(err){} }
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

function pageHorsLigne(){
 return new Response(
 "<!doctype html><meta charset=utf-8><title>Hors ligne</title>" +
 "<body style='font-family:system-ui;padding:24px;color:#1c2b22'>" +
 "<h1 style='font-size:19px'>Hors ligne</h1>" +
 "<p>L'application n'a pas encore été enregistrée sur ce téléphone. Ouvrez-la une première fois avec Internet.</p>" +
 "</body>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function pageIndisponible(){
 return new Response(
 "<!doctype html><meta charset=utf-8><title>Hors ligne</title>" +
 "<body style='font-family:system-ui;padding:24px;color:#1c2b22'>" +
 "<h1 style='font-size:19px'>Page pas encore enregistrée</h1>" +
 "<p>Cette page n'est pas encore enregistrée sur ce téléphone. Ouvrez-la une première fois avec Internet.</p>" +
 "</body>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

self.addEventListener("fetch", e => {
 const req = e.request;
 if(req.method !== "GET") return;
 let url;
 try{ url = new URL(req.url); }catch(err){ return; }
 if(url.origin !== self.location.origin) return;

 if(url.pathname && url.pathname.indexOf("arrets.json") >= 0) return; /* toujours frais */
 if(url.pathname && url.pathname.indexOf("version.json") >= 0) return; /* la version, toujours fraiche */
 if(url.pathname && url.pathname.indexOf("/fiches/") >= 0) return; /* fiches des telephones : toujours fraiches */

 if(req.mode === "navigate"){
 const app = estPageApp(url.pathname);
 /* les autres pages du site (schémas des lignes, guides) ne passent pas par le service worker :
    elles viennent toujours du réseau, sinon un téléphone lent gardait une page périmée
    (ou la page « pas encore enregistrée ») au lieu des schémas déposés. */
 if(!app) return;
 e.respondWith((async () => {
 try{
 const ctrl = new AbortController();
 const t = setTimeout(() => ctrl.abort(), 4000);
 const fresh = await fetch(req, { signal: ctrl.signal, cache: "no-store" });
 clearTimeout(t);
 if(fresh && fresh.ok){
 const c = await caches.open(CACHE);
 /* la page de l'app remplace la copie hors ligne ; les autres pages gardent la leur */
 try{ await c.put(app ? "./index.html" : req, fresh.clone()); }catch(err){}
 }
 if(app) tell("network");
 return fresh;
 }catch(err){
 const c = await caches.open(CACHE);
 if(app){
 const hit = (await c.match("./index.html")) || (await c.match("./"));
 tell(hit ? "cache" : "hors-ligne");
 return hit || pageHorsLigne();
 }
 /* autre page du site : sa propre copie, jamais celle de l'application */
 const hit = await c.match(req);
 if(hit) return hit;
 return pageIndisponible();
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
