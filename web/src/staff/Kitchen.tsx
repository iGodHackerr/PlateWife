/** The pass: K.pass from Kia's screens.js, on real orders. */
import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useLive } from "../lib/live";
import type { Kitchen as K, StaffMe, Ticket } from "../lib/types";
import { cx, Icon, Plate } from "../ui/parts";
import { calm, Clock, Ico, Pop, Since, useDown, useFlip, useSize } from "./bits";
import { act, call, isOffline, useKitchen, useSoldOut } from "./data";
import { back, countsAt, heat, ready, seen, start, ticketsAt, type Line, type Seen } from "./tickets";
import { canListen, Mic } from "./Mic";
import { finished, SoldOutBoard, SoldOutPop, type Target } from "./SoldOut";
import { ring, toggleSound, useSound } from "./sound";
import { ago, Count, mins, secs, useNow } from "./time";
import { say } from "./toast";
import type { Heard, Vocab } from "./voice";

const KEY = ["kitchen"] as const;
/** What the number on a ticket is: "Table 7", at a counter "Token 41". */
const Word = createContext("Table");
const q = (station: string) => (station ? { station } : {});

function useHeartbeat() {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let gone = false;
    const beat = () => call("POST", "/kitchen/heartbeat").then(() => !gone && setOk(true), (e) => !gone && setOk(!isOffline(e)));
    void beat();
    const t = setInterval(beat, 5000);
    return () => { gone = true; clearInterval(t); };
  }, []);
  return ok;
}
/** A kitchen tablet that falls asleep is an offline kitchen. */
function useAwake() {
  useEffect(() => {
    let lock: { release(): Promise<void> } | undefined;
    const ask = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { lock = l; }, () => {}); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { document.removeEventListener("visibilitychange", ask); void lock?.release().catch(() => {}); };
  }, []);
}

