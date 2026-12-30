/** What /live and /engine know about the demo place, and a way to act as each of its people. */
import { useQuery } from "@tanstack/react-query";
import { api, ApiError, setToken } from "../../lib/api";
import type { Demo as DemoT } from "../../lib/types";

/** visit_svg = the code for visit_url, visit_table = the table it seats people at right now. */
export type Demo = DemoT & { visit_svg?: string; visit_table?: number | null };
export const fetchDemo = (place?: string) => api<Demo>("none", "GET", place ? `/demo?place=${encodeURIComponent(place)}` : "/demo");
/** This tab acts as the demo's owner and guest. Only this tab: he may be signed in elsewhere. */
export function enter(d: Demo) { setToken("staff", d.owner_token, true); setToken("guest", d.guest_token, true); }
export const useDemo = () =>
  useQuery({ queryKey: ["demo"], queryFn: async () => { const d = await fetchDemo(); enter(d); return d; }, staleTime: Infinity, retry: 2, refetchOnWindowFocus: false });

/** One request as a given person. `g_` tokens are guests, the rest are staff. */
export async function as<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = token.startsWith("g_") ? { "X-Guest": token } : { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch("/api/v1" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(data.code ?? "error"), String(data.message ?? "Something went wrong. Try again."), data);
  return data as T;
}
