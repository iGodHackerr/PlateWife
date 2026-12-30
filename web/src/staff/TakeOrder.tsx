/** An order for guests without a phone: tap a seat, then the dish. W.take from Kia's screens.js. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError } from "../lib/api";
import { useLive, queryClient } from "../lib/live";
import { inr } from "../lib/money";
import type { Floor, FloorTable, Menu, MenuItem, StaffMe } from "../lib/types";
import { At, cx, Icon, Plate, seatSpots, Tabletop, VegMark } from "../ui/parts";
import { Pop, useNarrow } from "./bits";
import { call, newKey, useFloor, useMenu, words } from "./data";
import { say } from "./toast";

interface Line { uid: number; item: number; half: number | null; variant: number | null; options: number[]; qty: number; seat: number; note: string }
interface Draft { key: string; lines: Line[]; allergy: string }
const store = (table: string) => `ros.staff.draft.${table}`;
const load = (table: string): Draft => {
  try { const d = JSON.parse(sessionStorage.getItem(store(table)) ?? "") as Draft; if (Array.isArray(d.lines)) return d; } catch { /* first time */ }
  return { key: newKey(), lines: [], allergy: "" };
};

const variantOf = (m: MenuItem, id: number | null) => m.variants.find((v) => v.id === id);
const firstVariant = (m: MenuItem) => (m.variants.find((v) => v.default && v.available) ?? m.variants.find((v) => v.available))?.id ?? null;
const optionsOf = (m: MenuItem, ids: number[]) => m.option_groups.flatMap((g) => g.options).filter((o) => ids.includes(o.id));
type Dishes = Map<number, MenuItem>;
/** Only to show: the server prices the order again. Half and half costs the dearer half in the same size. */
function unit(m: MenuItem, l: Line, all: Dishes): number {
  const v = variantOf(m, l.variant), h = l.half ? all.get(l.half) : undefined;
  const base = Math.max(v?.price ?? m.price, h ? (h.variants.find((x) => x.label === v?.label)?.price ?? h.price) : 0);
  return base + optionsOf(m, l.options).reduce((a, o) => a + o.price, 0);
}
const nameIt = (m: MenuItem, l: Line, all: Dishes) => (l.half ? `Half ${m.name}, half ${all.get(l.half)?.name ?? ""}` : m.name);
const detail = (m: MenuItem, l: Line) => [m.variants.length > 1 ? variantOf(m, l.variant)?.label : "", ...optionsOf(m, l.options).map((o) => o.name)].filter(Boolean).join(", ");
const missing = (m: MenuItem, ids: number[]) => m.option_groups.find((g) => g.options.filter((o) => ids.includes(o.id)).length < g.min);

