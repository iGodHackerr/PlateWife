/** 2 and 3: the menu in its five layouts, and "What fits you?". The layout is a setting, never a kind of restaurant. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { inr } from "../lib/money";
import type { Allergen, MenuItem, MenuOption } from "../lib/types";
import { At, cx, Icon, Mark, personColor, Plate, Tabletop, VegMark } from "../ui/parts";
import { ALLERGEN, filtering, fit, guessAdd, Head, jainNote, large, lay, lineKeys, mainVariant, oneTap, placeWord, per, soldOut, stateWord, Stepper, tick, useGuest, useNow, weight } from "./lib";
import { PaySheet, PersonButton, useAsk, useCheckout, usualKey, type Usual as Last } from "./pay";
import { unlock } from "./voice";

export function MenuScreen() {
  const { s, menu, menuError, retryMenu } = useGuest();
  if (!menu) return menuError ? <MenuFail text={menuError.message} retry={retryMenu} /> : <MenuWait />;
  if (!menu.items.length) return <MenuFail text="The kitchen hasn't put anything on the menu yet." retry={retryMenu} />;
  const Layout = { runner: Runner, tray: Tray, usual: Usual, list: List, courses: Courses }[s.restaurant.menu_layout] ?? Runner;
  return <Layout />;
}
function MenuWait() {
  const { s } = useGuest();
  return (
    <div className="scr" role="status" aria-label="Loading the menu">
      <Head title={s.restaurant.name} right={<span className="t7"><Mark s={20} />{placeWord(s)}</span>} />
      <div className="scroll" style={{ flex: 1, paddingTop: 62 }}>{[0, 1, 2, 3].map((i) => <div className="run" key={i}><span className="pb wait"><Plate size={226} /></span></div>)}</div>
    </div>
  );
}
function MenuFail({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="scr center pad">
      <Plate size={150} />
      <h1 className="disp" style={{ fontSize: 28, margin: "24px 0 10px" }} tabIndex={-1}>The menu isn't here yet</h1>
      <p className="lead" style={{ marginBottom: 20 }}>{text}</p>
      <button className="cta" onClick={retry}>Try again</button>
      <PersonButton className="cta alt thin" s={20} />
    </div>
  );
}

// ───────── Shared by the layouts ─────────
/** The dishes to show, in menu order, with the guest's own filter applied. */
function useShown() {
  const { s, menu, quick } = useGuest();
  return useMemo(() => {
    const order = new Map(menu!.categories.map((c, i) => [c.id, i]));
    const all = [...menu!.items].sort((a, b) => (order.get(a.category) ?? 99) - (order.get(b.category) ?? 99));
    const on = filtering(s.me, quick);
    const list = on ? all.filter((i) => fit(i, s.me, quick) === "yes") : all;
    return { all, on, list };
  }, [menu, s.me, quick]);
}
function useAdd() {
  const { act, s, go } = useGuest();
  return (i: MenuItem, el?: Element | null) => {
    if (!oneTap(i)) return go(`dish/${i.id}`, { plate: el });
    tick();
    const variant = mainVariant(i), note = jainNote(i, s.me);
    void act("POST", "/g/cart", { item: i.id, variant: variant?.id ?? null, qty: 1, note }, guessAdd(i, { variant, note, unit: variant?.price ?? i.price }));
  };
}
const useInCart = () => {
  const { s } = useGuest();
  return (id: number) => s.cart.reduce((n, l) => n + (l.item === id || l.half === id ? l.qty : 0), 0);
};

