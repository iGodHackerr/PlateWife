/** The bill at the table: what they had, who pays, cash and the change to give back. */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError } from "../lib/api";
import { queryClient, useLive } from "../lib/live";
import { inr } from "../lib/money";
import type { Bill, OrderLine, StaffMe } from "../lib/types";
import { cx, Icon, Plate, Who } from "../ui/parts";
import { PinPad, Pop } from "./bits";
import { call, useFloor, useTableBill, words, type TableBill as TB } from "./data";
import { Lost } from "./TakeOrder";
import { say } from "./toast";

const METHOD = { upi: "UPI", card: "Card", cash: "Cash" } as const;
const WHY = ["Wrong dish", "Not good", "Took too long", "Ordered by mistake"];

export default function TableBill({ me }: { me: StaffMe }) {
  useLive("staff");
  const number = Number(useParams().table);
  const nav = useNavigate();
  const { data: f } = useFloor();
  const t = f?.tables.find((x) => x.number === number);
  const { data, error, refetch } = useTableBill(t?.id);
  const r = me.restaurant, counter = r.service_flow === "counter";
  const token = useRef(0); // once everything is handed over the counter is free and has no token any more
  if (t?.token) token.current = t.token;
  const who = counter ? `${r.words.order} ${token.current || ""}`.trim() : `Table ${number}`;
  // Paid in full closes the visit, and the table has no bill any more. Keep showing the one we just closed.
  const [last, setLast] = useState<{ bill: Bill; back: number; cash?: boolean } | null>(null);
  const [voiding, setVoiding] = useState<OrderLine | null>(null);
  const [discount, setDiscount] = useState(false);
  const [busy, setBusy] = useState(false);
  const bill = data?.bill ?? null, orders = data?.orders ?? [];
  const lines = orders.filter((o) => o.status !== "cancelled").flatMap((o) => o.lines);

  async function post(path: string, body: unknown): Promise<TB | null> {
    setBusy(true);
    try {
      const r = await call<TB>("POST", path, body);
      queryClient.setQueryData(["floor", "bill", t!.id], r);
      return r;
    } catch (e) {
      say(words(e), { tone: "bad" });
      return null;
    } finally { setBusy(false); }
  }
  /** Same, but the refusal belongs next to the PIN pad. */
  async function withPin(path: string, body: unknown) {
    const r = await call<TB>("POST", path, body);
    queryClient.setQueryData(["floor", "bill", t!.id], r);
  }

  // Somebody asked for the bill and we're here: make it, so there's something to pay.
  const open = lines.some((l) => l.status !== "cancelled");
  useEffect(() => { if (data && !data.bill && open && t && !busy) void post(`/floor/tables/${t.id}/bill`, {}); /* once per table */ // eslint-disable-next-line
  }, [!!data, open, t?.id]);
  useEffect(() => { if (bill?.status === "paid" && !last) setLast({ bill, back: 0 }); }, [bill, last]);

  if (f && !t) return <Lost text={counter ? "That order is gone." : `There is no Table ${number} here.`} onBack={() => nav("/staff/floor")} />;
  if (last?.cash) return <Closed back={last.back} onRoom={() => nav("/staff/floor")} />;
  if (last) return <Paid who={who} counter={counter} bill={last.bill} back={last.back} onClean={async () => { try { queryClient.setQueryData(["floor"], await call("POST", `/floor/tables/${t!.id}/clean`, {})); } catch (e) { say(words(e), { tone: "bad" }); return; } nav("/staff/floor"); }} onRoom={() => nav("/staff/floor")} />;
  if (error && !data) return <main className="scr st sf-login"><div className="mid"><h1>The bill can’t be loaded.</h1><p>{words(error)}</p><button className="btn" onClick={() => void refetch()}>Try again</button><button className="btn lt" onClick={() => nav("/staff/floor")}>Back to the room</button></div></main>;

  const left = lines.filter((l) => l.status === "placed" || l.status === "cooking" || l.status === "ready").length;
  const paid = bill?.payments.filter((p) => p.status !== "failed") ?? [];
  // what was already rounded, plus what closing the rest in cash will round
  const round = bill ? (bill.rounding ?? 0) + (bill.due > 0 ? (Math.floor((bill.due + 50) / 100) * 100 || 100) - bill.due : 0) : 0;
  return (
    <div className="scr st sf-b">
      <div className="paper">
        <div className="hdr"><button className="btn lt sf-ib" onClick={() => nav("/staff/floor")} aria-label="Back to the room"><Icon n="back" /></button><h1>{who}</h1>{bill?.number && <span className="no num">{bill.number}</span>}</div>
        {left > 0 && !counter && <p className="warn">{left === 1 ? "One dish isn’t" : `${left} dishes aren’t`} on the table yet.</p>}
        <div className="rows scroll">
          {!data && <div className="sf-sk" style={{ height: 220, borderRadius: 16 }} />}
          {data && !lines.length && <p className="none">Nothing ordered yet.</p>}
          {lines.map((l) => {
            const off = l.status === "cancelled";
            return (
              <button key={l.id} className={cx("row", off && "off")} disabled={off || bill?.status === "paid"} onClick={() => setVoiding(l)} aria-label={off ? `${l.name}, taken off` : `${l.name}, ${inr(l.total, true)}. Take it off the bill`}>
                <Plate img={l.img} half={l.half_img} size={44} c={off ? "off" : ""} />
                <span className="m"><b>{l.qty > 1 && <span className="num">{l.qty} </span>}{l.name}</b><small>{off ? "Taken off" : [l.detail, l.note].filter(Boolean).join(", ")}</small></span>
                <b className="num">{off ? inr(0, true) : inr(l.total, true)}</b>
              </button>
            );
          })}
        </div>
        {bill && (
          <div className="sum">
            <p><span>Food and drinks</span><span className="num">{inr(bill.subtotal, true)}</span></p>
            {bill.discount > 0 && <p><span>Discount</span><span className="num">−{inr(bill.discount, true)}</span></p>}
            <p><span>GST</span><span className="num">{inr(bill.tax, true)}</span></p>
            {bill.tip > 0 && <p><span>Tip</span><span className="num">{inr(bill.tip, true)}</span></p>}
            {!!round && <p><span>Rounding</span><span className="num">{round < 0 ? "−" : ""}{inr(Math.abs(round), true)}</span></p>}
            {paid.map((p) => <p key={p.id} className="got"><span>{METHOD[p.method]}{p.guest ? `, ${t?.guests.find((g) => g.id === p.guest)?.name || "a guest"}` : ""}{p.status === "pending" ? (p.method === "cash" ? ", to collect" : ", waiting for the bank") : ""}</span><span className="num">{p.status === "pending" ? "" : "−"}{inr(p.amount, true)}</span></p>)}
            <p className="tot"><b>{bill.paid > 0 ? "Still to pay" : "To pay"}</b><b className="num">{inr(bill.due + round - (bill.rounding ?? 0), true).replace(/\.00$/, "")}</b></p>
          </div>
        )}
        {bill && bill.status !== "paid" && <button className="btn lt" onClick={() => setDiscount(true)}>{bill.discount > 0 ? "Change the discount" : "Give a discount"}</button>}
      </div>
      {bill ? <Till key={bill.id} bill={bill} guests={t?.guests ?? []} busy={busy} onCash={async (given, covers) => {
        const r = await post(`/floor/tables/${t!.id}/cash`, { amount: given, covers });
        if (!r?.bill) return false;
        // what the server really kept decides the change, not our own sum
        const kept = r.bill.payments.filter((p) => p.method === "cash" && p.status === "confirmed").sort((a, b) => b.id - a.id)[0]?.amount ?? given;
        const back = Math.max(0, given - kept);
        if (r.bill.status === "paid" || r.bill.due === 0) setLast({ bill: r.bill, back, cash: true });
        else say(back > 0 ? `${inr(kept)} taken. Give back ${inr(back)}.` : `${inr(kept)} taken.`, { tone: "good" });
        return true;
      }} /> : <div className="till wait">{data && !lines.length ? <><Plate size={150} /><b>No bill yet</b><span>It starts with the first order.</span><button className="btn" onClick={() => nav(`/staff/order/${number}`)}>Take an order</button></> : <span>Adding it up</span>}</div>}

      {voiding && t && <Manager me={me} title={`Take ${voiding.name} off the bill?`} plate={voiding.img} amount={voiding.total} reasons={WHY} onClose={() => setVoiding(null)} onGo={async (reason, pin) => { await withPin(`/floor/lines/${voiding.id}/void`, { reason, pin }); say(`${voiding.name} is off the bill.`, { tone: "good" }); setVoiding(null); }} />}
      {discount && bill && t && <Discount bill={bill} onClose={() => setDiscount(false)} onGo={async (amount, pin) => { await withPin(`/floor/tables/${t.id}/bill`, { discount: amount, pin }); say(amount ? `${inr(amount, true)} off. The guests see the new total.` : "The discount is gone.", { tone: "good" }); setDiscount(false); }} />}
    </div>
  );
}

