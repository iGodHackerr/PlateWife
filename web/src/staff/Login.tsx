/** Staff sit at a table too: your seat is you, the plates are the keys. */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api, ApiError } from "../lib/api";
import type { Role, StaffMe } from "../lib/types";
import { cx, Icon, Mark, personColor, Plate, Tabletop } from "../ui/parts";
import { Ico, useNarrow, useSize } from "./bits";
import { hasToken, signedIn, useMe, usePlaces, words, type Place } from "./data";

export const homeOf = (roles: Role[]) => (roles.includes("chef") && !roles.some((r) => r !== "chef") ? "/staff/kitchen" : "/staff/floor");
const ROLE: Record<Role, string> = { waiter: "Waiter", chef: "Kitchen", cashier: "Cashier", manager: "Manager", owner: "Owner" };
const LAST = "ros.staff.place", WHO = "ros.staff.who";
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
/** Two left, two right, then the far and the near side. */
const SEATS = [[-13, 29], [-13, 71], [113, 29], [113, 71], [50, -13], [50, 113]] as const;
const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

export default function Login() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const { data: places, error, refetch } = usePlaces();
  const [slug, setSlug] = useState(() => params.get("place") ?? localStorage.getItem(LAST) ?? "");
  const [picking, setPicking] = useState(false);
  const place = places?.find((p) => p.slug === slug) ?? (picking ? undefined : places?.[0]);
  const next = params.get("next");

  // Already signed in and not here to switch: straight to work.
  useEffect(() => { if (me && hasToken() && !params.has("switch")) nav(next ?? homeOf(me.roles), { replace: true }); }, [me, nav, next, params]);

  if (place && !picking) return <Pin key={place.slug} place={place} onPlaces={(places?.length ?? 0) > 1 ? () => setPicking(true) : undefined} onIn={(roles) => nav(next ?? homeOf(roles), { replace: true })} />;
  return (
    <main className="scr st sf-login">
      <header><Mark s={34} /><b>{places ? "Where are you working?" : ""}</b></header>
      {error && !places ? (
        <div className="mid"><h1>The kitchen’s computer isn’t answering.</h1><p>Check the wifi, then try again.</p><button className="btn" onClick={() => void refetch()}>Try again</button></div>
      ) : (
        <div className="names places" aria-busy={!places}>{places ? places.map((p) => <button key={p.slug} className="nm" onClick={() => { setSlug(p.slug); setPicking(false); }}><Mark s={40} /><b>{p.name}</b></button>) : [0, 1, 2].map((i) => <span key={i} className="nm sf-sk" />)}</div>
      )}
    </main>
  );
}

function Pin({ place, onPlaces, onIn }: { place: Place; onPlaces?: () => void; onIn: (roles: Role[]) => void }) {
  const [who, setWho] = useState(() => place.staff.find((s) => String(s.id) === localStorage.getItem(WHO)) ?? place.staff[0]);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  const [lock, setLock] = useState("");
  const wipe = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wipe.current), []);
  const narrow = useNarrow(), box = useRef<HTMLDivElement>(null), room = useSize(box);
  const list = narrow || place.staff.length > SEATS.length; // no seats for everyone: a list instead
  const T = Math.floor(list ? Math.min(528, room.w - 8, room.h - 8) : Math.min(528, (room.w - 96) / 1.26, (room.h - (place.staff.length > 4 ? 96 : 24)) / (place.staff.length > 4 ? 1.26 : 1)));
  const owner = place.staff.find((s) => s.roles.includes("owner"));

  const sit = (s: Place["staff"][number]) => { if (busy) return; clearTimeout(wipe.current); setWho(s); setPin(""); setBad(""); setLock(""); };
  async function enter(code: string) {
    if (!who) return;
    setBusy(true);
    try {
      const r = await api<{ token: string; me: StaffMe }>("none", "POST", "/staff/login", { staff: who.id, pin: code });
      signedIn(r.token);
      localStorage.setItem(LAST, place.slug);
      localStorage.setItem(WHO, String(who.id));
      onIn(r.me.roles);
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) { setLock(words(e)); setPin(""); }
      else { setBad(words(e).replace(/^Wrong PIN\./, "That’s not your PIN.")); wipe.current = setTimeout(() => setPin(""), 1400); }
    } finally { setBusy(false); }
  }
  const press = (k: string) => {
    if (busy || lock) return;
    clearTimeout(wipe.current);
    const now = pin.length === 4 ? "" : pin; // the red ones are about to go anyway
    if (k === "del") { setPin(now.slice(0, -1)); return; }
    setBad("");
    const code = now + k;
    setPin(code);
    if (code.length === 4) void enter(code);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === "Backspace") press("del");
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });

  const wrong = !!bad && pin.length === 4;
  const Name = <><Mark s={28} />{place.name}</>;
  return (
    <main className="scr st sf-login sf-door">
      <div className="say">
        {onPlaces ? <button className="plc" onClick={onPlaces} aria-label={`${place.name}. Another place`}>{Name}</button> : <span className="plc">{Name}</span>}
        <h1>{lock ? "Take a minute" : <>{hello()},<br />{who?.name}</>}</h1>
        <p role="status">{lock || bad || (list ? "Your PIN, please." : "Your PIN, please. Not you? Tap your own seat.")}</p>
        <div className={cx("sf-dots", wrong && "bad", busy && "busy")} role="img" aria-label={`${pin.length} of 4 numbers typed`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? "f" : ""} />)}</div>
        {list && <div className="ppl" role="group" aria-label="Who are you?">{place.staff.map((s, i) => <button key={s.id} className={cx("chip", s.id === who?.id && "on")} aria-pressed={s.id === who?.id} onClick={() => sit(s)}><i style={{ background: personColor(i) }}>{s.name[0]}</i>{s.name}</button>)}</div>}
        {owner && <span className="new">New here? {owner.name} adds you in Staff.</span>}
      </div>
      <div className="tbl" ref={box}>
        {T > 0 && <Tabletop w={T}>
          {KEYS.map((k, i) => k && (
            <button key={k} className="sf-key" aria-disabled={!!lock} aria-label={k === "del" ? "Undo" : k} onClick={() => press(k)} style={{ left: `${[21, 50, 79][i % 3]}%`, top: `${[15.5, 38.5, 61.5, 84.5][Math.floor(i / 3)]}%`, width: T * 0.197, height: T * 0.197, fontSize: T * 0.072 }}>
              <Plate size={T * 0.197} />{k === "del" ? <Ico n="undo" s={T * 0.06} /> : <b className="num">{k}</b>}
            </button>
          ))}
          {!list && place.staff.map((s, i) => {
            const on = s.id === who?.id;
            return (
              <button key={s.id} className={cx("sf-who", on && "you")} aria-pressed={on} aria-label={`${s.name}, ${s.roles.map((r) => ROLE[r] ?? r).join(", ")}`} onClick={() => sit(s)} style={{ left: `${SEATS[i]![0]}%`, top: `${SEATS[i]![1]}%` }}>
                <span className={cx("seat", on && "hi")} style={{ "--ss": `${on ? 84 : 68}px`, background: personColor(i) } as object}>{s.name[0]}</span>{s.name}
              </button>
            );
          })}
        </Tabletop>}
      </div>
      {!who && <p className="sr" role="alert"><Icon n="x" />Nobody works here yet.</p>}
    </main>
  );
}