export default function Kitchen({ me, onSwitch }: { me: StaffMe; onSwitch: () => void }) {
  const W = me.restaurant.service_flow === "counter" ? me.restaurant.words.order : "Table";
  const link = useLive("staff");
  const beat = useHeartbeat();
  useAwake();
  const now = useNow();
  const sound = useSound();
  const { data: k, error } = useKitchen();
  const { data: so } = useSoldOut();
  const [station, setStation] = useState("");
  const [board, setBoard] = useState(false);
  const [target, setTarget] = useState<{ t: Target; heard?: string } | null>(null);
  const [heard, setHeard] = useState<{ do: "ready" | "start"; seen: Seen; text: string } | null>(null);
  const [line, setLine] = useState<{ t: Ticket; l: Line } | null>(null);
  const [passed, setPassed] = useState<number | null>(null);
  const down = useDown(link === "offline" || !beat);

  const list = useMemo(() => (k ? ticketsAt(k, station) : []), [k, station]);
  const counts = useMemo(() => (k ? countsAt(k, station) : []), [k, station]);

  // ── new tickets: drop in, and ring once however many came
  const met = useRef<Map<number, number> | null>(null);
  if (k) {
    const first = !met.current;
    met.current ??= new Map();
    for (const t of k.tickets) if (!met.current.has(t.order)) met.current.set(t.order, first ? 0 : Date.now());
  }
  const rung = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (!k) return;
    const fresh = k.tickets.filter((t) => rung.current && !rung.current.has(t.order));
    rung.current ??= new Set();
    k.tickets.forEach((t) => rung.current!.add(t.order));
    if (fresh.some((t) => !t.told_by)) ring("ticket"); // a waiter already read the told ones out
  }, [k]);

  // ── the line went and came back: say what arrived meanwhile
  const before = useRef<Set<number> | null>(null);
  const [caught, setCaught] = useState<number | null>(null);
  useEffect(() => { if (down && k) before.current ??= new Set([...k.tickets, ...k.pass].map((t) => t.order)); }, [down, k]);
  useEffect(() => {
    if (down || !before.current || !k) return;
    // the refetch after reconnecting needs a moment, count when it's in
    const t = setTimeout(() => {
      setCaught(k.tickets.filter((x) => !before.current!.has(x.order)).length);
      before.current = null;
      setTimeout(() => setCaught(null), 5000);
    }, 900);
    return () => clearTimeout(t);
  }, [down, k]);

  // ── taps
  const flights = useRef(new Map<number, DOMRect>());
  const undo = useCallback((was: Ticket, at: string) => void act<K>(KEY, `/kitchen/orders/${was.order}/recall`, q(at), back(was)), []);
  const doStart = useCallback(async (t: Ticket, at: string) => {
    if (await act<K>(KEY, `/kitchen/orders/${t.order}/start`, q(at), start(t.order, at))) say(`${W} ${t.table} is cooking. The guests can see it.`, { undo: () => undo(t, at) });
  }, [undo, W]);
  const doReady = useCallback(async (t: Ticket, at: string) => {
    const el = document.querySelector(`[data-ticket="${t.order}"]`);
    if (el) flights.current.set(t.order, el.getBoundingClientRect());
    const now = new Date().toISOString();
    if (await act<K>(KEY, `/kitchen/orders/${t.order}/ready`, q(at), ready(t.order, at, now))) say(`${W} ${t.table} is on the pass. The waiter knows.`, { undo: () => undo(t, at) });
  }, [undo, W]);
  const doSeen = useCallback((t: Ticket) => void act<K>(KEY, `/kitchen/orders/${t.order}/allergy-seen`, {}, seen(t.order, me.name)), [me.name]);

  const vocab = useMemo<Vocab>(() => ({ ingredients: so?.ingredients ?? [], items: so?.items ?? [], tables: [...new Set(k?.tickets.map((t) => t.table) ?? [])] }), [so, k]);
  const onHeard = useCallback((h: Heard, text: string) => {
    if (!("table" in h)) { setTarget({ t: { kind: h.kind, id: h.id }, heard: text }); return; }
    const s = list.find((x) => x.t.table === h.table && (h.do === "start" ? x.stage !== "cooking" : x.stage !== "new")) ?? list.find((x) => x.t.table === h.table);
    if (s) setHeard({ do: h.do, seen: s, text });
    else say(`Nothing is open for ${W} ${h.table}${station ? " at this station" : ""}.`);
  }, [list, station, W]);

  const outs = so ? finished(so).length : 0;
  const passItem = passed !== null ? k?.pass.find((p) => p.order === passed) : undefined;

  return (
    <Word value={W}><div className="scr k sf-k">
      <div className="bar">
        <div className="tabs" role="group" aria-label="Station">
          {[{ key: "", name: "All stations" }, ...(k?.stations ?? [])].map((s) => (
            <button key={s.key} className={cx("stn", station === s.key && !board && "on")} aria-pressed={station === s.key} onClick={() => { setStation(s.key); setBoard(false); }}>{s.name}</button>
          ))}
        </div>
        <span className="tools">
          <button className={cx("stn out", board && "on")} onClick={() => setBoard(!board)} aria-expanded={board}>Sold out{outs > 0 && <b className="num">{outs}</b>}</button>
          {canListen && <Mic vocab={vocab} onHeard={onHeard} />}
          <button className={"stn sf-ib"} onClick={toggleSound} aria-label={sound === "on" ? "Sound is on. Mute" : sound === "muted" ? "Sound is off. Turn it on" : "Tap to turn the bell on"}>
            <Ico n={sound === "on" ? "bellOn" : "bellOff"} />
          </button>
        </span>
        {k && <Pace k={k} />}
        <Clock now={now} place={k?.now} />
      </div>

      {down !== null ? (
        <div className="sf-strip bad" role="alert"><b>No connection for <Since at={down} /></b><span>These tickets stay here. New orders wait safely and arrive the moment we’re back.</span></div>
      ) : caught !== null ? (
        <div className="sf-strip good" role="status"><b>Back online.</b><span>{caught ? `${Count(caught)} ${caught === 1 ? "order" : "orders"} arrived meanwhile. Nothing was lost.` : "Nothing was missed."}</span></div>
      ) : null}

      {board ? <SoldOutBoard so={so} onPick={(t) => setTarget({ t })} onClose={() => setBoard(false)} /> : (
        <div className="main">
          <div className="now">
            <h4 className="lab">To make right now</h4>
            <div className="scroll cnts">
              {counts.map((c) => {
                const body = <><b className="num">{c.qty}</b><Plate img={c.img} size={40} /><span>{c.name}</span></>;
                const id = c.item ?? so?.items.find((i) => i.name === c.name)?.id;
                return id ? <button key={c.name} className="cnt" onClick={() => setTarget({ t: { kind: "item", id } })} aria-label={`${c.qty} ${c.name}. Tap if it’s finished`}>{body}</button> : <div key={c.name} className="cnt">{body}</div>;
              })}
            </div>
            <div className="foot">
              {!!k?.held && <p>{Count(k.held)} {k.held === 1 ? "order waits" : "orders wait"} for a waiter’s hello</p>}
              <button onClick={onSwitch}>{me.name}<small>Switch</small></button>
            </div>
          </div>
          {k ? <Rail list={list} now={now} met={met.current!} station={station} onStart={doStart} onReady={doReady} onSeen={doSeen} onLine={(t, l) => setLine({ t, l })} />
            : error ? <div className="empty"><b>The tickets can’t be loaded.</b><span>Trying again by itself.</span></div>
            : <div className="rail" aria-busy="true" aria-label="Loading tickets">{[230, 290, 260].map((h) => <div key={h} className="tk sf-sk" style={{ height: h }} />)}</div>}
        </div>
      )}
      <Pass k={k} now={now} flights={flights} onPick={setPassed} />

      {target && so && <SoldOutPop key={`${target.t.kind}${target.t.id}`} so={so} target={target.t} heard={target.heard} onClose={() => setTarget(null)} className={board ? "" : "by"} />}
      {heard && (
        <Pop title={heard.do === "ready" ? `${W} ${heard.seen.t.table} ready?` : `Start ${W} ${heard.seen.t.table}?`} onClose={() => setHeard(null)} className="sf-so">
          <p className="heard">Heard: “{heard.text}”</p>
          <div className="leave">{heard.seen.lines.filter((l) => l.status === "placed" || l.status === "cooking").slice(0, 6).map((l) => <span key={l.id}><Plate img={l.img} size={96} /><b>{l.qty} {l.name}</b></span>)}</div>
          {heard.seen.t.allergy && !heard.seen.t.allergy_seen_by ? (
            <><p className="sub">Read this first: <b>{heard.seen.t.allergy}</b></p><div className="acts"><button className="btn" onClick={() => { doSeen(heard.seen.t); setHeard(null); }}>I’ve read it</button></div></>
          ) : (
            <div className="acts">
              <button className="btn gr" onClick={() => { void (heard.do === "ready" ? doReady : doStart)(heard.seen.t, station); setHeard(null); }}>{heard.do === "ready" ? "Yes, onto the pass" : "Yes, start"}</button>
              <button className="btn lt" onClick={() => setHeard(null)}>No</button>
            </div>
          )}
        </Pop>
      )}
      {line && <CantMake t={line.t} l={line.l} onClose={() => setLine(null)} onOut={() => { const id = so?.items.find((i) => i.name === line.l.name)?.id; setLine(null); if (id) setTarget({ t: { kind: "item", id } }); else setBoard(true); }} />}
      {passItem && (
        <Pop title={`${W} ${passItem.table}`} onClose={() => setPassed(null)} className="sf-so">
          <p className="sub">{passItem.taken_by ? `${passItem.taken_by} is coming for it.` : `On the pass for ${ago(passItem.ready_at, now)}. Nobody has taken it yet.`}</p>
          <div className="leave">{passItem.items.slice(0, 6).map((i, n) => <span key={n}><Plate img={i.img} size={96} /><b>{i.qty} {i.name}</b></span>)}</div>
          <div className="acts">
            <button className="btn" onClick={() => { void act<K>(KEY, `/kitchen/orders/${passItem.order}/recall`, {}, (d) => ({ ...d, pass: d.pass.filter((p) => p.order !== passItem.order) })); setPassed(null); }}><Ico n="undo" />Not ready, bring it back</button>
            <button className="btn lt" onClick={() => setPassed(null)}>Close</button>
          </div>
        </Pop>
      )}
    </div></Word>
  );
}

