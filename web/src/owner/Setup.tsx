/** A place in a minute: what kind it is, its menu from a photo or a paste, a quick check, and it is open. */
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError, setToken, staffApi } from "../lib/api";
import { queryClient } from "../lib/live";
import { inr } from "../lib/money";
import type { DraftDish, Floor, Preset } from "../lib/types";
import { Phone } from "../show/parts/Phone";
import { cx, Icon, Plate, Tabletop, VegMark } from "../ui/parts";
import { useCards } from "./CardSheet";
import { State, toast, useSize, words } from "./bits";
import { previewSrc } from "./seat";

type PresetQr = Preset & { qr?: string }; // qr of a table at the sample place, asked for in NEEDS
interface Draft { id: number; status: string; name: string; preset: string; dishes: DraftDish[]; brain: string; message?: string; sample?: boolean }
interface Made { slug: string; owner_token: string; tables: { number: number; qr: string }[]; staff?: { name: string; pin: string }[] }
type Step = "kind" | "menu" | "check" | "open";
const BUSY = new Set(["reading", "pending", "queued", "working"]);

export default function Setup({ onNew }: { signedIn: boolean; onNew: (token: string) => void }) {
  const presets = useQuery({ queryKey: ["presets"], queryFn: () => staffApi<PresetQr[]>("GET", "/setup/presets"), staleTime: Infinity });
  const [step, setStep] = useState<Step>("kind");
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [tables, setTables] = useState(12);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dishes, setDishes] = useState<DraftDish[]>([]);
  const [made, setMade] = useState<Made | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [pic, setPic] = useState<string | null>(null);
  const began = useRef(0), [took, setTook] = useState(0);
  const list = presets.data ?? [];
  const p = list.find((x) => x.key === key) ?? list[0];

  // The phone is the guest app of the sample place, or of the new place the moment it exists.
  const qr = made ? made.tables[0]?.qr : p?.qr;
  useEffect(() => {
    let off = false;
    if (!qr) { setSrc(null); return; }
    previewSrc(qr).then((s) => { if (!off) setSrc(s); }, () => { if (!off) setSrc(`/t/${qr}`); });
    return () => { off = true; };
  }, [qr]);

  const create = useMutation({
    mutationFn: () => staffApi<Made>("POST", "/setup/restaurants", {
      preset: p!.key, name: name.trim() || draft?.name || p!.sample_name, tables,
      ...(draft ? { draft: draft.id, dishes: dishes.filter((d) => d.keep) } : {}),
    }),
    onSuccess: (m) => { setToken("staff", m.owner_token); queryClient.clear(); onNew(m.owner_token); setMade(m); setTook(began.current ? Date.now() - began.current : 0); setStep("open"); scrollTo({ top: 0 }); },
    onError: (e) => toast(words(e), true),
  });

  if (!p) return <State error={presets.error} retry={() => void presets.refetch()} what={presets.isSuccess ? "No kinds of place are set up on this server." : undefined} />;
  return (
    <div className={cx("o-page o-setup", step === "check" && "wide")}>
      <div className="o-steps">
        {step !== "open" && (
          <ol aria-label="Steps">{(["kind", "menu", "check"] as const).map((s, i) => (
            <li key={s} className={cx(s === step && "on", ["kind", "menu", "check"].indexOf(step) > i && "done")}>{["Kind of place", "Your menu", "Check it"][i]}</li>
          ))}</ol>
        )}
        {step === "kind" && <Kind list={list} p={p} pick={setKey} next={() => setStep("menu")} />}
        {step === "menu" && (
          <MenuIn name={name} setName={setName} tables={tables} setTables={setTables} hint={p.sample_name} back={() => setStep("kind")}
            start={() => { began.current = Date.now(); }} pic={pic} setPic={setPic}
            onDraft={(d) => { setDraft(d); setDishes(d.dishes); if (d.name && !name) setName(d.name); setStep("check"); }}
            skip={() => create.mutate()} busy={create.isPending} />
        )}
        {step === "check" && draft && (
          <Check draft={draft} pic={pic} dishes={dishes} setDishes={setDishes} name={name || p.sample_name} back={() => setStep("menu")} open={() => create.mutate()} busy={create.isPending} />
        )}
        {step === "open" && made && <Open name={name || draft?.name || p.sample_name} took={took} tables={made.tables.length} photo={!!pic} staff={made.staff ?? []} />}
      </div>
      {step !== "check" && <div className="o-ph">
        <Phone key={qr ?? "none"} src={src} k={made ? 0.72 : 0.94} name={`preview-${made ? made.slug : p.key}`} title={`What a guest sees at ${made ? name || p.sample_name : p.sample_name}`} />
        {made ? <div className="btns"><Link className="btn" to="/owner/cards">Print {made.tables.length} table cards</Link><a className="btn lt" href={`/t/${made.tables[1]?.qr ?? made.tables[0]?.qr}`} target="_blank" rel="noreferrer">Try it as a guest</a><Link className="btn lt" to="/owner">Go to tonight</Link></div> : <p>What a guest sees at {p.sample_name}</p>}
      </div>}
    </div>
  );
}

