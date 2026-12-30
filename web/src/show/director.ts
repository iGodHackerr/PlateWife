/** The practice order. Not a film: every step is a real request made by the demo's guest, chef or waiter, so the whole place reacts. */
import type { Floor, GuestState, Menu } from "../lib/types";
import { as, type Demo } from "./parts/demo";

export type Stage = "idle" | "cart" | "placed" | "cook" | "ready" | "served" | "paid";
export const STAGES: Stage[] = ["idle", "cart", "placed", "cook", "ready", "served", "paid"];
const DINNER = [["farmhouse", 1], ["margherita", 1], ["paneertikka", 1], ["garlicbread", 1], ["lemonade", 4]] as const;

export async function next(d: Demo, stage: Stage, s: GuestState, table: number): Promise<void> {
  const g = <T,>(m: string, p: string, b?: unknown) => as<T>(d.guest_token, m, p, b);
  const order = [...s.orders].reverse().find((o) => o.status !== "cancelled");
  if (stage === "idle" || stage === "served" && !s.orders.length) {
    const menu = await g<Menu>("GET", "/menu");
    const can = menu.items.filter((i) => i.availability.state !== "out");
    let want = DINNER.flatMap(([img, qty]) => { const it = can.find((i) => i.img.includes(`/${img}.`)); return it ? [{ item: it.id, qty: qty as number }] : []; });
    if (want.length < 3) want = menu.categories.flatMap((c) => can.filter((i) => i.category === c.id).slice(0, 2)).slice(0, 5).map((i) => ({ item: i.id, qty: 1 })); // another kind of place
    for (const w of want) await g("POST", "/g/cart", w);
  } else if (stage === "cart") {
    const after = await g<GuestState>("POST", "/g/orders", { key: `wall-${Date.now()}` });
    // Our own table counts as greeted already, so the picture never waits for a hello.
    if (after.orders.some((o) => o.status === "held")) await hello(d, s.session);
  } else if (stage === "placed" && order) {
    if (order.status === "held") await hello(d, s.session);
    if (order.allergy) await as(d.kitchen_token, "POST", `/kitchen/orders/${order.id}/allergy-seen`);
    await as(d.kitchen_token, "POST", `/kitchen/orders/${order.id}/start`, {});
  } else if (stage === "cook" && order) {
    await as(d.kitchen_token, "POST", `/kitchen/orders/${order.id}/ready`, {});
  } else if (stage === "ready" && order) {
    await as(d.waiter_token, "POST", `/floor/food/${order.id}/take`).catch(() => {});
    await as(d.waiter_token, "POST", `/floor/food/${order.id}/serve`);
  } else if (stage === "served") {
    await g("POST", "/g/bill", { split_mode: "equal" });
    const covers = s.guests.map((x) => x.id);
    const { payment } = await g<{ payment: { ref: string } }>("POST", "/g/pay", { method: "upi", covers });
    await fetch(`/api/v1/sandbox/pay/${payment.ref}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"result":"success"}' });
  } else if (stage === "paid") {
    const floor = await as<Floor>(d.waiter_token, "GET", "/floor");
    const t = floor.tables.find((x) => x.number === table);
    if (t?.state === "cleaning") await as(d.waiter_token, "POST", `/floor/tables/${t.id}/clean`);
  }
}

/** The waiter's "They're here". Tried again for a few seconds, because nobody on stage should see it hang. */
export async function hello(d: Demo, session: number, tries = 5): Promise<void> {
  try { await as(d.waiter_token, "POST", `/floor/sessions/${session}/hello`); } catch (e) {
    const status = (e as { status?: number }).status ?? 0;
    if (tries > 1 && (status === 0 || status >= 500)) { await new Promise((r) => setTimeout(r, 900)); return hello(d, session, tries - 1); }
  }
}
