/** The room from above and who needs someone: W.floor from Kia's screens.js, on real tables. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useLive } from "../lib/live";
import type { Floor as F, FloorTable, QueueItem, StaffMe, TableState, Unseen } from "../lib/types";
import { inr } from "../lib/money";
import { cx, Icon, Plate, Who } from "../ui/parts";
import { Clock, Ico, Pop, Since, useDown, useFlip, useNarrow } from "./bits";
import { Counter } from "./Counter";
import { act, useFloor } from "./data";
import { heat } from "./tickets";
import { Room } from "./Room";
import { ring, toggleSound, useSound } from "./sound";
import { ago, cap, mins, secs, useNow, wall } from "./time";
import { say } from "./toast";

const KEY = ["floor"] as const;
export const STATE: Record<TableState, string> = { free: "Free", check: "New, say hello", choosing: "Choosing", cooking: "Cooking", ready: "Food is ready", eating: "Eating", bill: "Wants the bill", cleaning: "Needs cleaning" };

/** A counter has no tables to look after: people wait for a token. */
const AT_COUNTER: Partial<Record<TableState, string>> = { check: "New, check the order", cooking: "Being made", ready: "Ready to hand over", eating: "Handed over", bill: "Not paid yet", choosing: "Still choosing" };

/** Hot food first, then upset guests, then whoever has waited longest. Minutes add up, so nobody is forgotten at the bottom. */
const WEIGHT: Record<string, number> = { food: 60, unhappy: 45, first_order: 14, person: 10, bill: 8, cash: 8, water: 6, cutlery: 6, wipe: 3, clean: -20 };
type Item = Omit<QueueItem, "kind"> & { kind: QueueItem["kind"] | "clean" };
function urgent(f: F, now: number): Item[] {
  const clean = f.tables.filter((t) => t.state === "cleaning").map<Item>((t) => ({ key: `clean-${t.id}`, kind: "clean", id: t.id, table: t.number, token: t.token, title: "Paid, needs cleaning", since: t.since ?? new Date(now).toISOString(), taken_by: "", action: "Clean" }));
  const w = (q: Item) => (WEIGHT[q.kind] ?? 5) + mins(q.since, now) * 1.5 - (q.taken_by ? 40 : 0);
  return [...f.queue, ...clean].sort((a, b) => w(b) - w(a) || a.since.localeCompare(b.since));
}

// what a tap changes on the picture before the server has answered
const take = (key: string, by: string) => (f: F): F => ({ ...f, queue: f.queue.map((q) => (q.key === key ? { ...q, taken_by: by } : q)) });
const done = (key: string) => (f: F): F => ({ ...f, queue: f.queue.filter((q) => q.key !== key) });
const fits = (from: FloorTable) => (t: FloorTable) => t.state === "free" && t.seats.reduce((a, b) => a + b, 0) >= from.guests.length;
const table = (id: number, p: Partial<FloorTable>) => (f: F): F => ({ ...f, tables: f.tables.map((t) => (t.id === id ? { ...t, ...p } : t)) });

