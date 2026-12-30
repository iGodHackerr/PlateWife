import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const INK = "#13201F";
const manifestOf = (BRAND) => ({
  id: "/app", start_url: "/app", scope: "/", name: BRAND, short_name: BRAND, lang: "en", categories: ["food"],
  description: "Scan the code on your table, order and pay. One app for every place that uses it.",
  display: "standalone", orientation: "portrait", background_color: INK, theme_color: INK,
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
  shortcuts: [{ name: "Past bills", url: "/app/bills", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] }],
});
/** What the guest's app needs to start without internet, next to its own files. The Devanagari font is large and only some menus use it. */
const ALWAYS = ["/index.html", "/icon.svg", "/mark.svg", "/fonts/Anek-1.woff2", "/fonts/Anek-2.woff2", "/fonts/Bowlby-1.woff2", "/fonts/Shrikhand-1.woff2", "/fonts/Yatra-1.woff2", "/fonts/Young-1.woff2", "/fonts/Italiana-1.woff2"];
const GUEST = /\/src\/(guest\/Guest|app\/App)\.tsx$/;

/** The installable app: the manifest with the name from brand.ts, and the list of files the service worker keeps. */
export default function app(BRAND) {
  const manifest = manifestOf(BRAND);
  let out = "", files = [];
  return {
    name: "bundels-app",
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    transformIndexHtml: () => [{ tag: "meta", attrs: { name: "apple-mobile-web-app-title", content: BRAND }, injectTo: "head" }],
    configureServer(s) { s.middlewares.use("/manifest.webmanifest", (_q, r) => { r.setHeader("Content-Type", "application/manifest+json"); r.end(JSON.stringify(manifest)); }); },
    generateBundle(_o, bundle) {
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: JSON.stringify(manifest) });
      const seen = new Set();
      const add = (name, deep) => {
        const c = bundle[name];
        if (!c || c.type !== "chunk" || seen.has(name)) return;
        seen.add(name);
        c.viteMetadata?.importedCss.forEach((x) => seen.add(x));
        c.imports.forEach((x) => add(x, deep));
        if (deep) c.dynamicImports.forEach((x) => add(x, true));
      };
      for (const c of Object.values(bundle)) if (c.type === "chunk") { if (c.isEntry) add(c.fileName, false); if (GUEST.test(c.facadeModuleId ?? "")) add(c.fileName, true); }
      files = [...seen].sort().map((x) => "/" + x);
    },
    writeBundle() {
      const all = [...ALWAYS, ...files], h = createHash("sha256");
      for (const f of all) h.update(f).update(readFileSync(join(out, f)));
      const sw = readFileSync(join(out, "sw.js"), "utf8"), a = 'const BUILD = "dev";', b = 'const SHELL = ["/index.html"];';
      if (!sw.includes(a) || !sw.includes(b) || files.length < 4) throw new Error("sw.js: nothing to fill in");
      writeFileSync(join(out, "sw.js"), sw.replace(a, `const BUILD = "${h.digest("hex").slice(0, 12)}";`).replace(b, `const SHELL = ${JSON.stringify(all)};`));
    },
  };
}
