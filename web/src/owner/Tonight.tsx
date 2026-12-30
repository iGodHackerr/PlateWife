import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { staffApi } from "../lib/api";
import { inr } from "../lib/money";
import type { OwnerToday } from "../lib/types";
import { DayChart, placeNow, useFreshBill } from "../show/parts/DayChart";
import { Plate } from "../ui/parts";
import { State, useCount, useSize } from "./bits";

const TONE = { warm: "var(--warm)", hot: "var(--hot)", ink: "var(--ink)" } as const;
const rupees = (p: number) => inr(Math.round(p / 100) * 100);

export default function Tonight() {
  const go = useNavigate();
  const [more, setMore] = useState(false);
  const q = useQuery({ queryKey: ["owner", "today"], queryFn: () => staffApi<OwnerToday & { now?: string }>("GET", "/owner/today"), refetchInterval: 60_000 });
  const d = q.data;
  const [ref, size] = useSize<HTMLDivElement>();
  const net = useCount(d?.net ?? 0);

  const fresh = useFreshBill(d?.bills); // drops in green and stays green until the next one

  if (!d) return <State error={q.error} retry={() => void q.refetch()} />;
  const day = new Date(`${d.date}T12:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const f = d.forecast;
  return (
    <div className="o-page">
      <header className="o-head">
        <div><p>{day}, sales so far without GST</p><b className="big num">{rupees(net)}</b></div>
        <dl>
          <div><dt className="num">{f.likely > 0 ? `${rupees(f.low)} to ${rupees(f.high)}` : "Not yet"}</dt><dd>{f.learning ? "Still learning your days, a first guess" : `Likely close, best guess ${rupees(f.likely)}`}</dd></div>
          <div><dt className="num">{d.bills.length} {d.bills.length === 1 ? "bill" : "bills"}</dt><dd className="num">{d.bills.length ? `${rupees(d.average)} on average` : "The first one lands below"}</dd></div>
          <div><dt className="num">{d.tables_busy} of {d.tables}</dt><dd>tables busy now</dd></div>
        </dl>
      </header>
      <section className="o-day">
        <div className="o-dayh"><b>Every plate is one bill</b><span>Bigger plate, bigger bill. Dashed plates are the forecast</span></div>
        <div ref={ref} className="o-dayc">
          {size.w > 0 && <DayChart w={size.w} h={Math.max(150, size.h - 34)} bills={d.bills} rest={f.rest} hours={d.hours} k={0.74 * Math.min(1.15, Math.sqrt((size.w * size.h) / (1108 * 348)))} fs={size.w < 500 ? 13 : 16} fresh={fresh} now={placeNow(d, q.dataUpdatedAt)} />}
        </div>
      </section>
      <div className="o-two">
        <section className="card">
          <h4>Needs you</h4>
          {d.needs_you.length === 0 && <p className="o-none">Nothing right now. Everything is running by itself.</p>}
          {d.needs_you.slice(0, more ? 99 : 3).map((n) => (
            <div key={n.key} className="row o-need">
              <i style={{ background: TONE[n.tone] }} />
              <span className="m"><b>{n.title}</b><small>{n.detail}</small></span>
              <button className="btn lt" onClick={() => go(n.to)}>{n.action}</button>
            </div>
          ))}
          {d.needs_you.length > 3 && <button className="o-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Show less" : `${d.needs_you.length - 3} more`}</button>}
        </section>
        <section className="card">
          <h4>Sold most tonight</h4>
          {d.best.length === 0 && <p className="o-none">No dish has been paid for yet today.</p>}
          {d.best.slice(0, 3).map((b) => (
            <div key={b.item} className="row o-need">
              <Plate img={b.img} size={52} /><span className="m"><b>{b.name}</b><small className="num">{rupees(b.keep)} left after ingredients</small></span><b className="num o-qty">{b.qty}</b>
            </div>
          ))}
          {d.ai.calls > 0 && <p className="o-ai">The AI waiter helped {d.ai.calls} {d.ai.calls === 1 ? "table" : "tables"}. {d.ai.accepted} said yes, worth <b className="num">{rupees(d.ai.value)}</b>.</p>}
        </section>
      </div>
    </div>
  );
}
