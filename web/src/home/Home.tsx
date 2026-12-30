/** The front page (Kia, v2 part 7): we start on a plate and pull back to three tables. Each table is a door. */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { BRAND, BRAND_FULL } from "../brand";
import { api } from "../lib/api";
import { inr } from "../lib/money";
import type { Kitchen, OwnerToday } from "../lib/types";
import { DayChart, placeNow } from "../show/parts/DayChart";
import { heat, minutesSince } from "../show/parts/Room";
import { as, type Demo } from "../show/parts/demo";
import { At, cx, Icon, Mark, personColor, Plate, Tabletop } from "../ui/parts";
import { BILLS, DINNER, HOURS, NOW, REST } from "./scene";
import "./home.css";

const W = 352, SEEN = "ros.opening";
const food = (k: string) => `/food/${k}.webp`;
const DRAWN = [{ t: 3, m: 26, p: ["tandoori", "soup"] }, { t: 8, m: 11, p: ["margherita", "garlicbread"] }, { t: 6, m: 6, p: ["farmhouse", "garlicbread", "lemonade"] }].map((x) => ({ ...x, p: x.p.map(food) }));

export default function Home() {
  // With a demo restaurant the doors open without a PIN and the pictures on them are tonight's. Without one: the drawn evening and the usual sign-in.
  const d = useQuery({ queryKey: ["doors"], queryFn: () => api<Demo>("none", "GET", "/demo"), retry: false, staleTime: 60_000 }).data;
  const day = useQuery({ queryKey: ["doors", "day"], queryFn: () => as<OwnerToday & { now?: string }>(d!.owner_token, "GET", "/owner/today"), enabled: !!d, refetchInterval: 20_000 });
  const k = useQuery({ queryKey: ["doors", "kitchen"], queryFn: () => as<Kitchen>(d!.kitchen_token, "GET", "/kitchen"), enabled: !!d, refetchInterval: 10_000 }).data;
  useEffect(() => { document.title = BRAND_FULL; }, []);
  const [play, setPlay] = useState(() => !sessionStorage.getItem(SEEN) && !matchMedia("(prefers-reduced-motion:reduce)").matches);
  useEffect(() => {
    sessionStorage.setItem(SEEN, "1");
    const stop = () => setPlay(false), on = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    on.forEach((e) => addEventListener(e, stop, { passive: true, once: true }));
    const t = setTimeout(stop, 3600);
    return () => { on.forEach((e) => removeEventListener(e, stop)); clearTimeout(t); };
  }, []);
  const [box, setBox] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => { const f = () => setBox({ w: innerWidth, h: innerHeight }); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  const small = box.w < 1100, s = Math.min(box.w / 1440, box.h / 900);
  const at = (path: string, token?: string) => (token ? `${path}#token=${encodeURIComponent(token)}` : path);
  const tickets = k?.tickets.length ? k.tickets.slice(0, 3).map((t) => ({ t: t.table, m: minutesSince(t.placed_at), p: t.lines.slice(0, 3).map((l) => l.img) })) : DRAWN;
  const pass = k?.pass[0]?.items.length ? k.pass[0].items.slice(0, 2).map((i) => i.img) : [food("farmhouse"), food("margherita")];
  const o = day.data;
  return (
    <div className={cx("home", small && "small")}>
      <main className={cx("fp", play && !small && "play")} style={small ? undefined : { transform: `translate(${(box.w - 1440 * s) / 2}px,${(box.h - 900 * s) / 2}px) scale(${s})` }}>
        <header className="hd late"><Mark s={28} /><span>{BRAND}</span><nav><Link to="/owner/setup">Set up your own place</Link><Link to="/live">Watch it live</Link><Link to="/engine">Engine room</Link></nav></header>
        <h1 className="late">Your restaurant,<br />seen from above.</h1>
        <p className="ld late">Guests order from their own phones. The kitchen, the waiters and you see the same night, as it happens.</p>
        <div className="cam3">
          <Door x={100} to={d?.visit_url && small ? d.visit_url : d ? `/t/${d.qr}` : "/staff"} t="Sit down" p="Order as a guest, no login">
            <Tabletop w={W}>
              {DINNER.map((p, i) => <At key={i} x={p.x} y={p.y}><Plate img={p.img} size={(W * p.r) / 50} /></At>)}
              {([["A", 50, -6], ["Z", 106, 50], ["D", 50, 106], ["M", -6, 50]] as const).map(([n, x, y], i) => <span key={n} className="seat hi" style={{ "--ss": "48px", left: `${x}%`, top: `${y}%`, background: personColor(i) } as CSSProperties}>{n}</span>)}
            </Tabletop>
          </Door>
          <Door x={544} to={at(d ? "/staff/kitchen" : "/staff", d?.kitchen_token)} t="Work the shift" p="Kitchen, waiter, cashier">
            <Tabletop w={W} color="var(--floor)">
              {tickets.map((t, i) => <span key={i} className={cx("mk7", heat(t.m))} style={{ left: 22 + i * 108, top: 24 }}><b className="num"><span>{t.t}</span><span>{t.m}</span></b><span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{t.p.map((p, j) => <Plate key={j} img={p} size={35} />)}</span></span>)}
              <span className="fp-pass">{pass.map((p, i) => <Plate key={i} img={p} size={112} c="ready" />)}</span>
            </Tabletop>
          </Door>
          <Door x={988} to={at("/owner", d?.owner_token)} t="Own the place" p="Sales, stock and forecast">
            <Tabletop w={W}>
              <span className="fp-sum"><span>{o ? "Tonight so far" : "A Saturday night"}</span><b className="num">{o ? inr(Math.round(o.net / 100) * 100) : "8:46 pm"}</b></span>
              <span className="fpc fp-day"><DayChart w={560} h={340} bills={o?.bills ?? BILLS} rest={o?.forecast.rest ?? REST} hours={o?.hours ?? HOURS} k={0.6} axis={false} now={o ? placeNow(o, day.dataUpdatedAt) : NOW} /></span>
            </Tabletop>
          </Door>
        </div>
        <a className="pic-c late" href="/food/credits.json">Photo credits</a>
      </main>
    </div>
  );
}

function Door({ x, to, t, p, children }: { x: number; to: string; t: string; p: string; children: ReactNode }) {
  return (
    <a className="door" href={to} style={{ left: x }}>
      <span aria-hidden="true">{children}</span>
      <span className="tx late"><span><b>{t}</b><span>{p}</span></span><span className="go"><Icon n="send" s={24} /></span></span>
    </a>
  );
}
