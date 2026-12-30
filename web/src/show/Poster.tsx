/** The poster guests scan: the code is the table, on the cloth of the place. The left half of /desk, and alone on /poster/<place>. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cx, personColor } from "../ui/parts";
import type { Restaurant } from "../lib/types";
import "./desk.css";
import "./desk2.css";

export type LinkState = "starting" | "online" | "offline" | "local";
export type Net = "online" | "getting" | "dropped" | "local"; // local = no public address: everything works, but only in this computer's browser
export interface Shown { slug: string; name: string; theme: Restaurant["theme"]; service_flow: Restaurant["service_flow"]; visit_url: string; visit_svg: string; seated: number }

// Seats on the left (0) and right (1) only, middle first: top and bottom stay free, so the code can be taller.
const SEATS = [[0, 42], [1, 58], [1, 42], [0, 58], [0, 26], [1, 74], [1, 26], [0, 74], [0, 10], [1, 90], [1, 10], [0, 90]] as const;
const WAIT: Partial<Record<Net, string>> = { getting: "Setting your table.", dropped: "One moment, please." };

export const cloth = (t: Restaurant["theme"]) => ({ className: t.cls, style: { "--face": `'${t.face}'`, ...(t.accent ? { "--ac": t.accent } : {}) } as CSSProperties });
export const hostOf = (p?: Shown) => p?.visit_url.replace(/^https?:\/\//, "") ?? "";
/** The address decides how the poster is set: a long one gets a line of its own. */
export const lengthOf = (p?: Shown) => { const n = hostOf(p).length; return { "data-len": n > 28 ? "xl" : "", style: { "--n": n } as CSSProperties }; };

export function Poster({ p, net, exit }: { p?: Shown; net: Net; exit?: ReactNode }) {
  const counter = p?.service_flow === "counter", t = p ? cloth(p.theme) : { className: "c-pizza", style: undefined };
  // Another place on show: its cloth is there at once, the old one is pulled out from under the table.
  const last = useRef<Shown | undefined>(undefined), [old, setOld] = useState<Shown | null>(null);
  useEffect(() => {
    if (last.current && p && last.current.slug !== p.slug) setOld(last.current);
    if (p) last.current = p;
  }, [p]);
  const was = last.current && p && last.current.slug !== p.slug ? last.current : old && old.slug !== p?.slug ? old : null;
  return (
    <section className={cx("dk-front g", t.className)} style={t.style}>
      {exit}
      {was && <div key={was.slug} className={cx("dk-old g", was.theme.cls)} onAnimationEnd={() => setOld(null)} />}
      <div className="dk-word" key={p?.slug}>
        <span className={cx("disp dk-who", was && "dk-new")}>{p?.name}</span>
        <h1 className={cx("disp", was && "dk-new")}>{(WAIT[net] && counter ? "One moment, please." : WAIT[net]) ?? (counter ? "Skip the queue." : "Your table is ready.")}</h1>
        <p className="dk-how">{counter ? "Scan, order, pay. Pick it up when your token is called." : "Scan, tap your seat, order. Pay from the same phone."}</p>
        <p className={cx("dk-ad", was && "dk-new")} style={net === "online" ? undefined : { visibility: "hidden" }}>{counter ? "Scan to order, or type" : "Scan to sit down, or type"} <b>{hostOf(p)}</b></p>
      </div>
      <div className={cx("dk-table", was && "dk-wob")}>
        <div className="top" />
        {net === "getting" || !p ? <div className="dk-wait" aria-hidden="true"><i /><i /><i /></div>
          : net === "local" ? <a className="dk-say" href={p.visit_url} target="_blank" rel="noopener">Phones can't reach this {counter ? "counter" : "table"} yet.<span className="btn">{counter ? "Order in this browser" : "Sit down in this browser"}</span></a>
          : <div key={p.slug} className={cx("dk-qr", was && "dk-new")} role="img" aria-label={`Code for guests of ${p.name}`} dangerouslySetInnerHTML={{ __html: p.visit_svg }} />}
        {net === "dropped" && <p className="dk-say">The internet dropped. If you ordered, your order is safe.</p>}
        {p && (net === "online" || net === "local") && <Seats key={`seats-${p.slug}`} n={p.seated} />}
      </div>
    </section>
  );
}

function Seats({ n }: { n: number }) {
  const seen = useRef(0), from = seen.current; // all at once on load, one at a time after that
  useEffect(() => { seen.current = n; }, [n]);
  return SEATS.slice(0, Math.min(n + 1, SEATS.length)).map(([right, y], i) => {
    const at: CSSProperties = { left: right ? "calc(100% + 46px)" : "-46px", top: `${y}%` }, more = i === SEATS.length - 1 && n > SEATS.length;
    return i === n ? <span key="you" className="seat you" style={at} aria-hidden="true">You</span>
      : <span key={i} className="seat hi" aria-hidden="true" style={{ ...at, background: more ? "var(--ink)" : personColor(i), animationDelay: `${Math.max(0, i - from) * 40}ms` }}>{more ? `+${n - SEATS.length + 1}` : i + 1}</span>;
  });
}

/** A sleeping screen shows no code, and a sleeping host takes every table down with it. */
export function useScreenOn() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, gone = false;
    const ask = () => { if (!document.hidden) navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { gone = true; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, []);
}
