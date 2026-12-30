import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router";
import { api, ApiError, clearToken, getToken, guestApi } from "../lib/api";
import { keepBill } from "../lib/bills";
import { keepOffline, standalone, useInstall } from "../lib/install";
import { useLive } from "../lib/live";
import type { Guest as Person, GuestState, LiveEvent, Menu, Restaurant } from "../lib/types";
import { cx, Icon, personColor, Plate } from "../ui/parts";
import { Bill, Paid } from "./bill";
import { Dish } from "./dish";
import "./css";
import { GetApp, skippedAt } from "./getapp";
import { Join, satHere, type Place } from "./join";
import { calm, Ctx, nameOf, names, themed, tick, tint, type GuestCtx, type Quick, type TellOptions } from "./lib";
import { Fits, MenuScreen } from "./menu";
import { Cooking, Table } from "./table";
import { Call, Chat, WaiterProvider } from "./waiter";

const LAST = "ros.guest.last"; // the last thing we knew, so a paid bill stays readable after the table is closed

export default function Entry() {
  const { qr = "" } = useParams();
  const [token, setTok] = useState(() => getToken("guest"));
  // Came straight from the code on the table: an old, finished visit must not greet them.
  const [scanned] = useState(() => new URLSearchParams(location.search).has("scan"));
  const [again, setAgain] = useState(false);
  useEffect(() => { if (scanned) window.history.replaceState(window.history.state, "", location.pathname); }, [scanned]);
  const place = useQuery({ queryKey: ["place", qr], queryFn: () => api<Place>("none", "GET", `/t/${encodeURIComponent(qr)}`), refetchInterval: token ? false : 4000, retry: 1 });
  const awake = useAwake();
  const session = useQuery({
    queryKey: ["session"], queryFn: () => guestApi<GuestState>("GET", "/g/state"), enabled: !!token, refetchInterval: awake ? 4_000 : 20_000,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status === 401),
  });
  const gone = session.error instanceof ApiError && session.error.status === 401;
  const [over, setOver] = useState<GuestState | null>(null);
  const seated = useRef(false), client = useQueryClient();

  useEffect(() => {
    const finished = scanned && !!session.data?.closed && !seated.current;
    if (session.data && !session.data.closed) seated.current = true;
    // Closed without a paid bill: the place was reset, or staff cleared the table.
    const cleared = !!session.data?.closed && session.data.bill?.status !== "paid";
    if (!gone && !finished && !cleared) return;
    // The table was closed while this phone was in a pocket. Keep the bill if there was one.
    try {
      const last = JSON.parse(sessionStorage.getItem(LAST) ?? "null") as { qr: string; s: GuestState } | null;
      if (!scanned && last?.qr === qr && last.s.bill?.status === "paid") setOver(last.s);
      else if ((gone || cleared) && !finished) setAgain(true);
    } catch { /* nothing kept */ }
    client.removeQueries({ queryKey: ["session"] });
    clearToken("guest");
    setTok("");
  }, [gone, qr, scanned, session.data, client]);

  const r = session.data?.restaurant ?? over?.restaurant ?? place.data?.restaurant;
  useEffect(() => { if (r) document.title = r.name; }, [r]);
  // A new visit always starts at the menu, whatever page the last one (paid, reset, cleared) ended on.
  const navigate = useNavigate();
  const sit = (t: string) => { setTok(t); void navigate(`/t/${encodeURIComponent(qr)}/menu`, { replace: true }); };

  // The installed app was put away after a finished visit: it comes back with the scanner, like a fresh start. A quick look at a message doesn't count.
  const finished = !!over || (!!session.data?.closed && session.data.bill?.status === "paid");
  useEffect(() => {
    if (!finished || !standalone()) return;
    let left = 0;
    const f = () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 10_000) void navigate("/app", { replace: true }); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [finished, navigate]);

  // Before they sit down: the app. Once per place and evening, and only where a phone can really install it.
  const kind = useInstall();
  const [past, setPast] = useState(false);
  const goPast = useCallback(() => setPast(true), []);
  const offer = !!kind && !past && !token && !over && !again && !!place.data && !skippedAt(place.data.restaurant.slug);
  useEffect(keepOffline, []);

  let body: ReactNode;
  if (over && !token) body = <App key="over" qr={qr} s={over} over />;
  else if (place.error && !place.data && !session.data) body = <Lost error={place.error} retry={() => void place.refetch()} />;
  else if (!place.data || (token && !session.data && !session.error)) body = <Boot />;
  else if (token && session.data && (session.data.table.id === place.data.table.id || satHere(qr))) body = <App key={token} qr={qr} s={session.data} />;
  else if (token && session.error && !gone) body = <Lost error={session.error} retry={() => void session.refetch()} />;
  else if (offer) body = <GetApp place={place.data} onPast={goPast} />;
  else body = <Join place={place.data} qr={qr} again={again} mine={token && session.data && !session.data.closed ? session.data : null} onIn={sit} refresh={() => void place.refetch()} />;
  return <Shell r={r}>{body}</Shell>;
}

