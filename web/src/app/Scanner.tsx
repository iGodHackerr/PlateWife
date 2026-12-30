/** The app's first screen (Kia, v3 B): the mark opens into a frame, the frame reads a code and becomes a table, the place's cloth unfolds under it. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { BRAND } from "../brand";
import { satAt, type Place } from "../guest/join";
import { calm, themed, tick, tint, useLater } from "../guest/lib";
import { api, ApiError, clearToken, getToken, guestApi } from "../lib/api";
import { keepBill, usePastBills } from "../lib/bills";
import type { GuestState, Restaurant } from "../lib/types";
import { cx, Icon, Mark, Plate } from "../ui/parts";
import { useCamera } from "./camera";
import { INK, Own } from "./Own";
import { look, lookAtPhoto, readCode } from "./scan";

type Phase = { at: "scan" } | { at: "read"; path: string } | { at: "found"; qr: string; place: Place } | { at: "full"; path: string; r: Restaurant };
interface Got { qr: string; place: Place }

/** Which table is this? Asking also keeps it for this phone. */
async function open(path: string): Promise<Got> {
  if (path.startsWith("/t/")) return { qr: path.slice(3), place: await api<Place>("none", "GET", path) };
  let res: Response;
  try { res = await fetch(path, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout?.(12_000) }); } catch { throw new ApiError(0, "offline", ""); }
  const b = (await res.json().catch(() => ({}))) as Partial<Got> & { code?: string; message?: string };
  if (!res.ok || !b.qr || !b.place) throw new ApiError(res.status, b.code ?? "error", b.message ?? "", b as Record<string, unknown>);
  return { qr: b.qr, place: b.place };
}

