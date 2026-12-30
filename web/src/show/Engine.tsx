/** Kia's engine room: each promise is a scene seen from above, and you can press it. Every number here was sent by the server. */
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { BRAND } from "../brand";
import { ApiError, getToken, staffApi } from "../lib/api";
import { queryClient, useLive } from "../lib/live";
import { inr } from "../lib/money";
import type { LiveEvent, Menu, Proof } from "../lib/types";
import { At, cx, Icon, Mark, Plate, Tabletop } from "../ui/parts";
import { raw, say } from "./events";
import { useDemo } from "./parts/demo";
import "./engine.css";

type Kind = Proof["kind"];
interface EngineData { proofs: Proof[]; totals: { events: number; orders: number; movements: number }; latency: { p50_ms: number | null; p95_ms: number | null; samples: number }; rush: boolean }
interface Race { won: number; sold_out: number; errors: number; oversold: number; stock_after: number; timeline: { phone: number; ms: number; ok: boolean }[]; dish?: string }
interface Hook { deliveries: number; payments: number; duplicates_ignored: number; amount?: number; paid?: number; forged_refused?: boolean }
interface Offline { placed_while_offline: number; missed: number; replayed: number; duplicated: number; order_kept: boolean; numbers?: number[] }
interface Tenant { attempts: number; leaked: number; tries: { what: string; status: number }[] }
interface Run { state: "idle" | "run" | "done" | "fail"; proof?: Proof; error?: string; live?: boolean }
const BODY: Record<Kind, object> = { race: { phones: 50, portions: 5 }, webhook: { times: 3 }, offline: { orders: 4 }, tenant: {} };
const ORDER: Kind[] = ["race", "webhook", "offline", "tenant"];
const sec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

export default function Engine() {
  const demo = useDemo(); // signs this tab in to the demo place when there is one
  const ready = !demo.isPending || !!getToken("staff");
  useEffect(() => { document.title = `Engine room | ${BRAND}`; }, []);
  return ready ? <Room key={demo.data?.owner_token ?? "own"} /> : <div className="en en-wait" aria-label="Loading"><Mark s={48} /></div>;
}

