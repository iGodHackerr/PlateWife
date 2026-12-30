/** Sold out: say what ran out, SEE which plates leave every phone, say when it's back. */
import { useMemo, useState } from "react";
import { cx, Icon, Plate } from "../ui/parts";
import { Ico, Pop } from "./bits";
import { act, SOLD_OUT, type SoldOut } from "./data";
import { backAt, cap, count, Count, useNow } from "./time";
import { say } from "./toast";

export type Target = { kind: "item" | "ingredient"; id: number };
type Back = "hour" | "tomorrow" | "manual" | "now";
type Thing = { id: number; name: string; out: boolean; back_at: string | null; items: { id: number; name: string; img: string }[] };

export function find(so: SoldOut, t: Target): Thing | undefined {
  if (t.kind === "ingredient") return so.ingredients.find((i) => i.id === t.id);
  const i = so.items.find((x) => x.id === t.id);
  return i && { ...i, items: [{ id: i.id, name: i.name, img: i.img }] };
}
const post = (t: Target, back: Back) =>
  act<SoldOut>(SOLD_OUT, "/kitchen/sold-out", { [t.kind]: t.id, back }, (d) => {
    const flip = <T extends { id: number; out: boolean }>(l: T[]) => l.map((x) => (x.id === t.id ? { ...x, out: back !== "now" } : x));
    return t.kind === "ingredient" ? { ...d, ingredients: flip(d.ingredients) } : { ...d, items: flip(d.items) };
  });

export async function takeOff(t: Target, name: string, dishes: number, back: Back) {
  if (await post(t, back))
    say(t.kind === "item" ? `${name} is off every phone.` : `${cap(name)} is finished. ${Count(dishes)} ${dishes === 1 ? "dish" : "dishes"} left every phone.`, { undo: () => void bringBack(t, name) });
}
export async function bringBack(t: Target, name: string) {
  if (await post(t, "now")) say(`${cap(name)} is back on every phone.`, { tone: "good" });
}

/** What somebody has to bring back. A dish that's off only because its mozzarella is off isn't a second thing. */
export function finished(so: SoldOut) {
  const parts = so.ingredients.filter((i) => i.out), covered = new Set(parts.flatMap((i) => i.items.map((x) => x.id)));
  return [...parts.map((i) => ({ ...i, kind: "ingredient" as const })), ...so.items.filter((i) => i.out && !covered.has(i.id)).map((i) => ({ ...i, items: [{ id: i.id, name: i.name, img: i.img }], kind: "item" as const }))];
}

const BACKS: [Back, string][] = [["hour", "In an hour"], ["tomorrow", "Tomorrow"], ["manual", "I’ll say when"]];

/** Kia's pop. A dish also offers its ingredients: usually it's the mozzarella, not the Margherita. */
export function SoldOutPop({ so, target, heard, onClose, className }: { so: SoldOut; target: Target; heard?: string; onClose: () => void; className?: string }) {
  const [t, setT] = useState(target);
  const now = useNow();
  const dish = target.kind === "item" ? so.items.find((i) => i.id === target.id) : undefined;
  const parts = useMemo(() => (dish ? so.ingredients.filter((g) => g.items.some((i) => i.id === dish.id)) : []), [dish, so]);
  const it = find(so, t);
  if (!it) return null;
  const n = it.items.length, name = cap(it.name);
  const close = (f: () => void) => { f(); onClose(); };
  return (
    <Pop title={it.out ? `${name} is back?` : `${name} finished?`} onClose={onClose} className={cx("sf-so", className)}>
      {heard && <p className="heard">Heard: “{heard}”</p>}
      {parts.length > 0 && !it.out && (
        <div className="chips" role="group" aria-label="What ran out?">
          <button className={cx("chip", t.kind === "item" && "on")} aria-pressed={t.kind === "item"} onClick={() => setT(target)}>Only {dish!.name}</button>
          {parts.slice(0, 8).map((g) => {
            const on = t.kind === "ingredient" && t.id === g.id;
            return <button key={g.id} className={cx("chip", on && "on")} aria-pressed={on} onClick={() => setT({ kind: "ingredient", id: g.id })}>{cap(g.name)}</button>;
          })}
        </div>
      )}
      <p className="sub">
        {it.out ? `Off the menu, back ${backAt(it.back_at, now)}.` : n === 0 ? "No dish on the menu needs it right now." : `${n === 1 ? "This one leaves" : `These ${count(n)} leave`} every guest’s menu at once.`}
      </p>
      <div className={cx("leave", n > 6 && "many")}>
        {it.items.map((x) => (
          <span key={x.id}><Plate img={x.img} size={n > 6 ? 72 : n > 3 ? 96 : 134} c={it.out ? "off" : ""} /><b>{x.name}</b></span>
        ))}
      </div>
      {it.out ? (
        <div className="acts"><button className="btn gr" onClick={() => close(() => void bringBack(t, it.name))}>Yes, it’s back</button><button className="btn lt" onClick={onClose}>Not yet</button></div>
      ) : (
        <>
          <p className="ask">When is it back?</p>
          <div className="acts">
            {BACKS.map(([k, w]) => <button key={k} className="btn lt" onClick={() => close(() => void takeOff(t, it.name, n, k))}>{w}</button>)}
          </div>
        </>
      )}
    </Pop>
  );
}

