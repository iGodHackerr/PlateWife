import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { staffApi } from "../lib/api";
import { queryClient } from "../lib/live";
import { inr } from "../lib/money";
import type { Paise, ProfitRow } from "../lib/types";
import { cx, Plate } from "../ui/parts";
import { State, toast, useSize, words } from "./bits";

type WhatIf = { weekly: Paise; breakeven_drop_pct: number; text: string };
const KEY = ["owner", "profit"];
const CORNERS = [["hidden", "Earns well, rarely ordered", "left", "top"], ["keep", "Keep these", "right", "top"], ["rethink", "Rethink", "left", "bottom"], ["thin", "Loved, but thin profit", "right", "bottom"]] as const;
const TIP = {
  keep: "Sells well and earns well. Keep it exactly as it is.",
  hidden: "It earns well, but few people find it.",
  thin: "People love it, but little is left of each plate. A small rise goes a long way.",
  rethink: "Few order it and little is left of each plate. A new price, a new recipe, or a rest.",
} as const;

/** The server decides which corner a dish is in. The scale only spreads dishes inside that corner, so a plate never sits in the wrong one. */
function scales(rows: ProfitRow[]) {
  const line = (get: (r: ProfitRow) => number, high: (r: ProfitRow) => boolean) => {
    const lo = rows.filter((r) => !high(r)).map(get), hi = rows.filter(high).map(get);
    const min = Math.min(...rows.map(get)), max = Math.max(...rows.map(get));
    const mid = lo.length && hi.length ? (Math.max(...lo) + Math.min(...hi)) / 2 : (min + max) / 2;
    return (v: number) => (v <= mid ? 0.5 * ((v - min) / (mid - min || 1)) : 0.5 + 0.5 * Math.min(1.12, (v - mid) / (max - mid || 1)));
  };
  return { x: line((r) => r.sold, (r) => r.corner === "keep" || r.corner === "thin"), y: line((r) => r.keep, (r) => r.corner === "keep" || r.corner === "hidden") };
}
const gaps = (s: number) => ({ gapX: Math.max(s + 22, 96), gapY: s + 60 }); // a two-line name and its price under the plate
/** How tall the field must be, and where the line between "earns well" and "earns little" goes, so every corner has room for its dishes. */
function room(rows: ProfitRow[], w: number, s: number) {
  const { gapX, gapY } = gaps(s), cols = Math.max(1, Math.floor((w / 2 - gapX / 2 - 72) / gapX) + 1);
  const lines = (...c: string[]) => Math.max(1, ...c.map((k) => Math.ceil(rows.filter((r) => r.corner === k).length / cols)));
  const up = 58 + lines("keep", "hidden") * gapY, down = 82 + lines("rethink", "thin") * gapY;
  return { need: up + down, mid: (h: number) => Math.min(Math.max(h / 2, up), Math.max(up, h - down)) };
}
/** Plates that would overlap push each other apart, inside their own corner. */
function place(rows: ProfitRow[], w: number, h: number, s: number) {
  const { x, y } = scales(rows), { gapX, gapY } = gaps(s), my = room(rows, w, s).mid(h);
  const pts = rows.map((r) => {
    const right = r.corner === "keep" || r.corner === "thin", up = r.corner === "keep" || r.corner === "hidden", mx = w / 2;
    const box = { l: right ? mx + gapX / 2 - 2 : 74, r: right ? w - 74 : mx - gapX / 2 + 2, t: up ? 60 + s / 2 : my + s / 2 + 12, b: up ? my - s / 2 - 46 : h - 112 - s / 2 };
    return { r, box, x: 0.06 * w + x(r.sold) * 0.88 * w, y: h * 0.94 - y(r.keep) * 0.88 * h };
  });
  const clamp = (p: (typeof pts)[number]) => { p.x = Math.min(Math.max(p.x, p.box.l), Math.max(p.box.l, p.box.r)); p.y = Math.min(Math.max(p.y, p.box.t), Math.max(p.box.t, p.box.b)); };
  pts.forEach(clamp);
  for (let n = 0; n < 300; n++) {
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i]!, b = pts[j]!, dx = b.x - a.x || (i % 2 ? 0.5 : -0.5), dy = b.y - a.y || 0.5, ox = gapX - Math.abs(dx), oy = gapY - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      // a crowded corner needs both directions, or plates stack up against one edge
      if (n % 3 === 2 || ox / gapX < oy / gapY) { a.x -= (Math.sign(dx) * ox) / 4; b.x += (Math.sign(dx) * ox) / 4; } else { a.y -= (Math.sign(dy) * oy) / 4; b.y += (Math.sign(dy) * oy) / 4; }
    }
    pts.forEach(clamp);
  }
  // Still too many for their corner: rows instead, best earners on top, best sellers to the right, so the order stays true.
  for (const corner of new Set(rows.map((r) => r.corner))) {
    const mine = pts.filter((p) => p.r.corner === corner);
    if (!mine.some((a, i) => mine.slice(i + 1).some((b) => gapX - Math.abs(b.x - a.x) > 8 && gapY - Math.abs(b.y - a.y) > 8))) continue;
    const { l, r, t, b } = mine[0]!.box, cols = Math.max(1, Math.floor((r - l) / gapX) + 1), lines = Math.ceil(mine.length / cols);
    mine.sort((a, c) => c.r.keep - a.r.keep);
    for (let n = 0; n < lines; n++) {
      const row = mine.slice(n * cols, (n + 1) * cols).sort((a, c) => a.r.sold - c.r.sold);
      row.forEach((p, i) => { p.x = l + ((r - l) * (i + (cols - row.length) / 2)) / Math.max(1, cols - 1); p.y = lines > 1 ? t + ((b - t) * n) / (lines - 1) : p.y; });
    }
  }
  return new Map(pts.map((p) => [p.r.item, p]));
}