/** A phone that was locked may hold a dead socket without knowing it. For a minute after it wakes up we also ask, so it's right at once. */
function useAwake(): boolean {
  const [awake, set] = useState(false);
  useEffect(() => {
    let slept = 0, t: ReturnType<typeof setTimeout>;
    const f = () => {
      if (document.hidden) { slept = Date.now(); return; }
      if (!slept || Date.now() - slept < 5_000) return;
      set(true);
      clearTimeout(t);
      t = setTimeout(() => set(false), 60_000);
    };
    document.addEventListener("visibilitychange", f);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", f); };
  }, []);
  return awake;
}

/** A phone-wide column. On a wide window it stands in the middle of the same tablecloth. */
function Shell({ r, children }: { r?: Restaurant; children: ReactNode }) {
  const t = r ? themed(r) : { className: "c-pizza", style: {} as CSSProperties };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (r && ref.current && window.top === window) tint(getComputedStyle(ref.current).getPropertyValue("--bg").trim()); }, [r]);
  useEffect(() => {
    // The on-screen keyboard: keep the bottom of the screen above it.
    const v = window.visualViewport;
    if (!v) return;
    const fit = () => {
      const up = window.innerHeight - v.height > 90 && v.scale < 1.05;
      ref.current?.style.setProperty("--vh", up ? `${v.height}px` : "100dvh");
      ref.current?.style.setProperty("--vy", up ? `${v.offsetTop}px` : "0px");
    };
    v.addEventListener("resize", fit);
    v.addEventListener("scroll", fit);
    return () => { v.removeEventListener("resize", fit); v.removeEventListener("scroll", fit); };
  }, []);
  return (
    <div className={cx("outer g", t.className)} style={t.style} ref={ref}>
      <main className={cx("col g", t.className)} style={t.style}>{children}</main>
    </div>
  );
}
const Boot = () => <div className="scr center" role="status" aria-label="Loading"><span className="boot-plate"><Plate size={120} /></span></div>;
function Lost({ error, retry }: { error: Error; retry: () => void }) {
  const wrong = error instanceof ApiError && error.status === 404;
  return (
    <div className="scr center pad">
      <Plate size={150} />
      <h1 className="disp" style={{ fontSize: 30, margin: "26px 0 10px" }}>{wrong ? "We don't know this code" : "We can't reach the restaurant"}</h1>
      <p className="lead" style={{ marginBottom: 22 }}>{wrong ? "Scan the code on your table again, or ask anyone who works here." : "Check your connection. If it stays like this, just call a waiter over."}</p>
      <button className="cta" onClick={retry}>Try again</button>
    </div>
  );
}

// ───────── Inside ─────────
interface Toast extends TellOptions { id: number; text: string }

