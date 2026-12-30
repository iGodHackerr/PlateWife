/** The room from above (Kia's `room()`): the wall on /live and the front page's zoom draw the same tables as the waiter's tablet. */
import type { CSSProperties } from "react";
import { At, cx, GLASS_SPOTS, Plate, PLATE_SPOTS, Tabletop } from "../../ui/parts";
import type { FloorTable, TableState } from "../../lib/types";

export interface RoomPlate { img: string; x: number; y: number; r: number; k?: string }
export interface RoomTable {
  n: number; x: number; y: number; w: number; h: number; seats: readonly number[];
  state: TableState; min: number; plates: RoomPlate[]; call?: string;
}
const LOOK: Record<TableState, { text: string; top: string; edge: string }> = {
  free: { text: "Free", top: "#fff", edge: "transparent" },
  check: { text: "New, say hello", top: "#fff", edge: "var(--ink)" },
  choosing: { text: "Choosing", top: "#fff", edge: "var(--cloth-lo)" },
  cooking: { text: "", top: "#fff", edge: "var(--cloth-lo)" },
  ready: { text: "Food is ready", top: "#fff", edge: "var(--leaf)" },
  eating: { text: "Eating", top: "#fff", edge: "var(--cloth-lo)" },
  bill: { text: "Wants the bill", top: "#fff", edge: "var(--ink)" },
  cleaning: { text: "Needs cleaning", top: "#DCE5E8", edge: "transparent" },
};
export const heat = (min: number) => (min >= 15 ? "h" : min >= 8 ? "w" : "");
export const minutesSince = (iso: string | null, now = Date.now()) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)) : 0);

const DRINK = /lemonade|coffee|chai|tea|lassi|soda|juice/;
/** The contract sends plates without places. Glasses go to the edge, big plates to the middle, long tables get a row. */
export function layPlates(t: Pick<FloorTable, "w" | "h">, plates: { img: string; k?: string }[]): RoomPlate[] {
  const food = plates.filter((p) => !DRINK.test(p.img));
  const drinks = plates.filter((p) => DRINK.test(p.img));
  const out: RoomPlate[] = [];
  if (t.w > t.h * 1.4) {
    const all = [...food, ...drinks].slice(0, 8);
    all.forEach((p, i) => {
      const drink = DRINK.test(p.img);
      out.push({ ...p, x: ((i + 0.5) / all.length) * 90 + 5, y: i % 2 ? 62 : 38, r: ((drink ? 10 : 20) * t.h) / t.w });
    });
    return out;
  }
  const spots = food.length === 1 ? [{ x: 48, y: 50, r: 25 }] : PLATE_SPOTS;
  food.slice(0, spots.length).forEach((p, i) => out.push({ ...p, ...spots[i]! }));
  const edge = food.length ? GLASS_SPOTS : [{ x: 26, y: 28, r: 11 }, { x: 72, y: 72, r: 11 }, { x: 74, y: 27, r: 11 }, { x: 27, y: 74, r: 11 }];
  drinks.slice(0, 4).forEach((p, i) => out.push({ ...p, ...edge[i]! }));
  return out;
}

const seatDots = (seats: readonly number[]) => {
  const [t = 0, r = 0, b = 0, l = 0] = seats;
  const row = (n: number, f: (v: number) => [number, number, number, number]) => Array.from({ length: n }, (_, i) => f(((i + 1) / (n + 1)) * 100));
  return [...row(t, (v) => [v, 0, 0, -13]), ...row(r, (v) => [100, v, 13, 0]), ...row(b, (v) => [v, 100, 0, 13]), ...row(l, (v) => [0, v, -13, 0])];
};

export function RoomTableView({ t, dim, className, style }: { t: RoomTable; dim?: boolean; className?: string; style?: CSSProperties }) {
  const look = LOOK[t.state];
  const h = t.state === "cooking" ? heat(t.min) : "";
  const edge = h === "h" ? "var(--hot)" : h === "w" ? "var(--warm)" : look.edge;
  const quiet = t.state === "free" || t.state === "cleaning";
  const text = t.state === "cooking" ? (t.min ? `${t.min} min` : "Just ordered") : t.call ? `${t.call}, please` : look.text;
  const tone = h === "h" ? "var(--hot)" : h === "w" ? "var(--warm)" : t.state === "ready" ? "var(--leaf)" : t.state === "check" || t.state === "bill" || t.call ? "var(--ink)" : "";
  const tag = { "--sb": tone || undefined, "--sc": tone ? (tone === "var(--warm)" ? "var(--ink)" : "#fff") : undefined } as CSSProperties;
  return (
    <span className={cx("tb", className)} data-table={t.n} data-state={t.state} style={{ left: t.x, top: t.y, opacity: dim ? 0.35 : undefined, ...style }}>
      <Tabletop w={t.w} h={t.h} color={look.top} border={edge} bw={edge === "transparent" ? 0 : 5}>
        {t.plates.map((p, i) => (
          <At key={p.k ?? `${p.img}.${i}`} x={p.x} y={p.y}>
            <span data-p={p.k} style={{ display: "block" }}><Plate img={p.img} size={(t.w * p.r) / 50} /></span>
          </At>
        ))}
        {seatDots(t.seats).map(([x, y, dx, dy], i) => (
          <span key={i} className="seat dot" style={{ "--ss": "18px", "--sd": quiet ? "#C3D2D8" : "#6E8790", left: `calc(${x}% + ${dx}px)`, top: `calc(${y}% + ${dy}px)` } as CSSProperties} />
        ))}
      </Tabletop>
      <span className={cx("lb num", t.plates.length > 0 && "cor")}>{t.n}</span>
      <span className="stt" style={tag}>{text}</span>
    </span>
  );
}
export const Room = ({ tables }: { tables: RoomTable[] }) => <>{tables.map((t) => <RoomTableView key={t.n} t={t} />)}</>;
