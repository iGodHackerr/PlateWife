/** Stock (Kia, v2 part 6): every circle is one plate you can still cook. Amber runs out before closing. */
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { staffApi } from "../lib/api";
import { queryClient } from "../lib/live";
import { inr } from "../lib/money";
import type { Menu, Stock as StockData, StockRow } from "../lib/types";
import { clock } from "../show/parts/DayChart";
import { cx, Icon, Plate } from "../ui/parts";
import { State, toast, words } from "./bits";

type Reason = "receive" | "waste" | "count";
const KEY = ["stock"];
const WHY: Record<string, string> = { sale: "Sold", receive: "Received", waste: "Thrown away", count: "Counted", return: "Taken back" };
export const amount = (n: number, unit: StockRow["unit"]) => {
  const v = Math.abs(n), s = n < 0 ? "\u2212" : "", big = v >= 1000;
  if (unit === "pc") return `${s}${v.toLocaleString("en-IN")}`;
  return `${s}${(big ? v / 1000 : v).toLocaleString("en-IN", { maximumFractionDigits: big ? 1 : 0 })} ${unit === "g" ? (big ? "kg" : "g") : big ? "litres" : "ml"}`;
};
const AT_ZERO = { auto: "Off the menu by itself", warn: "Asks the kitchen first", off: "Not counted" } as const;

