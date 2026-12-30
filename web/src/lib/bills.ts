/** Past bills. They live in this phone's storage and nowhere else: no account, nothing is sent. */
import { useSyncExternalStore } from "react";
import type { Bill, GuestState, Restaurant, TableInfo } from "./types";

const KEY = "bundels.bills", MOST = 80;
/** What the GST bill and the WhatsApp text read. Allergies and diets are not kept. */
export interface Receipt { restaurant: Restaurant; table: TableInfo; guests: { id: number; name: string; seat: number; color: number }[]; bill: Bill }
export interface PastBill extends Receipt { key: string; at: string; me: number; plates: string[] }

function load(): PastBill[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "[]") as PastBill[];
    return Array.isArray(all) ? all.filter((b) => b?.key && b.bill?.lines && b.restaurant?.name) : [];
  } catch { return []; }
}
let now = load();
const listeners = new Set<() => void>();
function save(next: PastBill[]): void {
  now = next;
  for (let n = next.length; n > 0; n = Math.floor(n / 2)) { // a full phone keeps the newest ones
    try { localStorage.setItem(KEY, JSON.stringify(next.slice(0, n))); break; } catch { /* try with fewer */ }
  }
  if (!next.length) try { localStorage.removeItem(KEY); } catch { /* private window */ }
  listeners.forEach((f) => f());
}
addEventListener("storage", (e) => { if (e.key === KEY) { now = load(); listeners.forEach((f) => f()); } });

/** The dearest dishes first, drinks only when there was nothing to eat. */
function plates(s: GuestState): string[] {
  const lines = s.orders.filter((o) => o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.status !== "cancelled" && l.img);
  const food = lines.filter((l) => l.course !== "drink");
  return [...new Set((food.length ? food : lines).sort((a, b) => b.total / b.qty - a.total / a.qty).map((l) => l.img))].slice(0, 3);
}

/** Call it whenever a paid state comes by. The same visit is kept once. */
export function keepBill(s: GuestState): void {
  if (s.bill?.status !== "paid" || window.top !== window) return; // the phone on the projector isn't anyone's phone
  const key = `${s.restaurant.slug}:${s.bill.id}`, old = now.find((b) => b.key === key);
  const next: PastBill = {
    key, at: s.bill.paid_at ?? old?.at ?? new Date().toISOString(), me: s.me.id, plates: plates(s), restaurant: s.restaurant, table: s.table,
    guests: s.guests.map(({ id, name, seat, color }) => ({ id, name, seat, color })), bill: s.bill,
  };
  if (old && JSON.stringify(old) === JSON.stringify(next)) return;
  save([next, ...now.filter((b) => b.key !== key)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, MOST));
}
export const removeBill = (key: string) => save(now.filter((b) => b.key !== key));
export const usePastBills = (): PastBill[] => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => now);
/** What this phone paid, when others paid too. null = all of it, or nobody knows. */
export function myPart(b: PastBill): number | null {
  const paid = b.bill.payments.filter((p) => p.status === "confirmed"), mine = paid.filter((p) => p.guest === b.me).reduce((a, p) => a + p.amount, 0);
  return mine > 0 && mine < b.bill.total && paid.some((p) => p.guest !== b.me) ? mine : null;
}
