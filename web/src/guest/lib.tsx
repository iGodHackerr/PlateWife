/** What every guest screen shares: the session, moving between screens, small rules about dishes. */
import { createContext, use, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefCallback, type RefObject } from "react";
import type { Allergen, CartLine, Guest, GuestState, Menu, MenuItem, Paise, Restaurant, Variant } from "../lib/types";
import { cx, GLASS_SPOTS, Icon, PLATE_SPOTS, personColor, seatSpots } from "../ui/parts";

export interface Quick { cheap: boolean; fast: boolean }
/** `quiet` = the screen already shows it, so it is only said to screen readers. */
export interface TellOptions { color?: number; img?: string | null; tone?: "bad"; quiet?: boolean }
export interface GuestCtx {
  s: GuestState;
  menu: Menu | undefined;
  menuError: Error | null;
  retryMenu: () => void;
  items: Map<number, MenuItem>;
  offline: boolean;
  /** Dishes chosen without internet, still on this phone. */
  unsent: number;
  quick: Quick;
  setQuick: (q: Quick) => void;
  /** `plate` = the plate that was tapped. It travels to the next screen where the browser can do that. */
  go: (path: string, o?: { replace?: boolean; plate?: Element | null }) => void;
  back: () => void;
  /** Send a change. The screen changes at once with `guess`, then the server's answer replaces it. null = refused, and the guest was told why. */
  act: (method: string, path: string, body?: unknown, guess?: (s: GuestState) => void) => Promise<GuestState | null>;
  tell: (text: string, o?: TellOptions) => void;
  /** Someone else's dish that just landed: item id -> guest id, for a few seconds. */
  fresh: Map<number, number>;
  scroll: RefObject<Record<string, number>>;
}
export const Ctx = createContext<GuestCtx | null>(null);
export const useGuest = (): GuestCtx => use(Ctx)!;

