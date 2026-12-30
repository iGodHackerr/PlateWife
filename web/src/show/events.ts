/** A live event in words, and the plate that stands for it on the belt. The sentence is made from what was sent, nothing else. */
import { inr } from "../lib/money";
import type { LiveEvent } from "../lib/types";
import type { IconName } from "../ui/icons";

export interface Said { title: string; sub: string; plate: "bill" | "food"; icon?: IconName }
const n = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const many = (c: number, one: string, more = one + "s") => `${c} ${c === 1 ? one : more}`;
const ASK: Record<string, [string, IconName]> = { person: ["asked for a person", "bell"], water: ["asked for water", "water"], cutlery: ["asked for cutlery", "fork"], wipe: ["asked for a wipe", "wipe"], bill: ["wants the bill", "bill"], cash: ["wants to pay cash", "bill"], first_order: ["sat down, say hello", "bell"], unhappy: ["isn't happy", "bell"] };

export function say(e: LiveEvent): Said {
  const p = e.payload as Record<string, unknown>, T = p.table != null ? `Table ${String(p.table)}` : "A table", by = p.by ? `By ${String(p.by)}` : "";
  switch (e.type) {
    case "order.placed": return { title: `${T} ordered`, sub: `${typeof p.total === "number" ? inr(p.total) : ""}${p.held_for ? ", waits for a hello" : ", in the kitchen"}`.replace(/^, /, ""), plate: "food" };
    case "order.accepted": return { title: `${T}'s order is accepted`, sub: "The kitchen can start", plate: "bill", icon: "check" };
    case "line.status": { const s = String(p.status), c = many(Math.max(1, n(p.lines)), "dish", "dishes"); return s === "cooking" ? { title: `${T} is cooking`, sub: c, plate: "food" } : s === "ready" ? { title: `${T}'s food is ready`, sub: `${c}, on the pass`, plate: "food" } : s === "served" ? { title: `${T} is served`, sub: c, plate: "food" } : { title: `${T}: ${s}`, sub: c, plate: "bill", icon: "x" }; }
    case "request.opened": { const [w, i] = ASK[String(p.kind)] ?? ["asked for help", "bell" as const]; return { title: `${T} ${w}`, sub: "Sent to the waiters", plate: "bill", icon: i }; }
    case "request.changed": return { title: p.state === "done" ? "A request is done" : "A waiter is on it", sub: by, plate: "bill", icon: "check" };
    case "payment.confirmed": return { title: `${T} paid ${typeof p.amount === "number" ? inr(p.amount) : ""}`.trim(), sub: p.paid_in_full ? "Bill closed" : "Part of the bill", plate: "bill" };
    case "bill.changed": return { title: `${T}'s bill is open`, sub: "On the phones and the till", plate: "bill", icon: "bill" };
    case "session.joined": { const g = p.guest as { name?: string } | undefined; return { title: `Someone sat down`, sub: g ? T : "", plate: "bill", icon: "plus" }; }
    case "session.closed": return { title: `${T} is free again`, sub: "Dinner is over", plate: "bill", icon: "wipe" };
    case "menu.availability": { const items = (p.items as { state?: string; left?: number | null }[] | undefined) ?? [], out = items.filter((i) => i.state === "out").length; return { title: out ? `${many(out, "dish", "dishes")} sold out` : `${many(items.length, "dish", "dishes")} updated`, sub: "Every menu, at once", plate: "food" }; }
    case "stock.changed": return { title: "Stock moved", sub: many(n(p.ingredients), "ingredient"), plate: "bill", icon: "swap" };
    case "kitchen.link": return { title: p.online ? "Kitchen screen is back" : "Kitchen screen is offline", sub: p.online ? "It asks what it missed" : "Orders wait safely", plate: "bill", icon: p.online ? "check" : "x" };
    case "kitchen.pace": return { title: `Guests are told ${String(p.quote_min)} min`, sub: "By the kitchen", plate: "bill", icon: "clock" };
    case "allergy.seen": return { title: "The chef read the allergy", sub: by, plate: "bill", icon: "check" };
    case "alert": return { title: String(p.title ?? "Heads up"), sub: "To the owner and waiters", plate: "bill", icon: "bell" };
    case "engine.step": return { title: String(p.text ?? "Test step"), sub: "Engine room", plate: "bill", icon: p.ok === false ? "x" : "check" };
    default: return { title: e.type, sub: "", plate: "bill" };
  }
}
/** The payload exactly as sent, without guests' names. */
export function raw(e: LiveEvent): string {
  const hide = (_: string, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) && "seat" in v && "name" in v ? { ...v, name: "(hidden)" } : v);
  return JSON.stringify({ seq: e.id, type: e.type, at: e.at, ...e.payload }, hide, 2);
}
