/** Reports (Kia, v2 part 6): the plate is what happened, the dashed ring is what we expected. */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { staffApi } from "../lib/api";
import { inr } from "../lib/money";
import type { Forecast, Paise } from "../lib/types";
import { Plate } from "../ui/parts";
import { State, toast, useSize } from "./bits";

interface Report { net: Paise; bills: number; average: Paise; by_day: { day: string; net: Paise }[]; by_hour: { hour: number; net: Paise }[]; by_item: { name: string; img: string; qty: number; net: Paise }[]; by_method: { method: string; net: Paise }[] }
interface Brief { text: string; points: { title: string; detail: string }[]; brain: "llm" | "rules" }
type Day = Forecast["days"][number];
const r0 = (p: Paise) => inr(Math.round(p / 100) * 100), kay = (p: Paise) => `\u20b9${(p / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 1 })}k`;
const pct = (n: number) => `${Math.round(n)}%`;
const METHOD: Record<string, string> = { upi: "UPI", card: "Card", cash: "Cash", other: "Not recorded" };
const name = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" }).replace(",", "");

export default function Reports() {
  const [days, setDays] = useState<7 | 30>(7);
  const f = useQuery({ queryKey: ["owner", "forecast"], queryFn: () => staffApi<Forecast>("GET", "/owner/forecast"), staleTime: 60_000 }).data;
  const rq = useQuery({ queryKey: ["owner", "reports", days], queryFn: () => staffApi<Report>("GET", `/owner/reports?days=${days}`), placeholderData: (p) => p }), r = rq.data;
  const b = useQuery({ queryKey: ["owner", "brief"], queryFn: () => staffApi<Brief>("GET", "/owner/brief"), staleTime: 300_000 }).data;
  const [nref, nsize] = useSize<HTMLDivElement>();
  if (!f || !r) return <State error={rq.error} retry={() => void rq.refetch()} />;
  const cut = f.days.findIndex((d) => d.actual == null), next = f.days.slice(cut < 0 ? f.days.length : cut).slice(0, 7), past = f.days.slice(0, cut < 0 ? f.days.length : cut).slice(-7);
  const a = f.accuracy, paid = r.by_method.reduce((s, m) => s + m.net, 0) || 1;
  const say = f.learning ? "Still learning. Two more weeks and the ring appears." : a.error_pct <= a.baseline_error_pct
    ? `Last ${a.of} days: ${pct(a.error_pct)} off on average. A plain average would have been ${pct(a.baseline_error_pct)} off.`
    : `Last ${a.of} days: ${pct(a.error_pct)} off on average. A plain average did better, with ${pct(a.baseline_error_pct)}.`;
  const csv = () => {
    const rows = [["Day", "Sales without GST"], ...r.by_day.map((d) => [d.day, (d.net / 100).toFixed(2)]), [], ["Dish", "Sold", "Sales without GST"], ...r.by_item.map((i) => [i.name, String(i.qty), (i.net / 100).toFixed(2)]), [], ["Paid with", "Sales without GST"], ...r.by_method.map((m) => [METHOD[m.method] ?? m.method, (m.net / 100).toFixed(2)])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((x) => x.map((c) => `"${c.replace(/^([=+@-])/, "'$1").replace(/"/g, '""')}"`).join(",")).join("\r\n")], { type: "text/csv" }));
    const l = document.createElement("a"); l.href = url; l.download = `sales-last-${days}-days.csv`; l.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Saved. It opens in Excel.");
  };
  const tip = b?.points.find((p) => /need|buy|use|run/i.test(p.title)) ?? b?.points[b.points.length - 1];
  return (
    <div className="o-page">
      <header className="o-title"><div><h1>How close was the forecast?</h1><p>{say}</p></div>
        <div className="o-acts"><div className="seg" role="group" aria-label="Period">{([7, 30] as const).map((d) => <button key={d} className={days === d ? "on" : ""} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}</div>
          <span className="o-sum"><b className="num">{r0(r.net)}</b>last {days} days, without GST</span><button className="btn lt" onClick={csv}>Download for Excel</button></div></header>
      <Rings past={past} />
      <div className="o-rep">
        <section className="card o-nx"><div className="o-dayh"><h4>Next {next.length} days</h4><span>Likely sales</span></div>
          <div className="nx" ref={nref}>{next.map((d) => { const s = Math.sqrt(d.likely / Math.max(...next.map((x) => x.likely))) * (nsize.w ? Math.max(18, Math.min(38, nsize.w / next.length / 2 - 5)) : 38); return <span key={d.day} title={`${r0(d.low)} to ${r0(d.high)}`}><span className="c"><svg width={s * 2 + 4} height={s * 2 + 4} aria-hidden="true"><circle cx={s + 2} cy={s + 2} r={s} fill="var(--cloth-hi)" stroke="#3E606E" strokeWidth="2" strokeDasharray="5 5" /></svg></span><b>{/today/i.test(d.note) ? "Today" : name(d.day)}</b><span className="num">{kay(d.likely)}</span>{d.note && !/today/i.test(d.note) && <small>{d.note}</small>}</span>; })}</div>
          {tip && <div className="o-tip"><span><b>{tip.title}</b>{tip.detail}</span></div>}
        </section>
        <section className="card"><h4>Sold most</h4>{r.by_item.slice(0, 5).map((i) => <div key={i.name} className="row o-buy"><Plate img={i.img} size={40} /><span className="m"><b>{i.name}</b><small className="num">{r0(i.net)}</small></span><b className="num">{i.qty}</b></div>)}</section>
        <section className="card"><h4>How people paid</h4>{r.by_method.map((m) => <div key={m.method} className="row o-pay"><span className="m">{METHOD[m.method] ?? m.method}<small className="num">{r0(m.net)}</small></span><b className="num">{Math.round((m.net / paid) * 100)}%</b></div>)}
          <h4 style={{ marginTop: 16 }}>Prepare for tomorrow</h4>{f.prep.slice(0, 2).map((p) => <div key={p.name} className="row o-buy"><span className="m"><b>{p.name}</b></span><b className="num">{p.amount}</b></div>)}</section>
      </div>
    </div>
  );
}