/** The photo opens the dish. Screen readers get the name instead, so nothing is read twice. */
function DishPlate({ i, size, big }: { i: MenuItem; size: number; big?: boolean }) {
  const { go } = useGuest();
  return (
    <button className={cx("pb", soldOut(i) && "sold")} data-dish={i.id} tabIndex={-1} aria-hidden="true" onClick={(e) => go(`dish/${i.id}`, { plate: e.currentTarget })}>
      <Plate img={big ? large(i.img) : i.img} size={size} c={soldOut(i) ? "off" : ""} />
    </button>
  );
}
function DishName({ i, className, size }: { i: MenuItem; className?: string; size?: number }) {
  const { go } = useGuest();
  return <h3 className={className} style={{ fontSize: size }}><button className="namebtn" onClick={(e) => go(`dish/${i.id}`, { plate: e.currentTarget.closest("[data-row]")?.querySelector("[data-dish]") })}>{i.name}</button></h3>;
}
function AddButton({ i, soft }: { i: MenuItem; soft?: boolean }) {
  const add = useAdd(), n = useInCart()(i.id);
  if (soldOut(i)) return null;
  return (
    <button className={cx("add", soft && "soft")} aria-label={`Add ${i.name}${n ? `, ${n} on the table` : ""}`} onClick={(e) => add(i, e.currentTarget.closest("[data-row]")?.querySelector("[data-dish]"))}>
      <Icon n="plus" s={24} />{n > 0 && <i key={n} className="cnt num">{n}</i>}
    </button>
  );
}