function App({ qr, s, over = false }: { qr: string; s: GuestState; over?: boolean }) {
  const client = useQueryClient(), navigate = useNavigate(), loc = useLocation();
  const base = `/t/${encodeURIComponent(qr)}`;
  const menuQ = useQuery({ queryKey: ["menu"], queryFn: () => guestApi<Menu>("GET", "/menu"), enabled: !over, refetchInterval: 60_000 });
  const items = useMemo(() => new Map((menuQ.data?.items ?? []).map((i) => [i.id, i])), [menuQ.data]);
  const [quick, setQuick] = useState<Quick>({ cheap: false, fast: false });
  const [toast, setToast] = useState<Toast | null>(null);
  const [spoken, setSpoken] = useState("");
  const [fresh, setFresh] = useState<Map<number, number>>(new Map());
  const scroll = useRef<Record<string, number>>({});
  const now = useRef({ s, items, path: "" });
  now.current = { s, items, path: loc.pathname.slice(base.length + 1) };

  const tell = useCallback((text: string, o: TellOptions = {}) => {
    if (!o.quiet) setToast({ id: Date.now(), text, ...o });
    setSpoken(text);
  }, []);
  useEffect(() => {
    if (!spoken) return;
    const t = setTimeout(() => setSpoken(""), 7000);
    return () => clearTimeout(t);
  }, [spoken]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), Math.max(2800, toast.text.length * 62));
    return () => clearTimeout(t);
  }, [toast]);

  // A message belongs to the moment, not to the next screen.
  useEffect(() => setToast((t) => (t && Date.now() - t.id > 400 ? null : t)), [loc.pathname]);

  // ── Moving between screens. A tapped plate travels along where the browser can do it.
  const arrived = useRef<(() => void) | null>(null);
  const cameFrom = useRef(""), slow = useRef(false);
  useLayoutEffect(() => {
    const el = arrived.current && cameFrom.current && !loc.pathname.includes("/dish/") ? document.querySelector<HTMLElement>(`[data-dish="${cameFrom.current}"]`) : null;
    if (el) {
      el.style.viewTransitionName = "dish";
      setTimeout(() => (el.style.viewTransitionName = ""), 700);
    }
    arrived.current?.();
    arrived.current = null;
    document.querySelector<HTMLElement>(".col h1[tabindex]")?.focus({ preventScroll: true });
  }, [loc.pathname]);
  const move = useCallback((run: () => void, plate?: HTMLElement | null) => {
    if (!document.startViewTransition || calm() || slow.current) return run();
    const asked = performance.now();
    if (plate) plate.style.viewTransitionName = "dish";
    document.startViewTransition(() => new Promise<void>((done) => {
      if (performance.now() - asked > 250) slow.current = true; // this phone takes too long to prepare it: next time without
      if (plate) plate.style.viewTransitionName = "";
      arrived.current = done;
      run();
      setTimeout(done, 400);
    }));
  }, []);
  const go = useCallback<GuestCtx["go"]>((path, o) => {
    if (path.startsWith("dish/")) cameFrom.current = path.slice(5);
    const run = () => void navigate(`${base}/${path}`, { replace: o?.replace });
    if (o?.plate) move(run, o.plate as HTMLElement);
    else run();
  }, [base, navigate, move]);
  const back = useCallback(() => {
    const deep = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
    const run = () => (deep ? void navigate(-1) : void navigate(`${base}/menu`, { replace: true }));
    if (now.current.path.startsWith("dish/")) move(run);
    else run();
  }, [base, navigate, move]);

  // ── Changes
  const seq = useRef(0);
  const act = useCallback<GuestCtx["act"]>(async (method, path, body, guess) => {
    const mine = ++seq.current;
    if (guess) {
      void client.cancelQueries({ queryKey: ["session"] });
      client.setQueryData<GuestState>(["session"], (old) => {
        if (!old) return old;
        const next = structuredClone(old);
        guess(next);
        return next;
      });
    }
    try {
      const got = await guestApi<GuestState | { state: GuestState }>(method, path, body);
      const next = "state" in got ? got.state : got;
      if (mine === seq.current) client.setQueryData(["session"], next);
      return next;
    } catch (e) {
      // No internet: keep choosing. Dishes wait on this phone and go out when the line is back.
      if (e instanceof ApiError && e.code === "offline" && method === "POST" && path === "/g/cart" && guess) {
        setWaiting((q) => [...q, body]);
        return null;
      }
      void client.invalidateQueries({ queryKey: ["session"] });
      if (e instanceof ApiError && e.code === "sold_out") void client.invalidateQueries({ queryKey: ["menu"] });
      tell((e as Error).message, { tone: "bad" });
      return null;
    }
  }, [client, tell]);

  // ── What friends, the kitchen and the waiters do
  const onEvent = useCallback((e: LiveEvent) => {
    const { s, items } = now.current;
    const p = e.payload as { by?: number | string; item?: number; action?: string; guest?: Person; status?: string; state?: string; lines?: number[]; title?: string };
    const by = s.guests.find((g) => g.id === p.by), quiet = now.current.path === "cooking";
    if (e.type === "menu.availability") void client.invalidateQueries({ queryKey: ["session"] });
    else if (e.type === "session.joined") {
      if (p.guest && p.guest.id !== s.me.id) tell(`${p.guest.name || "Someone"} sat down with you`, { color: p.guest.color });
    } else if (e.type === "cart.changed" && p.action === "add" && by && by.id !== s.me.id && p.item) {
      const id = p.item, i = items.get(id);
      setFresh((m) => new Map(m).set(id, by.id));
      setTimeout(() => setFresh((m) => { const n = new Map(m); n.delete(id); return n; }), 4500);
      tell(`${nameOf(by)} added ${i?.name ?? "a dish"}`, { color: by.color, img: i?.img ?? null });
      tick(12);
    } else if (e.type === "order.placed") {
      if (/^(menu|dish|fits)/.test(now.current.path)) tell("Our order is in.");
    } else if (e.type === "alert" && p.title) {
      tell(p.title); // moved to another table, or the kitchen can't make a dish
    } else if (e.type === "order.accepted") {
      tell("The kitchen has your order.", { quiet });
      tick([8, 50, 8]);
    } else if (e.type === "line.status" && p.status === "ready") {
      const n = s.orders.flatMap((o) => o.lines).filter((l) => p.lines?.includes(l.id)).map((l) => l.name);
      const verb = n.length > 1 ? "are" : "is";
      if (n.length) tell(`${names(n)} ${verb} ${s.restaurant.service_flow === "counter" ? "ready at the counter" : "on the way"}`, { quiet });
      tick([10, 60, 10]);
    } else if (e.type === "line.status" && p.status === "cancelled") {
      const n = s.orders.flatMap((o) => o.lines).filter((l) => p.lines?.includes(l.id)).map((l) => l.name);
      if (n.length) tell(`The kitchen can't make ${names(n)}. It's off your bill.`);
    } else if (e.type === "request.changed" && p.state === "taken" && p.by) tell(`${p.by} is coming to your table`, { quiet: quiet && s.orders.some((o) => o.status === "held") });
  }, [client, tell]);
  const link = useLive("guest", onEvent), net = useNet(link);
  const [waiting, setWaiting] = useState<unknown[]>([]);
  const sending = useRef(false);
  useEffect(() => {
    if (link !== "live" || !waiting.length || sending.current) return;
    sending.current = true;
    void (async () => {
      const left = [...waiting];
      try { while (left.length) { await guestApi("POST", "/g/cart", left[0]); left.shift(); } }
      catch (e) {
        if (e instanceof ApiError && e.code === "offline") await new Promise((ok) => setTimeout(ok, 2000)); // still no line: not in a tight loop
        else { left.shift(); tell((e as Error).message, { tone: "bad" }); }
      }
      sending.current = false;
      setWaiting((q) => q.slice(waiting.length - left.length));
      void client.invalidateQueries({ queryKey: ["session"] });
    })();
  }, [link, waiting, client, tell]);

  // Sold out while the menu is open: the plates lose their colour (css), and it's said once in words.
  const out = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (!items.size) return;
    const next = new Set([...items.values()].filter((i) => i.availability.state === "out").map((i) => i.id));
    if (out.current) {
      const lost = [...next].filter((id) => !out.current!.has(id)), again = [...out.current].filter((id) => !next.has(id));
      const list = (ids: number[]) => names(ids.map((id) => items.get(id)?.name ?? "A dish"));
      if (lost.length) tell(lost.length > 3 ? `${lost.length} dishes just sold out` : `${list(lost)} just sold out`);
      else if (again.length) tell(again.length > 3 ? `${again.length} dishes are back` : `${list(again)} ${again.length > 1 ? "are" : "is"} back`);
    }
    out.current = next;
  }, [items, tell]);

  // Paid: every phone at the table turns, whoever paid. The server heard it from the payment company, not from us.
  const paid = s.bill?.status === "paid";
  const table = s.restaurant.service_flow === "table";
  const was = useRef(paid);
  useEffect(() => {
    if (paid) { sessionStorage.setItem(LAST, JSON.stringify({ qr, s })); keepBill(s); }
    if (paid && !was.current && table) {
      tick([12, 60, 12, 60, 24]);
      go("paid");
    }
    was.current = paid;
  }, [paid, table, s, qr, go]);

  const value: GuestCtx = { s, menu: menuQ.data, menuError: menuQ.data ? null : menuQ.error, retryMenu: () => void menuQ.refetch(), items, offline: net === "cut", unsent: waiting.length, quick, setQuick, go, back, act, tell, fresh, scroll };
  const toPaid = <Navigate to={`${base}/paid`} replace />;
  return (
    <Ctx value={value}>
      <WaiterProvider>
        <Routes>
          <Route index element={over || (paid && (table || s.closed)) ? toPaid : <Navigate to={`${base}/menu`} replace />} />
          <Route path="menu" element={over || (s.closed && paid) ? toPaid : <MenuScreen />} />
          <Route path="fits" element={<Fits />} />
          <Route path="dish/:id" element={<Dish />} />
          <Route path="table" element={<Table />} />
          <Route path="waiter" element={<Call />} />
          <Route path="waiter/type" element={<Chat />} />
          <Route path="cooking" element={<Cooking />} />
          <Route path="bill" element={<Bill />} />
          <Route path="paid" element={<Paid over={over} />} />
          <Route path="*" element={<Navigate to={`${base}/menu`} replace />} />
        </Routes>
      </WaiterProvider>
      {!over && net === "back" && <div className="strip back" role="status"><Icon n="check" s={24} /><span><b>You're back</b>Our table is up to date.</span></div>}
      {!over && net === "cut" && <div className="strip" role="status"><Icon n="x" s={24} /><span><b>No internet right now</b>Keep choosing. We'll save it on this phone.</span></div>}
      {toast && (
        <div key={toast.id} className={cx("toast", toast.tone, /^(menu|dish)/.test(now.current.path) && "low")} aria-hidden="true" style={toast.color != null ? { background: personColor(toast.color) } : undefined} onClick={() => setToast(null)}>
          {toast.img !== undefined && <Plate img={toast.img} size={38} />}
          <span>{toast.text}</span>
        </div>
      )}
      <div className="sr" role="status" aria-live="polite">{spoken}</div>
    </Ctx>
  );
}

/** Only after a moment: a phone that wakes up reconnects faster than anyone can read. */
function useNet(link: string): "" | "cut" | "back" {
  const [show, set] = useState<"" | "cut" | "back">("");
  useEffect(() => {
    const t = link === "offline" ? setTimeout(() => set("cut"), 2200) : setTimeout(() => set((x) => (x === "cut" ? "back" : x)), 0);
    return () => clearTimeout(t);
  }, [link]);
  useEffect(() => {
    if (show !== "back") return;
    const t = setTimeout(() => set(""), 3000);
    return () => clearTimeout(t);
  }, [show]);
  return show;
}