export default function MenuProfit() {
  const q = useQuery({ queryKey: KEY, queryFn: () => staffApi<ProfitRow[]>("GET", "/owner/profit") });
  const rows = q.data;
  const [pick, setPick] = useState<number | null>(null);
  const [up, setUp] = useState(0);
  const [ref, size] = useSize<HTMLDivElement>();
  const count = rows?.length ?? 0, plate = count > 16 || (count > 10 && size.w > 0 && size.w < 640) ? 56 : count > 10 ? 66 : 78;
  const fit = useMemo(() => (rows && size.w ? room(rows, size.w, plate) : null), [rows, size.w, plate]);
  const at = useMemo(() => (rows && size.w ? place(rows, size.w, size.h, plate) : null), [rows, size.w, size.h, plate]);
  if (!rows) return <State error={q.error} retry={() => void q.refetch()} />;
  if (!rows.length) return <State what="Dishes show up here once the first ones are sold." />;
  const me = rows.find((r) => r.item === pick) ?? rows.find((r) => r.corner === "thin") ?? rows[0]!;
  const lift = (paise: number) => { const y = scales(rows).y; return -(y(me.keep + paise) - y(me.keep)) * 0.88 * size.h; };
  return (
    <div className="o-page o-menu">
      <div className="o-map">
        <h1 className="o-h">Which dishes earn their place?</h1>
        <p className="o-sub">Last 7 days. Right sells more, higher leaves more money per plate.</p>
        <div ref={ref} className="o-field" style={fit ? { minHeight: Math.max(580, fit.need) } : undefined}>
          {CORNERS.map(([k, t, a, b]) => <b key={k} className="cn" style={{ [a]: 26, [b]: 22 }}>{t}</b>)}
          <i className="v" /><i className="h" style={fit ? { top: fit.mid(size.h) } : undefined} />
          {at && rows.map((r) => {
            const p = at.get(r.item)!, on = r.item === me.item;
            const y = on && up ? Math.min(size.h - 90, Math.max(54 + plate / 2, p.y + lift(up))) : p.y;
            return (
              <button key={r.item} className={cx("dish", on && "on")} aria-pressed={on} style={{ left: p.x, top: y }} onClick={() => { setPick(r.item); setUp(0); }}>
                <Plate img={r.img} size={on ? plate + 22 : plate} /><span>{r.name}<br /><span className="num">{inr(r.keep + (on ? up : 0), false)}</span></span>
              </button>
            );
          })}
        </div>
      </div>
      <Dish key={me.item} row={me} up={up} setUp={setUp} />
    </div>
  );
}