function useSpy(list: MenuItem[]): { box: RefObject<HTMLDivElement | null>; on: number | undefined; jump: (id: number) => void; onScroll: () => void } {
  const { scroll } = useGuest();
  const box = useRef<HTMLDivElement>(null), hold = useRef(0);
  const [on, setOn] = useState<number | undefined>(list[0]?.category);
  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    scroll.current.menu = el.scrollTop;
    if (Date.now() < hold.current) return;
    const heads = [...el.querySelectorAll<HTMLElement>("[data-cat]")];
    const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    const at = end ? heads[heads.length - 1] : heads.filter((h) => h.offsetTop <= el.scrollTop + el.clientHeight * 0.35).pop();
    setOn(Number((at ?? heads[0])?.dataset.cat) || undefined);
  };
  useLayoutEffect(() => {
    if (box.current && scroll.current.menu) box.current.scrollTop = scroll.current.menu;
    onScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const jump = (id: number) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-cat="${id}"]`);
    hold.current = Date.now() + 700;
    setOn(id);
    if (el) box.current!.scrollTo({ top: el.offsetTop - 12, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return { box, on, jump, onScroll };
}
function Cats({ list, on, jump }: { list: MenuItem[]; on?: number; jump: (id: number) => void }) {
  const { menu, go, s, quick } = useGuest();
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>(".on");
    if (el) bar.current!.scrollTo({ left: el.offsetLeft - 60, behavior: "smooth" });
  }, [on]);
  const has = new Set(list.map((i) => i.category));
  return (
    <div className="catbar">
      <nav className="cats" ref={bar} aria-label="Menu sections">
        {menu!.categories.filter((c) => has.has(c.id)).map((c) => <button key={c.id} className={on === c.id ? "on" : ""} aria-current={on === c.id || undefined} onClick={() => jump(c.id)}>{c.name}</button>)}
      </nav>
      <button className={cx("t7 sq", filtering(s.me, quick) && "lit")} aria-label="What fits you? Filter the menu" onClick={() => go("fits")}><Icon n="filter" /></button>
    </div>
  );
}
/** Says what is hidden and why, in one line. */
function FilterLine({ shown, all }: { shown: number; all: number }) {
  const { s, quick, setQuick, act, go } = useGuest();
  if (!filtering(s.me, quick)) return null;
  const words = [{ veg: "Veg", jain: "Jain", egg: "Veg and egg", any: "" }[s.me.diet], ...s.me.avoid.map((a) => `no ${ALLERGEN[a].toLowerCase()}`), quick.cheap && "under ₹300", quick.fast && "ready in 10 min"].filter(Boolean).join(", ");
  const clear = () => {
    setQuick({ cheap: false, fast: false });
    void act("PATCH", "/g/me", { diet: "any", avoid: [] }, (n) => { n.me.diet = "any"; n.me.avoid = []; });
  };
  return (
    <p className="fline">
      <button onClick={() => go("fits")}><b>{words}</b><small>{shown} of {all} dishes fit</small></button>
      <button className="chip" onClick={clear}>Show all</button>
    </p>
  );
}
const Nothing = () => <p className="lead" style={{ padding: "50px 30px", textAlign: "center" }}>Nothing fits all of that tonight. Loosen one filter, or ask a person.</p>;

/** Table pill in the header. Opens what this table ordered, before that the shared table. The dock always opens the cart. */
const Pill = ({ mark = true }: { mark?: boolean }) => {
  const { s, go } = useGuest();
  return <button className="t7" onClick={() => go(s.orders.length ? "cooking" : "table")}>{mark && s.restaurant.service_flow === "table" && <Mark s={20} />}{placeWord(s)}</button>;
};

/** A small table with what's on it, live. */
function MiniTable({ w, cooking }: { w: number; cooking?: boolean }) {
  const { s, items, fresh } = useGuest();
  const now = useNow(5000);
  const spots = cooking
    ? lay(s.orders.flatMap((o) => o.lines).filter((l) => l.status !== "cancelled"), items).map((p) => ({ ...p, c: p.line.status === "cooking" ? "cook" : p.line.status === "placed" ? "ghost" : p.line.status, ring: undefined as string | undefined, p: p.line.status === "cooking" ? progress(p.line, now) : undefined }))
    : lay(s.cart, items, lineKeys(s.cart)).map((p) => {
      const g = s.guests.find((x) => x.id === fresh.get(p.line.item));
      return { ...p, c: cx("land", p.line.problem && "off"), ring: g && personColor(g.color), p: g ? 100 : undefined };
    });
  return (
    <Tabletop w={w}>
      {!spots.length && <At x={50} y={50}><Plate size={w * 0.6} /></At>}
      {spots.map((p) => <At key={p.key} x={p.x} y={p.y} className="anim"><Plate img={p.line.img} half={p.line.half_img} size={(w * p.r) / 50} c={p.c} ring={p.ring} progress={p.p} /></At>)}
    </Tabletop>
  );
}
export function progress(l: { started_at: string | null; eta: string | null; prep_min: number }, now: number): number {
  if (!l.started_at) return 0;
  const from = Date.parse(l.started_at), to = l.eta ? Date.parse(l.eta) : from + l.prep_min * 60_000;
  return Math.max(3, Math.min(97, ((now - from) / Math.max(1, to - from)) * 100));
}

function Dock() {
  const { s, go, unsent } = useGuest();
  const n = s.cart.reduce((a, l) => a + l.qty, 0);
  const lines = s.orders.flatMap((o) => o.lines).filter((l) => l.status !== "cancelled");
  const cooking = lines.filter((l) => l.status !== "served").length;
  const mode = s.restaurant.ai.mode;
  const table = s.restaurant.service_flow === "table";
  return (
    <div className="dock">
      {n > 0 || !lines.length ? (
        <button className="cart" onClick={() => go("table")} aria-label={n ? `Open ${table ? "our table" : "your order"}: ${n} ${n === 1 ? "dish" : "dishes"}, ${inr(s.cart_total)}${cooking ? `. ${cooking} more on the way` : ""}` : `Open ${table ? "our table" : "your order"}`}>
          <MiniTable w={60} />
          <span>{n ? <b className="num bump" key={s.cart_total}>{inr(s.cart_total)}</b> : <b>{table ? "Our table" : "Your order"}</b>}<small className={cx(!unsent && n > 0 && cooking > 0 && "live")}>{unsent ? `${unsent} not sent yet` : n && cooking ? `${cooking} on the way` : n ? `${table ? "Our table" : "Your order"}, ${n} ${n === 1 ? "dish" : "dishes"}` : "Nothing yet"}</small></span>
        </button>
      ) : (
        <button className="cart" onClick={() => go("cooking")}>
          <MiniTable w={60} cooking />
          <span><b>{cooking ? "Cooking now" : "All served"}</b><small>{cooking ? `${cooking} ${cooking === 1 ? "dish" : "dishes"} to come` : "See the bill"}</small></span>
        </button>
      )}
      <PersonButton />
      {mode !== "off" && <button className="dbtn ai" onClick={() => { unlock(); go(mode === "voice" ? "waiter" : "waiter/type"); }}><Icon n={mode === "voice" ? "mic" : "key"} s={24} />AI waiter</button>}
    </div>
  );
}

// ───────── Runner: big plates down the length of the table ─────────
function Runner() {
  const { s } = useGuest();
  const { all, list, on: filtered } = useShown();
  const spy = useSpy(list);
  let cat = -1;
  return (
    <div className="scr">
      <Head title={s.restaurant.name} right={<Pill />} />
      <Cats list={list} on={spy.on} jump={spy.jump} />
      {filtered && <FilterLine shown={list.length} all={all.length} />}
      <div className="scroll" ref={spy.box} onScroll={spy.onScroll} style={{ flex: 1, padding: "14px 0 150px" }}>
        {!list.length && <Nothing />}
        {list.map((i) => {
          const start = i.category !== cat;
          cat = i.category;
          const w = stateWord(i);
          return (
            <article className="run" key={i.id} data-row data-cat={start ? i.category : undefined}>
              <DishPlate i={i} size={i.course === "drink" ? 196 : 226} />
              <div className="tx">
                <span className="meta"><VegMark diet={i.diet} />{w ? <span className={w.cls}>{w.text}</span> : i.badge || `${i.prep_min} min`}</span>
                <DishName i={i} className="disp" />
                <p>{i.description}{i.serves > 1 ? `${/[.!?]$/.test(i.description) || !i.description ? "" : "."} Serves\u00a0${i.serves}.` : ""}</p>
                <div className="pr"><span className="num">{inr(mainVariant(i)?.price ?? i.price)}</span><AddButton i={i} /></div>
              </div>
            </article>
          );
        })}
      </div>
      <Dock />
    </div>
  );
}

// ───────── Tray: what came out today ─────────
function Tray() {
  const { s, items, act, go } = useGuest();
  const { all, list, on: filtered } = useShown();
  const spy = useSpy(list);
  const add = useAdd();
  const [touched, setTouched] = useState<number | null>(null);
  const co = useCheckout();
  const line = s.cart.find((l) => l.item === touched) ?? s.cart[s.cart.length - 1];
  const before = s.restaurant.payment_timing === "before";
  const change = (qty: number) => line && line.id > 0 && void act("PATCH", `/g/cart/${line.id}`, { qty }, (n) => {
    const l = n.cart.find((x) => x.id === line.id);
    if (!l) return;
    n.cart_total += l.unit_price * (qty - l.qty);
    l.total = l.unit_price * qty;
    l.qty = qty;
    if (!qty) n.cart = n.cart.filter((x) => x !== l);
  });
  return (
    <div className="scr">
      <Head title={s.restaurant.name} size={27} right={<Pill />} />
      {s.restaurant.tagline && <p className="tagl">{s.restaurant.tagline}</p>}
      {(new Set(list.map((i) => i.category)).size > 1 || filtered) && <Cats list={list} on={spy.on} jump={spy.jump} />}
      {filtered && <FilterLine shown={list.length} all={all.length} />}
      <div className="scroll tray" ref={spy.box} onScroll={spy.onScroll}>
        {!list.length && <Nothing />}
        {list.map((i, n) => {
          const w = stateWord(i), v = mainVariant(i);
          return (
            <article key={i.id} data-row data-cat={list[n - 1]?.category !== i.category ? i.category : undefined}>
              <DishPlate i={i} size={150} />
              <DishName i={i} className="disp" size={19} />
              <b className="num">{inr(v?.price ?? i.price)}{per(i, v)}</b>
              <span className="note">{w ? w.text : i.badge || (i.serves > 1 ? `Serves ${i.serves}` : i.description)}</span>
              {!soldOut(i) && <button className="add" aria-label={`Add ${i.name}`} onClick={(e) => { setTouched(i.id); add(i, e.currentTarget.closest("[data-row]")?.querySelector("[data-dish]")); }}><Icon n="plus" /></button>}
            </article>
          );
        })}
      </div>
      <div className="panel">
        {line ? (
          <>
            <div className="between" style={{ marginBottom: 12 }}>
              <button className="m" onClick={() => go("table")}><b style={{ fontWeight: 720 }}>{line.name}</b><br /><span style={{ color: "var(--ink2)", fontSize: 15 }}>{s.cart.length > 1 ? `See all ${s.cart.length} things` : `${inr(line.unit_price)}${per(items.get(line.item), items.get(line.item)?.variants.find((x) => x.id === line.variant))}`}</span></button>
              <Stepper name={line.name} qty={line.qty} unit={weight(line, items.get(line.item))} onChange={change} />
            </div>
            <button className="cta" aria-disabled={co.busy} onClick={() => (before ? void co.start() : go("table"))}>{co.busy ? "One moment" : before ? "Pay and collect" : "See your order"} <b className="num">{inr(s.cart_total)}</b></button>
          </>
        ) : (
          <div className="between"><span>{s.orders.length ? <button className="cta" onClick={() => go("cooking")}>See your order</button> : <><b style={{ fontWeight: 720 }}>Tap plus to start your box</b><br /><span style={{ color: "var(--ink2)", fontSize: 15 }}>You pay here and pick it up at the counter</span></>}</span><PersonButton /></div>
        )}
      </div>
      {co.payment && <PaySheet payment={co.payment} onClose={co.close} onPaid={() => { co.close(); go("cooking"); }} />}
    </div>
  );
}

// ───────── Usual first: repeat in one tap ─────────
function Usual() {
  const { s, items, act, go } = useGuest();
  const { all, list, on: filtered } = useShown();
  const spy = useSpy(list);
  const last = useMemo(() => { try { return JSON.parse(localStorage.getItem(usualKey(s.restaurant.slug)) ?? "null") as Last | null; } catch { return null; } }, [s.restaurant.slug]);
  const known = last && items.get(last.item) && !soldOut(items.get(last.item)!) ? items.get(last.item)! : null;
  const [pick, setPick] = useState<number | null>(null);
  const hero = (pick != null ? items.get(pick) : null) ?? known ?? list.find((i) => i.tags.includes("popular") && !soldOut(i)) ?? list.find((i) => i.badge && !soldOut(i)) ?? list.find((i) => !soldOut(i)) ?? list[0];
  const [opts, setOpts] = useState<Record<number, number[]>>({});
  const co = useCheckout();
  if (!hero) return <div className="scr"><Head title={s.restaurant.name} size={27} right={<Pill />} /><FilterLine shown={0} all={all.length} /><Nothing /></div>;
  const usual = hero === known;
  const variant = hero.variants.find((v) => usual && v.id === last!.variant && v.available) ?? mainVariant(hero);
  const chosen = opts[hero.id] ?? (usual ? last!.options : hero.option_groups.filter((g) => g.min > 0).flatMap((g) => g.options.filter((o) => o.available).slice(0, g.min).map((o) => o.id)));
  const picked = hero.option_groups.flatMap((g) => g.options).filter((o) => chosen.includes(o.id));
  const unit = (variant?.price ?? hero.price) + picked.reduce((a, o) => a + o.price, 0);
  const before = s.restaurant.payment_timing === "before";
  const others = list.filter((i) => i !== hero && !soldOut(i)).slice(0, 3);
  const put = () => act("POST", "/g/cart", { item: hero.id, variant: variant?.id ?? null, options: chosen, qty: 1 }, guessAdd(hero, { variant, options: chosen, unit }));
  const toggle = (g: MenuItem["option_groups"][number], o: MenuOption) => setOpts({ ...opts, [hero.id]: pickOption(chosen, g, o.id) });
  const empty = !s.cart.length;
  return (
    <div className="scr">
      <Head title={s.restaurant.name} size={27} right={<span style={{ display: "flex", gap: 8 }}><IconPerson className="t7 sq" /><Pill mark={false} /></span>} />
      <div className="scroll" ref={spy.box} onScroll={spy.onScroll} style={{ flex: 1, paddingBottom: empty ? 24 : 120 }}>
        <div className="hero">
          <div style={{ padding: "12px 22px 0" }}>
            <h1 className="disp" style={{ fontSize: 35, lineHeight: 1.08 }}>{usual ? "The usual?" : hero.name}</h1>
            <p className="lead" style={{ marginTop: 6 }}>{usual ? [hero.name, variant?.label, ...picked.map((o) => o.name.toLowerCase())].filter(Boolean).join(", ") : hero.badge || hero.description}</p>
          </div>
          <div className="fill" data-row><DishPlate i={hero} size={286} big /></div>
          <div style={{ padding: "0 20px 14px" }}>
            {hero.option_groups.length > 0 && (
              <div className="chips" style={{ justifyContent: "center", marginBottom: 14 }}>
                {hero.option_groups.flatMap((g) => g.options.map((o) => <button key={o.id} disabled={!o.available} className={cx("chip tint", chosen.includes(o.id) && "on", !o.available && "dead")} aria-pressed={chosen.includes(o.id)} onClick={() => { tick(); toggle(g, o); }}>{o.name}{o.price ? ` ${inr(o.price)}` : ""}</button>))}
              </div>
            )}
            <button className="cta" aria-disabled={co.busy} onClick={() => (before && empty ? void co.start(put) : void put())}>{co.busy ? "One moment" : before && empty ? `Pay, get my ${s.restaurant.words.order.toLowerCase()}` : "Add to my order"} <b className="num">{inr(unit)}</b></button>
          </div>
          <div className="trio">{others.map((i) => <button key={i.id} onClick={() => { tick(); setPick(i.id); spy.box.current?.scrollTo({ top: 0, behavior: "smooth" }); }}><Plate img={i.img} size={92} /><b>{i.name}</b>{inr(mainVariant(i)?.price ?? i.price)}</button>)}</div>
        </div>
        <Cats list={list} on={spy.on} jump={spy.jump} />
        {filtered && <FilterLine shown={list.length} all={all.length} />}
        <Rows list={list} />
      </div>
      {!empty && <Dock />}
      {co.payment && <PaySheet payment={co.payment} onClose={co.close} onPaid={() => { co.close(); go("cooking"); }} />}
    </div>
  );
}
/** One of, or up to max of: the group's own numbers decide. */
export function pickOption(chosen: number[], g: { min: number; max: number; options: MenuOption[] }, id: number): number[] {
  const mine = chosen.filter((x) => g.options.some((o) => o.id === x)), rest = chosen.filter((x) => !mine.includes(x));
  if (mine.includes(id)) return mine.length > g.min ? chosen.filter((x) => x !== id) : chosen;
  return g.max === 1 ? [...rest, id] : g.max > 0 && mine.length >= g.max ? [...rest, ...mine.slice(1), id] : [...chosen, id];
}

// ───────── List: many dishes, two languages ─────────
function Rows({ list }: { list: MenuItem[] }) {
  const n = useInCart();
  let cat = -1;
  return (
    <div className="rows">
      {!list.length && <Nothing />}
      {list.map((i) => {
        const start = i.category !== cat;
        cat = i.category;
        const main = mainVariant(i), other = i.variants.find((v) => v !== main && v.available), w = stateWord(i), on = n(i.id);
        return (
          <article className="row dishrow" key={i.id} data-row data-cat={start ? i.category : undefined}>
            <DishPlate i={i} size={92} />
            <span className="m">
              <span className="nm"><VegMark diet={i.diet} /><DishName i={i} /></span>
              {i.name_local ? <span className="loc" lang="hi">{i.name_local}</span> : <span className="loc two">{i.description}</span>}
              <span className="num" style={{ fontSize: 15.5 }}><b style={{ fontWeight: 720 }}>{inr(main?.price ?? i.price)}</b><span className="aft">{other ? `, ${inr(other.price)} ${other.label.toLowerCase()}` : per(i, main)}{on ? `, ${on} on your table` : ""}</span></span>
              {w && <span className={w.cls} style={{ marginLeft: 8 }}>{w.text}</span>}
            </span>
            <AddButton i={i} />
          </article>
        );
      })}
    </div>
  );
}
function List() {
  const { s, go } = useGuest();
  const { all, list, on: filtered } = useShown();
  const spy = useSpy(list);
  const ai = s.restaurant.ai.mode;
  const cooking = !s.cart.length && s.orders.length > 0;
  return (
    <div className="scr">
      <Head title={s.restaurant.name} size={33} right={<Pill />} />
      <Cats list={list} on={spy.on} jump={spy.jump} />
      {filtered && <FilterLine shown={list.length} all={all.length} />}
      <div className="scroll listcard" ref={spy.box} onScroll={spy.onScroll}><Rows list={list} /></div>
      <div className="lbar">
        <button className="cta" onClick={() => go(cooking ? "cooking" : "table")}>{cooking ? "Cooking now" : "Our table"} {!cooking && s.cart.length > 0 && <b className="num bump" key={s.cart_total}>{inr(s.cart_total)}</b>}</button>
        <IconPerson />
        {ai !== "off" && <button className="cta dark" aria-label="AI waiter" onClick={() => { unlock(); go(ai === "voice" ? "waiter" : "waiter/type"); }}><Icon n={ai === "voice" ? "mic" : "key"} s={24} /></button>}
      </div>
    </div>
  );
}
function IconPerson({ className = "cta dark" }: { className?: string }) {
  const { ask, open } = useAsk();
  return <button className={cx(className, open("person") && "asked")} aria-label={open("person") ? "Someone is on the way" : "Call a person"} onClick={() => void ask("person")}><Icon n="bell" s={24} /></button>;
}

// ───────── Courses: one evening, in order ─────────
function Courses() {
  const { s, menu, go } = useGuest();
  const { all, list, on: filtered } = useShown();
  const spy = useSpy(list);
  const { ask, open } = useAsk();
  const captain = open("person");
  return (
    <div className="scr">
      <div className="ghd" style={{ padding: "14px 26px 0", alignItems: "flex-start" }}>
        <span><h1 className="disp" style={{ fontSize: 44 }} tabIndex={-1}>{s.restaurant.name}</h1>{s.restaurant.tagline && <p style={{ color: "var(--tx2)", fontSize: 16.5, marginTop: 6 }}>{s.restaurant.tagline}</p>}</span>
        <button className={cx("t7 sq", filtered && "lit")} aria-label="What fits you? Filter the menu" onClick={() => go("fits")}><Icon n="filter" /></button>
      </div>
      {filtered && <FilterLine shown={list.length} all={all.length} />}
      <div className="scroll crs" ref={spy.box} onScroll={spy.onScroll}>
        {!list.length && <Nothing />}
        {list.map((i, n) => {
          const w = stateWord(i);
          return (
            <article key={i.id} data-row className={n % 2 ? "rev" : ""} data-cat={list[n - 1]?.category !== i.category ? i.category : undefined}>
              <DishPlate i={i} size={134} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ color: "var(--ac)", fontSize: 15.5, fontWeight: 560 }}>{menu!.categories.find((c) => c.id === i.category)?.name}</span>
                <DishName i={i} className="disp" size={24} />
                <span style={{ color: "var(--tx2)", fontSize: 15 }}>{w ? w.text : inr(mainVariant(i)?.price ?? i.price)}</span>
              </span>
            </article>
          );
        })}
      </div>
      {s.cart.length || s.orders.length ? <Dock /> : (
        <div style={{ padding: "8px 20px 28px", flex: "none" }}>
          <button className="cta" onClick={() => void ask("person", "Ready to order", true)}>{captain ? (captain.taken_by ? `${captain.taken_by} is coming` : "Your captain knows") : "Ask your captain"}</button>
          <p className="fine">Your captain takes the order at the table</p>
        </div>
      )}
    </div>
  );
}

// ───────── 3. What fits you? ─────────
const SHIFT = [[0, 4], [-3, -5], [4, 3], [-5, 2], [2, -3], [5, -4], [-2, 5], [3, -2]];
export function Fits() {
  const { s, menu, menuError, retryMenu, quick, setQuick, act, go } = useGuest();
  const [allergy, setAllergy] = useState(s.me.allergy);
  const [telling, setTelling] = useState(!!s.me.allergy);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(96);
  const all = menu?.items ?? [];
  const cols = all.length <= 9 ? 3 : all.length <= 24 ? 4 : 5;
  useLayoutEffect(() => { if (box.current) setSize(Math.min(112, Math.floor((box.current.clientWidth - 8 * (cols - 1)) / cols) - 4)); }, [cols, all.length]);
  if (!menu) return menuError ? <MenuFail text={menuError.message} retry={retryMenu} /> : <MenuWait />;
  const me = s.me, of = all.map((i) => fit(i, me, quick));
  const yes = of.filter((x) => x === "yes").length, ask = of.filter((x) => x === "ask").length;
  const diet = (d: typeof me.diet) => { tick(); const next = me.diet === d ? "any" : d; void act("PATCH", "/g/me", { diet: next }, (n) => { n.me.diet = next; }); };
  const avoid = (a: Allergen) => { tick(); const next = me.avoid.includes(a) ? me.avoid.filter((x) => x !== a) : [...me.avoid, a]; void act("PATCH", "/g/me", { avoid: next }, (n) => { n.me.avoid = next; }); };
  const save = () => { if (allergy.trim() !== me.allergy) void act("PATCH", "/g/me", { allergy: allergy.trim() }, (n) => { n.me.allergy = allergy.trim(); }); };
  const clear = () => { setQuick({ cheap: false, fast: false }); void act("PATCH", "/g/me", { diet: "any", avoid: [] }, (n) => { n.me.diet = "any"; n.me.avoid = []; }); };
  const seen = (Object.keys(ALLERGEN) as Allergen[]).filter((a) => me.avoid.includes(a) || all.some((i) => i.allergens?.includes(a)));
  const chip = (on: boolean, text: string, tap: () => void) => <button key={text} className={cx("chip", on && "on")} aria-pressed={on} onClick={tap}>{on && <Icon n="check" s={18} />}{text}</button>;
  return (
    <div className="scr">
      <Head title="What fits you?" size={24} right={<button className="t7 sq" aria-label="Close" onClick={() => { save(); go("menu"); }}><Icon n="x" /></button>} />
      <div className="fits scroll" ref={box} aria-hidden="true">
        {all.map((i, n) => <span key={i.id} className={cx("fp", of[n] !== "yes" && "no")} style={{ translate: `${SHIFT[n % 8]![0]}px ${SHIFT[n % 8]![1]}px` }}><Plate img={i.img} size={size} c={of[n] === "yes" ? "" : "off"} /></span>)}
      </div>
      <div className="panel fitp scroll">
        <p className="lbl">Diet</p>
        <div className="chips">{chip(me.diet === "veg", "Veg", () => diet("veg"))}{chip(me.diet === "jain", "Jain", () => diet("jain"))}{chip(me.diet === "egg", "Egg is fine", () => diet("egg"))}</div>
        <p className="lbl">Tonight</p>
        <div className="chips">{chip(quick.cheap, "Under ₹300", () => setQuick({ ...quick, cheap: !quick.cheap }))}{chip(quick.fast, "Ready in 10 min", () => setQuick({ ...quick, fast: !quick.fast }))}</div>
        <p className="lbl">Leave out</p>
        <div className="chips">{seen.map((a) => chip(me.avoid.includes(a), ALLERGEN[a], () => avoid(a)))}{!telling && <button className="chip" onClick={() => setTelling(true)}>I have an allergy</button>}</div>
        {telling && <label className="field in"><span>Allergy</span><input autoFocus={!me.allergy} value={allergy} maxLength={80} placeholder="The kitchen sees this in red" onChange={(e) => setAllergy(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /></label>}
        <button className="cta" style={{ marginTop: 18 }} aria-live="polite" onClick={() => { save(); if (yes) go("menu"); else clear(); }}>{yes ? `Show ${yes} ${yes === 1 ? "dish" : "dishes"}` : "Nothing fits. Clear the filters"}</button>
        {ask > 0 && <p className="fine ink">{ask} more {ask === 1 ? "dish" : "dishes"}: ask us. The chef hasn't confirmed what's in {ask === 1 ? "it" : "them"}.</p>}
      </div>
    </div>
  );
}
