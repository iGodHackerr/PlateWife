/** The event desk (Kia, v2 part 8 and v3 E), only on the host's own computer. Left: the poster of one place. Right: his side, every place with its doors. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { BRAND } from "../brand";
import { api, ApiError } from "../lib/api";
import { cx, Icon, Mark } from "../ui/parts";
import { cloth, lengthOf, Poster, useScreenOn, type LinkState, type Net, type Shown } from "./Poster";

type Role = "owner" | "kitchen" | "waiter";
interface DoorT { role: Role; url: string; svg: string; connected: boolean }
interface PlaceT extends Shown { orders: number; doors: DoorT[] }
interface Desk { link: LinkState; places: PlaceT[] }

const WALL = "bundels.wall"; // /live says "I'm here" on this channel
const SHOW = "bundels.desk.show"; // the place on show, kept across a reload
const count = (n: number, one: string, many: string) => `${n === 0 ? "no" : n} ${n === 1 ? one : many}`;
const capital = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const tally = (p: PlaceT) => (p.seated || p.orders ? capital(`${count(p.seated, "guest", "guests")}, ${p.orders ? count(p.orders, "order", "orders") : "no orders yet"}`) : "Nobody yet");

export default function DeskPage() {
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["desk"], queryFn: () => api<Desk>("none", "GET", "/demo/desk"), refetchInterval: 2000, refetchIntervalInBackground: true, retry: false });
  const d = q.data;
  const [pop, setPop] = useState(""); // "" | "ask" | the slug whose waiter's code is out
  const [fresh, setFresh] = useState<"" | "busy" | "done" | "failed">("");
  const [slug, setSlug] = useState(() => sessionStorage.getItem(SHOW) ?? "");
  const wall = useWall();
  useScreenOn();
  useEffect(() => { document.title = `Event desk | ${BRAND}`; }, []);
  useEffect(() => {
    if (!pop) return;
    const out = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest(".pop,[aria-expanded=true]")) setPop(""); };
    addEventListener("pointerdown", out);
    addEventListener("keydown", out);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", out); };
  }, [pop]);
  const waiterIn = d?.places.find((p) => p.slug === pop)?.doors.find((x) => x.role === "waiter")?.connected;
  useEffect(() => { if (waiterIn) setPop(""); }, [waiterIn]);
  const show = (s: string) => { sessionStorage.setItem(SHOW, s); setSlug(s); };
  const places = d?.places ?? [], on = places.find((p) => p.slug === slug) ?? places[0];
  const keys = useRef(places);
  keys.current = places;
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const p = keys.current[Number(e.key) - 1]; if (p && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target instanceof HTMLInputElement)) show(p.slug); };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);

  if (q.error instanceof ApiError && q.error.status === 404) return <div className="boot"><div style={{ textAlign: "center", padding: 24, fontSize: 24 }}><Mark s={56} /><b style={{ display: "block", marginTop: 18 }}>The event desk is only on the host's computer</b></div></div>;
  const net: Net = !d || d.link === "starting" ? "getting" : d.link === "offline" || q.isError ? "dropped" : d.link === "local" ? "local" : "online";
  const seated = places.reduce((a, p) => a + p.seated, 0), orders = places.reduce((a, p) => a + p.orders, 0), full = places.filter((p) => p.seated).length;
  const again = async () => {
    setPop("");
    setFresh("busy");
    try { await api("none", "POST", "/demo/reset?place=all"); setFresh("done"); } catch { setFresh("failed"); }
    await client.invalidateQueries({ queryKey: ["desk"] });
    setTimeout(() => setFresh(""), 4000);
  };
  return (
    <main className="dk dk-2" data-net={net} data-code={pop && pop !== "ask" ? "waiter" : undefined} {...lengthOf(on)}>
      <Poster p={on} net={net} />
      <aside className="dk-back">
        <div className="dk-name"><Mark s={22} />{BRAND}</div>
        <div className="dk-line" role="status"><Line seated={seated} orders={orders} net={net} fresh={fresh} /></div>
        <div className="dk-places">
          {places.map((p, i) => {
            const t = cloth(p.theme), shown = p === on;
            return (
              <section className="dk-place" key={p.slug} aria-label={p.name}>
                <button className={cx("dk-tab g", t.className)} style={t.style} aria-pressed={shown} onClick={() => show(p.slug)}>
                  <span className="tx"><span className="disp">{p.name}</span><small>{tally(p)}</small></span><span className="dk-chip">{shown ? "On show" : "Show"}</span>
                </button>
                <ul className="dk-doors">
                  {p.doors.map((x) => <Door key={x.role} door={x} place={p.name} here={i === 0 && x.role === "owner"} off={net === "getting"} local={net === "local"} open={pop === p.slug} setOpen={(o) => setPop(o ? p.slug : "")} />)}
                </ul>
              </section>
            );
          })}
        </div>
        <div className="dk-foot">
          {pop === "ask" && (
            <div className="pop dk-ask" role="dialog" aria-label="Fresh evening">
              <p>{seated ? `${seated} ${seated === 1 ? "judge is" : "judges are"} seated${full > 1 ? " at two places" : ""}.` : "Nobody is seated."} Start {places.length > 1 ? "both" : "the evening"} again?</p>
              <div><button className="btn lt" onClick={() => setPop("")}>Keep going</button><button className="btn" onClick={() => void again()}>Start again</button></div>
            </div>
          )}
          <button className="btn dk-b" aria-expanded={pop === "ask"} aria-disabled={fresh === "busy" || undefined} onClick={() => fresh !== "busy" && setPop(pop === "ask" ? "" : "ask")}>{fresh === "busy" ? "Setting the tables" : "Fresh evening"}</button>
          <a className="btn dk-b" href="/live" target="_blank" rel="noopener">{wall === "here" && <i className="dk-dot ok" />}{wall === "here" ? "Projector, showing" : "Projector"}</a>
        </div>
      </aside>
    </main>
  );
}

function Line({ seated, orders, net, fresh }: { seated: number; orders: number; net: Net; fresh: string }) {
  if (fresh === "failed") return <><i className="dk-dot bad" /><p><b>That didn't work.</b> Nothing was changed. Try again.</p></>;
  if (fresh === "done") return <><i className="dk-dot ok" /><p><b>Fresh evening.</b> Every table is free.</p></>;
  if (net === "local") return <><i className="dk-dot" /><p><b>Only on this computer.</b> Phones can't reach it yet.</p></>;
  if (net === "getting") return <><i className="dk-dot wait" /><p><b>Getting the address</b></p></>;
  if (net === "dropped") return <><i className="dk-dot bad" /><p><b>The internet dropped.</b> Orders already placed are safe, phones reconnect by themselves.</p></>;
  return <><i className="dk-dot ok" /><p><b>Online.</b> {seated || orders ? capital(`${count(seated, "judge", "judges")} seated, ${count(orders, "order", "orders")} so far.`) : "Nobody is seated yet."}</p></>;
}

type Here = "here" | "quiet" | "never";
const State = ({ s }: { s: Here }) =>
  <span className="dk-st"><i className={cx("dk-dot", s === "here" && "ok", s === "quiet" && "wait")} />{s === "here" ? "Connected" : s === "quiet" ? "Went quiet" : "Not open yet"}</span>;
const Mini = ({ kind, on }: { kind: string; on: boolean }) => <span className={cx("dk-m", kind, !on && "no")} aria-hidden="true"><i /><i /><i /></span>;

const DOORS: Record<Role, [title: string, mini: string]> = { owner: ["Owner laptop", "own"], kitchen: ["Kitchen laptop", "kit"], waiter: ["Waiter's phone", "ph"] };

function Door({ door, place, here, off, local, open, setOpen }: { door: DoorT; place: string; here: boolean; off: boolean; local: boolean; open: boolean; setOpen: (o: boolean) => void }) {
  const [copied, setCopied] = useState<"" | "yes" | "refused">("");
  const was = useRef(false), field = useRef<HTMLInputElement>(null);
  if (door.connected) was.current = true;
  const [title, mini] = DOORS[door.role];
  // The link signs a device in, so it is never written on the page. Only when the browser refuses to copy does it appear, selected.
  const copy = async () => {
    if (off) return;
    try { await navigator.clipboard.writeText(door.url); setCopied("yes"); setTimeout(() => setCopied(""), 2500); } catch { setCopied("refused"); }
  };
  useEffect(() => { if (copied === "refused") field.current?.select(); }, [copied]);
  // No public address: the screens open right here. Only the public server knows which devices are in, so nothing is said about that.
  // The first owner works on this very computer: straight from here, so it doesn't depend on the internet either.
  if (local || here) return <li className="dk-door"><Mini kind={mini} on /><span className="tx"><b>{title}</b><span className="dk-st">{here ? "On this laptop" : "Opens in a new tab"}</span></span><a className="btn dk-b cp" href={new URL(door.url).pathname} target="_blank" rel="noopener">Open</a></li>;
  return (
    <li className="dk-door">
      <Mini kind={mini} on={door.connected} />
      <span className="tx"><b>{title}</b><State s={door.connected ? "here" : was.current ? "quiet" : "never"} /></span>
      {copied === "refused" && <input ref={field} className="dk-link" readOnly value={door.url} aria-label={`Link for the ${title}, ${place}`} onBlur={() => setCopied("")} />}
      {door.role === "waiter" && <button className="btn dk-b" aria-expanded={open} aria-disabled={off || undefined} onClick={() => !off && setOpen(!open)}>Show code</button>}
      <button className={cx("btn dk-b cp", copied === "yes" && "done")} aria-disabled={off || undefined} onClick={() => void copy()}>
        {copied === "yes" ? <><Icon n="check" s={18} />Copied</> : copied === "refused" ? (/Mac/.test(navigator.userAgent) ? "Press Cmd C" : "Press Ctrl C") : "Copy link"}
      </button>
      {door.role === "waiter" && open && (
        <div className="pop dk-code" role="dialog" aria-label="Code for the waiter's phone">
          <div dangerouslySetInnerHTML={{ __html: door.svg }} /><b>For the waiter's phone</b><span>{place}, staff only. Closes when the phone is in.</span>
        </div>
      )}
    </li>
  );
}

/** Is /live open in another tab of this browser? */
function useWall(): Here {
  const [at, setAt] = useState(0), [now, setNow] = useState(Date.now);
  useEffect(() => {
    const c = new BroadcastChannel(WALL), t = setInterval(() => setNow(Date.now()), 2000);
    c.onmessage = () => { setAt(Date.now()); setNow(Date.now()); };
    return () => { c.close(); clearInterval(t); };
  }, []);
  // A tab in the background may only speak once a minute.
  return !at ? "never" : now - at < 70_000 ? "here" : "quiet";
}
