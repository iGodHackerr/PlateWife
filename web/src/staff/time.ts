import { useMemo, useSyncExternalStore } from "react";
import type { Iso } from "../lib/types";

let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const subs = new Set<() => void>();
function subscribe(f: () => void) {
  subs.add(f);
  timer ??= setInterval(() => { now = Date.now(); subs.forEach((s) => s()); }, 1000);
  return () => {
    subs.delete(f);
    if (!subs.size) { clearInterval(timer); timer = undefined; }
  };
}
/** The current time, once a second, one timer for all. */
export const useNow = () => useSyncExternalStore(subscribe, () => now);

export const secs = (at: Iso | null, n: number) => (at ? Math.max(0, Math.floor((n - Date.parse(at)) / 1000)) : 0);
export const mins = (at: Iso | null, n: number) => Math.floor(secs(at, n) / 60);
/** 0:40, 3:05, and "1 h 10 min" once seconds stop mattering. */
export function ago(at: Iso | null, n: number): string {
  const s = secs(at, n);
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export const wall = (t: number | Iso) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?[ap]m/i, "");
/** The clock on the wall: the place's own time, so the kitchen's laptop and the owner's say the same. Everything that is counted uses real time. */
export function useWall(now: number, place?: Iso): string {
  const off = useMemo(() => (place ? Date.parse(place) - Date.now() : 0), [place]);
  return wall(now + off);
}
/** "9:46", or "tomorrow" / a weekday when it isn't today. */
export function backAt(at: Iso | null, n: number): string {
  if (!at) return "when you say so";
  const d = new Date(at), t = new Date(n);
  if (d.toDateString() === t.toDateString()) return `at ${wall(at)}`;
  t.setDate(t.getDate() + 1);
  return d.toDateString() === t.toDateString() ? "tomorrow" : d.toLocaleDateString("en-IN", { weekday: "long" });
}
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const count = (n: number) => NUM[n] ?? String(n);
export const Count = (n: number) => count(n).replace(/^./, (c) => c.toUpperCase());
/** Guests write lower case, kitchens read headlines. */
export const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