// ───────── Guests are told ─────────
function Pace({ k }: { k: K }) {
  const [mineMin, setMine] = useState<number | null>(null);
  const v = mineMin ?? k.quote_min;
  const send = useRef<ReturnType<typeof setTimeout>>(undefined);
  const set = (n: number, wait = 700) => {
    const next = Math.min(90, Math.max(5, n));
    setMine(next);
    clearTimeout(send.current);
    send.current = setTimeout(() => void act<K>(KEY, "/kitchen/pace", { quote_min: next }, (d) => ({ ...d, quote_min: next })).then(() => setMine(null)), wait);
  };
  const s = k.suggested_quote_min, differs = s > 0 && s !== v;
  return (
    <div className="pace">
      {differs ? <button className="told" onClick={() => set(s, 0)}><span>Guests are told</span><b className="num">{s} min fits better</b></button> : <span className="told"><span>Guests are told</span></span>}
      <span className="step" role="group" aria-label="Minutes guests are told">
        <button onClick={() => set(v - 1)} aria-label="One minute less"><Icon n="minus" s={20} /></button>
        <b className="num" aria-live="polite">{v} min</b>
        <button onClick={() => set(v + 1)} aria-label="One minute more"><Icon n="plus" s={20} /></button>
      </span>
    </div>
  );
}