export const tick = (ms: number | number[] = 8) => {
  try { navigator.vibrate?.(ms); } catch { /* not every phone lets us */ }
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ───────── People ─────────
export const nameOf = (g: Guest | undefined, me?: number) => (!g ? "Someone" : g.id === me ? "You" : g.name || `Guest ${g.seat + 1}`);
export const letterOf = (g: Pick<Guest, "name" | "seat">) => (g.name ? g.name.slice(0, 1).toUpperCase() : String(g.seat + 1));
const CORNERS = [{ x: -5, y: -5 }, { x: 105, y: -5 }, { x: 105, y: 105 }, { x: -5, y: 105 }];
export const seatAt = (seats: readonly number[], seat: number, out = 6) => {
  const spots = seatSpots(seats, out);
  return spots[seat] ?? CORNERS[(seat - spots.length) % 4] ?? CORNERS[0]!;
};
export function names(list: string[]): string {
  if (list.length < 2) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

export function Seats({ s, size, big, onTap, dim }: { s: GuestState; size: number; big?: Set<number>; onTap?: (g: Guest) => void; dim?: (g: Guest) => boolean }) {
  return s.guests.map((g) => {
    const p = seatAt(s.table.seats, g.seat);
    const on = big?.has(g.id);
    const style = { "--ss": `${on ? size * 1.28 : size}px`, left: `${p.x}%`, top: `${p.y}%`, background: personColor(g.color), opacity: big && !on ? 0.8 : 1 } as React.CSSProperties;
    const face = dim?.(g) ? <Icon n="check" s={size * 0.46} /> : letterOf(g);
    if (!onTap) return <span key={g.id} className="seat hi pop-in" style={style} title={nameOf(g, s.me.id)}>{face}</span>;
    return (
      <button key={g.id} className={cx("seat grow", on && "hi")} style={style} aria-pressed={!!on} aria-label={`${nameOf(g, s.me.id)}${dim?.(g) ? ", paid" : ""}`} onClick={() => onTap(g)}>
        {face}
      </button>
    );
  });
}

// ───────── Dishes ─────────
export const cheap = 30000;
export type Fit = "yes" | "no" | "ask";
/** Does this dish fit the guest? "ask" = the chef hasn't confirmed what's in it, so we don't claim anything. */
export function fit(i: MenuItem, me: Pick<Guest, "diet" | "avoid">, q: Quick): Fit {
  if (me.diet === "veg" && i.diet !== "veg") return "no";
  if (me.diet === "egg" && i.diet === "nonveg") return "no";
  if (me.diet === "jain" && (i.diet !== "veg" || i.jain === "no")) return "no";
  if (q.cheap && i.price >= cheap) return "no";
  if (q.fast && i.prep_min > 10) return "no";
  if (me.avoid.length) {
    if (!i.allergens) return "ask";
    if (i.allergens.some((a) => me.avoid.includes(a))) return "no";
  }
  return "yes";
}
export const filtering = (me: Guest, q: Quick) => me.diet !== "any" || me.avoid.length > 0 || q.cheap || q.fast;
export const ALLERGEN: Record<Allergen, string> = { nuts: "Nuts", milk: "Milk", gluten: "Gluten", egg: "Egg", soy: "Soy", sesame: "Sesame", mustard: "Mustard" };
export const JAIN_NOTE = "Jain: no onion, no garlic";
export const jainNote = (i: MenuItem, me: Guest) => (me.diet === "jain" && i.jain === "on_request" ? JAIN_NOTE : "");

export const mainVariant = (i: MenuItem): Variant | null => i.variants.find((v) => v.default && v.available) ?? i.variants.find((v) => v.available) ?? i.variants.find((v) => v.default) ?? i.variants[0] ?? null;
/** Can the plus button add it without asking anything? */
export const oneTap = (i: MenuItem) => i.option_groups.every((g) => g.min === 0);
export const soldOut = (i: MenuItem) => i.availability.state === "out";
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?[ap]m$/i, "");
export function stateWord(i: MenuItem): { text: string; cls: string } | null {
  const a = i.availability;
  if (a.state === "out") return { text: a.back_at ? `Back at ${clock(a.back_at)}` : "Sold out", cls: "tag o" };
  if (a.state === "low") return { text: a.left ? `Only ${a.left} left` : "Almost gone", cls: "tag w" };
  return null;
}
/** Three photos also exist large, for the dish screen. */
const LARGE = /\/(farmhouse|margherita|coffee)\.webp$/;
export const large = (img: string) => img.replace(LARGE, "/$1_xl.webp");
/** "250 g" x 2 = "500 g", everything else counts. */
export function amount(qty: number, unit: string): string {
  const m = /(\d+)\s*(g|ml)\b/.exec(unit);
  if (!m) return String(qty);
  const n = Number(m[1]) * qty;
  return n >= 1000 ? `${n / 1000} ${m[2] === "g" ? "kg" : "l"}` : `${n} ${m[2]}`;
}

const WEIGHT = /^(?:\d+\s*(?:g|kg|ml|l)|half kg)$/i;
/** How the price is meant: "each", "a slice", "for 250 g". Plates and glasses need no word. */
export function per(i: MenuItem | undefined, v?: Variant | null): string {
  const u = v?.label ?? i?.unit ?? "";
  if (WEIGHT.test(u)) return ` for ${u.toLowerCase()}`;
  if (v) return `, ${u.toLowerCase()}`;
  return u === "piece" ? " each" : u === "slice" ? " a slice" : "";
}
/** What one step on the counter weighs, "" when things are simply counted. */
export const weight = (l: { variant: number | null }, i?: MenuItem) => { const u = i?.variants.find((v) => v.id === l.variant)?.label ?? i?.unit ?? ""; return /^\d+\s*(g|ml)$/.test(u) ? u : ""; };

/** The quick add, with a guess of what the table will look like a moment from now. */
export function guessAdd(i: MenuItem, o: { variant?: Variant | null; half?: MenuItem | null; options?: number[]; qty?: number; note?: string; unit: Paise }) {
  return (s: GuestState) => {
    const qty = o.qty ?? 1, options = o.options ?? [], note = o.note ?? "";
    const same = s.cart.find((l) => l.item === i.id && l.variant === (o.variant?.id ?? null) && l.half === (o.half?.id ?? null) && l.note === note && [...l.options].sort().join() === [...options].sort().join());
    if (same) {
      same.qty += qty;
      same.total += o.unit * qty;
    } else {
      s.cart.push({
        id: -Date.now(), item: i.id, half: o.half?.id ?? null, variant: o.variant?.id ?? null, options, qty, note, name: o.half ? `${i.name} / ${o.half.name}` : i.name,
        detail: o.variant?.label ?? "", img: i.img, half_img: o.half?.img ?? null, unit_price: o.unit, total: o.unit * qty, eaters: [], added_by: s.me.id, source: "guest", problem: null,
      });
    }
    s.cart_total += o.unit * qty;
  };
}

/** A name for each cart line that survives the server's answer (a guessed line gets its real id only then), and is never shared by two lines. */
export function lineKeys(cart: CartLine[]): (l: CartLine) => string {
  const seen = new Map<string, number>(), keys = new Map<CartLine, string>();
  for (const l of cart) {
    const base = `${l.item}-${l.half}-${l.variant}-${l.added_by}`, n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    keys.set(l, n ? `${base}-${n}` : base);
  }
  return (l) => keys.get(l) ?? `l${l.id}`;
}

// ───────── Plates on a table ─────────
interface Layable { id: number; item: number; half: number | null; img: string; half_img: string | null; qty: number }
export interface Spot<T> { key: string; x: number; y: number; r: number; count: number; line: T }
/** Every line gets its place in the order it arrived, so nobody's plate moves when a friend adds one. Drinks stand at the seats. */
export function lay<T extends Layable>(lines: T[], items: Map<number, MenuItem>, keyOf: (l: T) => string = (l) => `l${l.id}`): Spot<T>[] {
  const drink = (l: T) => items.get(l.item)?.course === "drink";
  const food = lines.filter((l) => !drink(l)), glasses = lines.filter(drink);
  const count = (L: T[]) => L.reduce((a, l) => a + l.qty, 0);
  const out: Spot<T>[] = [];
  const each = (L: T[], max: number) => (count(L) <= max ? L.flatMap((l) => Array.from({ length: l.qty }, (_, c) => ({ l, c, n: 1 }))) : L.map((l) => ({ l, c: 0, n: l.qty })));
  const big = (l: T) => { const i = items.get(l.item); return !!i && (i.halfable || (i.course === "main" && i.serves > 1)); };
  const plates = each(food, 6);
  // One dish alone sits in the middle, larger: a single guest's table shouldn't look half laid. It slides over when the second arrives.
  if (plates.length === 1) out.push({ key: `${keyOf(plates[0]!.l)}-0`, x: 50, y: 50, r: 28, count: plates[0]!.n, line: plates[0]!.l });
  else if (plates.length <= 6 && (plates.length < 5 || plates.filter((p) => big(p.l)).length <= 2)) {
    const free = [0, 1, 2, 3, 4, 5];
    for (const { l, c, n } of plates) {
      const want = big(l) ? [0, 1, 2, 3, 4, 5] : plates.length <= 2 ? [0, 1, 2, 3, 4, 5] : [2, 3, 0, 1, 4, 5];
      const at = want.find((i) => free.includes(i))!;
      free.splice(free.indexOf(at), 1);
      out.push({ key: `${keyOf(l)}-${c}`, ...PLATE_SPOTS[at]!, count: n, line: l });
    }
  } else {
    const cols = Math.ceil(Math.sqrt(plates.length)), rows = Math.ceil(plates.length / cols);
    plates.forEach(({ l, c, n }, i) => {
      const row = Math.floor(i / cols), inRow = Math.min(cols, plates.length - row * cols);
      out.push({ key: `${keyOf(l)}-${c}`, x: 12 + ((i % cols) + 0.5 + (cols - inRow) / 2) * (76 / cols), y: 12 + (row + 0.5) * (76 / rows), r: 36 / cols, count: n, line: l });
    });
  }
  const cups = each(glasses, 4);
  cups.slice(0, 8).forEach(({ l, c, n }, i) => {
    const g = GLASS_SPOTS[i % 4]!, side = i >= 4 ? 15 : 0;
    out.push({ key: `${keyOf(l)}-g${c}`, x: g.x === 50 ? 50 + side : g.x, y: g.x === 50 ? g.y : g.y + side, r: g.r, count: n, line: l });
  });
  return out;
}

// ───────── Hooks ─────────
/** setTimeout that ends with the screen. */
export function useLater(): (f: () => void, ms: number) => void {
  const all = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => { const s = all.current; return () => s.forEach(clearTimeout); }, []);
  return useCallback((f, ms) => { const t = setTimeout(() => { all.current.delete(t); f(); }, ms); all.current.add(t); }, []);
}
/** The bar above the page (and the app's own frame) takes the colour of the cloth. */
export const tint = (color: string) => { if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color); };
export function useNow(ms: number): number {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** The largest square (up to `max`) that fits the free space, measured before the first paint. */
export function useFit(max: number, sides = 104, ends = 72): [RefCallback<HTMLDivElement>, number] {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [w, set] = useState(max);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => set(Math.max(92, Math.min(max, el.clientWidth - sides, el.clientHeight - ends)));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [el, max, sides, ends]);
  return [ref, w];
}