function Rings({ past }: { past: Day[] }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const n = Math.max(1, past.length), cw = size.w / n, top = Math.max(1, ...past.map((d) => Math.max(d.actual ?? 0, d.likely))), R = (v: number) => Math.sqrt(v / top) * Math.min(77, cw / 2 - 4), cy = 84;
  return (
    <section className="o-day o-rings"><div className="o-dayh"><b>The plate is what happened. The dashed ring is what we expected</b><span>Ring on the rim: we got it right</span></div>
      <div ref={ref}>{size.w > 0 && <svg width={size.w} height={168} viewBox={`0 0 ${size.w} 168`} role="img" aria-label={past.map((d) => `${name(d.day)}: ${r0(d.actual ?? 0)}, expected ${r0(d.likely)}`).join(". ")}>
        {past.map((d, i) => { const x = (i + 0.5) * cw, r = R(d.actual ?? 0), f = R(d.likely); return <g key={d.day}><circle cx={x} cy={cy} r={Math.max(2, r - 2)} fill="#fff" stroke="var(--rim)" strokeWidth="4" /><circle cx={x} cy={cy} r={r * 0.6} fill="none" stroke="#DCE6EA" strokeWidth="2" /><circle cx={x} cy={cy} r={f} fill="none" stroke={f < r ? "#13201F" : "#2B4148"} strokeWidth="2.6" strokeDasharray="7 6" /></g>; })}
      </svg>}</div>
      <div className="rl7" style={{ gridTemplateColumns: `repeat(${n},1fr)` }}>{past.map((d) => { const p = Math.round((((d.actual ?? 0) - d.likely) / d.likely) * 100); return <span key={d.day}><b>{name(d.day)}</b><span className="num">{r0(d.actual ?? 0)}</span><small className="num">{p === 0 ? "Spot on" : `${p > 0 ? "+" : "\u2212"}${Math.abs(p)}%`}{d.note && `, ${d.note}`}</small></span>; })}</div>
    </section>
  );
}