// ───────── Tickets ─────────
interface RailProps { list: Seen[]; now: number; met: Map<number, number>; station: string; onStart: (t: Ticket, s: string) => void; onReady: (t: Ticket, s: string) => void; onSeen: (t: Ticket) => void; onLine: (t: Ticket, l: Line) => void }
function Rail({ list, now, met, station, onStart, onReady, onSeen, onLine }: RailProps) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useSize(ref);
  const order = list.map((s) => s.t.order).join();
  useFlip(ref, order);
  const [off, setOff] = useState({ l: 0, r: 0 });
  const look = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    let l = 0, r = 0;
    // a ticket that is cut at the edge counts too: half a ticket without a hint looks broken
    for (const c of el.children as Iterable<HTMLElement>) {
      const x = c.offsetLeft - el.scrollLeft;
      if (x < -40) l++;
      else if (x + c.offsetWidth > el.clientWidth + 40) r++;
    }
    setOff((o) => (o.l === l && o.r === r ? o : { l, r }));
  }, []);
  useLayoutEffect(look, [look, order, size]);
  // Whoever scrolled away and left: the oldest ticket comes back into view by itself.
  useEffect(() => {
    if (!off.l) return;
    const t = setTimeout(() => ref.current?.scrollTo({ left: 0, behavior: calm() ? "auto" : "smooth" }), 15_000);
    return () => clearTimeout(t);
  }, [off.l]);
  const go = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: calm() ? "auto" : "smooth" });

  if (!list.length) return <div className="empty"><Plate size={150} /><b>No tickets</b><span>{station ? "Nothing to make at this station." : "The next order drops in here by itself."}</span></div>;
  return (
    <div className="railbox">
      <div className="rail scroll" ref={ref} onScroll={look} tabIndex={-1}>
        {list.map((s) => (
          <TicketCard key={s.t.order} s={s} m={mins(s.t.placed_at, now)} fresh={now - (met.get(s.t.order) ?? 0) < 1200} onStart={() => onStart(s.t, station)} onReady={() => onReady(s.t, station)} onSeen={() => onSeen(s.t)} onLine={(l) => onLine(s.t, l)} />
        ))}
      </div>
      {off.l > 0 && <button className="more l" onClick={() => go(-1)}><Icon n="back" s={20} />{off.l} older</button>}
      {off.r > 0 && <button className="more r" onClick={() => go(1)}>{off.r} more<span className="turn"><Icon n="back" s={20} /></span></button>}
    </div>
  );
}

function TicketCard({ s, m, fresh, onStart, onReady, onSeen, onLine }: { s: Seen; m: number; fresh: boolean; onStart: () => void; onReady: () => void; onSeen: () => void; onLine: (l: Line) => void }) {
  const W = use(Word);
  const { t, lines, stage } = s;
  const locked = !!t.allergy && !t.allergy_seen_by;
  const note = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const [below, setBelow] = useState(false);
  const peek = useCallback(() => { const b = box.current; if (b) setBelow(b.scrollHeight - b.scrollTop - b.clientHeight > 12); }, []);
  useLayoutEffect(peek, [peek, size, lines.length]);
  const h = heat(m), cooking = stage === "cooking";
  const press = () => {
    if (locked) {
      note.current?.focus();
      if (!calm()) note.current?.animate([0, -7, 7, -5, 5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340 });
      return;
    }
    if (cooking) onReady(); else onStart();
  };
  return (
    <article className={cx("tk", h, fresh && "drop")} data-flip={t.order} data-ticket={t.order} aria-label={`${W} ${t.table}, ${m} minutes`}>
      <div className="hd"><span className="tn">{t.table}</span><span className="mn num">{m}<small>min</small></span></div>
      {t.told_by && <div className="sf-told"><Icon n="check" s={20} />{t.told_by} told you</div>}
      {t.allergy && (locked ? <button ref={note} className="alg" onClick={onSeen}>{t.allergy}<small>Tap to confirm you’ve read this</small></button> : <span className="alg ok">{t.allergy}, seen by {t.allergy_seen_by}</span>)}
      <div className={cx("lis scroll", below && "below")} ref={box} onScroll={peek}>
        {lines.map((l) => {
          const done = l.status === "ready" || l.status === "served";
          return (
            <button key={l.id} className={cx("li", done && "done")} disabled={done} onClick={() => onLine(l)}>
              <b className="num">{done ? <Icon n="check" s={20} /> : l.qty}</b>
              <span>{l.name}{l.detail && <small>{l.detail}</small>}{l.note && <><br /><span className="nt">{l.note}</span></>}{stage === "rest" && l.status === "cooking" && <small className="on">On the go</small>}</span>
            </button>
          );
        })}
      </div>
      {t.round > 1 && <div className="rnd">Round {t.round} for this {W.toLowerCase()}</div>}
      <button className={cx("btn", cooking && !h && "gr")} aria-disabled={locked} onClick={press}>{cooking ? "Ready" : stage === "rest" ? "Start the rest" : "Start"}</button>
    </article>
  );
}