export default function Stock() {
  const q = useQuery({ queryKey: KEY, queryFn: () => staffApi<StockData>("GET", "/stock") });
  const menu = useQuery({ queryKey: ["menu"], queryFn: () => staffApi<Menu>("GET", "/menu") }).data;
  const [open, setOpen] = useState<number | null>(null);
  const [mode, setMode] = useState<Reason>("receive");
  const [side, setSide] = useState<"special" | "buy" | "moved">("special");
  // Once a dish is on, the server suggests the next one. The card stays on the one just chosen, so he sees it worked and can take it back.
  const [chosen, setChosen] = useState<StockData["expiring"][number] | null>(null);
  const put = (d: StockData) => { queryClient.setQueryData(KEY, d); void queryClient.invalidateQueries({ queryKey: ["menu"] }); };
  const move = useMutation({
    mutationFn: (b: { ingredient: number; reason: Reason; amount: number }) => staffApi<StockData>("POST", "/stock/move", b),
    onSuccess: (d, b) => { put(d); setOpen(null); toast({ receive: "Received. Every menu is already up to date.", waste: "Written off.", count: "Counted. Every menu is already up to date." }[b.reason]); },
    onError: (e) => toast(words(e), true),
  });
  const star = useMutation({ mutationFn: (b: { item: number; on: boolean }) => staffApi<StockData>("POST", "/stock/special", b), onSuccess: (d, b) => { if (b.on) setChosen(q.data?.expiring.find((x) => x.suggest?.item === b.item) ?? null); else if (chosen?.suggest?.item === b.item) setChosen(null); put(d); }, onError: (e) => toast(words(e), true) });
  const d = q.data;
  if (!d) return <State error={q.error} retry={() => void q.refetch()} />;
  const soon = (r: StockRow) => (r.state === "out" ? 0 : r.runs_out_at ? Date.parse(r.runs_out_at) : 1e15 + (r.portions_left ?? 1e6));
  const rows = [...d.rows].filter((r) => r.mode !== "off" || r.state !== "ok").sort((a, b) => soon(a) - soon(b));
  const begin = (m: Reason) => { setMode(m); setOpen(rows[0]?.id ?? null); };
  const e = chosen ?? d.expiring.find((x) => x.suggest), dish = menu?.items.find((i) => i.id === e?.suggest?.item), on = !!chosen || dish?.badge === "Today's special";
  const running = (menu?.items ?? []).filter((i) => i.badge === "Today's special" && i.id !== e?.suggest?.item);
  const plates = e && d.rows.find((r) => r.id === e.ingredient)?.portions_left;
  return (
    <div className="o-page">
      <header className="o-title"><div><h1>What can we still cook tonight?</h1><p>Every circle is one plate. Amber runs out before closing.</p></div>
        <div className="o-acts"><button className="btn lt" onClick={() => begin("count")}>Count stock</button><button className="btn" onClick={() => begin("receive")}>Add a delivery</button></div></header>
      <div className="o-sk">
        <section className="card o-skl" aria-label="Ingredients">
          {rows.map((r) => {
            const n = r.portions_left ?? 0, low = r.state !== "ok" || !!r.runs_out_at;
            return (
              <div key={r.id} className={cx("o-skr", low && "low", r.state === "out" && "out")}>
                <button className="sk" aria-expanded={open === r.id} onClick={() => { setOpen(open === r.id ? null : r.id); setMode("receive"); }} title={r.used_in.map((u) => u.name).join(", ")}>
                  <span><b>{r.name}</b><small className="num">{amount(r.free, r.unit)}{r.reserved > 0 && `, ${amount(r.reserved, r.unit)} promised`}</small></span>
                  <span><span className="cnt2"><b className="num">{r.state === "out" ? "None" : n}</b> {r.state !== "out" && <span>{n === 1 ? "plate" : "plates"}</span>}</span><span className="dots2" aria-hidden="true">{Array.from({ length: Math.min(60, n) }, (_, i) => <i key={i} />)}</span></span>
                  <span className="rt"><b>{r.state === "out" ? "Gone" : r.runs_out_at ? `Gone by ${clock(r.runs_out_at).replace(/ [ap]m$/i, "")}` : "Lasts tonight"}</b><small>{AT_ZERO[r.mode]}</small></span>
                </button>
                {open === r.id && <Move row={r} mode={mode} setMode={setMode} busy={move.isPending} go={(reason, v) => move.mutate({ ingredient: r.id, reason, amount: v })} />}
              </div>
            );
          })}
          {!rows.length && <p className="o-none">No ingredients are tracked yet.</p>}
        </section>
        <aside className="o-sp">
          <div className="seg" role="group" aria-label="Show">{([["special", "Use it up"], ["buy", "Buy"], ["moved", "Moved"]] as const).map(([k, t]) => <button key={k} className={side === k ? "on" : ""} aria-pressed={side === k} onClick={() => setSide(k)}>{t}</button>)}</div>
          {side === "special" && (e?.suggest ? <>
            <h2>The {e.name.toLowerCase()} {e.days <= 0 ? "must go today" : e.days === 1 ? "expires tomorrow" : `is good for ${e.days} more days`}</h2>
            <p>{e.amount} left{plates ? `, enough for ${plates} plates` : ""}. {e.suggest.name} uses it up.</p>
            <div className="big-p"><span><Plate img={e.suggest.img} size={214} c={on ? "ready" : ""} />{dish && <span className="tag num">{inr(dish.price)}</span>}</span></div>
            <div className="facts">{[["On every phone", "With a badge"], ["AI waiter", "Mentions it"], ["Price", "Stays the same"], ["Ends", "When you switch it off"]].map(([a, b]) => <div key={a} className="row"><span className="m">{a}</span><b>{b}</b></div>)}</div>
            {on ? <div className="o-on"><span className="btn gr" role="status"><Icon n="check" />Today's special</span><button className="btn lt" disabled={star.isPending} onClick={() => star.mutate({ item: e.suggest!.item, on: false })}>Undo</button></div>
              : <button className="btn" disabled={star.isPending} onClick={() => star.mutate({ item: e.suggest!.item, on: true })}>Make it today's special</button>}
          </> : <h2>Nothing expires in the next two days.</h2>)}
          {side === "special" && running.map((i) => <div key={i.id} className="o-run"><span><b>{i.name}</b> is a special today</span><button className="btn lt" disabled={star.isPending} onClick={() => star.mutate({ item: i.id, on: false })}>Undo</button></div>)}
          {side === "buy" && <><h2>Buy for tomorrow</h2><div className="facts tall">{d.shopping.map((s) => <div key={s.ingredient} className="row"><span className="m"><b>{s.name}</b><small>{s.why}</small></span><b className="num">{s.amount}</b></div>)}{!d.shopping.length && <p className="o-none">Nothing to buy. The store covers the forecast.</p>}</div>
            {d.shopping.length > 0 && <button className="btn" onClick={() => void navigator.clipboard?.writeText(d.shopping.map((s) => `${s.name}: ${s.amount}`).join("\n")).then(() => toast("The list is copied. Paste it to your supplier."), () => toast("Copying isn't allowed here.", true))}>Copy the list</button>}</>}
          {side === "moved" && <><h2>What moved</h2><div className="facts tall">{d.history.slice(0, 14).map((h) => <div key={h.id} className="row"><span className="m"><b>{h.name}</b><small>{WHY[h.reason] ?? h.reason}{h.by && `, ${h.by}`}, {clock(h.at)}</small></span><b className="num">{h.delta > 0 ? "+" : ""}{amount(h.delta, h.unit as StockRow["unit"])}</b></div>)}</div></>}
        </aside>
      </div>
    </div>
  );
}

const DO: [Reason, string][] = [["receive", "It arrived"], ["waste", "Thrown away"], ["count", "I counted"]];
function Move({ row, mode, setMode, go, busy }: { row: StockRow; mode: Reason; setMode: (r: Reason) => void; go: (r: Reason, amount: number) => void; busy: boolean }) {
  const [v, setV] = useState("");
  const n = Math.round(Number(v) * (row.unit === "pc" ? 1 : 1000)), ok = v !== "" && Number.isFinite(n) && (mode === "count" ? n >= 0 : n > 0);
  return (
    <form className="o-move" onSubmit={(e) => { e.preventDefault(); if (ok) go(mode, n); }}>
      <div className="seg">{DO.map(([k, t]) => <button type="button" key={k} className={mode === k ? "on" : ""} aria-pressed={mode === k} onClick={() => setMode(k)}>{t}</button>)}</div>
      <label><input autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} placeholder="0" aria-label={`Amount of ${row.name}`} />{row.unit === "g" ? "kg" : row.unit === "ml" ? "litres" : "pieces"}</label>
      <button className="btn" disabled={busy || !ok} aria-disabled={busy || !ok}>Save</button>
    </form>
  );
}