export default function Floor({ me, onSwitch }: { me: StaffMe; onSwitch: () => void }) {
  const link = useLive("staff");
  const nav = useNavigate();
  const now = useNow();
  const sound = useSound();
  const narrow = useNarrow();
  const { data: f, error } = useFloor();
  const [area, setArea] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [pick, setPick] = useState<{ why: "order" } | { why: "move"; from: FloorTable } | null>(null);
  const counter = me.restaurant.service_flow === "counter";
  /** What everyone here says out loud: the table, or the token on the guest's phone. No token yet? Then their name. */
  const call = useCallback((x: { number: number; token: number | null }) => (!counter ? `Table ${x.number}` : x.token !== null ? `${me.restaurant.words.order} ${x.token}` : f?.tables.find((t) => t.number === x.number)?.guests[0]?.name || "The next guest"), [counter, me.restaurant.words.order, f]);
  const down = useDown(link === "offline" || (!!error && !!f));

  const here = f && (f.areas.includes(area) ? area : f.areas[0] ?? "");
  const tables = useMemo(() => f?.tables.filter((t) => t.area === here) ?? [], [f, here]);
  const queue = useMemo(() => (f ? urgent(f, now) : []), [f, now]);
  const sel = f?.tables.find((t) => t.id === open);
  const waiting = queue.filter((q) => !q.taken_by && q.kind !== "clean").length;

  // ── a bell when someone new needs someone, one ring however many came
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!f) return;
    const fresh = f.queue.filter((q) => known.current && !known.current.has(q.key));
    known.current ??= new Set();
    f.queue.forEach((q) => known.current!.add(q.key));
    if (fresh.length) { ring("ready"); navigator.vibrate?.(fresh.some((q) => q.kind === "food") ? [90, 60, 90] : 60); }
  }, [f]);

  // ── the kitchen screen went silent: the waiter becomes the wire until it's back
  const lost = !!f && !f.kitchen_online;
  const lostAt = useRef<number | null>(null), sawIt = useRef(false);
  if (f?.kitchen_online) { sawIt.current = true; lostAt.current = null; } else if (lost && sawIt.current) lostAt.current ??= Date.now(); // already off when we opened: no idea since when
  const unseen = lost ? f.unseen ?? [] : [];
  const tell = unseen.filter((u) => !u.told_by);
  const [toldAt, setToldAt] = useState<Record<number, number>>({});
  const told = (u: Unseen) => {
    setToldAt((x) => ({ ...x, [u.order]: Date.now() }));
    void act<F>(KEY, `/floor/orders/${u.order}/told`, {}, (d) => ({ ...d, unseen: d.unseen?.map((x) => (x.order === u.order ? { ...x, told_by: me.name } : x)) }));
  };
  const nag = tell.length > 0;
  useEffect(() => {
    if (!lost) return;
    const cry = () => { ring("alarm"); navigator.vibrate?.([200, 100, 200]); };
    if (nag || lostAt.current) cry();
    if (!nag) return;
    const t = setInterval(cry, 30_000);
    return () => clearInterval(t);
  }, [lost, nag]);
  const wasLost = useRef(false);
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (lost) { wasLost.current = true; setBack(false); return; }
    if (!wasLost.current) return;
    wasLost.current = false;
    setBack(true);
    const t = setTimeout(() => setBack(false), 4000);
    return () => clearTimeout(t);
  }, [lost]);

  // ── taps
  const hello = useCallback((t: FloorTable) => {
    if (t.session) void act<F>(KEY, `/floor/sessions/${t.session}/hello`, {}, (d) => table(t.id, { state: "cooking", since: new Date().toISOString() })({ ...d, queue: d.queue.filter((q) => !(q.kind === "first_order" && q.table === t.number)) }))
      .then((ok) => ok && say(`${call(t)}’s order is in the kitchen.`, { tone: "good" }));
  }, [call]);
  const clean = useCallback((t: FloorTable) => void act<F>(KEY, `/floor/tables/${t.id}/clean`, {}, table(t.id, { state: "free", plates: [], since: null })), []);
  const tap = useCallback((q: Item) => {
    const t = f?.tables.find((x) => x.number === q.table);
    if (q.kind === "clean") { if (t) clean(t); return; }
    if (q.kind === "first_order") { if (t) hello(t); return; }
    if (counter && q.kind === "food") {
      void act<F>(KEY, `/floor/food/${q.id}/serve`, {}, done(q.key)).then((ok) => ok && say(`${call({ number: q.table, token: q.token })} is handed over.`, { tone: "good" }));
      return;
    }
    const path = q.kind === "food" ? `/floor/food/${q.id}` : `/floor/requests/${q.id}`;
    if (!q.taken_by) {
      void act<F>(KEY, `${path}/take`, {}, take(q.key, me.name));
      if (q.kind === "bill" || q.kind === "cash") nav(`/staff/bill/${q.table}`);
    } else if (q.kind === "food") {
      void act<F>(KEY, `${path}/serve`, {}, (d) => {
        const x = done(q.key)(d);
        return { ...x, tables: x.tables.map((y) => (y.number === q.table ? { ...y, plates: y.plates.map((p) => (p.status === "ready" ? { ...p, status: "served" as const } : p)), state: y.state === "ready" ? "eating" : y.state } : y)) };
      });
    } else void act<F>(KEY, `${path}/done`, {}, done(q.key));
  }, [f, me.name, nav, hello, clean, counter, call]);

  async function moveTo(from: FloorTable, to: FloorTable) {
    setPick(null);
    setOpen(null);
    const swap = (d: F): F => ({
      ...d,
      tables: d.tables.map((t) => (t.id === to.id ? { ...t, state: from.state, since: from.since, session: from.session, guests: from.guests, plates: from.plates, call: from.call, total: from.total }
        : t.id === from.id ? { ...t, state: "cleaning", since: new Date().toISOString(), session: null, guests: [], plates: [], call: "", total: 0 } : t)),
      queue: d.queue.map((q) => (q.table === from.number ? { ...q, table: to.number } : q)),
    });
    if (await act<F>(KEY, `/floor/tables/${from.id}/move`, { to: to.id }, swap)) say(`Table ${from.number} now sits at Table ${to.number}. Their phones know.`, { tone: "good" });
  }

  function newOrder() {
    const t = f?.tables.find((x) => x.state === "free");
    if (t) nav(`/staff/order/${t.number}`);
    else if (f) say(`The queue is full. Hand over a ${me.restaurant.words.order.toLowerCase()} first.`);
  }

  const card = sel && <TableCard t={sel} called={counter ? call(sel) : undefined} now={now} queue={queue.filter((q) => q.table === sel.number && q.kind !== "clean")} onQueue={tap} onClose={() => setOpen(null)} onHello={() => hello(sel)} onClean={() => { clean(sel); setOpen(null); }}
    onOrder={() => nav(`/staff/order/${sel.number}`)} onBill={() => nav(`/staff/bill/${sel.number}`)} onMove={() => setPick({ why: "move", from: sel })} />;

  const tools = <>
    <button className={"btn lt sf-ib"} onClick={toggleSound} aria-label={sound === "on" ? "Sound is on. Mute" : "Turn the bell on"}><Ico n={sound === "on" ? "bellOn" : "bellOff"} /></button>
    <button className="me" onClick={onSwitch} aria-label={`${me.name}. Switch person`}>{me.name}</button>
    <Clock now={now} place={f?.now} />
  </>;
  const tells = unseen.length > 0 && <>
    <h3>Walk over and read these out</h3>
    <div className="sf-tells scroll">{[...tell, ...unseen.filter((u) => u.told_by)].map((u) => <Tell key={u.order} u={u} no={counter ? f?.tables.find((t) => t.number === u.table)?.token ?? null : u.table} word={counter ? me.restaurant.words.order : "Table"} at={toldAt[u.order]} me={me.name} onTold={() => told(u)} />)}</div>
  </>;

  return (
    <div className="scr st sf-f">
      {lost ? (
        <div className="sf-alert" role="alert">
          <Ico n="cut" s={34} />
          <span className="m"><b>The kitchen can’t see new orders</b><span>{lostAt.current ? <>Its screen lost the internet <Since at={lostAt.current} /> ago.</> : "No kitchen screen is connected."} Guests can still order.</span></span>
          <span className="n">{tell.length ? `${tell.length} to tell them` : unseen.length ? "All told" : "Nothing to tell yet"}</span>
        </div>
      ) : back ? (
        <div className="sf-alert good" role="status"><Icon n="check" s={34} /><span className="m"><b>The kitchen is back. It has everything.</b></span></div>
      ) : null}
      {down !== null && <div className="sf-strip bad" role="alert"><b>No connection for <Since at={down} /></b><span>You see {counter ? "the counter" : "the room"} as it was. It catches up by itself.</span></div>}
      {counter ? <Counter f={f} failed={!f && !!error} me={me} now={now} queue={queue as QueueItem[]} tools={tools} tells={tells} card={card && !narrow && card} onServe={tap} onOpen={(t) => setOpen(open === t.id ? null : t.id)} onOrder={newOrder}
        onAsk={(q, t) => (q && !q.taken_by ? tap(q) : nav(`/staff/bill/${t.number}`))}
        need={(q) => <Need key={q.key} q={q} called={call({ number: q.table, token: q.token })} no={q.token} me={me.name} now={now} onTap={() => tap(q)} onTable={() => setOpen(f?.tables.find((t) => t.number === q.table)?.id ?? null)} />} /> : <div className="two">
        <div className="left">
          <div className="hdr">
            {(f?.areas ?? ["Main room"]).map((a) => <button key={a} className={cx("area", a === here && "on")} aria-pressed={a === here} onClick={() => { setArea(a); setOpen(null); }}>{a}</button>)}
            <span className="sp" />
            {tools}
          </div>
          <Room tables={tables} now={now} selected={open} onTap={(t) => setOpen(open === t.id ? null : t.id)} loading={!f && !error} failed={!f && !!error} unseen={tell.map((u) => u.table)} />
        </div>
        <div className="side">
          {card && !narrow && card}
          {tells}
          <h3>Needs someone{waiting > 0 && <b className="num">{waiting}</b>}</h3>
          <Queue list={queue} me={me.name} now={now} onTap={tap} onTable={(n) => setOpen(f?.tables.find((t) => t.number === n)?.id ?? null)} ready={!!f} />
          <button className="btn main" onClick={() => (sel ? nav(`/staff/order/${sel.number}`) : setPick({ why: "order" }))}>{sel ? `Take Table ${sel.number}’s order` : "Take an order at the table"}</button>
        </div>
      </div>}
      {card && narrow && !pick && <Pop title={<span className="sr">{call(sel!)}</span>} onClose={() => setOpen(null)} className="sf-sheet">{card}</Pop>}
      {pick && f && (
        <Pop title={pick.why === "order" ? "Which table is ordering?" : `Where does Table ${pick.from.number} move to?`} onClose={() => setPick(null)} className="sf-pick">
          {f.areas.map((a) => {
            const l = f.tables.filter((t) => t.area === a && (pick.why === "order" ? t.state !== "cleaning" : fits(pick.from)(t)));
            return l.length > 0 && (
              <div key={a}>
                {f.areas.length > 1 && <h4 className="lab">{a}</h4>}
                <div className="nums">{l.map((t) => (
                  <button key={t.id} className={cx(t.state !== "free" && "busy")} onClick={() => (pick.why === "order" ? nav(`/staff/order/${t.number}`) : void moveTo(pick.from, t))}>
                    <b className="num">{t.number}</b><small>{pick.why === "order" ? STATE[t.state].split(",")[0] : `${t.seats.reduce((x, y) => x + y, 0)} seats`}</small>
                  </button>
                ))}</div>
              </div>
            );
          })}
          {pick.why === "move" && !f.tables.some(fits(pick.from)) && <p className="sub">{f.tables.some((t) => t.state === "free") ? `No free table has ${pick.from.guests.length} seats.` : "No table is free right now."}</p>}
          <button className="btn lt keep" onClick={() => setPick(null)}>Cancel</button>
        </Pop>
      )}
    </div>
  );
}