function Kind({ list, p, pick, next }: { list: Preset[]; p: Preset; pick: (k: string) => void; next: () => void }) {
  const big = list.filter((x) => x.ready).slice(0, 5), also = list.filter((x) => !big.includes(x));
  return (
    <>
      <h1 className="o-h">What kind of place is it?</h1>
      <p className="o-sub">Pick the nearest one. You can change every setting later.</p>
      <div className="o-kinds">
        {big.map((q) => (
          <button key={q.key} aria-pressed={q.key === p.key} onClick={() => pick(q.key)}>
            <span className={cx("g cloth", q.theme.cls)}><Plate img={q.img} size={92} /></span>{q.type}
          </button>
        ))}
      </div>
      {also.length > 0 && <p className="o-also">Also ready: {also.map((q) => q.type.toLowerCase()).join(", ")}</p>}
      <div className="card o-rows">{p.rows.map((r) => <div key={r.label} className="row"><span>{r.label}</span><b className="m">{r.value}</b></div>)}</div>
      <div className="o-next"><button className="btn" onClick={next}>Use {p.type.toLowerCase()}, add the menu</button></div>
    </>
  );
}

function MenuIn({ name, setName, tables, setTables, hint, back, start, pic, setPic, onDraft, skip, busy }: {
  name: string; setName: (v: string) => void; tables: number; setTables: (v: number) => void; hint: string; back: () => void; start: () => void; pic: string | null; setPic: (url: string | null) => void; onDraft: (d: Draft) => void; skip: () => void; busy: boolean;
}) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const send = async (body: FormData | { text: string } | { sample: true }) => {
    setErr(""); setReading(true); start(); if (!(body instanceof FormData)) setPic(null);
    try {
      let d = await staffApi<Draft>("POST", "/setup/draft", body);
      for (let i = 0; i < 60 && BUSY.has(d.status) && alive.current; i++) { await new Promise((r) => setTimeout(r, 1000)); d = await staffApi<Draft>("GET", `/setup/draft/${d.id}`); }
      if (!alive.current) return;
      if (d.status === "failed" || !d.dishes.length) { setPic(null); setErr(d.message || "We couldn't read dishes from that. Paste the menu as text and it works right away."); } else onDraft(d);
    } catch (e) { setPic(null); setErr(e instanceof ApiError ? e.message : words(e)); } finally { if (alive.current) setReading(false); }
  };
  const take = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setErr("That isn't a photo. A JPG or PNG of the menu works.");
    if (f.size > 12_000_000) return setErr("That photo is over 12 MB. Take it again a little smaller.");
    setPic(URL.createObjectURL(f));
    const fd = new FormData(); fd.append("photo", f); void send(fd);
  };
  return (
    <>
      <h1 className="o-h">Bring the menu you already have</h1>
      <p className="o-sub">A photo of the printed card is enough. Nothing goes live before you've checked it.</p>
      <div className="o-names">
        <label>Name on the door<input value={name} maxLength={40} placeholder={hint} onChange={(e) => setName(e.target.value)} /></label>
        <label>Tables<span className="o-step"><button aria-label="One table less" onClick={() => setTables(Math.max(1, tables - 1))}><Icon n="minus" /></button><b className="num">{tables}</b><button aria-label="One table more" onClick={() => setTables(Math.min(40, tables + 1))}><Icon n="plus" /></button></span></label>
      </div>
      <div className="o-in2">
        <button className={cx("o-drop", over && "over", reading && pic && "read")} disabled={reading} onClick={() => file.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
          {pic ? <><img src={pic} alt="Your menu" />{reading && <span className="scan" />}</> : <Plate size={132} />}
          <b>{reading && pic ? "Reading your menu" : "Photo of your menu"}</b>
          <span>{reading && pic ? "This takes a few seconds" : "Take one now or drop a file here"}</span>
        </button>
        <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="o-paste">
          <label htmlFor="paste">Or paste it as text</label>
          <textarea id="paste" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Paneer Tikka 280\nDal Makhani 260\nButter Naan 60"} />
          <div><button className="btn" disabled={!text.trim() || reading} aria-disabled={!text.trim() || reading} onClick={() => void send({ text })}>{reading && !pic ? "Reading" : "Read this menu"}</button>
            <button className="btn lt" disabled={reading} onClick={() => void send({ sample: true })}>Use a sample menu</button></div>
        </div>
      </div>
      {err && <p className="o-err" role="alert">{err}</p>}
      <div className="o-next"><button className="btn lt" onClick={back}>Back</button><button className="btn lt" disabled={busy || reading} onClick={skip}>{busy ? "Opening" : `Start with ${hint}'s dishes`}</button></div>
    </>
  );
}

