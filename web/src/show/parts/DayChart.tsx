/** Every mark on this chart is one table's bill. Size is the amount. Dashed marks are the forecast. (Kia's `dayChart()`.) */
import { useEffect, useMemo, useRef, useState } from "react";
import { inr } from "../../lib/money";
import type { Iso, Paise } from "../../lib/types";

interface Mark { at: Iso; net: Paise }
interface Spot { x: number; y: number; r: number; m: Mark }
export const hourOf = (iso: Iso) => { const d = new Date(iso); return d.getHours() + d.getMinutes() / 60; };
export const clock = (iso: Iso | number) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const hourName = (h: number) => `${h % 12 === 0 ? 12 : h % 12}`;

/** Marks stay at their own time and pile up like plates. If a busy day doesn't fit, all plates shrink together, so sizes stay comparable. */
function pack(done: Mark[], rest: Mark[], hours: [number, number], w: number, h: number, now: number, k0: number) {
  const [h0, h1] = hours, cw = w / (h1 - h0), nx = Math.min(w, Math.max(0, (now - h0) * cw));
  for (let k = k0; ; k *= 0.92) {
    const all: Spot[] = [];
    let full = false;
    const put = (m: Mark, ghost: boolean): Spot => {
      const r = Math.max(3, Math.sqrt(m.net / 100) * k);
      const lo = ghost ? nx + r + 5 : r, hi = Math.max(lo, ghost ? w - r : Math.min(w - r, nx - r - 5));
      const mid = (hourOf(m.at) - h0) * cw;
      for (let y = h - r - 2; y > r; y -= 2) {
        for (let i = 0; i < 13; i++) {
          const x = Math.min(hi, Math.max(lo, mid + (((i % 2 ? 1 : -1) * Math.ceil(i / 2)) / 6) * cw * 0.5));
          if (all.every((c) => (c.x - x) ** 2 + (c.y - y) ** 2 > (c.r + r + 2) ** 2)) { const s = { x, y, r, m }; all.push(s); return s; }
        }
      }
      full = true;
      const s = { x: Math.min(hi, Math.max(lo, mid)), y: r, r, m };
      all.push(s);
      return s;
    };
    const a = done.map((m) => put(m, false)), b = rest.map((m) => put(m, true));
    if (!full || k < k0 * 0.35) return { a, b, nx };
  }
}

export function DayChart({ w, h, bills, rest, hours, k = 0.74, fs = 16, fresh, now = Date.now(), axis = true }: {
  w: number; h: number; bills: Mark[]; rest: Mark[]; hours: [number, number]; k?: number; fs?: number; fresh?: Iso | null; now?: number; axis?: boolean;
}) {
  const last = bills.length ? Date.parse(bills[bills.length - 1]!.at) : 0;
  const at = Math.max(now, last);
  const nowH = hourOf(new Date(at).toISOString());
  const minute = Math.floor(at / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { a, b, nx } = useMemo(() => pack(bills, rest, hours, w, h, nowH, k), [bills, rest, hours[0], hours[1], w, h, minute, k]);
  const label = `Bills by hour. ${bills.length} so far${rest.length ? `, about ${rest.length} more expected` : ""}.`;
  return (
    <svg width={w} height={h + (axis ? 34 : 0)} viewBox={`0 0 ${w} ${h + (axis ? 34 : 0)}`} role="img" aria-label={label} className="day-c">
      {a.map((p) => {
        const isNew = fresh === p.m.at;
        return (
          <g key={p.m.at + p.m.net} className={isNew ? "bill fresh" : "bill"} data-p={isNew ? "bill" : undefined}>
            <title>{`${inr(p.m.net)} at ${clock(p.m.at)}`}</title>
            <circle cx={p.x} cy={p.y} r={p.r} fill={isNew ? "var(--leaf)" : "#fff"} />
            <circle cx={p.x} cy={p.y} r={p.r * 0.84} fill="none" stroke={isNew ? "#fff" : "var(--rim)"} strokeWidth={p.r * 0.09} />
          </g>
        );
      })}
      {b.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={Math.max(1, p.r - 1)} fill="rgba(255,255,255,.35)" stroke="#5E7F8D" strokeWidth="1.6" strokeDasharray="4 4" />
      ))}
      <path d={`M${nx.toFixed(1)} 6V${h}`} stroke="var(--ink)" strokeWidth="2.5" />
      {axis && (
        <>
          <text x={nx > w - 60 ? nx - 10 : nx + 10} y="20" textAnchor={nx > w - 60 ? "end" : "start"} fontSize={fs} fontWeight="720" fill="var(--ink)">Now</text>
          {Array.from({ length: hours[1] - hours[0] }, (_, i) => (w / (hours[1] - hours[0]) < 40 && i % 2 ? null :
            <text key={i} x={(i * w) / (hours[1] - hours[0]) + (i ? 0 : 2)} y={h + 26} textAnchor={i ? "middle" : "start"} fontSize={fs} fontWeight="560" fill="#44534F">
              {hourName(hours[0] + i)}{i === 0 || hours[0] + i === 12 ? (hours[0] + i < 12 ? " am" : " pm") : ""}
            </text>
          ))}
        </>
      )}
    </svg>
  );
}

/** The bill that wasn't there a moment ago, so it can drop in. Null until something new arrives. */
export function useFreshBill(bills: Mark[] | undefined): Iso | null {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Iso | null>(null);
  useEffect(() => {
    if (!bills) return;
    const now = new Set(bills.map((b) => b.at));
    if (seen.current) { const add = [...now].filter((x) => !seen.current!.has(x)); if (add.length) setFresh(add[add.length - 1]!); }
    seen.current = now;
  }, [bills]);
  return fresh;
}

/** The place's own clock: a demo place lives on its Saturday night. `now` came with the answer, `got` is when it arrived here. */
export const placeNow = (d: { now?: Iso }, got: number, here = Date.now()) => (d.now ? Date.parse(d.now) + Math.max(0, here - got) : here);