// ───────── What the kitchen can't see ─────────
function Tell({ u, no, word, at, me, onTold }: { u: Unseen; no: number | null; word: string; at?: number; me: string; onTold: () => void }) {
  if (u.told_by) return (
    <div className="sf-tell ok"><span className="no num">{no ?? "New"}</span><p>{at ? `Told at ${wall(at)}` : u.told_by === me ? "You told them" : `${u.told_by} told them`}<small>The screen will skip it when it’s back</small></p></div>
  );
  return (
    <div className="sf-tell">
      <span className="no num" aria-label={no === null ? "New" : `${word} ${no}`}>{no ?? "New"}</span>
      <div className="m">
        {u.allergy && <span className="al">{u.allergy}</span>}
        {u.lines.map((l, i) => <p key={i}>{l.qty} {l.name}{(l.detail || l.note) && <small>{[l.detail, l.note].filter(Boolean).join(", ")}</small>}</p>)}
        <button className="btn" onClick={onTold}><Icon n="check" />I told them</button>
      </div>
    </div>
  );
}

// ───────── Needs someone ─────────
const LOOK: Record<string, [string, string]> = { food: ["var(--leaf)", "#fff"], first_order: ["var(--ink)", "#fff"], unhappy: ["var(--hot)", "#fff"] };
function Queue({ list, me, now, onTap, onTable, ready }: { list: Item[]; me: string; now: number; onTap: (q: Item) => void; onTable: (n: number) => void; ready: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFlip(ref, list.map((q) => q.key).join());
  return (
    <div className="ques scroll" ref={ref} role="list">
      {!ready ? [0, 1, 2].map((i) => <div key={i} className="que sf-sk" />) : !list.length ? <div className="calm"><Plate size={92} /><b>Everyone’s looked after</b><span>Food and calls show up here by themselves.</span></div> : null}
      {list.map((q) => <Need key={q.key} q={q} me={me} now={now} onTap={() => onTap(q)} onTable={() => onTable(q.table)} />)}
    </div>
  );
}
function Need({ q, called, no, me, now, onTap, onTable }: { called?: string; no?: number | null; q: Item; me: string; now: number; onTap: () => void; onTable?: () => void }) {
  const look = LOOK[q.kind], s = secs(q.since, now);
  const wait = ago(q.since, now);
  const small = q.taken_by ? `${q.taken_by === me ? "You’re" : `${q.taken_by} is`} on it, ${wait}` : q.kind === "food" ? (s < 5 ? "Just now on the pass" : `On the pass for ${wait}`) : q.kind === "first_order" ? (called ? "Check it with them first" : "Check they’re at the table") : s < 20 ? "Just now" : `Waiting ${wait}`;
  const money = q.kind === "bill" || q.kind === "cash";
  const word = !q.taken_by ? q.action : q.kind === "food" ? "Served" : "Done";
  return (
    <div className={cx("que", q.taken_by && "taken")} role="listitem" data-flip={q.key} style={look && ({ "--qb": look[0], "--qc": look[1] } as object)}>
      <button className="no" onClick={onTable} disabled={!onTable} aria-label={called ?? `Table ${q.table}`}>{called ? no ?? called[0] : q.table}</button>
      <span className="m"><b>{cap(q.title)}</b><small className={cx("num", !q.taken_by && s >= 300 && q.kind !== "clean" && "late")}>{called && no === null ? `${called}, ${small[0]!.toLowerCase()}${small.slice(1)}` : small}</small></span>
      <button className={cx("btn", q.kind === "food" ? "gr" : "lt")} onClick={onTap}>{money && q.taken_by ? "Done" : word}</button>
    </div>
  );
}

// ───────── One table ─────────
function TableCard({ t, called, now, queue, onQueue, onClose, onHello, onClean, onOrder, onBill, onMove }: { t: FloorTable; called?: string; now: number; queue: Item[]; onQueue: (q: Item) => void; onClose: () => void; onHello: () => void; onClean: () => void; onOrder: () => void; onBill: () => void; onMove: () => void }) {
  const seats = t.seats.reduce((a, b) => a + b, 0), m = mins(t.since, now), busy = t.session !== null;
  const h = t.state === "cooking" ? heat(m) : "";
  return (
    <section className="sf-card" aria-label={called ?? `Table ${t.number}`}>
      <div className="hd">
        <span className={cx("no", h)}>{called ? t.token ?? called[0] : t.number}</span>
        <span className="m"><b>{(called && AT_COUNTER[t.state]) || STATE[t.state]}{t.since && t.state !== "free" ? <span className="num">{called && ","} {m < 1 ? "just now" : `${m} min`}</span> : null}</b><small>{called ? [t.guests[0]?.name, t.total > 0 && inr(t.total)].filter(Boolean).join(", ") : <>{busy && t.guests.length ? `${t.guests.length} of ${seats} seats` : `${seats} seats`}{t.total > 0 && `, ${inr(t.total)} so far`}</>}</small></span>
        <button className="btn lt sf-ib" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
      </div>
      {t.guests.some((g) => !called || g.allergy) && <p className="gs">{t.guests.map((g) => <span key={g.id}><Who name={g.name} color={g.color} s={26} />{g.name || `Seat ${g.seat + 1}`}{g.allergy && <i>{g.allergy}</i>}</span>)}</p>}
      {queue.length > 0 && <div className="qs">{queue.map((q) => <div key={q.key}><b>{cap(q.title)}</b><button className={cx("btn", q.kind === "food" ? "gr" : "lt")} onClick={() => onQueue(q)}>{called && q.kind === "food" ? "Handed over" : !q.taken_by ? q.action : q.kind === "food" ? "Served" : "Done"}</button></div>)}</div>}
      <div className="acts">
        {t.state === "check" && !queue.some((q) => q.kind === "first_order") && <button className="btn" onClick={onHello}><Icon n="check" />They’re here</button>}
        {t.state === "cleaning" ? <button className="btn" onClick={onClean}><Icon n="wipe" />It’s clean</button> : <button className="btn lt" onClick={onOrder}><Icon n="plus" />{called && t.token !== null ? "Add more" : "Order"}</button>}
        {busy && (!called || t.token !== null) && <button className="btn lt" onClick={onBill}><Icon n="bill" />Bill</button>}
        {busy && !called && <button className="btn lt" onClick={onMove}><Icon n="move" />Move</button>}
      </div>
    </section>
  );
}
