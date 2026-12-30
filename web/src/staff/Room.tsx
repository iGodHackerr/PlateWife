/** Kia's room(): every table where it really stands, with what's really on it. */
import { useRef } from "react";
import type { FloorTable, TableState } from "../lib/types";
import { At, cx, Plate, Tabletop } from "../ui/parts";
import { useSize } from "./bits";
import { heat } from "./tickets";
import { cap, mins } from "./time";

const UNIT = { w: 806, h: 672 }; // the room's own units, see backend floor.Table, plus the last row's labels
const LOOK: Record<TableState, [string, string, string]> = {
  free: ["Free", "#fff", "transparent"], check: ["New, say hello", "#fff", "var(--ink)"], choosing: ["Choosing", "#fff", "var(--cloth-lo)"], cooking: ["", "#fff", ""],
  ready: ["Food is ready", "#fff", "var(--leaf)"], eating: ["Eating", "#fff", "var(--cloth-lo)"], bill: ["Wants the bill", "#fff", "var(--ink)"], cleaning: ["Needs cleaning", "#DCE5E8", "transparent"],
};
const CALL: Record<string, string> = { person: "Wants someone", bill: "Wants the bill", cash: "Pays in cash", unhappy: "Not happy", wipe: "Wipe, please", water: "Water, please", cutlery: "Cutlery, please", first_order: "New, say hello" };
const GLASS = /lemonade|coffee|chai|lassi|juice|soda|cola|water/;
const EMPTY = "/food/empty.webp";

/** Big plates share the middle, glasses go to the edge, nothing overlaps: a grid that follows the table's shape. */
export function layPlates(plates: FloorTable["plates"], w: number, h: number) {
  const big = plates.filter((p) => !GLASS.test(p.img)).slice(0, 6), small = plates.filter((p) => GLASS.test(p.img)).slice(0, 6);
  const out: { img: string; status: string; x: number; y: number; d: number }[] = [];
  const n = big.length;
  if (n) {
    const cols = Math.min(n, Math.max(1, Math.round(Math.sqrt((n * w) / h)))), rows = Math.ceil(n / cols);
    const pad = small.length ? 0.72 : 0.84, d = Math.min((w * pad) / cols, (h * pad) / rows, Math.min(w, h) * 0.62) * 0.94;
    big.forEach((p, i) => {
      const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols, c = i - r * cols;
      out.push({ ...p, d, x: 50 + ((c - (inRow - 1) / 2) / cols) * 100 * pad, y: 50 + ((r - (rows - 1) / 2) / rows) * 100 * pad + (rows === 1 && n > 1 ? (c % 2 ? 7 : -7) : 0) });
    });
  }
  // glasses clockwise along the edge, starting in the corners the plates leave free
  const g = Math.min(w, h) * (n ? 0.17 : 0.24), ex = (g * 0.72 * 100) / w, ey = (g * 0.72 * 100) / h;
  const spots = n ? [[100 - ex, ey], [ex, 100 - ey], [100 - ex, 100 - ey], [50, ey], [50, 100 - ey], [100 - ex, 50]] : [[27, 28], [73, 72], [73, 28], [27, 72], [50, 50], [50, 20]];
  small.forEach((p, i) => out.push({ ...p, d: g, x: spots[i]![0]!, y: spots[i]![1]! }));
  return out;
}

export function Room({ tables, now, selected, onTap, loading, failed, unseen }: { unseen: number[]; tables: FloorTable[]; now: number; selected: number | null; onTap: (t: FloorTable) => void; loading: boolean; failed: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useSize(ref);
  const kx = Math.max(0.74, box.w / UNIT.w), ky = Math.max(0.74, Math.min(1.3, box.h / UNIT.h)), k = Math.min(kx, ky);
  return (
    <div className="map scroll" ref={ref} tabIndex={-1} aria-label="The room from above">
      {loading && <p className="note">Setting the tables</p>}
      {failed && <p className="note">The room can’t be loaded. Trying again by itself.</p>}
      {!!box.w && <div style={{ position: "relative", width: UNIT.w * kx, height: UNIT.h * ky }}>
        {tables.map((t) => {
          const w = t.w * k, h = t.h * k, m = mins(t.since, now), L = LOOK[t.state] ?? LOOK.free;
          const hot = t.state === "cooking" ? heat(m) : "";
          const free = t.state === "free" || t.state === "cleaning";
          const edge = t.state === "cooking" ? (hot === "h" ? "var(--hot)" : hot === "w" ? "var(--warm)" : "var(--cloth-lo)") : L[2];
          const worn = t.state === "cleaning" || t.state === "bill";
          const plates = layPlates(worn ? (t.plates.length ? t.plates.filter((p) => !GLASS.test(p.img)).slice(0, 3) : [{ img: EMPTY, status: "served" as const }]).map((p) => ({ ...p, img: EMPTY, status: "served" as const })) : t.plates.filter((p) => p.status !== "cancelled"), w, h);
          const calls = t.call && !["ready", "check", "bill"].includes(t.state);
          const blind = unseen.includes(t.number);
          const text = blind ? "Not seen yet" : t.state === "cooking" ? (m < 1 ? "Just ordered" : `${m} min`) : calls ? CALL[t.call.toLowerCase()] ?? (/please|want|bill|happy/i.test(t.call) ? t.call : `${cap(t.call)}, please`) : L[0];
          const bg = blind ? "var(--hot)" : t.state === "cooking" ? (hot === "h" ? "var(--hot)" : hot === "w" ? "var(--warm)" : "") : t.state === "ready" ? "var(--leaf)" : t.state === "check" || t.state === "bill" || calls ? "var(--ink)" : "";
          const fg = bg && bg !== "var(--warm)" ? "#fff" : bg ? "var(--ink)" : "";
          const seats = t.seats.flatMap((n, side) => Array.from({ length: n }, (_, i) => {
            const v = ((i + 1) / (n + 1)) * 100;
            const [x, y, dx, dy] = ([[v, 0, 0, -13], [100, v, 13, 0], [100 - v, 100, 0, 13], [0, 100 - v, -13, 0]] as const)[side]!;
            return { x, y, dx, dy };
          }));
          const sat = new Map(t.guests.map((g) => [g.seat, g]));
          return (
            <button key={t.id} className={cx("tb", selected !== null && selected !== t.id && "dim", selected === t.id && "sel")} onClick={() => onTap(t)} aria-pressed={selected === t.id} aria-label={`Table ${t.number}, ${text}`}
              style={{ left: (t.x + t.w / 2) * kx - w / 2, top: (t.y + t.h / 2) * ky - h / 2 }}>
              <Tabletop w={w} h={h} color={L[1]} border={edge} bw={edge === "transparent" ? 0 : 5}>
                {plates.map((p, i) => <At key={i} x={p.x} y={p.y}><Plate img={p.img} size={p.d} c={p.status === "served" ? "" : p.status === "ready" ? "ready" : "ghost"} /></At>)}
                {seats.map((s, i) => <span key={i} className="seat dot" style={{ "--ss": "18px", left: `calc(${s.x}% + ${s.dx}px)`, top: `calc(${s.y}% + ${s.dy}px)`, "--sd": free ? "#C3D2D8" : t.guests.length && !sat.has(i) ? "#B3C4CB" : "#6E8790" } as object} />)}
              </Tabletop>
              <span className={cx("lb", plates.length > 0 && "cor")}>{t.number}</span>
              <span className="stt" style={{ ...(bg ? { "--sb": bg } : {}), ...(fg ? { "--sc": fg } : {}) } as object}>{text}</span>
            </button>
          );
        })}
      </div>}
    </div>
  );
}
