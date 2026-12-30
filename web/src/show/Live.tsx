import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { BRAND } from "../brand";
import { api, ApiError, staffApi } from "../lib/api";
import { queryClient, useLive } from "../lib/live";
import { inr } from "../lib/money";
import type { Bill, Floor, Guest, GuestState, LiveEvent, Order } from "../lib/types";
import { cx, Mark } from "../ui/parts";
import { hello, next, type Stage } from "./director";
import { as, enter, fetchDemo, useDemo, type Demo } from "./parts/demo";
import { Screens } from "./Screens";
import { Wall, type Fact, type Party } from "./Wall";
import "./wall.css";

/** Keys 1 to 5: the tablecloth trick. Another place, the same software. */
const PLACES = [["pizza", "Same software, back to pizza."], ["bakery", "Same software, now a bakery."], ["cafe", "Same software, now a caf\u00e9."], ["family", "Same software, now a family restaurant."], ["fine", "Same software, now fine dining."]] as const;
export interface Pull { cls: string; line: string; at: number }

export default function Live() {
  const first = useDemo();
  const [other, setOther] = useState<Demo | null>(null);
  const [pull, setPull] = useState<Pull | null>(null);
  const d = other ?? first.data;
  const cloth = useRef("c-pizza"), busy = useRef(false), slug = useRef("");
  useEffect(() => { document.title = `Live | ${BRAND}`; }, []);
  useEffect(() => { // the event desk shows whether this wall is open
    const c = new BroadcastChannel("bundels.wall"), here = () => c.postMessage(1), t = setInterval(here, 5000);
    here();
    return () => { clearInterval(t); c.close(); };
  }, []);
  const change = useCallback(async (n: number) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const all = await queryClient.fetchQuery({ queryKey: ["places"], queryFn: () => api<{ slug: string; preset: string }[]>("none", "GET", "/staff/places"), staleTime: 60_000 });
      const to = all.find((p) => p.preset === PLACES[n]![0])?.slug;
      if (!to) return;
      const next = await fetchDemo(to), old = cloth.current;
      // Everything of the next place is in the kitchen before the cloth goes.
      await Promise.all([
        queryClient.fetchQuery({ queryKey: ["session", next.guest_token], queryFn: () => as<GuestState>(next.guest_token, "GET", "/g/state") }),
        ...([["kitchen", "/kitchen"], ["floor", "/floor"], ["owner", "/owner/today"]] as const).map(([k, path]) => queryClient.prefetchQuery({ queryKey: [k, next.owner_token], queryFn: () => as(next.owner_token, "GET", path) })),
      ]);
      slug.current = to;
      enter(next);
      setPull({ cls: old, line: PLACES[n]![1], at: Date.now() });
      setOther(next);
    } catch (e) { console.warn("tablecloth:", (e as Error).message); } finally { busy.current = false; }
  }, []);
  if (!d) {
    const off = first.error instanceof ApiError && first.error.status === 404;
    return (
      <div className="lgate"><div><Mark s={56} />
        {first.error ? <><b>{off ? "There is no demo restaurant on this server" : "The restaurant isn't answering yet"}</b><p>{off ? "The live view needs one that is running." : (first.error as Error).message}</p><button className="btn" onClick={() => void first.refetch()}>Try again</button>{first.error instanceof ApiError && first.error.status === 409 && <button className="btn lt" style={{ marginLeft: 10 }} onClick={() => void api("none", "POST", "/demo/reset").catch(() => {}).then(() => first.refetch())}>Start the evening again</button>}</> : <b>Opening the restaurant</b>}
      </div></div>
    );
  }
  const again = async () => { if (!slug.current) return void (await first.refetch()); const n = await fetchDemo(slug.current).catch(() => null); if (n) { enter(n); setOther(n); } };
  return <Show key={d.guest_token + d.owner_token} demo={d} pull={pull} change={change} again={again} setCloth={(c) => { cloth.current = c; }} />;
}

