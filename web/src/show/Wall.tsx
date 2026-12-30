/** /live as Kia drew it: one restaurant seen from above, and the food really crosses the picture. Everything on it is the server's state. */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useCount } from "../owner/bits";
import { staffApi } from "../lib/api";
import { inr } from "../lib/money";
import type { Bill, Floor, FloorTable, Guest, Kitchen, Order, OwnerToday, Restaurant, Ticket } from "../lib/types";
import { cx, personColor, Plate, Tabletop } from "../ui/parts";
import { Carrier, phonePlates, type Place } from "./carry";
import type { Stage } from "./director";
import { DayChart, placeNow, useFreshBill } from "./parts/DayChart";
import { Phone } from "./parts/Phone";
import { heat, layPlates, minutesSince, RoomTableView, type RoomTable } from "./parts/Room";
import type { Demo } from "./parts/demo";

export interface Fact { big: string; small: string }
/** The table the picture follows: ours, or the one a judge just ordered from. */
export interface Party { table: number; guests: Guest[]; choosing: boolean; orders: Order[]; bill: Bill | null }
export interface WallProps { demo: Demo; party: Party; home: number; place: Restaurant; joined: Guest[]; qr: string | null; address: string; stage: Stage; line: string; fact: Fact | null; practice: boolean; cut: boolean; now: number; phone: string; pull: string | null; onKey: (e: KeyboardEvent) => void }

const WSEATS = [[50, -8], [108, 50], [50, 108], [-8, 50], [21, -8], [108, 21], [79, 108], [-8, 79], [79, -8], [108, 79], [21, 108], [-8, 21]] as const;

/** The code in the middle of a real table. Every phone that joins takes a seat round it. */
function QrTable({ svg, guests }: { svg: string; guests: Guest[] }) {
  const max = 12, shown = guests.slice(0, max);
  return (
    <Tabletop w={376}>
      <span className="q" dangerouslySetInnerHTML={{ __html: svg }} />
      {shown.map((p, i) => {
        const more = i === max - 1 && guests.length > max;
        return <span key={p.id} className="seat hi" style={{ "--ss": "62px", left: `${WSEATS[i]![0]}%`, top: `${WSEATS[i]![1]}%`, background: more ? "var(--ink)" : personColor(p.color) } as CSSProperties}>{more ? `+${guests.length - max + 1}` : (p.name.slice(0, 1) || p.seat + 1)}</span>;
      })}
    </Tabletop>
  );
}

export const plateKey = (img: string, i = 0) => `${img.split("/").pop()}#${i}`;

function WallTicket({ t, me, size, now }: { t: Ticket; me: boolean; size: number; now: number }) {
  const min = minutesSince(t.placed_at, now);
  return (
    <div className={cx("wtk", heat(min), me && "me drop")} data-table={t.table}>
      <div className="hd"><b className="tn num">{t.table}</b><b className="mn num">{min}</b></div>
      <div className="ps">
        {t.lines.filter((l) => l.status !== "cancelled" && l.status !== "served").slice(0, 6).map((l) => (
          <span key={l.id} className="p"><span className="pp" data-p={me ? plateKey(l.img) : undefined}><Plate img={l.img} size={me ? 78 : size} c={me && l.status === "cooking" ? "cook" : ""} progress={me && l.status === "cooking" ? Math.min(96, 12 + min * 7) : undefined} /></span>{l.qty > 1 && <b className="num">{l.qty}</b>}</span>
        ))}
      </div>
    </div>
  );
}

const toRoom = (t: FloorTable, mine: boolean, now: number): RoomTable => {
  const n = new Map<string, number>();
  const plates = layPlates(t, t.plates.filter((p) => p.status === "served").map((p) => { const i = n.get(p.img) ?? 0; n.set(p.img, i + 1); return { img: p.img, k: mine ? plateKey(p.img, i) : undefined }; }));
  return { n: t.number, x: t.x, y: 30 + (t.y - 44) * 0.81, w: t.w, h: t.h, seats: t.seats, state: t.state, min: minutesSince(t.since, now), plates, call: t.call };
};

