/** Staff (Kia, v2 part 6). The server knows roles, so the switches are roles, in words about what they open. */
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { staffApi } from "../lib/api";
import { queryClient } from "../lib/live";
import type { Iso, Role } from "../lib/types";
import { cx, personColor } from "../ui/parts";
import { State, toast, words } from "./bits";

interface Person { id: number; name: string; roles: Role[]; active: boolean }
interface Data { staff: Person[]; log: { actor: string; action: string; detail: string; at: Iso }[] }
const CAN: [Role, string, string, string][] = [
  ["waiter", "Waiter", "Work the floor", "Tables, orders, carrying food"], ["chef", "Kitchen", "Run the kitchen", "Tickets and marking dishes sold out"],
  ["cashier", "Cashier", "Close bills", "Cash, splits, small discounts"], ["manager", "Manager", "Say yes to others", "Voids, big discounts, these pages"],
];
const role = (r: Role[]) => (r.includes("owner") ? "Owner" : CAN.filter(([k]) => r.includes(k)).map(([, t]) => t).join(", ") || "Nothing yet");
const when = (iso: Iso) => { const d = new Date(iso); return Date.now() - d.getTime() < 64_800_000 ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).replace(/ [ap]m$/i, "") : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };
const Seat = ({ p, i, s }: { p: Person; i: number; s: number }) => <span className="seat" aria-hidden="true" style={{ "--ss": `${s}px`, background: p.active ? personColor(i) : "#7F9195" } as CSSProperties}>{p.name.slice(0, 1)}</span>;

export default function People() {
  const q = useQuery({ queryKey: ["owner", "staff"], queryFn: () => staffApi<Data>("GET", "/owner/staff") });
  const [pick, setPick] = useState<number | "new" | null>(null);
  const save = useMutation({
    mutationFn: ({ id, ...b }: { id?: number; name?: string; roles?: Role[]; pin?: string; active?: boolean }) => staffApi<unknown>(id ? "PATCH" : "POST", id ? `/owner/staff/${id}` : "/owner/staff", b),
    onSuccess: (_, b) => { void queryClient.invalidateQueries({ queryKey: ["owner", "staff"] }); if (!b.id) setPick(null); if (b.pin || !b.id || b.active != null) toast(b.active === false ? "Signed out everywhere. The PIN no longer works." : b.active ? "Back on the team." : b.id ? "New PIN saved." : `${b.name} can sign in now.`); },
    onError: (e) => { toast(words(e), true); void queryClient.invalidateQueries({ queryKey: ["owner", "staff"] }); },
  });
  const d = q.data;
  if (!d) return <State error={q.error} retry={() => void q.refetch()} />;
  const on = d.staff.filter((p) => p.active).length, i = Math.max(0, d.staff.findIndex((p) => p.id === pick)), me = d.staff[i];
  return (
    <div className="o-page">
      <header className="o-title"><div><h1>Who's working tonight?</h1><p>{on} {on === 1 ? "person" : "people"} on the team.</p></div><button className="btn" aria-pressed={pick === "new"} onClick={() => setPick(pick === "new" ? null : "new")}>Add someone</button></header>
      <div className="o-crew">
        <div className="o-col">
          <section className="card cl">{d.staff.map((p, k) => <button key={p.id} aria-pressed={pick !== "new" && p.id === me?.id} className={p.active ? "" : "gone"} onClick={() => setPick(p.id)}><Seat p={p} i={k} s={52} /><span className="m"><b>{p.name}</b><span>{p.active ? role(p.roles) : "Not on the team now"}</span></span></button>)}</section>
          <section className="card o-log"><h4>Needed a PIN</h4>
            {d.log.slice(0, 12).map((l, k) => <div key={k} className="row"><span className="num">{when(l.at)}</span><span className="m"><b>{l.action}</b><small>{[l.actor, l.detail].filter(Boolean).join(". ")}</small></span></div>)}
            {!d.log.length && <p className="o-none">Nothing yet. Voids and bigger discounts are written down here, with a name.</p>}</section>
        </div>
        {pick === "new" ? <One key="new" i={d.staff.length} busy={save.isPending} save={(b) => save.mutate(b)} /> : me && <One key={me.id} p={me} i={i} busy={save.isPending} save={(b) => save.mutate({ id: me.id, ...b })} />}
      </div>
    </div>
  );
}

function One({ p, i, busy, save }: { p?: Person; i: number; busy: boolean; save: (b: { name?: string; roles?: Role[]; pin?: string; active?: boolean }) => void }) {
  const [name, setName] = useState(""), [roles, setRoles] = useState<Role[]>(p?.roles ?? ["waiter"]), [pin, setPin] = useState<string | null>(p ? null : "");
  const owner = p?.roles.includes("owner");
  const flip = (r: Role) => { const next = roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r]; if (!next.length) return toast("Someone on the team needs at least one of these.", true); setRoles(next); if (p) save({ roles: next }); };
  const box = <input value={pin ?? ""} autoFocus={!!p} inputMode="numeric" autoComplete="off" placeholder="4 digits" aria-label="PIN" onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} />;
  return (
    <section className="card o-one" aria-label={p?.name ?? "Someone new"}>
      <div className="hd"><Seat p={p ?? { id: 0, name: name || "?", roles, active: true }} i={i} s={76} />{p ? <span><b>{p.name}</b><br /><span>{p.active ? role(p.roles) : "Not on the team now"}</span></span> : <input autoFocus value={name} maxLength={30} placeholder="Name" aria-label="Name" onChange={(e) => setName(e.target.value)} />}</div>
      {owner ? <p>The owner can do everything, and is the PIN that others need.</p> : <>
        <h4>{p?.name ?? "They"} can</h4>
        {CAN.map(([k, , t, sub]) => <button key={k} className="row sr2" role="switch" aria-checked={roles.includes(k)} disabled={busy || p?.active === false} onClick={() => flip(k)}><span className="m">{t}<small>{sub}</small></span><span className="sw" aria-checked={roles.includes(k)} /></button>)}
        <p>Anything switched off still works with a manager's PIN, and is written down here.</p></>}
      {pin !== null && p && <div className="o-foot">{box}<button className="btn" disabled={busy || pin.length !== 4} onClick={() => { save({ pin }); setPin(null); }}>Save PIN</button></div>}
      {!p && <div className="o-foot">{box}<button className="btn" disabled={busy || !name.trim() || pin?.length !== 4} onClick={() => save({ name: name.trim(), roles, pin: pin! })}>Add {name.trim() || "them"}</button></div>}
      {p && pin === null && <div className="o-foot">{p.active ? <><button className="btn lt" onClick={() => setPin("")}>New PIN</button>{!owner && <button className={cx("btn lt")} disabled={busy} onClick={() => save({ active: false })}>Take off the team</button>}</> : <button className="btn" disabled={busy} onClick={() => save({ active: true })}>Bring {p.name} back</button>}</div>}
    </section>
  );
}