function Room() {
  const q = useQuery({ queryKey: ["engine"], queryFn: () => staffApi<EngineData>("GET", "/engine"), refetchInterval: 10_000 });
  const menu = useQuery({ queryKey: ["menu", "belt"], queryFn: () => staffApi<Menu>("GET", "/menu"), staleTime: 300_000 });
  const [runs, setRuns] = useState<Record<Kind, Run>>({ race: { state: "idle" }, webhook: { state: "idle" }, offline: { state: "idle" }, tenant: { state: "idle" } });
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const link = useLive("staff", useCallback((e: LiveEvent) => setEvents((l) => [e, ...l].slice(0, 14)), []));

  const run = useCallback(async (kind: Kind) => {
    const put = (r: Run) => setRuns((x) => ({ ...x, [kind]: r }));
    put({ state: "run" });
    try {
      const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("No answer after 15 seconds. Try again.")), 15_000));
      const proof = await Promise.race([staffApi<Proof>("POST", `/engine/${kind}`, BODY[kind]), late]);
      put({ state: "done", proof, live: true });
      return proof;
    } catch (e) {
      put({ state: "fail", error: e instanceof ApiError || e instanceof Error ? e.message : "It didn't run. Try again." });
      return null;
    } finally { void queryClient.invalidateQueries({ queryKey: ["engine"] }); }
  }, []);
  const [all, setAll] = useState(false);
  const runAll = async () => { setAll(true); for (const k of ORDER) { const p = await run(k); await new Promise((r) => setTimeout(r, k === "race" && p ? 2400 : 1500)); } setAll(false); };
  const [flip, setFlip] = useState<boolean | null>(null);
  const rush = flip ?? q.data?.rush ?? false;
  const setRush = async () => { setFlip(!rush); try { await staffApi("POST", "/engine/rush", { on: !rush, pace: 2 }); } catch { /* the switch goes back by itself */ } await queryClient.invalidateQueries({ queryKey: ["engine"] }); setFlip(null); };
  // The last real result of each test stays on the wall after a reload, without replaying it.
  const shown = (k: Kind): Run => { if (runs[k].state !== "idle") return runs[k]; const old = q.data?.proofs.find((p) => p.kind === k); return old ? { state: "done", proof: old } : runs[k]; };
  const l = q.data?.latency, any = ORDER.some((k) => runs[k].state === "run");
  const btn = (k: Kind, first: string) => { const r = shown(k); return <button className="btn lt" disabled={any || all} aria-disabled={r.state === "run"} onClick={() => void run(k)}>{r.state === "run" ? "Running" : r.state === "idle" ? first : "Run again"}</button>; };

  return (
    <div className="en">
      <header className="en-b">
        <h1><Mark s={28} />Engine room</h1>
        <p>{q.error ? (q.error as Error).message : "Real database, real requests. Each test builds its own small restaurant, then clears it away."}</p>
        {l && l.samples > 0 && l.p50_ms != null && <><span className="f"><b className="num">{sec(l.p50_ms)}</b>phone to kitchen</span><span className="f"><b className="num">{sec(l.p95_ms ?? l.p50_ms)}</b>slowest 1 in 20</span></>}
        <button className="en-sw" role="switch" aria-checked={rush} onClick={() => void setRush()}>Saturday rush<span className="sw" aria-checked={rush} /></button>
        <button className="btn" disabled={any || all} aria-disabled={any || all} onClick={() => void runAll()}>{all ? "Running" : "Run all four"}</button>
      </header>
      <div className="en-m">
        <RaceTest r={shown("race")} btn={btn("race", "Let them order")} />
        <HookTest r={shown("webhook")} btn={btn("webhook", "Send it 3 times")} />
        <OfflineTest r={shown("offline")} btn={btn("offline", "Cut the Wi-Fi")} foods={menu.data?.items.map((i) => i.img) ?? []} />
        <TenantTest r={shown("tenant")} btn={btn("tenant", "Let it try")} />
      </div>
      <Belt events={events} total={q.data?.totals.events ?? null} link={link} foods={menu.data?.items.map((i) => i.img) ?? []} />
      <Link className="en-x" to="/live">Back to the restaurant</Link>
    </div>
  );
}

function Head({ title, sub, btn }: { title: string; sub: string; btn: ReactNode }) { return <div className="tt-h"><span><h2>{title}</h2><p>{sub}</p></span>{btn}</div>; }
const Foot = ({ r, idle, run, children }: { r: Run; idle: string; run: string; children?: ReactNode }) => (
  <p className={cx("ft", (r.state === "fail" || r.proof?.ok === false) && "bad")} aria-live="polite">{r.state === "idle" ? idle : r.state === "run" ? run : r.state === "fail" ? r.error : children}</p>
);

/** n places evenly round a rounded square (Kia's ringPts). */
function ring(n: number, w: number, r: number, off: number): [number, number][] {
  const W = w + off * 2, R = r + off, st = W - 2 * R, arc = (Math.PI * R) / 2, per = 4 * (st + arc);
  return Array.from({ length: n }, (_, i) => {
    let d = ((i + 0.5) * per) / n, k = 0;
    while (d > st + arc) { d -= st + arc; k++; }
    let x = R + d, y = 0;
    if (d >= st) { const a = (d - st) / R; x = R + st + Math.sin(a) * R; y = R - Math.cos(a) * R; }
    for (let j = 0; j < k; j++) [x, y] = [W - y, x];
    return [x - off, y - off];
  });
}
const CAKE: [number, number][] = [[33, 33], [67, 33], [50, 50], [33, 67], [67, 67]];
const TW = 324, REPLAY = 1100;

