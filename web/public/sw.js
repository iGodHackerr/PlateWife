/* Keeps the guest's screens on the phone. Staff, owner, orders and payments always go straight to the server: nothing of them is ever kept.
   vite.config.ts fills in the next two lines when it builds. */
const BUILD = "dev";
const SHELL = ["/index.html"];

const KEPT = `bundels-shell-${BUILD}`, PHOTOS = "bundels-photos-1";
const PATIENCE = 4000; // ms a page may take on a bad line before the kept one opens

/** page = network first, the kept app when there is no line | kept = from the phone first | photo = the same, kept when first seen | null = not ours */
function decide(method, mode, url, origin) {
  if (method !== "GET" || url.origin !== origin) return null;
  const p = url.pathname;
  if (mode === "navigate") return /^\/(app|t)(\/|$)/.test(p) ? "page" : null;
  if (/^\/food\/[\w-]+\.webp$/.test(p)) return "photo";
  if (/^\/(assets|fonts)\//.test(p) || /^\/(icon|mark)[\w-]*\.(svg|png)$/.test(p)) return "kept";
  return null;
}

async function page(request) {
  const kept = () => caches.match("/index.html", { cacheName: KEPT });
  const net = fetch(request);
  net.catch(() => {});
  try {
    const slow = new Promise((ok) => setTimeout(ok, PATIENCE));
    const first = await Promise.race([net, slow]);
    if (first && first.status < 500) return first;
    return (await kept()) || first || (await net);
  } catch (e) {
    const k = await kept();
    if (k) return k;
    throw e;
  }
}
async function photo(request) {
  const c = await caches.open(PHOTOS), hit = await c.match(request);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok && r.status === 200) c.put(request, r.clone()).catch(() => {});
  return r;
}

self.addEventListener("install", (e) => e.waitUntil(caches.open(KEPT).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))))));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("bundels-shell-") && k !== KEPT) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const what = decide(e.request.method, e.request.mode, new URL(e.request.url), self.location.origin);
  if (what === "page") e.respondWith(page(e.request));
  else if (what === "photo") e.respondWith(photo(e.request));
  else if (what === "kept") e.respondWith(caches.match(e.request, { cacheName: KEPT }).then((hit) => hit || fetch(e.request)));
});