function CantMake({ t, l, onClose, onOut }: { t: Ticket; l: Line; onClose: () => void; onOut: () => void }) {
  const W = use(Word);
  const go = (reason: string) => {
    void act<K>(KEY, `/kitchen/lines/${l.id}/cant-make`, { reason }, (d) => ({
      ...d, tickets: d.tickets.map((x) => (x.order === t.order ? { ...x, lines: x.lines.filter((y) => y.id !== l.id) } : x)).filter((x) => x.lines.length),
    })).then((ok) => ok && say(`${l.name} is off ${W} ${t.table}’s order. The waiter will tell them.`));
    return reason;
  };
  return (
    <Pop title={`Can’t make ${l.name}?`} onClose={onClose} className="sf-so">
      <p className="sub">It comes off {W} {t.table}’s bill and the waiter hears about it.</p>
      <div className="leave"><span><Plate img={l.img} size={134} /><b>{l.qty} {l.name}</b></span></div>
      <p className="ask">What happened?</p>
      <div className="acts">
        <button className="btn lt" onClick={() => { go("An ingredient ran out"); onOut(); }}>We ran out</button>
        <button className="btn lt" onClick={() => { go("It got spoiled"); onClose(); }}>It got spoiled</button>
        <button className="btn lt" onClick={() => { go("Equipment is down"); onClose(); }}>Oven or stove is down</button>
      </div>
      <button className="btn lt keep" onClick={onClose}>Keep it on the ticket</button>
    </Pop>
  );
}

// ───────── The pass, under the heat lamp ─────────
function Pass({ k, now, flights, onPick }: { k: K | undefined; now: number; flights: RefObject<Map<number, DOMRect>>; onPick: (order: number) => void }) {
  const W = use(Word);
  const ref = useRef<HTMLDivElement>(null);
  const pass = k?.pass ?? [];
  const plates = pass.reduce((n, p) => n + Math.min(4, p.items.length), 0);
  const size = plates <= 3 ? 132 : plates <= 6 ? 104 : 80;
  const order = pass.map((p) => `${p.order}:${p.items.length}`).join();
  useFlip(ref, order);
  // Finished plates travel here from their ticket. The tap has long been answered, so this never blocks anything.
  useLayoutEffect(() => {
    for (const [id, from] of flights.current) {
      const box = ref.current?.querySelector(`[data-flip="${id}"]`);
      if (!box) continue;
      flights.current.delete(id);
      if (calm()) continue;
      const row = ref.current!;
      if (row.scrollWidth <= row.clientWidth) { row.classList.add("fly"); setTimeout(() => row.classList.remove("fly"), 900); } // or the row's edge would cut them
      box.querySelectorAll<HTMLElement>(".pl").forEach((p, i) => {
        const to = p.getBoundingClientRect();
        const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height * 0.45 - (to.top + to.height / 2);
        p.animate(
          [{ transform: `translate(${dx}px,${dy}px) scale(.45)`, opacity: 0 }, { transform: `translate(${dx * 0.55}px,${dy * 0.6}px) scale(1.12)`, opacity: 1, offset: 0.4 }, { transform: "none", opacity: 1 }],
          { duration: 520, delay: i * 60, easing: "cubic-bezier(.3,0,.1,1)", fill: "backwards" },
        );
      });
    }
  }, [order, flights]);
  return (
    <div className="pass">
      <div className="lb"><b>The pass</b><small>{!pass.length ? "Clear. Plates wait here when they’re ready" : pass.every((p) => p.taken_by) ? "A waiter is coming" : "Hot and waiting for a waiter"}</small></div>
      <div className="its scroll" ref={ref}>
        {pass.map((p) => {
          const more = p.items.length - 4, s = secs(p.ready_at, now);
          return (
            <button key={p.order} className="pi" data-flip={p.order} onClick={() => onPick(p.order)}>
              {p.items.slice(0, 4).map((i, n) => <span className="pp" key={n}><Plate img={i.img} size={size} />{i.qty > 1 && <i className="num">{i.qty}</i>}</span>)}
              <span><b>{W} {p.table}</b>{more > 0 && <small>and {more} more</small>}<small className={cx("num", !p.taken_by && s >= 180 && "late")}>{s < 5 ? "Just now" : ago(p.ready_at, now)}{p.taken_by ? `, ${p.taken_by} is coming` : ""}</small></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