function Dish({ row, up, setUp }: { row: ProfitRow; up: number; setUp: (v: number) => void }) {
  const step = row.price >= 20_000 ? 1000 : 500; // ₹10 steps, ₹5 for small prices
  const max = Math.max(4 * step, Math.round((row.price * 0.15) / step) * step), min = -Math.round((row.price * 0.08) / step) * step;
  const [wi, setWi] = useState<{ up: number; r: WhatIf } | null>(null);
  useEffect(() => {
    if (!up) return;
    let off = false;
    const t = setTimeout(() => { staffApi<WhatIf>("POST", "/owner/what-if", { item: row.item, price: row.price + up }).then((r) => { if (!off) setWi({ up, r }); }, () => {}); }, 120);
    return () => { off = true; clearTimeout(t); };
  }, [row.item, row.price, up]);
  const save = useMutation({
    mutationFn: (body: { price?: Paise; push?: boolean }) => staffApi<ProfitRow[]>("PATCH", `/owner/items/${row.item}`, body),
    onSuccess: (rows, body) => {
      queryClient.setQueryData(KEY, rows);
      if (body.price) { setUp(0); toast(`${row.name} is ${inr(body.price)} on every menu now.`); } else toast(`The AI waiter will mention ${row.name} when it fits.`);
    },
    onError: (e) => toast(words(e), true),
  });
  const weekly = wi?.up === up ? wi.r.weekly : row.sold * up; // same sum the server does, shown at once
  const known = wi?.up === up ? wi.r : null;
  return (
    <section className="card o-dish" aria-label={row.name}>
      <div className="o-dishh"><Plate img={row.img} size={92} /><span><b>{row.name}</b><br /><span className="num">Sells {row.sold} a week at {inr(row.price)}</span></span></div>
      <h4>What one plate costs you</h4>
      {row.costs.map((c) => <div key={c.name} className="row o-cost"><span className="m">{c.name}</span><b className="num">{inr(c.cost, false)}</b></div>)}
      <div className="row o-keep"><b className="m">You keep, per plate{up ? ` at ${inr(row.price + up)}` : ""}</b><b className="num">{inr(row.keep + up, false)}</b></div>
      <p className="o-note">{row.note || TIP[row.corner]}</p>
      {row.corner === "hidden" && <button className="btn lt o-push" disabled={save.isPending} onClick={() => save.mutate({ push: true })}>Let the AI waiter suggest it</button>}
      <div className="o-what">
        <b>{up ? `What if it cost ${inr(row.price + up)}?` : "What if it cost more?"}</b>
        <input type="range" min={min} max={max} step={step} value={up} onChange={(e) => setUp(+e.target.value)} aria-label={`Change the price of ${row.name}`} aria-valuetext={inr(row.price + up)} />
        {up ? (
          <>
            <b className="num o-week">{weekly >= 0 ? "+" : "−"}{inr(Math.abs(weekly), false)} a week</b>
            <p>{known ? known.text || `If you still sell ${row.sold}.` : `If you still sell ${row.sold}. A higher price can sell fewer.`}</p>
            {known && up > 0 && known.breakeven_drop_pct > 0 && <Even sold={row.sold} pct={known.breakeven_drop_pct} />}
            <div className="o-save"><button className="btn" disabled={save.isPending} onClick={() => save.mutate({ price: row.price + up })}>{save.isPending ? "Saving" : `Make it ${inr(row.price + up)}`}</button><button className="btn lt" onClick={() => setUp(0)}>Leave it</button></div>
          </>
        ) : <p>Move the slider. Nothing changes for guests until you save.</p>}
      </div>
    </section>
  );
}

/** The break-even drop, as plates: how many fewer you could sell before the rise stops paying. */
function Even({ sold, pct }: { sold: number; pct: number }) {
  const lost = Math.floor((sold * pct) / 100);
  return (
    <div className="o-even"><span className="bar" aria-hidden="true"><i style={{ width: `${100 - pct}%` }} /></span><span>Still worth it until you sell <b className="num">{lost} fewer</b> a week ({pct.toLocaleString("en-IN", { maximumFractionDigits: 1 })}%).</span></div>
  );
}
