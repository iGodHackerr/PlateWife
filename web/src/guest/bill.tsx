/** 9 and 10: who pays for what, and what's left afterwards. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { Receipt } from "../lib/bills";
import { inr } from "../lib/money";
import type { Bill as BillT, Guest, GuestState, OrderLine, Payment, Share } from "../lib/types";
import { At, cx, Icon, Mark, personColor, Plate, Tabletop } from "../ui/parts";
import { KeepBills } from "./getapp";
import { BackButton, Head, lay, letterOf, nameOf, names, Seats, Sheet, tick, useFit, useGuest } from "./lib";
import { pay, PaySheet, PersonButton, useAsk } from "./pay";

const gst = (s: GuestState) => `${s.restaurant.tax_bp / 100}%`;
const eats = (l: { eaters: number[] }, id: number) => !l.eaters.length || l.eaters.includes(id);

// ───────── 9. Split ─────────
export function Bill() {
  const { s, items, act, go, tell } = useGuest();
  const [box, w] = useFit(248, 116, 106);
  const { ask, open } = useAsk();
  const bill = s.bill;
  const lines = s.orders.filter((o) => o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.status !== "cancelled");
  const asked = useRef(false);
  const [failed, setFailed] = useState(false);
  const openBill = async () => { setFailed(false); if (!(await act("POST", "/g/bill", {}))) setFailed(true); };
  useEffect(() => {
    if (bill || asked.current || !lines.length) return;
    asked.current = true;
    void openBill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!bill, lines.length]);

  const share = (id: number) => bill?.shares.find((x) => x.guest === id);
  const isPaid = (g: Guest) => !!share(g.id)?.paid;
  /** A dish added after someone paid: only what is still open counts. */
  const owed = (x?: Share & { due?: number }) => (x ? (x.due ?? (x.paid ? 0 : x.amount)) : 0);
  const [who, setWho] = useState<Set<number> | null>(null);
  const openGuests = s.guests.filter((g) => !isPaid(g));
  const sel = new Set([...(who ?? new Set([s.me.id]))].filter((id) => !share(id)?.paid));
  const [typed, setTyped] = useState("");
  const [tipping, setTipping] = useState(false);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);

  if (!bill) {
    return (
      <div className="scr">
        <Head left={<BackButton to="cooking" />} title="The bill" size={24} right={<span className="t7"><Mark s={20} />{s.table.number}</span>} />
        <div className="fill"><span className={failed ? "" : "boot-plate"}><Plate size={150} /></span></div>
        <div className="panel"><p style={{ fontWeight: 680, marginBottom: 12 }}>{!lines.length ? "Nothing to pay yet." : failed ? "The bill didn't open." : "Adding it up"}</p>{failed && <button className="cta" onClick={() => void openBill()}>Try again</button>}{!lines.length && <button className="cta" onClick={() => go("menu")}>See the menu</button>}</div>
      </div>
    );
  }
  const mode = bill.split_mode;
  const value = Math.round(Number(typed.replace(/[^\d.]/g, "")) * 100) || 0;
  const amount = mode === "amount" ? Math.min(value, bill.due) : [...sel].reduce((a, id) => a + owed(share(id)), 0);
  const chosen = s.guests.filter((g) => sel.has(g.id));
  const title = mode === "amount" ? "You pay" : !chosen.length ? "Tap who you pay for" : chosen.length === 1 ? (chosen[0]!.id === s.me.id ? "You pay" : `You pay for ${nameOf(chosen[0]!)}`) : chosen.length === openGuests.length && chosen.length === s.guests.length ? "You pay for everyone" : `You pay for ${names(chosen.map((g) => (g.id === s.me.id ? "yourself" : nameOf(g))))}`;
  const own = chosen.length === 1 ? share(chosen[0]!.id) : null;
  const sub = mode === "dish" ? (own ? `${own.dishes} ${own.dishes === 1 ? "dish" : "dishes"}${own.shared ? ", shared ones split" : ""}` : chosen.length ? "Shared dishes are split" : "Each seat is one person")
    : mode === "equal" ? (s.guests.length === 1 ? "All of it, it's just you" : `${chosen.length || "None"} of ${s.guests.length} equal parts`) : `${inr(bill.due, true)} is still open`;
  const setMode = (m: BillT["split_mode"]) => { tick(); if (m !== mode) void act("POST", "/g/bill", { split_mode: m }, (n) => { if (n.bill) n.bill.split_mode = m; }); };
  const toggle = (g: Guest) => {
    if (isPaid(g)) return tell(`${nameOf(g, s.me.id)} already paid`);
    tick();
    const next = new Set(sel);
    if (next.has(g.id)) next.delete(g.id); else next.add(g.id);
    setWho(next);
  };
  const start = async (method: "upi" | "card") => {
    if (busy || amount <= 0) return amount <= 0 ? tell(mode === "amount" ? "Type how much you'd like to pay" : "Tap a seat first") : undefined;
    setBusy(true);
    setPayment(await pay(act, method, mode === "amount" ? { amount } : { covers: [...sel] }));
    setBusy(false);
  };
  const cash = open("cash");
  const mePaid = share(s.me.id)?.paid && bill.due > 0;
  return (
    <div className="scr">
      <div className="between" style={{ padding: "8px 20px 0 22px", alignItems: "flex-start", flex: "none" }}>
        <h1 className="disp" style={{ fontSize: 31 }} tabIndex={-1}>{mePaid ? <>Your part<br />is paid</> : <>Who's paying<br />for what?</>}</h1>
        <button className="t7 sq" aria-label="Back to our table" onClick={() => go("cooking")}><Icon n="x" /></button>
      </div>
      <div className="fill" ref={box}>
        <Tabletop w={w}>
          {lay<OrderLine>(lines, items).map((p) => <At key={p.key} x={p.x} y={p.y}><Plate img={p.line.img} half={p.line.half_img} size={(w * p.r) / 50} c={mode === "dish" && ![...sel].some((id) => eats(p.line, id)) ? "off" : ""} />{p.count > 1 && <i className="cnt num">{p.count}</i>}</At>)}
          <Seats s={s} size={Math.max(32, Math.min(48, w * 0.2))} big={mode === "amount" ? new Set(s.guests.map((g) => g.id)) : sel} onTap={mode === "amount" ? undefined : toggle} dim={isPaid} />
        </Tabletop>
      </div>
      <div className="panel billp scroll">
        <div className="seg" role="group" aria-label="How to split">{([["dish", "By dish"], ["equal", "Equally"], ["amount", "By amount"]] as const).map(([k, t]) => <button key={k} className={mode === k ? "on" : ""} aria-pressed={mode === k} onClick={() => setMode(k)}>{t}</button>)}</div>
        <div className="between" style={{ alignItems: "flex-end", margin: "16px 0 4px", minHeight: 46 }}>
          <span style={{ lineHeight: 1.25, minWidth: 0 }}><b style={{ fontSize: 19, fontWeight: 720 }}>{title}</b><br /><span style={{ color: "var(--ink2)", fontSize: 15 }}>{sub}</span></span>
          {mode === "amount" ? <label className="amt"><span>₹</span><input inputMode="decimal" value={typed} style={{ width: `${Math.max(1, typed.length) + 0.3}ch` }} onChange={(e) => setTyped(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))} placeholder="0" aria-label="Amount in rupees" /></label> : amount > 0 && <b className="num sum" key={amount}>{inr(amount, true)}</b>}
        </div>
        {openGuests.length > 1 && mode !== "amount" && sel.size < openGuests.length && <button className="link" onClick={() => { tick(); setWho(new Set(openGuests.map((g) => g.id))); }}>Pay for everyone</button>}
        <div className="row bline" style={{ borderTop: "1px solid var(--line)", marginTop: 10 }}><span className="m">Whole bill with {gst(s)} GST</span><span className="num">{inr(bill.total, true)}</span></div>
        {bill.discount > 0 && <div className="row bline"><span className="m">Discount, already taken off</span><span className="num">{inr(bill.discount, true)}</span></div>}
        {bill.paid > 0 && <div className="row bline"><span className="m">Paid so far</span><span className="num">{inr(bill.paid, true)}</span></div>}
        {tipping ? <Tip start={bill.tip} done={(tip) => { setTipping(false); if (tip !== bill.tip) void act("POST", "/g/bill", { tip }); }} /> : <button className="row bline" style={{ width: "100%" }} onClick={() => setTipping(true)}><span className="m">{bill.tip ? "Tip" : "Service charge"}</span><span>{bill.tip ? inr(bill.tip, true) : "None. Tip only if you want to"}</span></button>}
        {bill.due > 0 && mePaid && !sel.size && mode !== "amount" ? <button className="cta" style={{ marginTop: 8 }} onClick={() => go("paid")}>Rate your plates</button>
          : bill.due > 0 ? <button className="cta" style={{ marginTop: 8 }} aria-disabled={busy || amount <= 0} onClick={() => void start("upi")}>{busy ? "Opening UPI" : "Pay by UPI"}</button> : <button className="cta" style={{ marginTop: 8 }} onClick={() => go("paid")}>All paid</button>}
        <p className="fine ink ways"><button className="link" onClick={() => void start("card")}>Card</button>, or <button className="link" onClick={() => void ask("cash")}>{cash ? (cash.taken_by ? `${cash.taken_by} is coming for the cash` : "someone is coming for the cash") : "cash at the table"}</button>, also works</p>
      </div>
      {payment && <PaySheet payment={payment} label={mode === "amount" || !chosen.length ? "" : chosen.length === s.guests.length ? "The whole table" : chosen.length === 1 ? (chosen[0]!.id === s.me.id ? "Your part" : `${nameOf(chosen[0]!)}'s part`) : `${chosen.length} parts`} onClose={() => setPayment(null)} onPaid={() => { setPayment(null); setWho(new Set()); tell("Paid. The restaurant has it.", { quiet: true }); }} />}
    </div>
  );
}
function Tip({ start, done }: { start: number; done: (paise: number) => void }) {
  const [v, set] = useState(start ? String(start / 100) : "");
  const save = () => done(Math.max(0, Math.round((Number(v) || 0) * 100)));
  return <form className="row bline" onSubmit={(e) => { e.preventDefault(); save(); }}><label className="m" htmlFor="tip">Tip, for the whole table</label><span className="amt sm"><span>₹</span><input id="tip" autoFocus inputMode="numeric" value={v} placeholder="0" onChange={(e) => set(e.target.value.replace(/[^\d]/g, ""))} /></span><button className="chip on">Set</button></form>;
}

