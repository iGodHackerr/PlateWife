/** Food really crosses the picture. A plate has one key and is in one place. When the state gives it a new place, it is carried
 *  there, seen from above: a straight line, bigger in the middle (nearer to us), its shadow drifting away. (Kia's wallTag/carry.) */
export interface Place { x: number; y: number; w: number }
const calm = matchMedia("(prefers-reduced-motion:reduce)");

const ZONES = [".wl-k", ".wl-p", ".wl-r", ".wl-o"]; // the later the zone, the further the plate has come
const zoneOf = (el: Element) => ZONES.findIndex((z, i) => el.closest(z) && !(i === 0 && el.closest(".wl-p")));

/** Where an element will rest, even while it is still dropping in (layout position, no animation). */
function restRect(el: HTMLElement, root: HTMLElement): Place {
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
  return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth };
}
function seenRect(el: Element, root: HTMLElement): Place {
  const b = root.getBoundingClientRect(), k = b.width / 1920, q = el.getBoundingClientRect();
  return { x: (q.left + q.width / 2 - b.left) / k, y: (q.top + q.height / 2 - b.top) / k, w: q.width / k };
}

/** Plates inside the phone's own document. Same origin, so we can look. */
export function phonePlates(frame: HTMLIFrameElement | null, root: HTMLElement, key: (img: string) => string): Map<string, Place> {
  const out = new Map<string, Place>();
  try {
    const doc = frame?.contentDocument, f = frame?.getBoundingClientRect();
    if (!doc || !f) return out;
    const b = root.getBoundingClientRect(), k = b.width / 1920, s = f.width / frame.clientWidth;
    doc.querySelectorAll<HTMLImageElement>(".tt .pl img").forEach((i) => {
      const q = i.getBoundingClientRect(), id = key(new URL(i.src).pathname);
      if (q.width && !out.has(id)) out.set(id, { x: (f.left + (q.left + q.width / 2) * s - b.left) / k, y: (f.top + (q.top + q.height / 2) * s - b.top) / k, w: (q.width * s) / k });
    });
  } catch { /* the frame is loading */ }
  return out;
}

function plate(img: string | null, size: number): HTMLElement {
  const p = document.createElement("span");
  p.className = img ? "pl" : "pl rim";
  p.style.setProperty("--s", `${size}px`);
  if (img) { const i = document.createElement("img"); i.src = img; i.alt = ""; p.appendChild(i); }
  return p;
}
export function carry(layer: HTMLElement, a: Place, b: Place, img: string | null, delay: number, done: () => void) {
  const S = Math.max(a.w, b.w, 64), sh = document.createElement("span"), p = plate(img, S);
  sh.className = "sh"; sh.style.width = sh.style.height = `${S * 1.1}px`;
  p.style.position = "absolute";
  layer.append(sh, p);
  const tr = (x: number, y: number, s: number, o = 0) => `translate(${x - S / 2 + o}px,${y - S / 2 + o * 1.7}px) scale(${s / S})`;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, up = Math.max(a.w, b.w) * 1.35;
  const t: KeyframeAnimationOptions = { duration: 900, delay, fill: "both" }, e1 = "cubic-bezier(.4,0,.7,.6)", e2 = "cubic-bezier(.3,.5,.2,1)";
  sh.animate([{ transform: tr(a.x, a.y, a.w), opacity: 0, easing: e1 }, { transform: tr(mx, my, up, 26), opacity: 1, easing: e2 }, { transform: tr(b.x, b.y, b.w), opacity: 0 }], t);
  const fly = p.animate([{ transform: tr(a.x, a.y, a.w), easing: e1 }, { transform: tr(mx, my, up), easing: e2 }, { transform: tr(b.x, b.y, b.w) }], t);
  const end = () => { p.remove(); sh.remove(); done(); };
  fly.onfinish = end; fly.oncancel = end;
}

export class Carrier {
  private at = new Map<string, Place & { zone: number }>();
  private flying = new Set<string>();
  private begun = false; // what was already there when the screen opened doesn't fly in
  /** Call after every commit. `from` answers where a plate comes from the first time we see it (the phone), `move` = carry or just place. */
  settle(root: HTMLElement, layer: HTMLElement, from: (key: string) => Place | null, move: boolean) {
    const best = new Map<string, { el: HTMLElement; zone: number }>(), twins: HTMLElement[] = [];
    root.querySelectorAll<HTMLElement>("[data-p]").forEach((el) => {
      const key = el.dataset.p!, zone = zoneOf(el), had = best.get(key);
      if (had && had.zone >= zone) twins.push(el);
      else { if (had) twins.push(had.el); best.set(key, { el, zone }); }
    });
    twins.forEach((el) => { el.style.visibility = "hidden"; }); // kitchen and room answer a few ms apart: never show one plate twice
    let n = 0;
    const next = new Map<string, Place & { zone: number }>();
    best.forEach(({ el, zone }, key) => {
      const body = el.querySelector<HTMLElement>(".pl") ?? el;
      const to = zone === 0 ? restRect(body, root) : seenRect(body, root);
      const kind = key.split("#")[0]!;
      const before = this.at.get(key) ?? this.at.get(kind + "#0") ?? (this.begun ? from(key) : null);
      next.set(key, { ...to, zone });
      if (this.flying.has(key)) return;
      el.style.visibility = "";
      if (!move || calm.matches || !before || Math.hypot(before.x - to.x, before.y - to.y) < 60) return;
      if (this.at.get(key)?.zone === zone && zone !== 3) return; // moved inside its own zone: a neighbour left
      el.style.visibility = "hidden";
      this.flying.add(key);
      const img = body.querySelector("img")?.getAttribute("src") ?? null;
      carry(layer, before, to, img, 120 + 90 * n++, () => {
        this.flying.delete(key);
        const now = [...root.querySelectorAll<HTMLElement>("[data-p]")].filter((x) => x.dataset.p === key).sort((a, b) => zoneOf(b) - zoneOf(a))[0];
        if (now) { now.style.visibility = ""; if (!(now instanceof SVGElement)) { now.classList.add("settle"); setTimeout(() => now.classList.remove("settle"), 260); } }
      });
    });
    // A plate that left one answer but hasn't arrived in the next keeps its last place for a moment.
    this.at.forEach((v, k) => { if (!next.has(k)) next.set(k, v); });
    this.at = next;
    this.begun = true;
  }
  forget() { this.at.clear(); }
  place(key: string) { return this.at.get(key) ?? null; }
}