// ───────── Small parts ─────────
export function Head({ title, size = 22, left, right }: { title?: ReactNode; size?: number; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="ghd">
      {left}
      {title != null && <h1 className="disp ttl" style={{ fontSize: size }} tabIndex={-1}>{title}</h1>}
      {right}
    </header>
  );
}
export function BackButton({ to }: { to?: string }) {
  const { back, go } = useGuest();
  return <button className="t7 sq" aria-label="Back" onClick={() => (to ? go(to) : back())}><Icon n="back" /></button>;
}

/** A sheet from the bottom edge. The browser's own dialog gives us focus, Escape and the backdrop. */
export function Sheet({ label, onClose, children, className }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={cx("sheet", className)} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-in">{children}</div>
    </dialog>
  );
}
export function Stepper({ qty, onChange, unit = "", min = 0, name }: { qty: number; onChange: (n: number) => void; unit?: string; min?: number; name: string }) {
  return (
    <span className="stepper">
      <button className="add soft" aria-label={`One less ${name}`} disabled={qty <= min} onClick={() => { tick(); onChange(qty - 1); }}><Icon n="minus" /></button>
      <b className="num" aria-live="polite">{amount(qty, unit)}</b>
      <button className="add" aria-label={`One more ${name}`} disabled={qty >= 20} onClick={() => { tick(); onChange(qty + 1); }}><Icon n="plus" /></button>
    </span>
  );
}

export const themed = (r: Restaurant) => ({ className: r.theme.cls, style: { "--face": `'${r.theme.face}'`, ...(r.theme.accent ? { "--ac": r.theme.accent } : {}) } as React.CSSProperties });
/** "Table 7", "Token 42", "Pick-up": the setting decides the word. */
export function placeWord(s: GuestState): string {
  if (s.restaurant.service_flow === "table") return `${s.restaurant.words.place} ${s.table.number}`;
  const last = s.orders[s.orders.length - 1];
  return last ? `${s.restaurant.words.order} ${last.number}` : s.restaurant.words.place;
}
