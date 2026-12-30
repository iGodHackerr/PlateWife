/** Ordering, asking for a person, and paying: used by several screens. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { api } from "../lib/api";
import { inr } from "../lib/money";
import type { GuestState, Payment, ServiceRequest } from "../lib/types";
import { cx, Icon, Plate } from "../ui/parts";
import { Sheet, themed, tick, useGuest, useNow } from "./lib";
import { useQueryClient } from "@tanstack/react-query";

const KEY = "ros.guest.key", HOLD = 120;
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** What this phone had last time, kept on this phone only. */
export interface Usual { item: number; variant: number | null; options: number[] }
export const usualKey = (slug: string) => `ros.usual.${slug}`;

/** Place order. The one-time key stays the same until the server has answered, so a second tap or a lost answer never cooks twice. */
export function usePlace() {
  const { s, act } = useGuest();
  const [busy, setBusy] = useState(false);
  const place = async (): Promise<GuestState | null> => {
    if (busy) return null;
    setBusy(true);
    const key = sessionStorage.getItem(KEY) ?? newKey();
    sessionStorage.setItem(KEY, key);
    const first = s.cart.find((l) => l.added_by === s.me.id && l.half == null);
    const next = await act("POST", "/g/orders", { key });
    setBusy(false);
    if (next) {
      sessionStorage.removeItem(KEY);
      if (first) localStorage.setItem(usualKey(s.restaurant.slug), JSON.stringify({ item: first.item, variant: first.variant, options: first.options } satisfies Usual));
      tick([10, 50, 16]);
    }
    return next;
  };
  return { place, busy };
}

const SAID: Partial<Record<ServiceRequest["kind"], string>> = { person: "We've called someone over.", water: "Water is on its way.", cutlery: "Cutlery is on its way.", wipe: "Someone will wipe the table.", cash: "Someone is coming to take cash." };
export function useAsk() {
  const { s, act, tell } = useGuest();
  const open = (kind: ServiceRequest["kind"]) => s.requests.find((r) => r.kind === kind && !r.done);
  const ask = async (kind: ServiceRequest["kind"], note = "", quiet = false) => {
    tick();
    const r = open(kind);
    if (r) return tell(r.taken_by ? `${r.taken_by} is coming to your table` : "They know. Someone is on the way.");
    const guess = (n: GuestState) => { n.requests.push({ id: -1, kind, note, table: n.table.number, created_at: new Date().toISOString(), taken_by: "", done: false }); };
    if (await act("POST", "/g/requests", { kind, note }, guess)) tell(SAID[kind] ?? "They know.", { quiet });
  };
  return { ask, open };
}
/** Always there, on every screen where someone might want a human. */
export function PersonButton({ className = "dbtn", s = 24 }: { className?: string; s?: number }) {
  const { ask, open } = useAsk();
  const r = open("person");
  return <button className={cx(className, r && "asked")} onClick={() => void ask("person")}><Icon n="bell" s={s} />{r ? (r.taken_by ? "Coming" : "Called") : "Person"}</button>;
}

/** Counter places: one tap orders, opens the bill and the payment. If a step fails, the next tap carries on where it stopped. */
export function useCheckout() {
  const { s, act } = useGuest();
  const { place } = usePlace();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);
  const start = async (before?: () => Promise<GuestState | null>) => {
    if (busy) return;
    setBusy(true);
    try {
      let now: GuestState | null = before ? await before() : s;
      if (now?.cart.length) now = await place();
      if (now && (!now.bill || now.bill.status === "paid")) now = await act("POST", "/g/bill", {});
      if (now) setPayment(await pay(act, "upi", { covers: now.guests.map((g) => g.id) }));
    } finally {
      setBusy(false);
    }
  };
  return { start, busy, payment, close: () => setPayment(null) };
}

type Act = ReturnType<typeof useGuest>["act"];
export async function pay(act: Act, method: "upi" | "card", body: { covers?: number[]; amount?: number }): Promise<Payment | null> {
  const next = await act("POST", "/g/pay", { method, ...body });
  // The newest open payment of this phone is the one we just asked for.
  const mine = next?.bill?.payments.filter((p) => p.status === "pending" && p.method === method) ?? [];
  return mine.reduce<Payment | null>((a, p) => (!a || p.id > a.id ? p : a), null);
}