type Q = { key: string; dish: number; title: string; why: string; kind: "price" | "diet" | "twice" | "guess"; other?: number };
const DIET = [["veg", "Veg"], ["egg", "Has egg"], ["nonveg", "Non-veg"]] as const;
const NEXT = { veg: "egg", egg: "nonveg", nonveg: "veg", unknown: "veg" } as const;
/** What only a person can know. Nothing is chosen for them. */
function questions(all: DraftDish[]): Q[] {
  const out: Q[] = [], first = new Map<string, number>();
  all.forEach((d, i) => {
    const k = d.name.trim().toLowerCase();
    if (first.has(k)) out.push({ key: `t${i}`, dish: first.get(k)!, other: i, kind: "twice", title: `${d.name} is there twice`, why: `Once for ${inr(all[first.get(k)!]!.price)}, once for ${inr(d.price)}.` });
    else first.set(k, i);
    if (!d.price) out.push({ key: `p${i}`, dish: i, kind: "price", title: `${d.name}: which price?`, why: d.check.find((c) => /price|number/i.test(c)) ?? "We couldn't read one on your menu." });
    if (d.diet === "unknown") out.push({ key: `d${i}`, dish: i, kind: "diet", title: `${d.name}: veg, egg or non-veg?`, why: "There is no mark on your menu." });
  });
  if (all.some((d) => d.diet !== "unknown" && d.check.some((c) => /guess/i.test(c)))) out.push({ key: "guess", dish: -1, kind: "guess", title: "Did we guess the veg marks right?", why: "We only had the names to go by. Tap a mark to change it." });
  return out;
}