// ───────── Cash: the notes are real things on the table too ─────────
const NOTE: Record<number, string> = { 10: "#D0B3A0", 20: "#D0DA9E", 50: "#A8D3DB", 100: "#C8BFDC", 200: "#E9D79F", 500: "#BFC4B8" }; // plain on purpose, no copy of the real ones
const MOST = 16;
const Note = ({ v, w, turn }: { v: number; w: number; turn?: number }) => <span className="sf-note num" style={{ "--nc": NOTE[v], "--nw": w, transform: turn ? `rotate(${turn}deg)` : undefined } as object}><b>{v}</b></span>;
/** 5500 paise -> "one ₹50, one ₹5 coin" */
function inNotes(paise: number) {
  const out: string[] = [];
  let left = Math.round(paise / 100);
  for (const n of [500, 200, 100, 50, 20, 10, 5, 2, 1]) {
    const c = Math.floor(left / n);
    if (c) out.push(`${c > 1 ? `${c} x ` : "one "}₹${n}${n < 10 ? (c > 1 ? " coins" : " coin") : ""}`);
    left -= c * n;
  }
  return out.join(", ");
}
function Till({ bill, guests, busy, onCash }: { bill: Bill; guests: { id: number; name: string; color: number; seat: number }[]; busy: boolean; onCash: (given: number, covers: number[]) => Promise<boolean> }) {
  const [who, setWho] = useState<number[]>([]);
  const [notes, setNotes] = useState<{ id: number; v: number }[]>([]);
  const [exact, setExact] = useState(false);
  const seq = useRef(0);
  const open = bill.shares.filter((s) => !s.paid && s.amount > 0);
  const picked = who.filter((id) => open.some((s) => s.guest === id));
  const due = picked.length ? Math.min(bill.due, open.filter((s) => picked.includes(s.guest)).reduce((a, s) => a + s.amount, 0)) : bill.due;
  const ask = Math.floor((due + 50) / 100) * 100 || 100; // cash is whole rupees, the server rounds the same way
  const given = exact ? ask : notes.reduce((a, n) => a + n.v * 100, 0);
  const d = given - ask, n = notes.length, rows = Math.ceil(n / 4);
  const clear = () => { setNotes([]); setExact(false); };
  const pay = async () => { if (busy || d < 0) return; if (await onCash(given, picked)) { clear(); setWho([]); } };
  return (
    <div className="till">
      <div className="hdr"><h1>Tap the notes they gave you</h1><button className={cx("btn", !exact && "lt")} aria-pressed={exact} onClick={() => { setNotes([]); setExact(!exact); }}>Exactly {inr(ask)}</button></div>
      {open.length > 1 && (
        <div className="shares" role="group" aria-label="Who pays in cash?">
          <button className={cx("chip", !picked.length && "on")} aria-pressed={!picked.length} onClick={() => { setWho([]); clear(); }}>Whole table</button>
          {open.map((s) => { const g = guests.find((x) => x.id === s.guest), on = picked.includes(s.guest); return (
            <button key={s.guest} className={cx("chip", on && "on")} aria-pressed={on} onClick={() => { setWho(on ? picked.filter((x) => x !== s.guest) : [...picked, s.guest]); setExact(false); }}><Who name={g?.name ?? ""} color={g?.color ?? 0} />{g?.name || `Seat ${(g?.seat ?? 0) + 1}`}<span className="num">{inr(s.amount, true)}</span></button>
          ); })}
        </div>
      )}
      <div className="sf-purse">{Object.keys(NOTE).map(Number).map((v) => <button key={v} aria-label={`Add a ₹${v} note`} onClick={() => { setExact(false); if (n < MOST) setNotes([...notes, { id: ++seq.current, v }]); else say("That’s a lot of notes. Tap one on the table to swap it for a bigger one."); }}><Note v={v} w={120} /></button>)}</div>
      <div className="sf-tray">
        {notes.map((x, i) => {
          const c = Math.min(n, 4), inRow = Math.min(c, n - Math.floor(i / 4) * 4);
          const dx = (i % 4) - (inRow - 1) / 2, dy = Math.floor(i / 4) - (rows - 1) / 2;
          return <button key={x.id} aria-label={`Take back ₹${x.v}`} onClick={() => setNotes(notes.filter((y) => y.id !== x.id))} style={{ left: `calc(50% + ${dx} * min(${c > 3 ? 200 : 226}px, 24%))`, top: `calc(50% + ${dy} * min(96px, 23%))` }}><Note v={x.v} w={n > 4 ? 176 : 208} turn={[-3, 2, -1.5, 3][i % 4]} /></button>;
        })}
        {!n && <span className="hint">{exact ? `Exactly ${inr(ask)}. Nothing to count.` : "The notes land here. Tap one to take it back."}</span>}
      </div>
      <div className="sf-give" aria-live="polite">
        <span>They gave<b className="num">{inr(given)}</b></span>
        <span className="back">{d < 0 ? "Still missing" : d ? "Give back" : "Nothing to give back"}<b className="num">{inr(Math.abs(d))}</b><small>{d > 0 ? inNotes(d) : ""}</small></span>
        <button className="btn gr" aria-disabled={d < 0 || busy} onClick={() => void pay()}>{busy ? "Saving" : d < 0 ? "Not enough yet" : picked.length ? "Take the cash" : "Close the bill"}</button>
      </div>
    </div>
  );
}

