import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { api, ApiError, setToken } from "../lib/api";
import type { Guest as Person, GuestState, Restaurant, TableInfo } from "../lib/types";
import { At, Icon, personColor, Plate, seatSpots, Tabletop } from "../ui/parts";
import { letterOf, nameOf, names, tick, useFit } from "./lib";

export interface Place { restaurant: Restaurant; table: TableInfo; guests: Person[] }

const NAME = "ros.guest.name"; // typed once, kept on this phone
const SAT = "ros.guest.qr"; // where this phone sits, for the second scan that opens another table

/** The code this phone sat down through last. */
export const satAt = () => { try { return localStorage.getItem(SAT); } catch { return null; } };
/** Did this phone sit down through this code? Then it stays in, even when a waiter has moved the party to another table. */
export const satHere = (qr: string) => { try { return localStorage.getItem(SAT) === qr; } catch { return false; } };

const TABLE: CSSProperties = { viewTransitionName: "ap-table" }; // the scanner's frame has become this table

/** 1. Sit down. */
export function Join({ place, qr, mine: elsewhere, again, onIn, refresh }: { place: Place; qr: string; mine: Pick<GuestState, "restaurant" | "table"> | null; again: boolean; onIn: (t: string) => void; refresh: () => void }) {
  const { restaurant: r, table, guests } = place;
  const client = useQueryClient();
  const counter = r.service_flow === "counter";
  const spots = useMemo(() => seatSpots(table.seats), [table.seats]);
  const inner = useMemo(() => seatSpots(table.seats, -19), [table.seats]);
  const taken = new Map(guests.map((g) => [g.seat, g]));
  const free = spots.map((_, i) => i).filter((i) => !taken.has(i));
  const [seat, setSeat] = useState<number | null>(null);
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME) ?? ""; } catch { return ""; } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [box, w] = useFit(236, 124, 100);
  const mine = seat != null && !taken.has(seat) ? seat : null;
  const full = !free.length;
  const sat = elsewhere ? satAt() : null;

  const enter = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // No seat tapped: take the next free one.
    const at = mine ?? free[0];
    if (at == null) return refresh();
    setBusy(true);
    setError("");
    try {
      const got = await api<{ token: string; state: GuestState }>("none", "POST", `/t/${encodeURIComponent(qr)}/join`, { name: name.trim(), seat: at });
      tick([8, 40, 8]);
      client.setQueryData(["session"], got.state);
      setToken("guest", got.token);
      try { localStorage.setItem(SAT, qr); localStorage.setItem(NAME, name.trim()); } catch { /* private window */ }
      onIn(got.token);
    } catch (x) {
      setBusy(false);
      if (x instanceof ApiError && x.code === "seat_taken") setSeat(null);
      setError((x as Error).message);
      refresh();
    }
  };
  const here = names(guests.map((g) => nameOf(g)));
  const where = `${r.words.place} ${table.number}`;
  return (
    <form className="scr" onSubmit={enter}>
      <div style={{ padding: "16px 24px 0", flex: "none" }}>
        <span className="disp" style={{ fontSize: 21, color: "var(--ac)" }}>{r.name}</span>
        <h1 className="disp h-xl">{counter ? "What are you having?" : mine != null ? "You're in." : full ? "This table just filled up" : "Tap your seat"}</h1>
        <p className="lead">
          {counter ? r.tagline || "Order here, pay here, pick it up at the counter."
            : mine != null ? "Dishes you add will carry your seat, so splitting the bill later takes one tap."
            : again ? "The evening was started again. Pick a seat to join back in."
            : full ? "Scan the code again, or let us find you the next free table."
            : guests.length ? `${here} ${guests.length === 1 ? "is" : "are"} already at ${where}. Everyone here shares one order.`
            : `You're the first at ${where}. Everyone who scans this code shares one order.`}
        </p>
      </div>
      <div className="fill" ref={box}>
        {counter ? <span style={TABLE}><Plate size={Math.min(w, 220)} /></span> : (
          <div style={TABLE}><Tabletop w={w}>
            <span className="on disp" style={{ left: "50%", top: "52%", fontSize: w * (String(table.number).length > 1 ? 0.27 : 0.39), color: "var(--ac)" }} aria-hidden="true">{table.number}</span>
            {inner.map((p, i) => <At key={`p${i}`} x={p.x} y={p.y}><Plate size={w * 0.18} /></At>)}
            {spots.map((p, i) => {
              const g = taken.get(i), pos = { "--ss": `${Math.min(62, w * 0.27)}px`, left: `${p.x}%`, top: `${p.y}%` } as CSSProperties;
              if (g) return <span key={i} className="seat hi pop-in" style={{ ...pos, background: personColor(g.color) }} title={nameOf(g)}><span aria-hidden="true">{letterOf(g)}</span><span className="sr">{nameOf(g)} sits here</span></span>;
              if (mine === i) return <button key={i} type="button" className="seat hi" aria-pressed="true" style={{ ...pos, background: "var(--ac)", color: "var(--on)", fontSize: 18 }} onClick={() => setSeat(null)}>You</button>;
              return <button key={i} type="button" className="seat free" aria-label={`Free seat ${i + 1}`} aria-pressed="false" style={pos} onClick={() => { tick(); setSeat(i); setError(""); }}><Icon n="plus" s={26} /></button>;
            })}
          </Tabletop></div>
        )}
      </div>
      <div className="foot">
        {error && !full && <p className="err" role="alert">{error}</p>}
        {sat && sat !== qr && <a className="cta ink" style={{ marginBottom: 10 }} href={`/t/${encodeURIComponent(sat)}`}>{elsewhere!.restaurant.slug === r.slug ? `You sit at ${r.words.place} ${elsewhere!.table.number}. Go back there` : `Go back to ${elsewhere!.restaurant.name}`}</a>}
        {full ? <a className="cta" href={`/visit?place=${encodeURIComponent(r.slug)}`}>Find me a seat</a> : <><label className="field"><span>Name</span><input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Only if you want" autoComplete="given-name" enterKeyHint="go" aria-label="Your name, optional" /></label>
        <button className="cta" aria-disabled={busy}>{busy ? "One moment" : "See the menu"}</button>
        <p className="fine">No login, no phone number.</p></>}
      </div>
    </form>
  );
}
