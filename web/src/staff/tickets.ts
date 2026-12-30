/** The pass, as plain functions: what a ticket looks like at one station, and what each tap changes. */
import type { Kitchen, LineStatus, Ticket } from "../lib/types";

export const heat = (min: number) => (min >= 15 ? "h" : min >= 8 ? "w" : "");
export type Line = Ticket["lines"][number];
/** new: nothing started. rest: some of it is cooking, some waits. cooking: all started. */
export type Stage = "new" | "rest" | "cooking";
export interface Seen { t: Ticket; lines: Line[]; stage: Stage }

const at = (station: string) => (l: Line) => (!station || l.station === station) && l.status !== "cancelled";
const open = (l: Line) => l.status === "placed" || l.status === "cooking";

export function ticketsAt(k: Kitchen, station: string): Seen[] {
  const out: Seen[] = [];
  for (const t of k.tickets) {
    const lines = t.lines.filter(at(station));
    if (!lines.some(open)) continue;
    const waiting = lines.some((l) => l.status === "placed");
    out.push({ t, lines: [...lines.filter(open), ...lines.filter((l) => !open(l))], stage: !waiting ? "cooking" : lines.some((l) => l.status === "cooking") ? "rest" : "new" });
  }
  return out;
}

export interface Count { name: string; img: string; qty: number; item: number | null }
/** Counted from the tickets on screen, so the numbers move with the tap. The server's list knows which dish a name is. */
export function countsAt(k: Kitchen, station: string): Count[] {
  const m = new Map<string, Count>();
  for (const { lines } of ticketsAt(k, station))
    for (const l of lines) {
      if (!open(l)) continue;
      const c = m.get(l.name) ?? { name: l.name, img: l.img, qty: 0, item: k.counts.find((x) => x.name === l.name)?.item ?? null };
      c.qty += l.qty;
      m.set(l.name, c);
    }
  return [...m.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}

const move = (t: Ticket, station: string, from: LineStatus[], to: LineStatus): Ticket => {
  const lines = t.lines.map((l) => (at(station)(l) && from.includes(l.status) ? { ...l, status: to } : l));
  return { ...t, lines, state: lines.some((l) => l.status === "cooking") ? "cooking" : "new" };
};
const onTicket = (order: number, f: (t: Ticket) => Ticket) => (k: Kitchen): Kitchen => ({ ...k, tickets: k.tickets.map((t) => (t.order === order ? f(t) : t)) });

export const seen = (order: number, by: string) => onTicket(order, (t) => ({ ...t, allergy_seen_by: t.allergy_seen_by || by }));
export const start = (order: number, station: string) => onTicket(order, (t) => move(t, station, ["placed"], "cooking"));
export const ready = (order: number, station: string, now: string) => (k: Kitchen): Kitchen => {
  const t = k.tickets.find((x) => x.order === order);
  const done = t?.lines.filter((l) => at(station)(l) && open(l)) ?? [];
  if (!t || !done.length) return k; // the server's answer already has it
  const next = move(t, station, ["placed", "cooking"], "ready");
  const items = done.map(({ name, img, qty }) => ({ name, img, qty }));
  const old = k.pass.find((p) => p.order === order);
  return {
    ...k,
    tickets: next.lines.some(open) ? k.tickets.map((x) => (x.order === order ? next : x)) : k.tickets.filter((x) => x.order !== order),
    pass: old ? k.pass.map((p) => (p === old ? { ...p, items: [...p.items, ...items] } : p)) : [...k.pass, { order, table: t.table, ready_at: now, taken_by: "", items }],
  };
};
/** Undo. `was` is the ticket as it looked before the tap: once it has left the rail only we still know it. */
export const back = (was: Ticket) => (k: Kitchen): Kitchen => ({
  ...k,
  tickets: [...k.tickets.filter((t) => t.order !== was.order), was].sort((a, b) => a.placed_at.localeCompare(b.placed_at) || a.order - b.order),
  pass: k.pass.filter((p) => p.order !== was.order),
});
