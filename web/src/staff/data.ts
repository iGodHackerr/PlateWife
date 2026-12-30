/** What the staff screens ask the server, and taps that answer at once.
 *  A tap adds a small patch on top of the server's snapshot. The answer replaces the snapshot and the patch goes away; a refusal only
 *  removes the patch. So two quick taps never fight, and there is nothing to roll back by hand. */
import { notifyManager, useQueries, useQuery } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { api, ApiError, clearToken, getToken, setToken, staffApi } from "../lib/api";
import { linkFor, queryClient } from "../lib/live";
import type { Bill, Floor, Iso, Kitchen, Menu, Order, Role, StaffMe } from "../lib/types";
import { say } from "./toast";

export interface Place { slug: string; name: string; preset: string; staff: { id: number; name: string; roles: Role[] }[] }
export interface SoldOut {
  ingredients: { id: number; name: string; unit: string; free: number; out: boolean; back_at: Iso | null; items: { id: number; name: string; img: string }[] }[];
  items: { id: number; name: string; img: string; out: boolean; back_at: Iso | null }[];
}
export interface TableBill { bill: Bill | null; orders: Order[] }

// ───────── Who am I ─────────
/** Iframes on one page share sessionStorage, so /live's kitchen and waiter would read each other's token. This window keeps its own. */
let mine = "";
export function takeTokenFromUrl(): boolean {
  const m = /[#&]token=([^&]+)/.exec(location.hash);
  if (!m) return false;
  mine = decodeURIComponent(m[1]!);
  setToken("staff", mine, true);
  history.replaceState(history.state, "", location.pathname + location.search);
  return true;
}
export function signedIn(token: string) {
  mine = token;
  setToken("staff", token);
  void queryClient.resetQueries();
}
export function signOut() {
  mine = "";
  clearToken("staff");
  queryClient.removeQueries({ queryKey: ["me"] });
}
export const hasToken = () => !!(mine || getToken("staff"));

/** /live can pull this screen's plug: postMessage({ros: "offline", on: true}). Everything here then really behaves as offline. */
let cut = false;
export function pullPlug(on: boolean) {
  cut = on;
  linkFor("staff").hold(on);
  if (!on) void queryClient.invalidateQueries();
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (cut) throw new ApiError(0, "offline", "No connection. Nothing was lost, try again in a moment.");
  if (mine && getToken("staff") !== mine) setToken("staff", mine, true); // read again by staffApi in this same tick
  return staffApi<T>(method, path, body);
}
export const isOffline = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500);
export const words = (e: unknown) => (e instanceof ApiError && e.status < 500 ? e.message : "No connection. Nothing was lost, try again in a moment.");

// ───────── Patches ─────────
interface Patch { id: number; key: string; apply: (d: unknown) => unknown }
let patches: Patch[] = [];
let seq = 0;
const subs = new Set<() => void>();
const setPatches = (p: Patch[]) => { patches = p; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };

function usePatched<T>(key: string, data: T | undefined): T | undefined {
  const list = useSyncExternalStore(subscribe, () => patches);
  return useMemo(() => (data === undefined ? data : list.filter((p) => p.key === key).reduce<T>((d, p) => p.apply(d) as T, data)), [data, list, key]);
}

/** POST, with an optional picture of the result to show meanwhile. Returns null when refused (and has told the person why). */
export async function act<T>(key: readonly string[], path: string, body?: unknown, apply?: (d: T) => T): Promise<T | null> {
  const k = key.join("/");
  const id = ++seq;
  if (apply) setPatches([...patches, { id, key: k, apply: apply as Patch["apply"] }]);
  try {
    const next = await call<T>("POST", path, body);
    // Asked for one station, the answer holds only that station's tickets. The patch stays on until the whole kitchen is back.
    if ((body as { station?: string } | undefined)?.station) await queryClient.refetchQueries({ queryKey: [...key], exact: true });
    else queryClient.setQueryData([...key], next);
    return next;
  } catch (e) {
    say(words(e), { tone: "bad" });
    return null;
  } finally {
    // After the fresh data has reached the components, or the old picture would flash for a frame.
    notifyManager.schedule(() => {
      setPatches(patches.filter((p) => p.id !== id));
      if (!patches.some((p) => p.key === k)) void queryClient.invalidateQueries({ queryKey: [key[0]] });
    });
  }
}

// ───────── Queries ─────────
const SAFETY = 20_000; // a refetch now and then, in case an event got lost with the wifi

export const useMe = () =>
  useQuery({ queryKey: ["me"], queryFn: () => call<StaffMe>("GET", "/staff/me"), staleTime: 300_000, retry: (n, e) => isOffline(e) && n < 3, enabled: hasToken() });
export const usePlaces = () => useQuery({ queryKey: ["places"], queryFn: () => api<Place[]>("none", "GET", "/staff/places"), staleTime: 60_000 });

export function useKitchen() {
  const q = useQuery({ queryKey: ["kitchen"], queryFn: () => call<Kitchen>("GET", "/kitchen"), refetchInterval: SAFETY, refetchIntervalInBackground: true });
  return { ...q, data: usePatched("kitchen", q.data) };
}
export const SOLD_OUT = ["kitchen", "sold-out"] as const;
export const useSoldOut = () => useQuery({ queryKey: [...SOLD_OUT], queryFn: () => call<SoldOut>("GET", "/kitchen/sold-out") });
export function useFloor() {
  const q = useQuery({ queryKey: ["floor"], queryFn: () => call<Floor>("GET", "/floor"), refetchInterval: SAFETY, refetchIntervalInBackground: true });
  return { ...q, data: usePatched("floor", q.data) };
}
export const useMenu = () => useQuery({ queryKey: ["menu"], queryFn: () => call<Menu>("GET", "/menu") });
export const useTableBill = (table: number | undefined) =>
  useQuery({ queryKey: ["floor", "bill", table], queryFn: () => call<TableBill>("GET", `/floor/tables/${table}/bill`), enabled: table !== undefined });
/** At a counter the bill knows what /floor doesn't: what is in a token and whether it is paid. Same cache as the bill screen. */
export function useTokenBills(ids: number[]): Map<number, TableBill> {
  const all = useQueries({ queries: ids.map((id) => ({ queryKey: ["floor", "bill", id], queryFn: () => call<TableBill>("GET", `/floor/tables/${id}/bill`) })) });
  return new Map(ids.flatMap((id, i) => (all[i]?.data ? [[id, all[i].data] as const] : [])));
}

/** One-time key for an order. crypto.randomUUID needs https, a tablet on the shop's wifi may not have it. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
