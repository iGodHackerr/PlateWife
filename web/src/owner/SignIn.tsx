/** Sign in like you sit down: your chair at the table, then your PIN on four plates. */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { BRAND } from "../brand";
import { api, ApiError, setToken } from "../lib/api";
import type { Role } from "../lib/types";
import { cx, Icon, Mark, personColor, seatSpots, Tabletop } from "../ui/parts";
import { State, words } from "./bits";

interface Place { slug: string; name: string; preset: string; staff: { id: number; name: string; roles: Role[] }[] }
const isBoss = (r: Role[]) => r.includes("owner") || r.includes("manager");
const LAST = "ros.owner.place";

export default function SignIn({ onIn }: { onIn: (token: string) => void }) {
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<Place[]>("none", "GET", "/staff/places") });
  const places = (q.data ?? []).filter((p) => p.staff.some((s) => isBoss(s.roles)));
  const [slug, setSlug] = useState(() => localStorage.getItem(LAST) ?? "");
  const place = places.find((p) => p.slug === slug) ?? places[0];
  const people = place?.staff.filter((s) => isBoss(s.roles)) ?? [];
  const [who, setWho] = useState<number | null>(null);
  const me = people.find((p) => p.id === who) ?? (people.length === 1 ? people[0] : undefined);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const press = (d: string) => { if (busy) return; setErr(""); setPin((p) => (d === "<" ? p.slice(0, -1) : (p + d).slice(0, 4))); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!me || e.ctrlKey || e.metaKey) return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("<"); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (pin.length !== 4 || !me || !place) return;
    setBusy(true);
    api<{ token: string }>("none", "POST", "/staff/login", { staff: me.id, pin })
      .then((r) => { localStorage.setItem(LAST, place.slug); setToken("staff", r.token); onIn(r.token); })
      .catch((e: unknown) => { setErr(e instanceof ApiError && e.status === 401 ? "That isn't your PIN. Try again." : words(e)); setPin(""); })
      .finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  if (q.isPending || q.error) return <div className="o o-gate"><State error={q.error} retry={() => void q.refetch()} /></div>;
  if (!place) return <div className="o o-gate"><div className="o-state"><Mark s={44} /><b>No restaurant here yet.</b><Link className="btn" to="/owner/setup">Set one up</Link></div></div>;
  const n = people.length;
  const spots = seatSpots([Math.ceil(n / 4), Math.ceil((n - 2) / 4), Math.ceil((n - 1) / 4), Math.floor(n / 4)].map((v) => Math.max(0, v)), 4);
  return (
    <div className="o o-gate">
      <div className="o-sign">
        <div className="o-side">
          <span className="o-brand" style={{ margin: 0 }}><Mark s={26} /><span>{BRAND}</span></span>
          <Tabletop w={250} color="#fff">
            <span className="on o-tname">{place.name}</span>
            {people.map((p, i) => (
              <button key={p.id} className={cx("seat o-chair", me?.id === p.id && "hi")} aria-pressed={me?.id === p.id} onClick={() => { setWho(p.id); setPin(""); setErr(""); }}
                style={{ "--ss": "68px", left: `${spots[i]?.x ?? 50}%`, top: `${spots[i]?.y ?? -4}%`, background: me?.id === p.id ? "var(--ink)" : personColor(i) } as React.CSSProperties}>
                <span className="sr">{p.name}</span><span aria-hidden="true">{p.name.slice(0, 1)}</span>
              </button>
            ))}
          </Tabletop>
          {places.length > 1 && (
            <label className="o-place">Another restaurant
              <select value={place.slug} onChange={(e) => { setSlug(e.target.value); setWho(null); setPin(""); }}>{places.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select>
            </label>
          )}
        </div>
        <div className="o-pin">
          <h1>{me ? `Hello ${me.name}` : "Take your seat"}</h1>
          <p className={err ? "bad" : ""} role={err ? "alert" : undefined}>{err || (me ? "Your PIN, please." : "Tap your chair at the table.")}</p>
          <div className={cx("o-dots", err && "shake")} aria-label={`${pin.length} of 4 digits`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? "on" : ""} />)}</div>
          <div className="o-pad">
            {"123456789".split("").map((d) => <button key={d} disabled={!me} onClick={() => press(d)}>{d}</button>)}
            <span /><button disabled={!me} onClick={() => press("0")}>0</button><button disabled={!me} aria-label="Delete" onClick={() => press("<")}><Icon n="back" s={26} /></button>
          </div>
          <p className="o-new">New here? <Link to="/owner/setup">Set up your own restaurant</Link></p>
        </div>
      </div>
    </div>
  );
}