export default function Scanner() {
  const video = useRef<HTMLVideoElement>(null), cam = useCamera(video);
  const [phase, setPhase] = useState<Phase>({ at: "scan" });
  const [note, setNote] = useState(""), [shake, setShake] = useState(false);
  const [held, setHeld] = useState(""); // a code read without internet: it opens when the line is back
  const [slow, setSlow] = useState(false), [waiting, setWaiting] = useState(false), [busy, setBusy] = useState(false);
  const net = useOnline(), later = useLater(), nav = useNavigate(), client = useQueryClient();
  const bills = usePastBills(), visit = useVisit();
  const alive = useRef(true), noteAt = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const say = useCallback((text: string, no = false) => {
    const mine = ++noteAt.current;
    setNote(text);
    if (no) { setShake(true); tick([20, 40, 20]); later(() => setShake(false), 340); }
    later(() => { if (mine === noteAt.current) setNote(""); }, 2600);
  }, [later]);

  const sit = useCallback(({ qr, place }: Got) => {
    if (!alive.current) return;
    alive.current = false;
    const go = () => {
      client.clear(); // nothing of the last restaurant may flash up in this one
      client.setQueryData(["place", qr], place);
      void nav(`/t/${encodeURIComponent(qr)}?scan=1`);
    };
    if (!document.startViewTransition || calm()) return go();
    document.startViewTransition(() => new Promise<void>((done) => {
      go();
      const t0 = Date.now(), wait = () => (!document.querySelector(".ap-scan") && document.querySelector(".col .scr") || Date.now() - t0 > 600 ? done() : void setTimeout(wait, 16));
      wait();
    }));
  }, [client, nav]);

  const go = useCallback(async (path: string) => {
    if (path.startsWith("/open/")) return location.assign(path); // one of our own devices: a waiter's phone
    const t0 = Date.now(), still = () => alive.current;
    setNote("");
    setWaiting(false);
    setPhase({ at: "read", path });
    video.current?.pause();
    tick(12);
    later(() => setWaiting(true), 400);
    const back = () => { setPhase({ at: "scan" }); void video.current?.play().catch(() => { /* the camera is off */ }); };
    try {
      const got = await open(path);
      await new Promise((ok) => setTimeout(ok, Math.max(0, 360 - (Date.now() - t0)))); // the frame has just become a table
      if (!still()) return;
      setHeld("");
      setPhase({ at: "found", ...got });
      later(() => sit(got), calm() ? 700 : 1100);
    } catch (e) {
      if (!still()) return;
      const x = e instanceof ApiError ? e : new ApiError(0, "error", "");
      if (x.code === "offline") { setHeld(path); return back(); }
      setHeld("");
      if (x.code === "full" && x.body.restaurant) return setPhase({ at: "full", path, r: x.body.restaurant as Restaurant });
      back();
      say(x.status === 404 ? `That isn't a ${BRAND} code` : "The restaurant isn't answering. Try again in a moment.", true);
    }
  }, [later, say, sit]);

  // A held code opens by itself. `online` can be early or missing, so it also just tries.
  useEffect(() => {
    if (!held || phase.at !== "scan") return;
    const t = setTimeout(() => void go(held), net ? 2500 : 6000);
    const now = () => void go(held);
    addEventListener("online", now, { once: true });
    return () => { clearTimeout(t); removeEventListener("online", now); };
  }, [held, net, phase.at, go]);

  // ── Looking
  const scanning = phase.at === "scan" && cam.state === "on" && !held;
  useEffect(() => {
    if (!scanning) return;
    let stop = false, quiet = "", missed = 0;
    void (async () => {
      while (!stop) {
        const v = video.current, text = v && !document.hidden && v.readyState >= 2 ? await look(v) : null;
        if (stop) return;
        if (!text) { if (++missed > 6) quiet = ""; } // the refused code has left the picture
        else {
          missed = 0;
          if (text !== quiet) {
            const path = readCode(text);
            if (path) return void go(path);
            quiet = text;
            say(`That isn't a ${BRAND} code`, true);
          }
        }
        await new Promise((ok) => setTimeout(ok, 110));
      }
    })();
    const t = setTimeout(() => setSlow(true), 8000);
    return () => { stop = true; clearTimeout(t); setSlow(false); };
  }, [scanning, go, say]);

  const photo = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    const text = await lookAtPhoto(file), path = text && readCode(text);
    setBusy(false);
    if (!alive.current) return;
    if (path) void go(path);
    else say(text ? `That isn't a ${BRAND} code` : "No code in that photo. Get closer and try again.", true);
  };

  const r = phase.at === "found" ? phase.place.restaurant : phase.at === "full" ? phase.r : null, t = r && themed(r);
  const cloth = useRef<HTMLDivElement>(null);
  useEffect(() => { tint(r && cloth.current ? getComputedStyle(cloth.current).getPropertyValue("--bg").trim() : INK); }, [r]);
  const off = cam.state === "off", offline = !net || !!held;
  const s = phase.at !== "scan" ? phase.at : shake ? "wrong" : off ? "refused" : offline ? "offline" : cam.state === "ask" && !cam.allowed ? "ask" : "look";

  let help: ReactNode;
  if (phase.at === "found") help = null;
  else if (phase.at === "read") help = waiting && <b>One moment</b>;
  else if (phase.at === "full") help = <>Ask the staff, they'll find you a place.<button className="link" onClick={() => { setPhase({ at: "scan" }); void video.current?.play().catch(() => { /* off */ }); }}>Scan another code</button></>;
  else if (note) help = <span className="ap-note" key={note}>{note}</span>;
  else if (held) help = <><b>Got the code</b>It opens by itself when the internet is back.</>;
  else if (!net) help = <><b>{navigator.onLine ? `We can't reach ${BRAND} right now` : "No internet right now"}</b>Your past bills still open.</>;
  else if (off) help = <><b>The camera is off</b>A photo works just as well.<button className="link" onClick={cam.retry}>Try the camera again</button></>;
  else if (s === "ask") help = <><b>Allow the camera</b>It only looks for the code. Nothing is recorded.</>;
  else help = <><b>Point at the code</b>{slow && (cam.torch === false ? "Too dark? Turn on the light." : "Move a little closer.")}</>;

  const Frame = off && phase.at === "scan" ? "label" : "div";
  return (
    <Own color={INK}>
      <div className={cx("scr ap-scan", t && `g ${t.className}`)} style={t?.style} data-s={s} onClick={phase.at === "found" ? () => sit(phase) : undefined}>
        <h1 className="sr">Scan a code</h1>
        <video ref={video} className="ap-cam" playsInline muted autoPlay hidden={cam.state !== "on"} />
        <div className="ap-shade" />
        {t && <div className={cx("ap-cloth g", t.className)} style={t.style} ref={cloth} />}
        <div className="ap-name"><Mark s={20} />{BRAND}</div>
        <Frame className="ap-frame" style={{ viewTransitionName: "ap-table" }}>
          {(phase.at !== "scan" || off) && (
            <span className="ap-t">
              {phase.at === "found" ? <><span className="disp">{phase.place.restaurant.name}</span><small>{phase.place.restaurant.service_flow === "counter" ? "Order at the counter" : `${phase.place.restaurant.words.place} ${phase.place.table.number}`}</small></>
                : phase.at === "full" ? <><span className="disp">{r!.service_flow === "counter" ? "The queue is full" : "Every table is taken"}</span><button className="cta" onClick={() => void go(phase.path)}>Try again</button></>
                : phase.at === "scan" && <><Icon n="photo" s={40} /><b className="say2">{busy ? "Looking for the code" : "Take a photo of the code"}</b><input type="file" accept="image/*" capture="environment" className="sr" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} /></>}
            </span>
          )}
          <i /><i /><i /><i />
        </Frame>
        <div className="ap-help" role="status">{help}</div>
        {visit && phase.at === "scan" && <VisitStrip s={visit} />}
        {phase.at !== "full" && (
          <div className="dock ap-dock">
            <Link className="cart" to="/app/bills">
              <span className="ap-stack" aria-hidden="true">{(bills[0]?.plates.length ? bills[0].plates : [null]).map((p, i) => <Plate key={i} img={p} size={46} />)}</span>
              <span><b>Past bills</b><small>{bills.length ? `${bills.length} ${bills.length === 1 ? "visit" : "visits"}` : "None yet"}</small></span>
            </Link>
            {cam.torch != null && <button className="dbtn ap-torch" aria-pressed={cam.torch} onClick={cam.light}><Icon n="torch" s={24} />Light</button>}
          </div>
        )}
      </div>
    </Own>
  );
}

