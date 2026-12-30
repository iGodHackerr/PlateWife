/** 5 and 8: our table before the order, and the same table while it cooks. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { inr } from "../lib/money";
import type { CartLine, GuestState, MenuItem, OrderLine } from "../lib/types";
import { At, cx, Icon, Mark, personColor, Plate, Tabletop, Who } from "../ui/parts";
import { BackButton, guessAdd, Head, lay, letterOf, lineKeys, mainVariant, nameOf, names, placeWord, Seats, Sheet, soldOut, Stepper, tick, useFit, useGuest, useNow, weight } from "./lib";
import { progress } from "./menu";
import { PaySheet, PersonButton, useAsk, useCheckout, usePlace } from "./pay";

// ───────── 5. Our table ─────────
export function Table() {
  const { s, items, fresh, go, act, tell, offline } = useGuest();
  const [box, w] = useFit(266);
  const [edit, setEdit] = useState<string | null>(null);
  const { place, busy } = usePlace();
  const co = useCheckout();
  const table = s.restaurant.service_flow === "table";
  const before = s.restaurant.payment_timing === "before";
  const orders = useRef(s.orders.length);
  const first = useRef(true);
  useEffect(() => { first.current = false; }, []);
  useEffect(() => {
    // Someone placed the order, maybe on another phone. Everybody goes to watch it cook.
    if (s.orders.length > orders.current && !s.cart.length && !co.busy && !co.payment) {
      const by = s.orders[s.orders.length - 1];
      if (by) tell(by.status === "held" ? "Order's in." : "Order's in. The kitchen has it.", { quiet: true });
      go("cooking", { replace: true });
    }
    orders.current = s.orders.length;
  }, [s.orders, s.cart.length, co.busy, co.payment, go, tell]);

  const set = (l: CartLine, change: Partial<Pick<CartLine, "qty" | "note" | "eaters">>) => {
    if (l.id < 0) return;
    void act("PATCH", `/g/cart/${l.id}`, change, (n) => {
      const x = n.cart.find((c) => c.id === l.id);
      if (!x) return;
      Object.assign(x, change);
      if (change.qty != null) {
        n.cart_total += x.unit_price * change.qty - x.total;
        x.total = x.unit_price * change.qty;
        if (!change.qty) n.cart = n.cart.filter((c) => c !== x);
      }
    });
  };
  /** Sold out meanwhile: the offered dish takes the same place, then the old line goes. */
  const swap = async (l: CartLine, id: number) => {
    const i = items.get(id);
    if (!i) return;
    tick();
    const v = i.variants.find((x) => x.available && x.label === items.get(l.item)?.variants.find((o) => o.id === l.variant)?.label) ?? mainVariant(i);
    if (await act("POST", "/g/cart", { item: id, variant: v?.id ?? null, qty: l.qty, eaters: l.eaters }, guessAdd(i, { variant: v, qty: l.qty, unit: v?.price ?? i.price }))) set(l, { qty: 0 });
  };
  const blocked = s.cart.filter((l) => l.problem);
  const gone = blocked.find((l) => l.problem?.code === "out");
  const lineKey = lineKeys(s.cart);
  const open = s.cart.find((l) => lineKey(l) === edit);
  const spots = lay(s.cart, items, lineKey);
  if (!s.cart.length && !co.payment) return <Empty />;
  return (
    <div className="scr">
      <Head left={<BackButton to="menu" />} title={table ? "Our table" : "Your order"} size={20} right={<span className="t7">{table && <Mark s={20} />}{table ? s.table.number : placeWord(s)}</span>} />
      <div className="fill" ref={box}>
        <Tabletop w={w}>
          {spots.map((p, n) => {
            const g = s.guests.find((x) => x.id === fresh.get(p.line.item));
            return (
              <At key={p.key} x={p.x} y={p.y} className="anim">
                <Plate img={p.line.img} half={p.line.half_img} size={(w * p.r) / 50} c={cx("land", p.line.problem && "off")} delay={first.current ? n * 90 : undefined} progress={g ? 100 : undefined} ring={g && personColor(g.color)} />
                {p.count > 1 && <i className="cnt num">{p.count}</i>}
              </At>
            );
          })}
          {table && <Seats s={s} size={Math.min(46, w * 0.18)} />}
        </Tabletop>
      </div>
      {gone ? <Gone key={gone.id} l={gone} swap={swap} drop={async () => { const next = await act("PATCH", `/g/cart/${gone.id}`, { qty: 0 }); if (next?.cart.length && !before && !next.cart.some((l) => l.problem)) void place(); }} last={s.cart.length === 1 || before} /> : <div className="panel" style={{ paddingTop: 10 }}>
        <ul className="lines scroll" aria-label="On the table">
          {s.cart.map((l) => {
            const by = s.guests.find((g) => g.id === l.added_by);
            return (
              <li key={lineKey(l)}>
                <button className="row" onClick={() => setEdit(lineKey(l))} aria-label={`${l.qty} ${l.name}${l.detail ? `, ${l.detail}` : ""}${l.note ? `, ${l.note}` : ""}, ${inr(l.total)}${by ? `, added by ${nameOf(by, s.me.id)}` : ""}. Change`}>
                  <span className="q num">{l.qty}</span>
                  <span className="m"><b style={{ fontWeight: 660, textDecoration: l.problem ? "line-through" : undefined }}>{l.name}{l.detail ? `, ${l.detail.toLowerCase()}` : ""}</b>{(l.note || l.eaters.length > 0) && <small>{[l.note, l.eaters.length > 0 && l.eaters.length < s.guests.length && `for ${names(l.eaters.map((e) => nameOf(s.guests.find((g) => g.id === e), s.me.id)))}`].filter(Boolean).join(". ")}</small>}</span>
                  {by && table && <Who name={by.name || letterOf(by)} color={by.color} />}
                  <span className="am num">{inr(l.total)}</span>
                </button>
                {l.problem && (
                  <div className="prob" role="alert">
                    <span className="m"><b>{l.problem.message}</b></span>
                    <button className="cta alt mini" onClick={() => set(l, { qty: 0 })}>Remove</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {before
          ? <button className="cta" style={{ marginTop: 10 }} aria-disabled={co.busy || blocked.length > 0 || offline} onClick={() => (offline ? tell("You're offline. We'll keep your dishes.") : !blocked.length && void co.start())}>{co.busy ? "One moment" : `Pay, get my ${s.restaurant.words.order.toLowerCase()}`} <b className="num">{inr(s.cart_total)}</b></button>
          : <button className="cta" style={{ marginTop: 10 }} aria-disabled={busy || blocked.length > 0 || offline} onClick={() => (offline ? tell("You're offline. We'll keep your dishes.") : blocked.length ? tell(`${blocked[0]!.name} has to go first`) : void place())}>{busy ? "Sending it to the kitchen" : "Place order"} <b className="num">{inr(s.cart_total)}</b></button>}
        <p className="fine ink">{before ? "GST is added in the next step." : s.orders.length ? "GST is added on the bill." : "Nothing is cooking yet. GST is added on the bill."}{s.orders.length > 0 && <> <button className="link" onClick={() => go("cooking")}>See what's ordered</button></>}</p>
      </div>}
      {open && <LineSheet l={open} set={set} close={() => setEdit(null)} />}
      {co.payment && <PaySheet payment={co.payment} onClose={() => { co.close(); go("cooking", { replace: true }); }} onPaid={() => { co.close(); go("cooking", { replace: true }); }} />}
    </div>
  );
}
/** Kia: a dish in the cart sold out before anyone pressed Place order. */
function Gone({ l, swap, drop, last }: { l: CartLine; swap: (l: CartLine, id: number) => Promise<void>; drop: () => Promise<void>; last: boolean }) {
  const { s, items } = useGuest();
  const list = l.problem!.similar.map((id) => items.get(id)).filter((x) => x && !soldOut(x)).slice(0, 2) as MenuItem[];
  const [to, setTo] = useState(list[0]?.id ?? 0);
  const [busy, setBusy] = useState(false);
  const price = (i: MenuItem) => (i.variants.find((v) => v.available && v.label === items.get(l.item)?.variants.find((o) => o.id === l.variant)?.label) ?? mainVariant(i))?.price ?? i.price;
  const pick = list.find((i) => i.id === to) ?? list[0];
  const by = s.guests.find((g) => g.id === l.added_by);
  const more = (i: MenuItem) => { const d = price(i) - l.unit_price; return d === 0 ? "Same price" : `${inr(Math.abs(d))} ${d > 0 ? "more" : "less"}`; };
  const run = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); await f(); setBusy(false); };
  return (
    <div className="panel" role="alert">
      <h2 style={{ fontSize: 23, fontWeight: 760, lineHeight: 1.12, letterSpacing: "-.01em" }}>The last {l.half ? items.get(l.item)?.name : l.name} just went</h2>
      <p style={{ color: "var(--ink2)", fontSize: 16, margin: "5px 0 14px" }}>{by ? `${nameOf(by, s.me.id)} picked it. ` : ""}{pick ? `Nothing is ordered yet, so swap it for ${list.length > 1 ? "one of these" : "this"}.` : "Nothing is ordered yet, and nothing else comes close to it."}</p>
      <div style={{ display: "flex", gap: 10 }}>{list.map((i) => <button key={i.id} className={cx("swap", i === pick && "on")} aria-pressed={i === pick} onClick={() => { tick(); setTo(i.id); }}><Plate img={i.img} size={104} /><b>{i.name}</b>{more(i)}, {i.prep_min} min</button>)}</div>
      {pick && <button className="cta" style={{ marginTop: 14 }} aria-disabled={busy} onClick={() => void run(() => swap(l, pick.id))}>Swap it <b className="num">{inr(s.cart_total - l.total + price(pick) * l.qty)}</b></button>}
      <button className={cx("cta", pick && "bare")} onClick={() => void run(drop)}>{last ? "Take it off" : "Take it off, order the rest"}</button>
    </div>
  );
}
function Empty() {
  const { s, go } = useGuest();
  const [box, w] = useFit(266);
  const table = s.restaurant.service_flow === "table";
  return (
    <div className="scr">
      <Head left={<BackButton to="menu" />} title={table ? "Our table" : "Your order"} size={20} right={<span className="t7">{table && <Mark s={20} />}{table ? s.table.number : placeWord(s)}</span>} />
      <div className="fill" ref={box}><Tabletop w={w}><At x={50} y={50}><Plate size={w * 0.4} /></At>{table && <Seats s={s} size={Math.min(46, w * 0.18)} />}</Tabletop></div>
      <div className="panel">
        <p style={{ fontWeight: 720, fontSize: 19 }}>Nothing here yet</p>
        <p style={{ color: "var(--ink2)", margin: "4px 0 14px" }}>{table && s.guests.length > 1 ? "Whatever anyone at the table adds lands here, on every phone." : table ? "Friends can scan the same code. You'll share this table." : "Pick something and it lands here."}</p>
        <button className="cta" onClick={() => go("menu")}>See the menu</button>
        {s.orders.length > 0 && <button className="cta alt thin" onClick={() => go("cooking")}>See what's cooking</button>}
      </div>
    </div>
  );
}
function LineSheet({ l, set, close }: { l: CartLine; set: (l: CartLine, c: Partial<Pick<CartLine, "qty" | "note" | "eaters">>) => void; close: () => void }) {
  const { s, items } = useGuest();
  const [note, setNote] = useState(l.note);
  const all = s.guests.map((g) => g.id);
  const eat = l.eaters.length ? l.eaters : all;
  const toggle = (id: number) => {
    const next = eat.includes(id) ? eat.filter((x) => x !== id) : [...eat, id];
    if (next.length) { tick(); set(l, { eaters: next.length === all.length ? [] : next }); }
  };
  const done = () => { if (note.trim() !== l.note) set(l, { note: note.trim() }); close(); };
  return (
    <Sheet label={l.name} onClose={done}>
      <div className="between" style={{ gap: 14 }}>
        <Plate img={l.img} half={l.half_img} size={84} c={l.problem ? "off" : ""} />
        <span className="m" style={{ flex: 1 }}><b style={{ fontSize: 19, fontWeight: 720, lineHeight: 1.2, display: "block" }}>{l.name}</b><small style={{ color: "var(--ink2)", fontSize: 15 }}>{[l.detail, inr(l.unit_price)].filter(Boolean).join(", ")}</small></span>
      </div>
      <div className="between" style={{ margin: "18px 0 4px" }}><b style={{ fontWeight: 680 }}>How many</b><Stepper name={l.name} qty={l.qty} unit={weight(l, items.get(l.item))} onChange={(qty) => { set(l, { qty }); if (!qty) close(); }} /></div>
      {s.guests.length > 1 && s.restaurant.service_flow === "table" && (
        <>
          <p className="lbl">Who's eating it</p>
          <div className="eaters">{s.guests.map((g) => <button key={g.id} aria-pressed={eat.includes(g.id)} onClick={() => toggle(g.id)}><span className="seat" style={{ position: "static", transform: "none", "--ss": "46px", background: eat.includes(g.id) ? personColor(g.color) : "var(--ink3)", opacity: eat.includes(g.id) ? 1 : 0.35 } as React.CSSProperties}>{letterOf(g)}</span>{nameOf(g, s.me.id)}</button>)}</div>
          <p className="fine ink" style={{ textAlign: "left", marginTop: 8 }}>This is how the bill gets split later.</p>
        </>
      )}
      <label className="field in"><span>Note</span><input value={note} maxLength={80} placeholder="Less spicy, no onion" onChange={(e) => setNote(e.target.value)} /></label>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}><button className="cta alt" onClick={() => { set(l, { qty: 0 }); close(); }}>Remove</button><button className="cta ink" onClick={done}>Done</button></div>
    </Sheet>
  );
}

// ───────── 8. Cooking now ─────────
const AT: Record<string, string> = { oven: "In the oven", grill: "On the grill", tandoor: "In the tandoor", bar: "At the bar", drinks: "At the bar", coffee: "At the bar", dessert: "Being plated", desserts: "Being plated", bakery: "Being packed", counter: "Being packed", fryer: "In the fryer" };
const mins = (iso: string | null, now: number) => (iso ? Math.ceil((Date.parse(iso) - now) / 60_000) : null);

function headline(s: GuestState, lines: OrderLine[], now: number): { h: string; p: string; wait?: boolean } {
  const counter = s.restaurant.service_flow === "counter";
  const held = s.orders.find((o) => o.status === "held");
  const last = s.orders[s.orders.length - 1];
  const unpaid = s.restaurant.payment_timing === "before" && s.bill?.status !== "paid";
  if (!last) return { h: "Nothing ordered yet", p: "Pick something and watch it being made." };
  const open = lines.filter((l) => l.status !== "served");
  if (unpaid && counter) return { h: "Almost there", p: "Pay and we start making it.", wait: true };
  if (held?.held_for === "first_order") return { h: "Order's in", p: "It's your first order, so a waiter will say hello before we cook.", wait: true };
  if (held?.held_for === "limit") return { h: "Order's in", p: "It's a big one, so a waiter checks it with you first.", wait: true };
  if (held?.held_for === "kitchen" || (!s.kitchen_online && open.some((l) => l.status === "placed"))) return { h: "Order's in", p: "The kitchen's screen is offline. Your order is safe and goes in as soon as it's back.", wait: true };
  if (held) return { h: "Order's in", p: "Waiting for a waiter to say yes.", wait: true };
  if (!lines.length) return { h: "Nothing is cooking", p: "The kitchen couldn't make this one. It isn't on your bill." };
  if (!open.length) return counter ? { h: "Enjoy", p: "Everything has been picked up." } : { h: "All served", p: "Add more whenever you like." };
  const cooking = open.filter((l) => l.status === "cooking"), ready = open.filter((l) => l.status === "ready");
  if (ready.length && !cooking.length && !open.some((l) => l.status === "placed")) return counter ? { h: "It's ready", p: `Show ${s.restaurant.words.order.toLowerCase()} ${last.number} at the counter.` } : { h: "On its way", p: `${names(ready.map((l) => l.name))} ${ready.length > 1 ? "are" : "is"} on the way to you.` };
  const by = cooking.map((l) => ({ l, m: mins(l.eta, now) })).filter((x): x is { l: OrderLine; m: number } => x.m != null).sort((a, b) => a.m - b.m);
  if (cooking.length) {
    const next = by[0], end = by[by.length - 1];
    if (!next || !end) return { h: "Cooking now", p: "You can watch each plate fill up." };
    if (end.m <= 0) return { h: "Cooking now", p: "Any moment now." };
    return { h: "Cooking now", p: next === end || next.m === end.m ? `${end.l.name} in ${end.m} min.` : `${next.l.name} first, ${end.l.name} in ${end.m} min.` };
  }
  return { h: "Order's in", p: `About ${s.quote_min} minutes for everything.` };
}

export function Cooking() {
  const { s, items, go, menu } = useGuest();
  const now = useNow(1000);
  const [box, w] = useFit(232);
  const { ask, open } = useAsk();
  const co = useCheckout();
  const counter = s.restaurant.service_flow === "counter";
  const live = s.orders.filter((o) => o.status !== "cancelled");
  const lines = live.flatMap((o) => o.lines);
  const good = lines.filter((l) => l.status !== "cancelled");
  const head = headline(s, good, now);
  const heldLines = new Set(live.filter((o) => o.status === "held").flatMap((o) => o.lines.map((l) => l.id)));
  const spots = lay(good, items);
  const unpaid = s.restaurant.payment_timing === "before" && s.bill?.status !== "paid" && good.length > 0;
  const station = (l: OrderLine) => AT[l.station.toLowerCase()] ?? menu?.categories.find((c) => c.station === l.station && AT[c.name.toLowerCase()])?.name ?? "Cooking";
  const word = (l: OrderLine): [string, string] => {
    if (l.status === "cancelled") return ["Can't be made, off your bill", ""];
    if (l.status === "served") return [counter ? "Picked up" : "On your table", ""];
    if (l.status === "ready") return [counter ? "Ready" : "On its way", ""];
    if (l.status === "placed") return [heldLines.has(l.id) ? "Waiting" : "Next", ""];
    const m = mins(l.eta, now);
    return [station(l), m == null ? "" : m <= 0 ? "Any moment" : `${m} min`];
  };
  const last = live[live.length - 1];
  const hello = live.find((o) => o.held_for === "first_order" && o.status === "held");
  const waiter = hello && s.requests.find((r) => r.kind === "first_order" && !r.done)?.taken_by;
  const nudge = [["water", "water", "Water"], ["cutlery", "fork", "Cutlery"], ["wipe", "wipe", "Wipe"]] as const;
  return (
    <div className="scr">
      <div className="between" style={{ padding: "10px 20px 0 22px", alignItems: "flex-start", gap: 12, flex: "none" }}>
        <div style={{ minWidth: 0 }}>
          <h1 className="disp" style={{ fontSize: 33, marginBottom: 8 }} tabIndex={-1} key={head.h}>{hello ? `${waiter || "A waiter"} is on the way` : head.h}</h1>
          <p className={cx("lead", head.wait && !hello && "waiting")} role="status" key={head.p}>{head.p}</p>
        </div>
        <button className="t7 sq" aria-label="Back to the menu" onClick={() => go("menu")}><Icon n="x" /></button>
      </div>
      <div className="fill" ref={box}>
        {counter && last ? (
          <div className="token">
            <b>{s.restaurant.words.order}</b><span className="disp">{last.number}</span>
            <div>{spots.slice(0, 5).map((p) => <CookPlate key={p.key} l={p.line} size={spots.length > 3 ? 62 : 86} now={now} held={heldLines.has(p.line.id)} />)}</div>
          </div>
        ) : (
          <Tabletop w={w}>
            {spots.map((p) => <At key={p.key} x={p.x} y={p.y} className="anim"><CookPlate l={p.line} size={(w * p.r) / 50} now={now} held={heldLines.has(p.line.id)} />{p.count > 1 && <i className="cnt num">{p.count}</i>}</At>)}
            <Seats s={s} size={Math.min(42, w * 0.18)} />
            {hello && <span className="seat hi walk" style={{ "--ss": "64px", left: "114%", top: "104%", background: "var(--ink)" } as CSSProperties} aria-hidden="true">{waiter ? waiter.slice(0, 1) : <Icon n="bell" s={30} />}</span>}
          </Tabletop>
        )}
      </div>
      {hello ? (
        <div className="panel" style={{ paddingTop: 12 }}>
          <div className="stp ok"><i />Order received, {inr(hello.total)}</div>
          <div className="stp now"><i />{waiter || "A waiter"} says hello</div>
          <div className="stp nx"><i />The kitchen starts</div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="cta" onClick={() => go("menu")}>Add or change dishes</button><PersonButton /></div>
          <p className="fine ink">Only once. Your next rounds go straight to the kitchen.</p>
        </div>
      ) : <div className="panel" style={{ paddingTop: 8 }}>
        <ul className="lines scroll cook" aria-label="Your dishes">
          {live.map((o) => o.lines.map((l, n) => {
            const [a, b] = word(l);
            return (
              <li key={l.id} className="row" style={{ minHeight: 44 }}>
                <span className="m"><b style={{ fontWeight: 660 }}>{l.qty > 1 ? `${l.qty} ` : ""}{l.name}</b>{live.length > 1 && n === 0 && <small>Round {o.round}</small>}</span>
                <span className={cx("stw", l.status)}>{a}</span>{b && <b className="num" style={{ textAlign: "right", fontWeight: 720, minWidth: 48 }}>{b}</b>}
              </li>
            );
          }))}
          {!lines.length && <li className="row"><span className="m">Nothing has been ordered yet.</span></li>}
        </ul>
        {!counter && (
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            {nudge.map(([k, ic, t]) => { const r = open(k); return <button key={k} className={cx("dbtn wide", r && "asked")} aria-label={r ? `${t}: asked` : `Ask for ${t.toLowerCase()}`} onClick={() => void ask(k)}><Icon n={ic} s={24} />{r ? (r.taken_by ? "Coming" : "Asked") : t}</button>; })}
            <PersonButton className="dbtn wide" />
            <button className="dbtn wide" disabled={!good.length} onClick={() => go("bill")}><Icon n="bill" s={24} />Bill</button>
          </div>
        )}
        {unpaid && counter ? <button className="cta" style={{ marginTop: 9 }} aria-disabled={co.busy} onClick={() => void co.start()}>{co.busy ? "One moment" : "Pay now"} <b className="num">{s.bill ? inr(s.bill.due, true) : ""}</b></button>
          : counter ? <div style={{ display: "flex", gap: 8, marginTop: 9 }}><button className="cta alt" onClick={() => go("paid")}>See the bill</button>{s.closed ? <Link className="cta" to="/app">Scan the next code</Link> : s.bill?.status !== "paid" && <button className="cta" onClick={() => go("menu")}>Order more</button>}</div>
          : <button className="cta" style={{ marginTop: 9 }} onClick={() => go("menu")}>{s.orders.length ? "Add another round" : "See the menu"}</button>}
      </div>}
      {co.payment && <PaySheet payment={co.payment} onClose={co.close} onPaid={co.close} />}
    </div>
  );
}
function CookPlate({ l, size, now, held }: { l: OrderLine; size: number; now: number; held: boolean }) {
  const c = l.status === "placed" ? (held ? "ghost" : "ghost next") : l.status === "cooking" ? "cook" : l.status === "ready" ? "ready" : "";
  return <Plate img={l.img} half={l.half_img} size={size} c={c} progress={l.status === "cooking" ? progress(l, now) : undefined} />;
}