export default function TakeOrder({ me }: { me: StaffMe }) {
  const r = me.restaurant, counter = r.service_flow === "counter"; // no table there: the order gets its token when it is placed
  useLive("staff");
  const number = useParams().table!;
  const nav = useNavigate();
  const narrow = useNarrow();
  const { data: f } = useFloor();
  const { data: menu, error, refetch } = useMenu();
  const t = f?.tables.find((x) => x.number === Number(number));
  const [d, setD] = useState(() => load(number));
  const [seat, setSeat] = useState(0);
  const [cat, setCat] = useState(0);
  const [edit, setEdit] = useState<{ line: Line; fresh: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hot, setHot] = useState(0);
  const [askAllergy, setAskAllergy] = useState(false);
  const [open, setOpen] = useState(false);
  const uid = useRef(Date.now());
  useEffect(() => { sessionStorage.setItem(store(number), JSON.stringify(d)); }, [d, number]);

  const byId = useMemo(() => new Map(menu?.items.map((i) => [i.id, i]) ?? []), [menu]);
  const items = menu?.items.filter((i) => !cat || i.category === cat) ?? [];
  const lines = d.lines.filter((l) => byId.has(l.item));
  const total = lines.reduce((a, l) => a + unit(byId.get(l.item)!, l, byId) * l.qty, 0);
  const pieces = lines.reduce((a, l) => a + l.qty, 0);
  const gone = lines.filter((l) => byId.get(l.item)!.availability.state === "out");
  const seats = t?.seats ?? [1, 1, 1, 1];
  const n = seats.reduce((a, b) => a + b, 0);
  const nameOf = (s: number) => t?.guests.find((g) => g.seat === s)?.name || `Seat ${s + 1}`;

  const setLines = (fn: (l: Line[]) => Line[]) => setD((x) => ({ ...x, lines: fn(x.lines) }));
  function put(line: Line) {
    setHot(line.uid);
    setLines((l) => {
      const same = l.find((x) => x.uid !== line.uid && x.item === line.item && x.half === line.half && x.variant === line.variant && x.seat === line.seat && x.note === line.note && x.options.join() === line.options.join());
      if (same) { setHot(same.uid); return l.filter((x) => x.uid !== line.uid).map((x) => (x === same ? { ...x, qty: x.qty + line.qty } : x)); }
      return l.some((x) => x.uid === line.uid) ? l.map((x) => (x.uid === line.uid ? line : x)) : [...l, line];
    });
  }
  function tap(m: MenuItem) {
    if (m.availability.state === "out") { say(`${m.name} is sold out right now.`); return; }
    const line: Line = { uid: ++uid.current, item: m.id, half: null, variant: firstVariant(m), options: [], qty: 1, seat, note: "" };
    if (missing(m, [])) setEdit({ line, fresh: true });
    else put(line);
  }
  async function send() {
    if (!t || busy || !lines.length || gone.length) return;
    setBusy(true);
    try {
      const next = await call<Floor>("POST", `/floor/tables/${t.id}/order`, {
        key: d.key, allergy: d.allergy,
        lines: lines.map((l) => ({ item: l.item, half: l.half, variant: l.variant, options: l.options, qty: l.qty, seat: l.seat, note: l.note })),
      });
      queryClient.setQueryData(["floor"], next);
      sessionStorage.removeItem(store(number));
      if (counter && r.payment_timing === "before") {
        say(`${r.words.order} ${next.tables.find((x) => x.id === t.id)?.token ?? ""}. Take the money, then it goes to the kitchen.`, { tone: "good" });
        return void nav(`/staff/bill/${number}`, { replace: true });
      }
      say(next.kitchen_online ? `Table ${number}’s order is in the kitchen.` : `Table ${number}’s order is kept. The kitchen screen is offline, tell them.`, { tone: next.kitchen_online ? "good" : "bad" });
      nav("/staff/floor");
    } catch (e) {
      say(words(e), { tone: "bad" });
      if (e instanceof ApiError && e.code === "sold_out") void refetch();
      setBusy(false);
    }
  }

  const seatBtns = (chips: boolean) => {
    const spots = seatSpots(seats, 6), wide = !!t && t.w > t.h * 1.3;
    return Array.from({ length: n }, (_, i) => {
      const on = seat === i, g = t?.guests.find((x) => x.seat === i);
      const count = lines.filter((l) => l.seat === i).reduce((a, l) => a + l.qty, 0);
      const s = n > 6 || wide ? (on ? 54 : 46) : on ? 68 : 54;
      return (
        <button key={i} className={cx("seat", on && "hi")} aria-pressed={on} aria-label={`${g?.name ? `${g.name}, seat` : "Seat"} ${i + 1}${count ? `, ${count} dishes` : ""}`} onClick={() => setSeat(i)}
          style={{ "--ss": chips ? "46px" : `${s}px`, ...(chips ? {} : { left: `${spots[i]!.x}%`, top: `${spots[i]!.y}%` }), background: on ? "var(--ink)" : "#5D7A86" } as object}>{i + 1}</button>
      );
    });
  };

  if (f && !t) return <Lost text={counter ? "That order is gone." : `There is no Table ${number} here.`} onBack={() => nav("/staff/floor")} />;
  const review = !narrow || open;
  return (
    <div className="scr st sf-o">
      <div className="dishes">
        <div className="hdr"><button className="btn lt sf-ib" onClick={() => nav("/staff/floor")} aria-label="Back to the room"><Icon n="back" /></button><h1>{counter ? "New order" : narrow ? `Table ${number}` : "Tap a seat, then the dish"}</h1></div>
        {narrow && n > 1 && <div className="chipseats scroll" role="group" aria-label="Seat">{seatBtns(true)}</div>}
        <div className="cats" role="group" aria-label="Part of the menu">
          {[{ id: 0, name: "All" }, ...(menu?.categories ?? [])].map((c) => <button key={c.id} className={cat === c.id ? "on" : ""} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>)}
        </div>
        <div className="grid scroll">
          {!menu && !error && Array.from({ length: 6 }, (_, i) => <span key={i} className="dish sf-sk" />)}
          {!menu && error && <div className="empty"><b>The menu can’t be loaded.</b><button className="btn" onClick={() => void refetch()}>Try again</button></div>}
          {items.map((m) => {
            const a = m.availability, out = a.state === "out";
            return (
              <button key={m.id} className={cx("dish", out && "out")} aria-disabled={out} onClick={() => tap(m)}>
                <Plate img={m.img} size={narrow ? 72 : 112} c={out ? "off" : ""} />
                <span><b>{m.name}</b><span className="p"><VegMark diet={m.diet} /><span className="num">{inr(variantOf(m, firstVariant(m))?.price ?? m.price)}</span></span>{out ? <small>Sold out</small> : a.state === "low" && a.left !== null ? <small className="low">{a.left} left</small> : null}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className={cx("mytable", review && "open")}>
        {review && <div className="tl"><b>{counter ? "This order" : `Table ${number}`}</b>{narrow ? <button className="btn lt sf-ib" onClick={() => setOpen(false)} aria-label="Back to the dishes"><Icon n="x" /></button> : <button className={cx("chip", d.allergy && "alg")} onClick={() => setAskAllergy(true)}>{d.allergy ? `Allergy: ${d.allergy}` : "Any allergy?"}</button>}</div>}
        {!narrow && t && <div className="top3"><Top t={t} lines={lines} byId={byId} hot={hot}>{seatBtns(false)}</Top></div>}
        {review && (
          <div className="rows scroll">
            {!lines.length && <p className="none">{counter ? "Tap a dish and it lands here." : `${nameOf(seat)} is first. Tap a dish and it lands on the table.`}</p>}
            {[...lines].reverse().map((l) => {
              const m = byId.get(l.item)!, bad = m.availability.state === "out", dt = [detail(m, l), l.note].filter(Boolean).join(", ");
              return (
                <button key={l.uid} className={cx("row", bad && "bad")} onClick={() => setEdit({ line: l, fresh: false })} aria-label={`Change ${m.name}`}>
                  {l.qty > 1 && <span className="q num">{l.qty}</span>}
                  <span className="m"><b>{nameIt(m, l, byId)}</b>{bad ? <small className="late">Just sold out. Tap to take it off</small> : dt && <small>{dt}</small>}</span>
                  <span className="who1">{nameOf(l.seat)}</span><b className="num">{inr(unit(m, l, byId) * l.qty)}</b>
                </button>
              );
            })}
          </div>
        )}
        {narrow && review && <button className={cx("chip", d.allergy && "alg")} onClick={() => setAskAllergy(true)}>{d.allergy ? `Allergy: ${d.allergy}` : "Any allergy?"}</button>}
        <div className="sendbar">
          {narrow && !open && <button className="btn lt" onClick={() => setOpen(true)} disabled={!pieces}>{pieces ? `${pieces} ${pieces === 1 ? "dish" : "dishes"}` : "No dishes yet"}</button>}
          <button className="btn send" aria-disabled={!lines.length || busy || gone.length > 0} onClick={() => (gone.length ? say(`${byId.get(gone[0]!.item)!.name} just sold out. Take it off first.`, { tone: "bad" }) : void send())}>
            {busy ? "Sending" : "Send to kitchen"}<b className="num">{inr(total)}</b>
          </button>
        </div>
      </div>
      {edit && byId.has(edit.line.item) && <Edit all={byId} m={byId.get(edit.line.item)!} start={edit.line} fresh={edit.fresh} seats={n} nameOf={nameOf} onClose={() => setEdit(null)} onSave={(l) => { put(l); setEdit(null); }} onDrop={() => { setLines((x) => x.filter((y) => y.uid !== edit.line.uid)); setEdit(null); }} />}
      {askAllergy && <Allergy value={d.allergy} onClose={() => setAskAllergy(false)} onSave={(allergy) => { setD((x) => ({ ...x, allergy })); setAskAllergy(false); }} />}
    </div>
  );
}

/** Plates in front of the seat that ordered them. */
function Top({ t, lines, byId, hot, children }: { t: FloorTable; lines: Line[]; byId: Map<number, MenuItem>; hot: number; children: React.ReactNode }) {
  const r = t.w / t.h, w = r > 1.3 ? 330 : 264, h = Math.max(150, Math.min(264, w / r));
  const spots = seatSpots(t.seats, 6);
  return (
    <Tabletop w={w} h={h}>
      {spots.flatMap((s, i) => {
        const mine = lines.filter((l) => l.seat === i), side = s.y < 0 || s.y > 100; // plates spread along the edge the seat is on
        const room = side ? (w / ((s.y < 0 ? t.seats[0] : t.seats[2]) || 1)) * 0.92 : (h / ((s.x > 100 ? t.seats[1] : t.seats[3]) || 1)) * 0.92;
        const size = Math.min(70, room / Math.max(1, mine.length * 0.72 + 0.28), (side ? h : w) * 0.4);
        const inx = side ? s.x : s.x < 0 ? (size * 0.5 + 34) / w * 100 : 100 - (size * 0.5 + 34) / w * 100;
        const iny = side ? (s.y < 0 ? (size * 0.5 + 32) / h * 100 : 100 - (size * 0.5 + 32) / h * 100) : s.y;
        return mine.map((l, j) => {
          const o = (j - (mine.length - 1) / 2) * size * 0.72;
          return <At key={l.uid} x={inx + (side ? (o / w) * 100 : 0)} y={iny + (side ? 0 : (o / h) * 100)}><Plate img={byId.get(l.item)!.img} half={l.half ? byId.get(l.half)?.img : null} size={size} c={l.uid === hot ? "land" : ""} /></At>;
        });
      })}
      {children}
    </Tabletop>
  );
}

function Edit({ all, m, start, fresh, seats, nameOf, onSave, onDrop, onClose }: { all: Dishes; m: MenuItem; start: Line; fresh: boolean; seats: number; nameOf: (s: number) => string; onSave: (l: Line) => void; onDrop: () => void; onClose: () => void }) {
  const [l, setL] = useState(start);
  const need = missing(m, l.options);
  const halves = m.halfable ? [...all.values()].filter((x) => x.halfable && x.id !== m.id) : [];
  const flip = (g: Menu["items"][number]["option_groups"][number], id: number) => setL((x) => {
    const inGroup = g.options.map((o) => o.id), on = x.options.includes(id);
    if (on) return { ...x, options: x.options.filter((o) => o !== id) };
    const rest = g.max === 1 ? x.options.filter((o) => !inGroup.includes(o)) : x.options;
    return rest.filter((o) => inGroup.includes(o)).length >= g.max ? x : { ...x, options: [...rest, id] };
  });
  return (
    <Pop title={m.name} onClose={onClose} className="sf-edit">
      {m.variants.length > 1 && <div className="seg" role="group" aria-label="Size">{m.variants.map((v) => <button key={v.id} className={l.variant === v.id ? "on" : ""} disabled={!v.available} aria-pressed={l.variant === v.id} onClick={() => setL({ ...l, variant: v.id })}>{v.label}<small className="num">{v.available ? inr(v.price) : "Sold out"}</small></button>)}</div>}
      {halves.length > 0 && <div className="og"><h4 className="lab">Half and half with</h4><div className="chips">{halves.map((h) => { const on = l.half === h.id, out = h.availability.state === "out"; return <button key={h.id} className={cx("chip", on && "on", out && "dead")} disabled={out} aria-pressed={on} onClick={() => setL({ ...l, half: on ? null : h.id })}><Plate img={h.img} size={26} />{h.name}</button>; })}</div></div>}
      {m.option_groups.map((g) => (
        <div key={g.id} className="og"><h4 className="lab">{g.name}{g.min > 0 ? ", pick one" : ""}</h4>
          <div className="chips">{g.options.map((o) => { const on = l.options.includes(o.id); return <button key={o.id} className={cx("chip", on && "on", !o.available && "dead")} disabled={!o.available} aria-pressed={on} onClick={() => flip(g, o.id)}>{o.name}{o.price > 0 && <span className="num">+{inr(o.price)}</span>}</button>; })}</div></div>
      ))}
      <label className="nt"><span className="lab">Note for the kitchen</span><input value={l.note} maxLength={60} onChange={(e) => setL({ ...l, note: e.target.value })} placeholder="Less spicy, no onion" /></label>
      {seats > 1 && <div className="og"><h4 className="lab">For</h4><div className="chips">{Array.from({ length: seats }, (_, i) => <button key={i} className={cx("chip", l.seat === i && "on")} aria-pressed={l.seat === i} onClick={() => setL({ ...l, seat: i })}>{nameOf(i)}</button>)}</div></div>}
      <div className="acts">
        <span className="qty"><button onClick={() => (l.qty > 1 ? setL({ ...l, qty: l.qty - 1 }) : fresh ? onClose() : onDrop())} aria-label={l.qty > 1 ? "One less" : "Take it off"}><Icon n={l.qty > 1 ? "minus" : "x"} /></button><b className="num">{l.qty}</b><button onClick={() => setL({ ...l, qty: Math.min(20, l.qty + 1) })} aria-label="One more"><Icon n="plus" /></button></span>
        <button className="btn" aria-disabled={!!need} onClick={() => !need && onSave(l)}>{need ? `Pick ${need.name.toLowerCase()}` : fresh ? "Add" : "Save"}<b className="num">{inr(unit(m, l, all) * l.qty)}</b></button>
      </div>
      {!fresh && <button className="btn lt keep" onClick={onDrop}>Take it off</button>}
    </Pop>
  );
}

const COMMON = ["Nuts", "Milk", "Gluten", "Egg", "Soy", "Sesame"];
function Allergy({ value, onSave, onClose }: { value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(value);
  const has = (w: string) => v.toLowerCase().split(/,\s*/).includes(w.toLowerCase());
  const flip = (w: string) => setV(has(w) ? v.split(/,\s*/).filter((x) => x.toLowerCase() !== w.toLowerCase()).join(", ") : [v, w.toLowerCase()].filter(Boolean).join(", "));
  return (
    <Pop title="Any allergies?" onClose={onClose} className="sf-edit">
      <p className="sub">The kitchen can’t start before someone there has read it.</p>
      <div className="chips">{COMMON.map((w) => <button key={w} className={cx("chip", has(w) && "on")} aria-pressed={has(w)} onClick={() => flip(w)}>{w}</button>)}</div>
      <label className="nt"><span className="lab">Or in words</span><input value={v} maxLength={50} onChange={(e) => setV(e.target.value)} placeholder="peanuts, seat 2" /></label>
      <div className="acts"><button className="btn" onClick={() => onSave(v.trim())}>Save</button><button className="btn lt" onClick={() => onSave("")}>No allergy</button></div>
    </Pop>
  );
}
export function Lost({ text, onBack }: { text: string; onBack: () => void }) {
  return <main className="scr st sf-login"><div className="mid"><h1>{text}</h1><button className="btn" onClick={onBack}>Back to the room</button></div></main>;
}