/** Closed with cash: a moment for the thank you, then back to the room. */
function Closed({ back, onRoom }: { back: number; onRoom: () => void }) {
  const go = useRef(onRoom);
  go.current = onRoom;
  useEffect(() => { const t = setTimeout(() => go.current(), 1200); return () => clearTimeout(t); }, []);
  return <main className="scr st sf-login sf-paid" onClick={onRoom}><div className="mid"><span className="stamp drop"><Icon n="check" s={64} /></span><h1 role="status">{back > 0 ? `${inr(back)} back, thank you` : "Paid, thank you"}</h1></div></main>;
}

function Paid({ who, counter, bill, back, onClean, onRoom }: { who: string; counter: boolean; bill: Bill; back: number; onClean: () => void; onRoom: () => void }) {
  return (
    <main className="scr st sf-login sf-paid"><div className="mid">
      <span className="stamp drop"><Icon n="check" s={64} /></span>
      <h1>{who} has paid {inr(bill.total, true)}</h1>
      {back > 0 ? <p className="give yes"><span>Give back</span><b className="num">{inr(back, true)}</b></p> : <p>Nothing to give back.</p>}
      {bill.number && <p className="sub num">Bill {bill.number}</p>}
      <div className="acts">{!counter && <button className="btn" onClick={onClean}><Icon n="wipe" />Cleared and clean</button>}<button className={cx("btn", !counter && "lt")} onClick={onRoom}>{counter ? "Back to the counter" : "Back to the room"}</button></div>
    </div></main>
  );
}

