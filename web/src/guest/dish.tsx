/** 4. One dish: sizes that really scale it, half and half, extras, what's in it. */
import { useState } from "react";
import { useParams } from "react-router";
import { inr } from "../lib/money";
import type { MenuItem } from "../lib/types";
import { cx, Icon, Mark, Plate, VegMark } from "../ui/parts";
import { ALLERGEN, BackButton, guessAdd, Head, JAIN_NOTE, large, mainVariant, placeWord, Sheet, soldOut, stateWord, Stepper, tick, useGuest, weight } from "./lib";
import { pickOption } from "./menu";
import { useAsk } from "./pay";

/** Plate width in px. "28 cm" is drawn 28/28 of 296, others step evenly from small to large. */
function widthOf(i: MenuItem, id: number | null): number {
  const n = i.variants.findIndex((v) => v.id === id), v = i.variants[n];
  if (!v) return 296;
  const cm = /(\d+(?:\.\d+)?)\s*cm/.exec(v.label);
  if (cm) return Math.round(296 * Math.max(0.7, Math.min(1.22, (Number(cm[1]) / 28) ** 0.78)));
  return i.variants.length < 2 ? 296 : Math.round(236 + (n / (i.variants.length - 1)) * 96);
}

export function Dish() {
  const { id } = useParams();
  const { items, menu, go } = useGuest();
  const i = items.get(Number(id));
  if (i) return <One key={i.id} i={i} />;
  return (
    <div className="scr">
      <Head left={<BackButton />} />
      <div className="fill"><Plate size={296} /></div>
      {menu && <div className="panel"><p style={{ fontWeight: 680, marginBottom: 12 }}>This dish isn't on the menu any more.</p><button className="cta" onClick={() => go("menu", { replace: true })}>Back to the menu</button></div>}
    </div>
  );
}

function One({ i }: { i: MenuItem }) {
  const { s, items, act, go, back, tell } = useGuest();
  const { ask } = useAsk();
  const partners = i.halfable ? [...items.values()].filter((x) => x.halfable && x.id !== i.id && !soldOut(x)) : [];
  const [size, setSize] = useState<number | null>(mainVariant(i)?.id ?? null);
  const [half, setHalf] = useState<MenuItem | null>(null);
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<number[]>(() => i.option_groups.flatMap((g) => g.options.filter((o) => o.available).slice(0, g.min).map((o) => o.id)));
  const [qty, setQty] = useState(1);
  const jain = s.me.diet === "jain" && i.jain === "on_request";
  const [note, setNote] = useState(jain ? JAIN_NOTE : "");
  const [noting, setNoting] = useState(jain);

  const variant = i.variants.find((v) => v.id === size) ?? null;
  const twin = (x: MenuItem) => x.variants.find((v) => v.label === variant?.label) ?? mainVariant(x);
  const base = Math.max(variant?.price ?? i.price, half ? (twin(half)?.price ?? half.price) : 0);
  const extra = i.option_groups.flatMap((g) => g.options).filter((o) => chosen.includes(o.id)).reduce((a, o) => a + o.price, 0);
  const unit = base + extra;
  const px = widthOf(i, size);
  const out = soldOut(i), word = stateWord(i);
  const short = i.option_groups.find((g) => chosen.filter((c) => g.options.some((o) => o.id === c)).length < g.min);
  const parts = half ? [i, half] : [i];
  const unsure = parts.filter((x) => !x.allergens);
  const inside = [...new Set(parts.flatMap((x) => x.allergens ?? []))];
  const clash = inside.filter((a) => s.me.avoid.includes(a));

  const add = () => {
    if (out) return;
    if (short) return tell(`Choose ${short.name.toLowerCase()} first`);
    tick(12);
    const body = { item: i.id, half: half?.id ?? null, variant: size, options: chosen, qty, note: note.trim() };
    void act("POST", "/g/cart", body, guessAdd(i, { variant, half, options: chosen, qty, note: note.trim(), unit }));
    back();
  };
  const similar = out ? [...items.values()].filter((x) => x.category === i.category && x.id !== i.id && !soldOut(x)).slice(0, 3) : [];
  return (
    <div className="scr">
      <Head left={<BackButton />} right={<button className="t7" onClick={() => go("table")}><Mark s={20} />{placeWord(s)}</button>} />
      <div className="stage">
        <span className={cx("bigplate", out && "sold")} style={{ transform: `translate(-50%,-50%) scale(${px / 296})` }}><Plate img={large(i.img)} half={half ? large(half.img) : null} size={296} c={out ? "off" : ""} alt={half ? `Half ${i.name}, half ${half.name}` : i.name} /></span>
        {half && (
          <>
            <span className="tag side" style={{ left: 16 }}>{i.name}</span>
            <button className="tag side" style={{ right: 16 }} aria-label={`Other half: ${half.name}. Change it`} onClick={() => setPicking(true)}>{half.name}<Icon n="swap" s={16} /></button>
          </>
        )}
      </div>
      <div className="panel dishp">
        <div className="scroll dishs">
          {partners.length > 0 ? (
            <div className="seg" style={{ marginBottom: 12 }}>
              <button className={half ? "" : "on"} aria-pressed={!half} onClick={() => { tick(); setHalf(null); }}>Whole</button>
              <button className={half ? "on" : ""} aria-pressed={!!half} onClick={() => { tick(); if (!half) setHalf(partners[0]!); }}>Half and half</button>
            </div>
          ) : null}
          <div className="dname"><h1 className={half ? "sr" : "disp"} tabIndex={-1}>{half ? `Half ${i.name}, half ${half.name}` : i.name}</h1>{word && <span className={word.cls}>{word.text}</span>}</div>
          <p className="ddesc"><VegMark diet={parts.some((x) => x.diet === "nonveg") ? "nonveg" : parts.some((x) => x.diet === "egg") ? "egg" : "veg"} /> {half ? "Priced as the dearer half." : i.description}</p>
          {i.variants.length > 1 && (i.halfable || i.variants.length > 2 ? (
            <div className="sizes">
              {i.variants.map((v, n) => {
                const d = Math.round((42 + (n / (i.variants.length - 1)) * 30));
                return <button key={v.id} className={size === v.id ? "on" : ""} aria-pressed={size === v.id} disabled={!v.available} onClick={() => { tick(); setSize(v.id); }}><i style={{ width: d, height: d }} /><span><b>{v.label}</b>{v.available ? `${v.note || `for ${v.serves}`}, ${inr(v.price)}` : "Sold out"}</span></button>;
              })}
            </div>
          ) : (
            <div className="seg">{i.variants.map((v) => <button key={v.id} className={size === v.id ? "on" : ""} aria-pressed={size === v.id} disabled={!v.available} onClick={() => { tick(); setSize(v.id); }}>{v.label}, {inr(v.price)}</button>)}</div>
          ))}
          {i.option_groups.map((g) => (
            <div key={g.id}>
              <p className="lbl">{g.name}{g.min > 0 && <small> choose {g.min}</small>}</p>
              <div className="chips">
                {g.options.map((o) => <button key={o.id} disabled={!o.available} className={cx("chip", chosen.includes(o.id) && "on", !o.available && "dead")} aria-pressed={chosen.includes(o.id)} aria-label={o.available ? undefined : `${o.name}, sold out`} onClick={() => { tick(); setChosen(pickOption(chosen, g, o.id)); }}>{o.name}{o.price ? ` ${inr(o.price)}` : ""}</button>)}
              </div>
            </div>
          ))}
          <p className={cx("facts", clash.length > 0 && "warn")}>
            {clash.length ? <><b>Has {clash.map((a) => ALLERGEN[a].toLowerCase()).join(" and ")}</b>, which you leave out. </> : inside.length ? `Has ${inside.map((a) => ALLERGEN[a].toLowerCase()).join(", ")}. ` : !unsure.length ? "The chef lists none of the allergens we track. " : ""}
            {unsure.length > 0 && <>Allergens: <button className="ask" onClick={() => void ask("person", `Allergens in ${unsure[0]!.name}?`)}>ask us</button>. The chef hasn't confirmed {half ? unsure.map((x) => x.name).join(" and ") : "this dish"} yet. </>}
            {!half && [i.serves > 1 && `Serves ${i.serves}`, `${i.prep_min} min`, i.jain === "yes" ? "Jain" : i.jain === "on_request" ? "Jain on request" : "", i.spice > 0 && ["", "mild", "medium hot", "hot"][Math.min(3, i.spice)], i.calories && `${i.calories} kcal`].filter(Boolean).join(", ")}{!half && "."}
          </p>
          {noting ? <label className="field in"><span>Note</span><input autoFocus={!jain} value={note} maxLength={80} placeholder="Less spicy, no onion" onChange={(e) => setNote(e.target.value)} /></label> : !out && <button className="chip" style={{ marginTop: 10 }} onClick={() => setNoting(true)}>Add a note for the kitchen</button>}
        </div>
        {out ? (
          <div style={{ paddingTop: 10 }}>
            <p style={{ fontWeight: 680, marginBottom: 10 }}>{similar.length ? "Sold out for now. Close to it:" : "Sold out for now."}</p>
            {similar.length > 0 ? <div className="trio on-panel">{similar.map((x) => <button key={x.id} onClick={() => go(`dish/${x.id}`, { replace: true })}><Plate img={x.img} size={76} /><b>{x.name}</b>{inr(mainVariant(x)?.price ?? x.price)}</button>)}</div> : <button className="cta" onClick={back}>Back to the menu</button>}
          </div>
        ) : (
          <div className="buy"><Stepper name={i.name} qty={qty} min={1} unit={weight({ variant: size }, i)} onChange={setQty} /><button className="cta" onClick={add}>{s.restaurant.service_flow === "table" ? "Put on our table" : "Add to my order"} <b className="num">{inr(unit * qty)}</b></button></div>
        )}
      </div>
      {picking && (
        <Sheet label="The other half" onClose={() => setPicking(false)}>
          <p className="disp" style={{ fontSize: 24, marginBottom: 14 }}>The other half</p>
          <div className="halves">{partners.map((x) => <button key={x.id} aria-pressed={half?.id === x.id} onClick={() => { tick(); setHalf(x); setPicking(false); }}><Plate img={x.img} size={92} c={half?.id === x.id ? "ready" : ""} /><b>{x.name}</b>{inr(twin(x)?.price ?? x.price)}</button>)}</div>
        </Sheet>
      )}
    </div>
  );
}