export function Wall({ demo, party, home, place, joined, qr, address, stage, line, fact, practice, cut, now, phone, pull, onKey }: WallProps) {
  const K = useQuery({ queryKey: ["kitchen", demo.owner_token], queryFn: () => staffApi<Kitchen>("GET", "/kitchen"), refetchInterval: 15_000 }).data;
  const F = useQuery({ queryKey: ["floor", demo.owner_token], queryFn: () => staffApi<Floor>("GET", "/floor"), refetchInterval: 15_000 }).data;
  const day = useQuery({ queryKey: ["owner", demo.owner_token], queryFn: () => staffApi<OwnerToday & { now?: string }>("GET", "/owner/today"), refetchInterval: 30_000 }), O = day.data;
  const T = party.table;
  // The magician's trick: the old cloth is pulled away, the table stays, everything on it wobbles once.
  const [cloth] = useState(pull);
  const [gone, setGone] = useState(!cloth);
  const root = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null);
  const carrier = useMemo(() => new Carrier(), []);
  const fresh = useFreshBill(O?.bills);
  const amount = useCount(O?.net ?? 0);

  // The followed order's ticket always has a place. The others are the oldest ones, as in the kitchen.
  const mine = K?.tickets.filter((t) => t.table === T).slice(-1) ?? [];
  const others = (K?.tickets ?? []).filter((t) => t.table !== T);
  const room = mine.length ? 3 : 5, tickets = others.slice(0, room), rest = others.length - tickets.length;
  const pass = [...(K?.pass ?? [])].sort((a, b) => Number(b.table === T) - Number(a.table === T)).slice(0, 3);
  const tables = useMemo(() => (F?.tables ?? []).filter((t) => t.area === F?.areas[0]).map((t) => toRoom(t, t.number === T, now)), [F, T, now]);
  const opened = useRef(now), offline = cut || (F?.kitchen_online === false && now - opened.current > 2500); // the first answer can be older than our first sign of life
  const small = pass.reduce((n, p) => n + p.items.length, 0) > 5;

  useLayoutEffect(() => {
    if (!root.current || !layer.current || !K || !F) return;
    const box = root.current, seen = T === home ? phonePlates(frame.current, box, (img) => plateKey(img)) : new Map<string, Place>();
    const from = (key: string): Place | null => {
      if (key === "bill") { const t = box.querySelector(`.wl-r [data-table="${T}"] .top`); if (!t || stage !== "paid") return null; const b = box.getBoundingClientRect(), q = t.getBoundingClientRect(), k = b.width / 1920; return { x: (q.left + q.width / 2 - b.left) / k, y: (q.top + q.height / 2 - b.top) / k, w: 60 }; }
      return seen.get(key.split("#")[0] + "#0") ?? (mine.length && Date.now() - Date.parse(mine[0]!.placed_at) < 12_000 ? (T === home ? { x: 705, y: 560, w: 90 } : { x: 264, y: 572, w: 90 }) : null);
    };
    carrier.settle(box, layer.current, from, true);
  });
  useEffect(() => { if (stage === "idle") carrier.forget(); }, [stage, carrier]);
  useEffect(() => carrier.forget(), [T, carrier]);

  return (
    <div className="wl" data-st={stage} ref={root}>
      <section className="wl-cap">
        <h1 className="in-c" key={line} aria-live="polite">{line}</h1>
        {practice && <span className="tag w prac">Practice order</span>}
        {fact && <div className="fact in-c" key={fact.small}><b className="num">{fact.big}</b>{fact.small}</div>}
      </section>
      <section className={cx("wl-g g", place.theme.cls)}>
        {!gone && <div className={cx("pull", cloth)} onAnimationEnd={() => setGone(true)} />}
        <h2 className="say disp">Pull up<br />a chair</h2>
        <div className={cx("qt", cloth && "wob")}>{qr && <QrTable svg={qr} guests={joined} />}</div>
        <p className="ty">{address ? <>Scan, or type<b style={address.length > 24 ? { fontSize: 30 } : undefined}>{address}</b></> : "Scan with your phone's camera"}</p>
        <div className={cx("ph", cloth && "wob")}><Phone ref={frame} src={phone} k={0.9} onKey={onKey} title="A guest's phone" /></div>
      </section>
      <section className="wl-k">
        <b className="wl-h" style={{ left: 30, top: 26 }}>Kitchen{rest > 0 && <small className="num">and {rest} more</small>}</b>
        <div className="rl">
          {tickets.map((t) => <WallTicket key={t.order} t={t} me={false} size={mine.length ? 84 : 70} now={now} />)}
          {mine.map((t) => <WallTicket key={t.order} t={t} me size={78} now={now} />)}
        </div>
        {offline && <div className="wl-off"><b>Kitchen screen is offline</b>{K?.held ? `${K.held} ${K.held === 1 ? "order is" : "orders are"} waiting. None are lost.` : "New orders wait here until it is back. None are lost."}</div>}
        <div className="wl-p"><span className="lb">The pass<small>{pass.length ? (pass.length === 1 ? `${place.words.place} ${pass[0]!.table}` : `${pass.length} orders`) : "Clear"}</small></span>
          {pass.map((p) => (
            <span key={p.order} className="grp">{pass.length > 1 && <b className="num">{p.table}</b>}
              {p.items.slice(0, 4).map((i, n) => <span key={n} data-p={p.table === T ? plateKey(i.img) : undefined}><Plate img={i.img} size={small ? 84 : 112} c={p.table === T ? "ready" : ""} /></span>)}</span>
          ))}
        </div>
      </section>
      <section className="wl-r"><b className="wl-h" style={{ left: 30, top: 22 }}>Waiter</b>
        <div className="cam">{tables.map((t) => <RoomTableView key={t.n} t={t} className={t.n === T && t.state === "ready" ? "mine" : ""} />)}</div>
      </section>
      <section className="wl-o"><b className="wl-h" style={{ left: 28, top: 22 }}>Owner, tonight</b>
        {O && <><b className="amt num" style={O.net >= 1e7 ? { fontSize: 76 } : undefined}>{inr(Math.round(amount / 100) * 100)}</b>
          <div className="ch"><DayChart w={728} h={350} bills={O.bills} rest={O.forecast.rest} hours={O.hours} k={0.6} fresh={fresh} axis={false} now={placeNow(O, day.dataUpdatedAt, now)} />
            <div className="ax"><span>{hourName(O.hours[0])}</span><span>{hourName(O.hours[1])}</span></div></div></>}
      </section>
      <div className="fly" ref={layer} aria-hidden="true" />
      <span hidden>{demo.place}</span>
    </div>
  );
}
const hourName = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`;