/** Still sitting somewhere, or paid and the food isn't there yet: the way back. */
function VisitStrip({ s }: { s: GuestState }) {
  const r = s.restaurant, t = themed(r), qr = satAt(), last = s.orders.filter((o) => o.status !== "cancelled").at(-1);
  if (!qr) return null;
  const lines = last?.lines.filter((l) => l.status !== "cancelled") ?? [];
  const state = r.service_flow !== "counter" || !last ? "still open" : s.bill?.status !== "paid" ? "not paid yet" : lines.some((l) => l.status === "placed" || l.status === "cooking") ? "being made" : "ready at the counter";
  return (
    <Link className={cx("ap-visit g", t.className)} style={t.style} to={`/t/${encodeURIComponent(qr)}${last ? "/cooking" : ""}`}>
      <span><span className="disp">{r.name}</span><small>{r.service_flow === "counter" && last ? `${r.words.order} ${last.number}` : `${r.words.place} ${s.table.number}`}, {state}</small></span>
      <span className="cta mini">Go back</span>
    </Link>
  );
}

/** The visit this phone is in. A finished one leaves its bill here and is let go: the next code starts a new visit. */
function useVisit(): GuestState | null {
  const [token, setTok] = useState(() => getToken("guest"));
  const q = useQuery({
    queryKey: ["session"], queryFn: () => guestApi<GuestState>("GET", "/g/state"), enabled: !!token, refetchInterval: 5000,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status === 401),
  });
  const over = !!q.data?.closed || (q.error instanceof ApiError && q.error.status === 401);
  useEffect(() => { if (q.data) keepBill(q.data); }, [q.data]);
  useEffect(() => { if (over) { clearToken("guest"); setTok(""); } }, [over]);
  return token && q.data && !over ? q.data : null;
}

/** Is the restaurant's server there? The browser only knows about its cable: a Wi-Fi without internet counts as online for it. So we ask, once, and again while there is no answer. */
function useOnline(): boolean {
  const [on, set] = useState(true);
  useEffect(() => {
    let gone = false, t: ReturnType<typeof setTimeout>;
    const ask = async () => {
      clearTimeout(t);
      const ok = navigator.onLine && (await fetch("/api/v1/health", { cache: "no-store", signal: AbortSignal.timeout?.(6000) }).then(() => true, () => false));
      if (gone) return;
      set(ok);
      if (!ok) t = setTimeout(() => void ask(), 3000);
    };
    const f = () => void ask();
    f();
    addEventListener("online", f);
    addEventListener("offline", f);
    return () => { gone = true; clearTimeout(t); removeEventListener("online", f); removeEventListener("offline", f); };
  }, []);
  return on;
}