// ───────── A manager says yes ─────────
function Manager({ title, plate, amount, reasons, me, onGo, onClose }: { title: string; plate: string; amount: number; reasons: string[]; me: StaffMe; onGo: (reason: string, pin: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [bad, setBad] = useState<{ text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (pin: string) => {
    if (!reason) { setBad({ text: "Say why first." }); return; }
    setBusy(true);
    try { await onGo(reason, pin); } catch (e) { setBad({ text: words(e) }); } finally { setBusy(false); }
  };
  return (
    <Pop title={title} onClose={onClose} className="sf-mgr" wide>
      <div className="split">
        <div><Plate img={plate} size={120} /><p className="sub">{inr(amount, true)} less. It’s written down with your name, {me.name}.</p>
          <h4 className="lab">Why?</h4><div className="chips">{reasons.map((r) => <button key={r} className={cx("chip", reason === r && "on")} aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div></div>
        <div><h4 className="lab">A manager’s PIN</h4><PinPad onPin={(p) => void go(p)} busy={busy} error={bad} label="Manager’s PIN" /></div>
      </div>
      <button className="btn lt keep" onClick={onClose}>Keep it on the bill</button>
    </Pop>
  );
}
function Discount({ bill, onGo, onClose }: { bill: Bill; onGo: (paise: number, pin: string) => Promise<void>; onClose: () => void }) {
  const [paise, setPaise] = useState<number | null>(null);
  const [own, setOwn] = useState("");
  const [ask, setAsk] = useState(false); // small discounts need nobody, the server says when a manager has to agree
  const [bad, setBad] = useState<{ text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (pin: string) => {
    if (paise === null || paise > bill.subtotal) { setBad({ text: paise === null ? "Pick the discount first." : "That’s more than the bill." }); return; }
    setBusy(true);
    try { await onGo(paise, pin); } catch (e) {
      if (e instanceof ApiError && e.code === "pin_needed") setAsk(true);
      setBad({ text: words(e) });
    } finally { setBusy(false); }
  };
  return (
    <Pop title="How much off?" onClose={onClose} className="sf-mgr" wide={ask}>
      <div className={cx(ask && "split")}>
        <div>
          <div className="chips">{[5, 10, 20, 50].map((p) => { const v = Math.round((bill.subtotal * p) / 100); return <button key={p} className={cx("chip", !own && paise === v && "on")} aria-pressed={!own && paise === v} onClick={() => { setPaise(v); setOwn(""); }}>{p}%<span className="num">{inr(v)}</span></button>; })}
            {bill.discount > 0 && <button className={cx("chip", paise === 0 && "on")} onClick={() => { setPaise(0); setOwn(""); }}>None</button>}</div>
          <label className="nt"><span className="lab">Or in rupees</span><input inputMode="numeric" value={own} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setOwn(v); setPaise(v ? Number(v) * 100 : null); }} placeholder="100" /></label>
          <p className="sub">{paise ? `Dishes go from ${inr(bill.subtotal, true)} to ${inr(Math.max(0, bill.subtotal - paise), true)}, then tax.` : "Off the dishes, before tax."}</p>
        </div>
        {ask && <div><h4 className="lab">A manager’s PIN</h4><PinPad onPin={(p) => void go(p)} busy={busy} error={bad} label="Manager’s PIN" /></div>}
      </div>
      {!ask && <>{bad && <p className="late" role="alert">{bad.text}</p>}<div className="acts"><button className="btn" aria-disabled={busy || paise === null} onClick={() => !busy && void go("")}>{busy ? "Saving" : paise === 0 ? "Take the discount away" : paise ? `Take ${inr(paise, true)} off` : "Pick how much"}</button><button className="btn lt" onClick={onClose}>Cancel</button></div></>}
    </Pop>
  );
}