/** Newest order at our table decides the picture. Read from the state, so a reload shows the same thing. */
function stageOf(g: Party): Stage {
  if (g.bill?.status === "paid") return "paid";
  const o = [...g.orders].reverse().find((x) => x.status !== "cancelled");
  const lines = o?.lines.filter((l) => l.status !== "cancelled") ?? [];
  if (o && lines.length && lines.some((l) => l.status !== "served")) {
    if (lines.some((l) => l.status === "ready")) return "ready";
    return lines.some((l) => l.status === "cooking") ? "cook" : "placed";
  }
  if (g.choosing) return "cart";
  return o ? "served" : "idle";
}
const ours = (g: GuestState): Party => ({ table: g.table.number, guests: g.guests, choosing: g.cart.length > 0, orders: g.orders, bill: g.bill });
const COUNT = ["", "One guest", "Two friends", "Three friends", "Four friends"];
const span = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

function useNow(ms: number) { const [n, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

/** Kia's words. The fact on the right is measured, or it is not there. */
function words(stage: Stage, g: Party, x: { now: number; reach: number | null; readyAt: number | null; servedAt: number | null; paid: number | null; burst: number; held: boolean }): { line: string; fact: Fact | null } {
  const o = [...g.orders].reverse().find((a) => a.status !== "cancelled"), n = g.guests.length;
  switch (stage) {
    case "idle": return { line: "Scan the code and sit down with us.", fact: null };
    case "cart": return { line: `${n > 4 ? `${n} people` : COUNT[Math.max(1, n)]}, one table, one order.`, fact: n > 1 ? { big: String(n), small: "phones, one shared order" } : null };
    case "placed": if (o?.status === "held") return { line: "A new table ordered. The waiter says hello first.", fact: null };
      return { line: x.burst > 3 ? `${x.burst} orders just reached the kitchen.` : "Ordered. The kitchen already has it.", fact: x.reach != null ? { big: `${(x.reach / 1000).toFixed(2)} s`, small: x.held ? "from hello to kitchen" : "from phone to kitchen" } : null };
    case "cook": { const eta = Math.max(0, ...(o?.lines ?? []).map((l) => (l.eta ? Date.parse(l.eta) : 0))), m = Math.ceil((eta - x.now) / 60_000); return { line: "Cooking, and the table can watch.", fact: m > 0 ? { big: `${m} min`, small: "until the last dish" } : null }; }
    case "ready": return { line: "Hot food on the pass. The waiter knows first.", fact: x.readyAt ? { big: span(x.now - x.readyAt), small: "on the pass" } : null };
    case "served": { const ms = x.servedAt && o ? x.servedAt - Date.parse(o.created_at) : 0; return { line: "Served. Nobody had to ask.", fact: ms > 0 ? { big: ms >= 90_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`, small: "from order to table" } : null }; }
    case "paid": return { line: "Paid. Tonight grew by one plate.", fact: x.paid ? { big: `+${inr(x.paid)}`, small: "to tonight's sales" } : null };
  }
}

interface Seated { guest: Guest; table: number; session: number; at: number }
const PRACTICE = "Zoya"; // the guest GET /demo seats for the wall's own phone
/** Outside the component: a reset gives us new tokens and builds the wall anew while its guests are still pouring in. */
const crowd = { joins: [] as number[], muted: 0 };
function Show({ demo, pull, change, again, setCloth }: { demo: Demo; pull: Pull | null; change: (n: number) => Promise<void>; again: () => Promise<void>; setCloth: (c: string) => void }) {
  const O = demo.owner_token;
  const now = useNow(1000);
  const [view, setView] = useState<"wall" | "screens">(() => (location.hash === "#screens" ? "screens" : "wall"));
  const q = useQuery({ queryKey: ["session", demo.guest_token], queryFn: () => as<GuestState>(demo.guest_token, "GET", "/g/state"), retry: false, refetchInterval: 20_000 });
  const cards = useQuery({ queryKey: ["cards", O], queryFn: () => staffApi<{ tables: { number: number; url: string; svg: string }[] }>("GET", `/setup/qr?base=${encodeURIComponent(location.origin)}`), staleTime: Infinity });
  const kept = useRef<GuestState | null>(null); // when the bill is paid the session closes and its token stops working: the last picture stays
  if (q.data) kept.current = q.data;
  const g = q.data ?? kept.current;
  const home = g?.table.number ?? 7;

  // Judges sit wherever the visit code seats them. The wall follows the table that ordered last and comes back to ours when it has paid.
  const [follow, setFollow] = useState<number | null>(null);
  const T = follow ?? home;
  const floor = useQuery({ queryKey: ["floor", O], queryFn: () => staffApi<Floor>("GET", "/floor"), refetchInterval: 15_000 }).data;
  const theirs = floor?.tables.find((t) => t.number === follow);
  const tab = useQuery({ queryKey: ["floor", O, "tab", theirs?.id], queryFn: () => staffApi<{ bill: Bill | null; orders: Order[] }>("GET", `/floor/tables/${theirs!.id}/bill`), enabled: !!theirs });
  const away = useRef<Party | null>(null);
  if (theirs && tab.data) away.current = { table: theirs.number, guests: theirs.guests, choosing: theirs.state === "choosing", orders: tab.data.orders, bill: tab.data.bill };
  const party: Party | null = follow != null && away.current?.table === follow ? away.current : g ? ours(g) : null;
  useEffect(() => { if (g) setCloth(g.restaurant.theme.cls); }, [g, setCloth]);

  // Everyone who came in through the code since this wall opened: they sit round it, and the picture may follow their tables.
  // Kept for this tab, so a reload or a new practice guest doesn't empty the chairs.
  const store = `ros.wall.${demo.place}`;
  const [came, setCame] = useState<Seated[]>(() => { try { return (JSON.parse(sessionStorage.getItem(store) ?? "[]") as Seated[]).filter((x) => Date.now() - x.at < 3 * 3_600_000); } catch { return []; } });
  useEffect(() => sessionStorage.setItem(store, JSON.stringify(came)), [store, came]);
  // Where the code leads can change while the wall is open: sharing starts, a table fills up.
  const door = useQuery({ queryKey: ["door", demo.place], queryFn: () => fetchDemo(demo.place), initialData: demo, initialDataUpdatedAt: Date.now, refetchInterval: 10_000 }).data;

  const [mark, setMark] = useState<{ reach: number | null; held: boolean; readyAt: number | null; servedAt: number | null }>({ reach: null, held: false, readyAt: null, servedAt: null });
  const [paid, setPaid] = useState<{ net: number; at: number } | null>(null);
  const [last, setLast] = useState<LiveEvent | null>(null);
  const burst = useRef<number[]>([]);
  const quiet = useRef(Date.now());
  const [auto, setAuto] = useState(false);
  const busy = useRef(false);
  const who = useRef({ session: g?.session, T, party, came });
  who.current = { session: g?.session, T, party, came };

  const onEvent = useCallback((e: LiveEvent) => {
    const p = e.payload as { table?: number; session?: number; guest?: Guest; visitor?: boolean; held_for?: string; paid_in_full?: boolean; status?: string };
    setLast(e);
    if (e.type === "order.placed") burst.current = [...burst.current.filter((t) => Date.now() - t < 4000), Date.now()];
    const now = who.current;
    if (e.type === "session.joined" && p.guest && p.table != null) {
      // A reset fills the whole room in one go. Real people come through the door one after another.
      crowd.joins = [...crowd.joins.filter((t) => Date.now() - t < 700), Date.now()];
      if (crowd.joins.length > 4) { crowd.muted = Date.now() + 1500; setCame((l) => l.filter((x) => Date.now() - x.at > 1500)); }
      // The audience is whoever the shared code seated, and whoever joins them. Not our practice guest, not a preview on another table.
      const audience = p.guest.name !== PRACTICE && (p.visitor || now.came.some((x) => x.session === p.session));
      if (!audience || Date.now() < crowd.muted) return;
      const seat = { guest: p.guest, table: p.table, session: p.session ?? 0, at: Date.now() };
      void queryClient.invalidateQueries({ queryKey: ["door"] }); // was that the last chair? Then the code leads to the next table
      setCame((l) => (l.some((x) => x.guest.id === seat.guest.id) ? l : [...l, seat]));
      quiet.current = Date.now();
      setAuto(false); // a real person sat down: the practice order stops at once
    }
    // The newest order of the audience's tables moves the picture there. The room's own evening goes on around it.
    if (e.type === "order.placed" && p.table != null) {
      // By visit, not by table number: judges can sit down at the very table that has just paid.
      const mine = p.session === now.session, session = now.came.some((x) => x.session === p.session) ? p.session : undefined;
      if (mine || session) { setPaid(null); setFollow(mine ? null : p.table); now.T = p.table; }
      // Nobody should wait on stage for a hello: the wall says it after 4 s, unless a waiter was faster. Only for people who came through the code.
      if (session && p.held_for === "first_order") setTimeout(() => void hello(demo, session), 4000);
    }
    if (p.table !== who.current.T) return;
    quiet.current = Date.now();
    if ((e.type === "order.placed" && !p.held_for) || e.type === "order.accepted") {
      // from the server's commit until this screen has drawn it
      void queryClient.invalidateQueries({ queryKey: ["kitchen"] }).then(() => requestAnimationFrame(() => { const ms = Date.now() - Date.parse(e.at); setMark({ reach: ms > 0 && ms < 5000 ? ms : null, held: e.type === "order.accepted", readyAt: null, servedAt: null }); }));
    }
    if (e.type === "line.status" && p.status === "ready") setMark((m) => ({ ...m, readyAt: Date.parse(e.at) }));
    if (e.type === "line.status" && p.status === "served") setMark((m) => ({ ...m, servedAt: Date.parse(e.at) }));
    if (e.type === "payment.confirmed" && p.paid_in_full) { const b = who.current.party?.bill; setPaid({ net: b ? b.subtotal - b.discount : 0, at: Date.now() }); }
  }, [demo]);
  const link = useLive("staff", onEvent);
  useLive("guest", onEvent);

  // The kitchen on this wall is a kitchen screen like any other: it says it is there every 5 s, unless the presenter cuts it.
  const [cut, setCut] = useState(false);
  const wasCut = useRef(false);
  useEffect(() => {
    if (cut || wasCut.current) void as(demo.kitchen_token, "POST", "/kitchen/heartbeat", { offline: cut }).catch(() => {});
    wasCut.current = cut;
    if (cut || view === "screens") return;
    const beat = (body = {}) => as(demo.kitchen_token, "POST", "/kitchen/heartbeat", body).catch(() => {});
    // Opening the wall connects its kitchen, also when it was reloaded in the middle of a cut. Then read the floor again: it was asked before we said hello.
    void beat({ offline: false }).then(() => queryClient.invalidateQueries({ queryKey: ["floor"] }));
    const t = setInterval(() => void beat(), 5000);
    return () => clearInterval(t);
  }, [cut, demo, view]);

  const stage: Stage = paid ? "paid" : party ? stageOf(party) : "idle";
  // After a paid evening the table is cleaned and the next guests sit down: new session, new token.
  useEffect(() => {
    if (!paid || !kept.current) return;
    const table = who.current.T, state = kept.current;
    const t = setTimeout(() => void next(demo, "paid", state, table).catch(() => {}).then(again).then(() => { setPaid(null); setFollow(null); }), 12_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid]);
  // The evening was started again somewhere else: our guest is gone, so sit down anew.
  useEffect(() => {
    if (!(q.error instanceof ApiError) || q.error.status !== 401 || paid) return;
    const t = setTimeout(() => { setCame([]); void again(); }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.errorUpdatedAt]);

  const step = useCallback(async () => {
    if (busy.current || !kept.current) return;
    const me = kept.current.me.id;
    if (who.current.came.some((x) => x.guest.id === me)) return setAuto(false); // the wall's phone stands for a real guest now: never order or pay in their name
    busy.current = true;
    try { setFollow(null); await next(demo, stageOf(ours(kept.current)), kept.current, home); await q.refetch(); } catch (e) { console.warn("practice order:", (e as Error).message); setAuto(false); } finally { busy.current = false; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, home]);
  useEffect(() => { if (!auto) return; const t = setTimeout(() => void step(), stage === "idle" ? 400 : 4200); return () => clearTimeout(t); }, [auto, stage, step]);
  useEffect(() => { if (!auto && view === "wall" && stage === "idle" && follow == null && (g?.guests.length ?? 0) <= 1 && !came.length && now - quiet.current > 25_000 && Number(sessionStorage.getItem(store + ".rounds")) < 2) {
      // Twice, then the wall waits. Every round really cooks, and a wall left alone all morning must not sell out the pizzas before the judges come.
      sessionStorage.setItem(store + ".rounds", String(Number(sessionStorage.getItem(store + ".rounds")) + 1));
      quiet.current = Date.now();
      setAuto(true);
    } }, [now, auto, stage, g, view, follow, came, store]);

  const reset = useCallback(async () => { setAuto(false); sessionStorage.removeItem(store + ".rounds"); crowd.muted = Date.now() + 8000; await as(demo.owner_token, "POST", "/demo/reset").catch(() => {}); crowd.muted = Date.now() + 1200; quiet.current = Date.now(); setCame([]); setFollow(null); setPaid(null); await again(); await queryClient.invalidateQueries(); }, [demo, again]);
  const engine = useQuery({ queryKey: ["engine", O], queryFn: () => staffApi<{ rush: boolean }>("GET", "/engine") });
  const rush = async () => { await staffApi("POST", "/engine/rush", { on: !engine.data?.rush, pace: 2 }).catch(() => {}); void queryClient.invalidateQueries({ queryKey: ["engine"] }); };
  // Real people at the tables: ask first, a second R (or tap) confirms.
  const [sure, setSure] = useState(0);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(0), 6000); return () => clearTimeout(t); }, [sure]);
  const askReset = () => { if (came.length && !sure) return setSure(came.length); setSure(0); void reset(); };
  // Presenter keys. The phone on the wall takes the focus, so its frame hands them up (never while someone types in it).
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    const el = e.target as HTMLElement | null, on = (sel: string) => typeof el?.closest === "function" && !!el.closest(sel);
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || on("input,textarea,select,[contenteditable]")) return;
    const k = e.key.toLowerCase();
    if (k === " " && !on("button,a")) { e.preventDefault(); setAuto(false); void step(); }
    if (k === "r") askReset();
    if (k === "o") setCut((c) => !c);
    if (k === "s") void rush();
    if (k === "v") setView((v) => (v === "wall" ? "screens" : "wall"));
    if (k >= "1" && k <= "5") void change(+k - 1);
  };
  const key = useCallback((e: KeyboardEvent) => onKey.current(e), []);
  useEffect(() => { addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, [key]);
  // A caption stays at least 1.8 s. If things pile up, the newest wins, never a backlog.
  const trick = sure ? { line: `${sure} ${sure === 1 ? "guest is" : "guests are"} seated. Start the evening again?`, fact: { big: "R", small: "once more to confirm" } } : pull && now - pull.at < 3600 ? { line: pull.line, fact: { big: "0", small: "lines of code changed" } } : null;
  const want = trick ?? (party ? words(stage, party, { now, reach: mark.reach, held: mark.held, readyAt: mark.readyAt, servedAt: mark.servedAt, paid: paid?.net ?? null, burst: burst.current.filter((t) => now - t < 4000).length }) : { line: "Opening the restaurant", fact: null });
  const shown = useRef({ ...want, at: 0 });
  if (want.line !== shown.current.line ? now - shown.current.at >= 1800 || !shown.current.at : true) shown.current = { ...want, at: want.line === shown.current.line ? shown.current.at : Date.now() };

  const card = cards.data?.tables.find((t) => t.number === home);
  const seated = came.length ? [...(g?.guests.length === 1 ? [] : g?.guests ?? []), ...came.map((c) => c.guest)] : party?.guests ?? [];
  const joined = [...new Map(seated.map((x) => [x.id, x])).values()]; // someone at our own table came in through the code too
  const code = door.visit_svg ?? card?.svg ?? null;
  const typed = door.visit_url.replace(/^https?:\/\//, ""), local = /^(localhost|127\.)/.test(typed);
  const phone = useMemo(() => `/t/${demo.qr}#token=${encodeURIComponent(demo.guest_token)}`, [demo]);
  return (
    <Stage1080>
      {!g || !party ? <div className="lgate"><div><Mark s={56} /><b>{q.error ? (q.error as Error).message : "Opening the restaurant"}</b></div></div>
        : view === "wall" ? <Wall demo={demo} party={party} home={follow == null ? home : 0} place={g.restaurant} joined={joined} qr={code} address={local ? "" : typed} pull={pull && Date.now() - pull.at < 1500 ? pull.cls : null} stage={stage} line={shown.current.line} fact={shown.current.fact} practice={auto} cut={cut} now={now} phone={phone} onKey={key} />
        : <Screens demo={demo} phone={phone} line={shown.current.line} fact={shown.current.fact} event={last} table={T} stage={stage} />}
      <Bar offline={link === "offline"}>
        {local && <span className="tag w" role="status">This code only opens on this computer. Start ./start.sh for phones</span>}
        <button className="btn lt" onClick={() => { setAuto(false); void step(); }}>Next step</button>
        <button className="btn lt" aria-pressed={auto} onClick={() => setAuto(!auto)}>{auto ? "Stop" : "Play an order"}</button>
        <button className="btn lt" aria-pressed={!!engine.data?.rush} onClick={() => void rush()}>Saturday rush</button>
        <button className="btn lt" aria-pressed={cut} onClick={() => setCut(!cut)}>{cut ? "Reconnect kitchen" : "Cut the kitchen"}</button>
        <button className="btn lt" onClick={() => setView(view === "wall" ? "screens" : "wall")}>{view === "wall" ? "Real screens" : "The wall"}</button>
        <button className="btn lt" onClick={askReset}>{sure ? "Yes, start again" : "Reset"}</button>
        <Link className="btn" to="/engine">Engine room</Link>
      </Bar>
    </Stage1080>
  );
}

/** 1920 x 1080 on any projector, one transform. */
function Stage1080({ children }: { children: React.ReactNode[] }) {
  const [k, setK] = useState({ s: 1, x: 0, y: 0 });
  useEffect(() => {
    const fit = () => { const s = Math.min(innerWidth / 1920, innerHeight / 1080); setK({ s, x: (innerWidth - 1920 * s) / 2, y: Math.max(0, (innerHeight - 1080 * s) / 2) }); };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  return <div className="stage"><div className="fit" style={{ transform: `translate(${k.x}px,${k.y}px) scale(${k.s})` }}>{children[0]}</div>{children[1]}</div>;
}

function Bar({ children, offline }: { children: React.ReactNode; offline: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => { setOn(true); clearTimeout(t); t = setTimeout(() => setOn(false), 2600); };
    addEventListener("pointermove", wake);
    addEventListener("focusin", wake);
    return () => { removeEventListener("pointermove", wake); removeEventListener("focusin", wake); clearTimeout(t); };
  }, []);
  return <div className={cx("pbar", !on && "hide")} role="toolbar" aria-label="Presenter">{offline && <span className="tag w" role="status">Reconnecting</span>}{children}</div>;
}