const amount = (free: number, unit: string) =>
  unit === "pc" ? `${Math.max(0, Math.floor(free))} left` : free >= 1000 ? `${(free / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} ${unit === "g" ? "kg" : "l"} left` : `${Math.max(0, Math.round(free))} ${unit} left`;

/** Everything that can run out, on one board. */
export function SoldOutBoard({ so, onPick, onClose }: { so: SoldOut | undefined; onPick: (t: Target) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const now = useNow();
  const hit = (n: string) => n.toLowerCase().includes(q.trim().toLowerCase());
  const gone = so ? finished(so) : [];
  return (
    <section className="sf-board" aria-label="Sold out">
      <div className="top">
        <button className="stn sf-ib" onClick={onClose} aria-label="Back to the tickets"><Icon n="back" /></button>
        <h2>What ran out?</h2>
        <label className="find"><Ico n="search" /><span className="sr">Find an ingredient or a dish</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find" autoComplete="off" /></label>
      </div>
      <div className="cols">
        <div className="gone scroll">
          <h4 className="lab">Finished now</h4>
          {!gone.length && <p className="none">Nothing. Everything on the menu can be ordered.</p>}
          {gone.map((g) => (
            <div key={g.kind + g.id} className="gn">
              <span className="m"><b>{cap(g.name)}</b><small>Back {backAt(g.back_at, now)}</small></span>
              <span className="pls">{g.items.slice(0, 4).map((i) => <Plate key={i.id} img={i.img} size={44} c="off" />)}</span>
              <button className="btn gr" onClick={() => void bringBack({ kind: g.kind, id: g.id }, g.name)}>It’s back</button>
            </div>
          ))}
        </div>
        <div className="all scroll">
          {!so ? <p className="none">Loading the list</p> : (
            <>
              <h4 className="lab">Ingredients</h4>
              <div className="grid">
                {so.ingredients.filter((i) => hit(i.name)).map((i) => (
                  <button key={i.id} className={cx("ig", i.out && "out")} onClick={() => onPick({ kind: "ingredient", id: i.id })}>
                    <b>{cap(i.name)}</b><small>{i.out ? "Finished" : amount(i.free, i.unit)}</small>
                  </button>
                ))}
              </div>
              <h4 className="lab">Dishes</h4>
              <div className="grid">
                {so.items.filter((i) => hit(i.name)).map((i) => (
                  <button key={i.id} className={cx("ig dish", i.out && "out")} onClick={() => onPick({ kind: "item", id: i.id })}>
                    <Plate img={i.img} size={52} c={i.out ? "off" : ""} /><span><b>{i.name}</b>{i.out && <small>Finished</small>}</span>
                  </button>
                ))}
              </div>
              {q && !so.ingredients.some((i) => hit(i.name)) && !so.items.some((i) => hit(i.name)) && <p className="none">Nothing called “{q}”.</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