function RaceTest({ r, btn }: { r: Run; btn: ReactNode }) {
  const x = r.proof?.result as unknown as Race | undefined, done = r.state === "done" && !!x;
  const phones = Math.max(50, x?.timeline.length ?? 50), pts = useMemo(() => ring(phones, TW, TW * 0.15, 60), [phones]);
  // The replay: the order the database answered in, slowed so an eye can follow it.
  const plan = useMemo(() => {
    const t = [...(x?.timeline ?? [])].sort((a, b) => a.ms - b.ms), m = new Map<number, { at: number; ok: boolean; win: number }>(), low = Math.min(...t.map((q) => q.phone));
    let w = 0; t.forEach((q, i) => m.set(q.phone - (Number.isFinite(low) ? low : 0), { at: (i / Math.max(1, t.length)) * REPLAY, ok: q.ok, win: q.ok ? w++ : -1 }));
    return { m, ms: t.length ? Math.max(...t.map((q) => q.ms)) : 0 };
  }, [x]);
  const slow = plan.ms ? REPLAY / plan.ms : 1, speed = slow > 1.4 ? `${Math.round(slow)} times slower` : slow < 0.7 ? `${Math.round(1 / slow)} times faster` : "at that speed";
  const num = (v: number | undefined, t: string, bad = false) => <span className={cx(!done && "q", bad && "bad")}><b className="num">{done ? v : "?"}</b>{t}</span>;
  const lim = (v: number) => Math.max(38, Math.min(TW - 38, v));
  // Each winner's plate lands at the table edge nearest to the phone, but never on top of another one: five must look like five.
  const spots = useMemo(() => {
    const s = pts.flatMap((p, i) => (plan.m.get(i)?.ok ? [{ i, x: lim(p[0]), y: lim(p[1]) }] : []));
    for (let n = 0; n < 60; n++) for (const a of s) for (const b of s) {
      if (a.i >= b.i) continue;
      const dx = b.x - a.x || 0.5, dy = b.y - a.y || 0.5, d = Math.hypot(dx, dy), push = (68 - d) / 2 / d;
      if (push > 0) { a.x = lim(a.x - dx * push); a.y = lim(a.y - dy * push); b.x = lim(b.x + dx * push); b.y = lim(b.y + dy * push); }
    }
    return new Map(s.map((q) => [q.i, q]));
  }, [pts, plan]);
  const sold = x?.won ?? 0, left = Math.max(0, 5 - sold);
  return (
    <section className={cx("en-t a", r.live === undefined && "still")}>
      <Head title="50 phones want the last 5 pizzas" sub="All of them tap Order in the same instant." btn={btn} />
      <div className="rush" key={r.proof?.id ?? r.state} role="img" aria-label={done ? `${x!.won} phones got one, ${x!.sold_out} were told it just sold out.` : "50 phones round one table with 5 plates."}>
        <Tabletop w={TW}>{CAKE.map((c, i) => <At key={i} x={c[0]} y={c[1]}><Plate img="/food/margherita.webp" size={64} c={done && i >= left ? "ghost" : ""} /></At>)}</Tabletop>
        {pts.map((p, i) => {
          const h = done ? plan.m.get(i) : undefined, cls = r.state === "run" ? "go" : !done ? "" : h?.ok ? "win" : h ? "no" : "";
          return <i key={i} className={cx("s", cls)} style={{ left: p[0] + 60, top: p[1] + 60, "--dl": r.state === "run" ? `${(i * 37) % 50}ms` : `${h?.at ?? 0}ms` } as CSSProperties} />;
        })}
        {done && pts.map((_, i) => { const h = plan.m.get(i), at = spots.get(i); if (!h?.ok || !at) return null; const c = CAKE[h.win % 5]!, gx = at.x, gy = at.y; return <span key={i} className="got" style={{ left: gx + 60, top: gy + 60, "--dl": `${h.at + h.win * 60}ms`, "--fx": `${(c[0] / 100) * TW - gx}px`, "--fy": `${(c[1] / 100) * TW - gy}px` } as CSSProperties}><Plate img="/food/margherita.webp" size={62} /></span>; })}
      </div>
      <div className="res">{num(x?.won, x?.won === 1 ? "phone got one" : "phones got one", done && x!.won !== 5)}{num(x?.sold_out, "were told “just sold out”")}{num(x?.oversold, "sold twice", done && x!.oversold > 0)}</div>
      <Foot r={r} idle="Each circle is one phone. Amber is waiting, green got a pizza." run="50 orders are at the door.">
        {x && (x.won !== 5 ? `${x.won} phones got one. It should be 5.` : <>Took {sec(plan.ms || r.proof!.ms)}.{r.live && ` Shown ${speed}, in the order the database answered.`}{x.errors > 0 && ` ${x.errors} ${x.errors === 1 ? "phone" : "phones"} got no answer.`}{!r.live && ` Last run ${when(r.proof!.at)}.`}</>)}
      </Foot>
    </section>
  );
}
const when = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** Three rows: the words and the button on the left, the scene on the right. */
function Row({ r, title, idle, run, btn, children, done }: { r: Run; title: ReactNode; idle: string; run: string; btn: ReactNode; children: ReactNode; done: ReactNode }) {
  const bad = r.state === "fail" || r.proof?.ok === false;
  return (
    <section className={cx("en-t r", !r.live && "still")}>
      <div className="lx"><h2>{title}</h2><p className={cx(bad && "bad")} aria-live="polite">{r.state === "idle" ? idle : r.state === "run" ? run : r.state === "fail" ? r.error : <>{done}{!r.live && ` Last run ${when(r.proof!.at)}.`}</>}</p>{btn}</div>
      {children}
    </section>
  );
}