function Check({ draft, pic, dishes, setDishes, name, back, open, busy }: { draft: Draft; pic: string | null; dishes: DraftDish[]; setDishes: (d: DraftDish[]) => void; name: string; back: () => void; open: () => void; busy: boolean }) {
  const [asked] = useState(() => questions(draft.dishes));
  const [done, setDone] = useState<Record<string, string>>({});
  const [again, setAgain] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const set = (i: number, v: Partial<DraftDish>) => setDishes(dishes.map((d, j) => (j === i ? { ...d, ...v } : d)));
  const left = asked.filter((q) => !done[q.key]), cur = asked.find((q) => q.key === again) ?? left[0], kept = dishes.filter((d) => d.keep);
  const answer = (q: Q, text: string, v?: Partial<DraftDish>, at = q.dish) => { if (v) set(at, v); setDone({ ...done, [q.key]: text }); setAgain(null); setTyped(""); };
  const cats = [...new Set(dishes.map((d) => d.category))], holes = kept.filter((d) => !d.price || d.diet === "unknown" || !d.name.trim()).length;
  return (
    <div className="o-chk">
      <div className="pcol"><b>{pic ? "Your photo" : "Your menu"}</b><button onClick={back}>{pic ? "Take another" : "Change it"}</button>
        {pic ? <img className="ph0" src={pic} alt="The menu you photographed" /> : (
          <div className="paper"><h5>{name}</h5>{cats.map((c) => <div key={c}><h6>{c || "Menu"}</h6>{draft.dishes.map((d, i) => d.category === c && <div key={i} className={cx("pln", cur && (cur.dish === i || cur.other === i) && "q")}><span>{d.name}</span><u /><span className="num">{d.price ? d.price / 100 : "?"}</span></div>)}</div>)}</div>
        )}</div>
      <div className="rcol" ref={top}>
        <h1 className="o-h">{left.length ? `${dishes.length} dishes read. ${left.length} ${left.length === 1 ? "needs" : "need"} your eyes.` : `${kept.length} dishes, all checked.`}</h1>
        <p className="o-sub" style={{ marginBottom: 16 }}>{draft.sample ? "This is our sample menu. " : ""}Guests see nothing until you open the restaurant.</p>
        {asked.map((q) => q === cur ? (
          <div key={q.key} className="chk" role="group" aria-label={q.title}>
            <div className="hq"><i className="dotq" /><span><b>{q.title}</b><span>{q.why}</span></span></div>
            {q.kind === "price" && <form className="opts" onSubmit={(e) => { e.preventDefault(); const v = Math.round(Number(typed) * 100); if (v > 0) answer(q, inr(v), { price: v }); }}><label>₹<input autoFocus inputMode="decimal" value={typed} aria-label="Price" onChange={(e) => setTyped(e.target.value.replace(/[^\d.]/g, ""))} /></label><button className="btn lt" disabled={!(Number(typed) > 0)}>That's the price</button><button type="button" className="btn lt" onClick={() => answer(q, "Left out", { keep: false })}>Leave it out</button></form>}
            {q.kind === "diet" && <div className="opts">{DIET.map(([k, t]) => <button key={k} className="btn lt" onClick={() => answer(q, t, { diet: k })}>{t}</button>)}</div>}
            {q.kind === "twice" && <div className="opts"><button className="btn lt" onClick={() => answer(q, inr(dishes[q.dish]!.price), { keep: false }, q.other)}>Keep {inr(dishes[q.dish]!.price)}</button><button className="btn lt" onClick={() => answer(q, inr(dishes[q.other!]!.price), { keep: false }, q.dish)}>Keep {inr(dishes[q.other!]!.price)}</button><button className="btn lt" onClick={() => answer(q, "Both")}>Keep both</button></div>}
            {q.kind === "guess" && <div className="opts"><button className="btn lt" onClick={() => answer(q, "Checked")}>They're right</button></div>}
          </div>
        ) : (
          <button key={q.key} className="chk sm" onClick={() => setAgain(q.key)}><i className={cx("dotq", done[q.key] && "ok")} /><b>{done[q.key] && q.dish >= 0 ? dishes[q.dish]!.name : q.title}</b><span>{done[q.key] ?? "Next"}</span></button>
        ))}
        <div className="card o-dg"><div className="dgrid">
          {dishes.map((d, i) => (
            <div key={i} className={cx("d", !d.keep && "gone")}>
              <button aria-label={d.keep ? `Leave out ${d.name}` : `Put ${d.name} back`} title={d.keep ? "Leave it out" : "Put it back"} onClick={() => set(i, { keep: !d.keep })}>{d.img ? <Plate img={d.img} size={56} c={cur?.dish === i ? "ask" : ""} /> : <span className={cx("pl rim", cur?.dish === i && "ask")} style={{ "--s": "56px" } as React.CSSProperties} />}</button>
              <span><input aria-label="Dish" value={d.name} onChange={(e) => set(i, { name: e.target.value })} />
                <span className="pr">{d.diet !== "unknown" && <button aria-label={`${d.name} is ${d.diet}. Change`} style={{ minWidth: 24, minHeight: 30 }} onClick={() => set(i, { diet: NEXT[d.diet] })}><VegMark diet={d.diet} /></button>}₹<input className="num" inputMode="decimal" aria-label={`Price of ${d.name}`} value={d.price ? String(d.price / 100) : ""} placeholder="?" onChange={(e) => set(i, { price: Math.round(Number(e.target.value.replace(/[^\d.]/g, "")) * 100) || 0 })} /></span></span>
            </div>
          ))}</div>
          <p className="lib">Tap a plate to leave a dish out. The photos are stand-ins from our library, a dish without one gets an empty plate.</p></div>
        <div className="o-cf"><p><b>Allergens are still empty.</b> Until your chef fills them in, guests are told to ask a person.</p>
          <button className="btn" aria-disabled={busy || !!left.length || !!holes || !kept.length} onClick={() => { if (left.length || holes || !kept.length) { top.current?.scrollIntoView({ behavior: "smooth" }); if (!left.length) toast(holes ? "A dish still needs a price or a mark." : "Keep at least one dish.", true); } else if (!busy) open(); }}>{busy ? "Opening" : left.length ? `${left.length} left to check` : "Open the restaurant"}</button></div>
      </div>
    </div>
  );
}

/** The codes land on their tables, one after another. */
function Open({ name, took, tables, photo, staff }: { name: string; took: number; tables: number; photo: boolean; staff: { name: string; pin: string }[] }) {
  const cards = useCards();
  const floor = useQuery({ queryKey: ["floor", "new"], queryFn: () => staffApi<Floor>("GET", "/floor") });
  const [ref, size] = useSize<HTMLDivElement>();
  const list = floor.data?.tables ?? [], svg = new Map(cards.data?.tables.map((t) => [t.number, t.svg])), k = Math.min(1, size.w / 806, size.h / (Math.max(600, ...list.map((t) => t.y + t.h)) + 50) || 1);
  const s = Math.round(took / 1000);
  return (
    <div className="o-open o-page"><h1>{name} is open.</h1>
      <p>{took > 0 ? <>From {photo ? "a photo" : "a menu"} to {tables} {tables === 1 ? "table" : "tables"} in <b className="num">{s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`}</b>. </> : ""}Every table has its own code.</p>
      {staff.length > 0 && <div className="o-pins"><span>Write these down, we show them once</span>{staff.map((x) => <span key={x.name}>{x.name} <b className="num">{x.pin}</b></span>)}</div>}
      <div className="map" ref={ref}>{cards.error || floor.error ? <State error={cards.error ?? floor.error} retry={() => { void cards.refetch(); void floor.refetch(); }} /> : size.w > 0 && <div className="cam" style={{ transform: `scale(${k})` }}>
        {list.map((t, i) => { const S = Math.min(t.w, t.h) * 0.68; return <span key={t.id} className="tb" style={{ left: t.x + 14, top: t.y }}><Tabletop w={t.w} h={t.h}><span className="drop" style={{ position: "absolute", left: (t.w - S) / 2, top: (t.h - S) / 2, width: S, height: S, animationDelay: `${i * 70}ms` }} dangerouslySetInnerHTML={{ __html: (svg.get(t.number) ?? "").replace("<svg", '<svg style="width:100%;height:100%;display:block"') }} /></Tabletop><span className="lb cor num">{t.number}</span></span>; })}</div>}</div>
    </div>
  );
}