/** Kia's "Finish in your UPI app". On top of it lies a stand-in for that app, clearly marked. It never tells our screens "paid":
 *  it makes the payment company's signed message arrive at the server, and this phone waits for the server like every other phone. */
export function PaySheet({ payment, label, onClose, onPaid }: { payment: Payment; label?: string; onClose: () => void; onPaid: () => void }) {
  const { s } = useGuest();
  const client = useQueryClient();
  const now = useNow(1000);
  const [step, setStep] = useState<"ask" | "sent" | "failed">("ask");
  const [why, setWhy] = useState("");
  const [since, setSince] = useState(0);
  const live = s.bill?.payments.find((p) => p.ref === payment.ref);
  const done = live?.status === "confirmed" || s.bill?.status === "paid";
  const told = useRef(false);
  const again = () => void client.invalidateQueries({ queryKey: ["session"] });

  useEffect(() => {
    if (done && !told.current) {
      told.current = true;
      tick([12, 60, 24]);
      onPaid();
    }
  }, [done, onPaid]);
  useEffect(() => { if (live?.status === "failed") { setStep("failed"); setWhy("The bank said no."); } }, [live?.status]);
  useEffect(() => {
    if (step !== "sent") return;
    // Normally the live link brings the news. If it's down, ask.
    const t = setInterval(() => void client.invalidateQueries({ queryKey: ["session"] }), 2500);
    return () => clearInterval(t);
  }, [step, client]);

  const send = async (result: "success" | "fail") => {
    setSince(Date.now());
    setStep("sent");
    try { await api("none", "POST", `/sandbox/pay/${encodeURIComponent(payment.ref)}`, { result }); }
    catch (e) { setStep("failed"); setWhy((e as Error).message); }
  };
  // The server keeps this part free for this phone for two minutes. After that anyone may pay it.
  const left = since ? Math.max(0, HOLD - Math.floor((now - since) / 1000)) : HOLD, late = step === "sent" && left === 0;
  const sec = left;
  const card = payment.method === "card";
  const t = themed(s.restaurant);
  return (
    <div className={cx("scr g over", t.className)} style={t.style}>
      <div style={{ padding: "10px 22px 0", flex: "none" }}>
        <h1 className="disp" style={{ fontSize: 33, marginBottom: 9 }} tabIndex={-1}>{step === "failed" ? "That didn't go through" : card ? <>Finish with<br />your card</> : <>Finish in your<br />UPI app</>}</h1>
        <p className="lead">{step === "failed" ? "Nothing was taken from your account." : "This page changes by itself when the money arrives."}</p>
      </div>
      <div className="fill">
        <span className={cx("payplate", step)} style={{ "--p": (left / HOLD) * 100 } as CSSProperties}><Plate size={232} /><i /><span><b className="num">{inr(payment.amount, true)}</b>{label && <small>{label}</small>}</span></span>
      </div>
      <div className="panel">
        {step === "failed" ? (
          <><p className="payline" role="alert"><i className="dotq bad" /><b>{why}</b></p><button className="cta ink" style={{ marginTop: 14 }} onClick={() => setStep("ask")}>Try again</button></>
        ) : (
          <><p className="payline" role="status"><i className="dotq" /><b>{late ? "No money arrived yet" : "Waiting for your bank"}</b><span className="num">{since && !late ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} left` : ""}</span></p>
            <p className="paynote"><b>Already paid? Don't pay again.</b> Some banks take a minute. If the money left your account, it will reach this bill or come back to you.</p>
            <button className="cta ink" onClick={again}>Check again now</button></>
        )}
        <button className="cta bare" onClick={onClose}>Pay another way</button>
      </div>
      {step === "ask" && (
        <Sheet label="Test payment" onClose={onClose} className="upi">
          <p className="upi-mark">Test payment. No real money moves.</p>
          <p className="upi-to"><span>To <b>{s.restaurant.name}</b><small>{card ? "Card" : "UPI"}, ref {payment.ref}</small></span></p>
          <b className="upi-sum num">{inr(payment.amount, true)}</b>
          <button className="cta ink" onClick={() => void send("success")}>Pay {inr(payment.amount, true)}</button>
          <button className="cta alt thin" onClick={() => void send("fail")}>Let the bank say no</button>
        </Sheet>
      )}
    </div>
  );
}