function HookTest({ r, btn }: { r: Run; btn: ReactNode }) {
  const x = r.proof?.result as unknown as Hook | undefined, done = r.state === "done" && !!x, sum = x?.amount ?? x?.paid;
  return (
    <Row r={r} btn={btn} title={<>One payment,<br />sent 3 times</>} idle="Payment companies resend when they're unsure." run="Sending the same message three times."
      done={x && (x.payments !== 1 ? `${x.payments} payments saved. It should be 1.` : <><b>1 payment saved, {x.duplicates_ignored} repeats ignored.</b>{x.forged_refused && " A forged one was refused."}</>)}>
      <div className="slips" key={r.proof?.id ?? r.state}>
        {[0, 1, 2].slice(0, x?.deliveries ?? 3).map((i) => { const ok = done && i < x!.payments; return (
          <div key={i} className={cx("slw", r.state !== "idle" && "in-s", ok && "ok")} style={{ "--dl": `${i * 260}ms` } as CSSProperties}>
            <div className={cx("slip", done && !ok && "rep")}><b className="num">{sum != null ? inr(sum) : ["1st", "2nd", "3rd"][i]}</b>{sum != null ? "UPI, signed" : "same message"}</div>
            <span>{!done ? ["1st copy", "2nd copy", "3rd copy"][i] : ok ? "Accepted" : "Seen it. Ignored"}</span>
          </div>); })}
        <div className="bill1"><span className={cx("pl rim", done && r.proof!.ok && "ready")} style={{ "--s": "82px" } as CSSProperties}>{done && r.proof!.ok && <span className="ring" />}</span>{done ? (x!.payments === 1 ? "Paid once" : `Paid ${x!.payments} times`) : "The bill"}</div>
      </div>
    </Row>
  );
}

function OfflineTest({ r, btn, foods }: { r: Run; btn: ReactNode; foods: string[] }) {
  const x = r.proof?.result as unknown as Offline | undefined, done = r.state === "done" && !!x, n = Math.min(4, x?.placed_while_offline ?? 4), out = x?.placed_while_offline ?? 0, lost = Math.max(0, out - (x?.replayed ?? 0));
  const img = (i: number) => foods[(i * 3) % Math.max(1, foods.length)] ?? "/food/margherita.webp";
  return (
    <Row r={r} btn={btn} title="The kitchen screen loses its Wi-Fi" idle="Orders keep coming. Then we let it back in." run={`Offline. ${n} orders are waiting for the screen.`}
      done={x && (lost > 0 ? `${lost} ${lost === 1 ? "order is" : "orders are"} missing.` : <><b>{out} missed, {x.replayed} caught up, {lost} lost.</b>{x.order_kept && " In the same order."}{x.duplicated > 0 && ` ${x.duplicated} came twice.`}</>)}>
      <div className="rails" key={r.proof?.id ?? r.state}>
        {Array.from({ length: n + 2 }, (_, i) => { const miss = i > 1, k = i - 2, cls = !miss ? "" : r.state === "idle" || r.state === "fail" ? "nil" : r.state === "run" ? "wait" : k < x!.replayed ? "back" : "wait"; return (
          <div key={i} className={cx("mt", cls)} style={{ "--dl": `${k * 110}ms` } as CSSProperties}><b className="num">{miss ? x?.numbers?.[k] ?? `+${k + 1}` : done ? "\u2713" : "On"}</b><Plate img={img(i)} size={48} />{i === 2 && <i className="cut" style={{ left: -5.5 }} />}</div>); })}
      </div>
    </Row>
  );
}