// ───────── 10. Paid ─────────
const RATE = [["clean", "Clean plate"], ["fine", "Fine"], ["left", "Left it"]] as const;
export function Paid({ over }: { over: boolean }) {
  const { s, items, act, go } = useGuest();
  const [open, setOpen] = useState(false);
  const bill = s.bill;
  const seen = new Set<string>();
  const plates = s.orders.flatMap((o) => o.lines).filter((l) => l.status !== "cancelled" && eats(l, s.me.id) && items.get(l.item)?.course !== "drink" && l.course !== "drink").filter((l) => { const k = `${l.item}-${l.half}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const due = bill?.due ?? 0;
  const late = s.guests.filter((g) => bill?.shares.some((x) => x.guest === g.id && !x.paid));
  const rate = (l: OrderLine, rating: "clean" | "fine" | "left") => {
    if (over) return;
    tick();
    void act("POST", "/g/feedback", { line: l.id, rating }, (n) => n.orders.forEach((o) => o.lines.forEach((x) => { if (x.id === l.id) x.rating = rating; })));
  };
  const sad = plates.some((l) => l.rating === "left");
  // Paid and everything is on the table (or picked up): this visit is over, the next code starts a new one.
  const done = over || s.closed || (bill?.status === "paid" && s.orders.flatMap((o) => o.lines).every((l) => l.status === "served" || l.status === "cancelled"));
  if (!bill) return <div className="scr center pad"><Plate size={150} /><h1 className="disp" style={{ fontSize: 28, margin: "24px 0 14px" }} tabIndex={-1}>Nothing paid yet</h1><button className="cta" onClick={() => go("menu")}>See the menu</button></div>;
  return (
    <div className="scr">
      <div style={{ padding: "12px 22px 0", flex: "none" }}>
        <h1 className="disp" style={{ fontSize: "min(36px, 8.7cqw)", marginBottom: 9 }} tabIndex={-1}>{due > 0 ? "Your part is paid" : "Paid. Thank you!"}</h1>
        <p className="lead">{due > 0 ? `${inr(due, true)} is still open${late.length ? ` for ${names(late.map((g) => nameOf(g, s.me.id)))}` : ""}.` : over ? "The table is closed. Come back soon." : !plates.length ? "Come back soon." : plates.every((l) => l.status !== "served") ? "Your food is still coming. Stay seated, we'll bring it over." : "How did each plate go back?"}</p>
      </div>
      <div className="rate scroll">
        {plates.map((l) => (
          <div className="ratec" key={l.id}>
            <span className="eaten" aria-hidden="true"><Plate img="/food/empty.webp" size={104} /><span className={l.rating ?? "left"}><Plate img={l.img} half={l.half_img} size={104} /></span></span>
            <span style={{ flex: 1, minWidth: 0 }} role="radiogroup" aria-label={l.name}>
              <b style={{ fontSize: 18, fontWeight: 700 }}>{l.name}</b>
              {l.status !== "served" ? <span style={{ display: "block", color: "var(--ink2)", marginTop: 4 }}>{l.status === "ready" ? "On its way to you" : "Still being made"}. Rate it once it's here.</span> : RATE.map(([k, t]) => <button key={k} role="radio" aria-checked={l.rating === k} disabled={over} className={cx("rbtn", l.rating === k && "on")} onClick={() => rate(l, k)}><i />{t}</button>)}
            </span>
          </div>
        ))}
        {sad && !over && <div className="ratec" style={{ padding: 16, justifyContent: "space-between" }}><span><b style={{ fontWeight: 700 }}>Sorry about that.</b><br />The manager can hear about it now.</span><PersonButton /></div>}
      </div>
      <div className="panel">
        <div className="row" style={{ minHeight: 44 }}><span className="m"><b style={{ fontWeight: 680 }}>Digital bill</b><small>GST invoice{bill.number ? ` ${bill.number}` : ""}, on screen now</small></span><b className="num">{inr(bill.total, true)}</b></div>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button className="cta alt sm" onClick={() => setOpen(true)}>See the bill</button>
          {due > 0 ? <button className="cta ink sm" onClick={() => go("bill")}>Pay the rest</button> : <a className="cta alt sm" href={`https://wa.me/?text=${encodeURIComponent(asText(s, bill))}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>}
        </div>
        {done && <><Link className="cta" style={{ marginTop: 8 }} to="/app">Scan the next code</Link><KeepBills /></>}
      </div>
      {open && <Invoice s={s} bill={bill} close={() => setOpen(false)} />}
    </div>
  );
}
const when = (iso: string | null) => (iso ? new Date(iso) : new Date()).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export function asText(s: Pick<Receipt, "restaurant">, b: BillT): string {
  return [`*${s.restaurant.name}*`, `Bill ${b.number}, ${when(b.paid_at)}`, "", ...b.lines.map((l) => `${l.qty} x ${l.name}  ${inr(l.total, true)}`), "", `Subtotal  ${inr(b.subtotal, true)}`, ...(b.discount ? [`Discount  -${inr(b.discount, true)}`] : []), `CGST  ${inr(b.cgst, true)}`, `SGST  ${inr(b.sgst, true)}`, ...(b.tip ? [`Tip  ${inr(b.tip, true)}`] : []), `*Total  ${inr(b.total, true)}*`, ...(s.restaurant.gstin ? ["", `GSTIN ${s.restaurant.gstin}`] : [])].join("\n");
}
export function Invoice({ s, bill: b, close, actions }: { s: Omit<Receipt, "bill">; bill: BillT; close: () => void; actions?: ReactNode }) {
  const r = s.restaurant, half = `${r.tax_bp / 200}%`;
  const line = (k: string, v: string, strong = false) => <div className={cx("il", strong && "tot")}><span>{k}</span><span className="num">{v}</span></div>;
  return (
    <Sheet label="GST bill" onClose={close}>
      <div className="inv">
        <p className="disp" style={{ fontSize: 24 }}>{r.name}</p>
        <p className="small">{r.gstin && <>GSTIN {r.gstin}<br /></>}{r.fssai && <>FSSAI {r.fssai}<br /></>}Tax invoice {b.number}<br />{when(b.paid_at)}{r.service_flow === "table" ? `, ${r.words.place} ${s.table.number}` : ""}</p>
        <div className="ils">{b.lines.map((l, i) => <div className="il" key={i}><span>{l.qty} {l.name}{l.detail && <small>{l.detail}</small>}</span><span className="num">{inr(l.total, true)}</span></div>)}</div>
        {line("Subtotal", inr(b.subtotal, true))}
        {b.discount > 0 && line("Discount", `-${inr(b.discount, true)}`)}
        {line(`CGST ${half}`, inr(b.cgst, true))}
        {line(`SGST ${half}`, inr(b.sgst, true))}
        {b.tip > 0 && line("Tip", inr(b.tip, true))}
        {!!b.rounding && line("Rounded to the rupee", inr(b.rounding, true))}
        {line("Total", inr(b.total, true), true)}
        {b.payments.filter((p) => p.status === "confirmed").map((p) => { const g = s.guests.find((x) => x.id === p.guest); return <div className="il paidl" key={p.id}><span>{g && <span className="who" style={{ background: personColor(g.color) }}>{letterOf(g)}</span>} Paid by {p.method === "upi" ? "UPI" : p.method}<small>{p.ref}</small></span><span className="num">{inr(p.amount, true)}</span></div>; })}
      </div>
      {actions ?? <button className="cta ink" style={{ marginTop: 14 }} onClick={close}>Close</button>}
    </Sheet>
  );
}