/** What the tries really covered, in a few words. */
const DOORS = [["cart", "carts"], ["order", "orders"], ["bill", "bills"], ["menu", "menus"], ["dish", "dishes"], ["kitchen", "kitchen"], ["sales", "sales"], ["stock", "stock"], ["staff", "staff"]] as const;
const doors = (tries: Tenant["tries"]) => { const l = DOORS.filter(([k]) => tries.some((t) => t.what.toLowerCase().includes(k))).map(([, w]) => w).slice(0, 5).join(", "); return l.charAt(0).toUpperCase() + l.slice(1); };
function TenantTest({ r, btn }: { r: Run; btn: ReactNode }) {
  const x = r.proof?.result as unknown as Tenant | undefined, done = r.state === "done" && !!x;
  const n = Math.min(30, x?.attempts ?? 12), through = (i: number) => done && i < x!.leaked; // the server says what leaked, a polite empty answer is not a leak
  return (
    <Row r={r} btn={btn} title="Another restaurant tries to look in" idle="It has a real login, just not for this place." run="Trying every door."
      done={x && (x.leaked > 0 ? `${x.leaked} ${x.leaked === 1 ? "try" : "tries"} got through.` : <span title={x.tries.map((t) => `${t.what}: ${t.status}`).join("\n")}><b>{x.attempts} tries, 0 got through.</b> {doors(x.tries)}.</span>)}>
      <div className="wallx" style={{ padding: "0 6px" }} key={r.proof?.id ?? r.state}>
        <span className="rm c-bakery"><Plate img="/food/croissant.webp" size={76} /></span>
        {r.state !== "idle" && r.state !== "fail" && <span className={cx("hit", r.state === "run" && "go")}>{Array.from({ length: n }, (_, i) => <i key={i} className={through(i) ? "through" : ""} style={{ "--dl": `${i * 45}ms` } as CSSProperties} />)}</span>}
        <i className="bar" /><span className="rm c-pizza"><Plate img="/food/farmhouse.webp" size={84} /></span>
      </div>
    </Row>
  );
}

/** Kia's sushi belt. It moves when something really happens and stands still when nothing does. */
function Belt({ events, total, link, foods }: { events: LiveEvent[]; total: number | null; link: string; foods: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const line = useRef<HTMLDivElement>(null);
  const top = events[0]?.id;
  useEffect(() => { if (!top || matchMedia("(prefers-reduced-motion:reduce)").matches) return; line.current?.animate([{ transform: "translateX(-232px)" }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.3,0,.1,1)" }); }, [top]);
  const pop = events.find((e) => e.id === open), at = events.findIndex((e) => e.id === open);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  return (
    <div className="belt">
      <div className="bh"><b>Live events</b><span>{link === "offline" ? "Reconnecting. It will ask for what it missed." : "Newest on the left. Tap one to see exactly what was sent."}</span>{(top ?? total) != null && <span className="num" style={{ marginLeft: "auto" }}>{top ? `Event ${top.toLocaleString("en-IN")}` : `${total!.toLocaleString("en-IN")} so far`}</span>}</div>
      <div className="tr">
        <div className="ln" ref={line} role="log" aria-live="off">
          {events.map((e) => { const s = say(e), food = foods[e.id % Math.max(1, foods.length)]; return (
            <button key={e.id} className="ev" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>
              {s.plate === "food" && food ? <Plate img={food} size={72} /> : <span className="ip"><span className="pl rim" style={{ "--s": "72px" } as CSSProperties} />{s.icon && <Icon n={s.icon} s={28} />}</span>}
              <span><b>{s.title}</b><small>{s.sub}</small></span>
            </button>); })}
          {!events.length && <span className="calm">Quiet right now. Switch on the Saturday rush, or order something on a phone.</span>}
        </div>
      </div>
      {pop && <div className="raw" style={{ left: Math.min(innerWidth - 470, 32 + 232 * at) }}><b style={{ fontSize: 17, fontWeight: 720 }}>What was sent</b><pre>{raw(pop)}</pre></div>}
    </div>
  );
}
