/** Every request goes through here. Tokens live in sessionStorage first, so /live can hold a guest AND three staff screens. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public body: Record<string, unknown> = {}) {
    super(message);
  }
}

export type Who = "guest" | "staff" | "none";
const KEY = { guest: "ros.guest", staff: "ros.staff" } as const;
// Frames on /live share one sessionStorage, so each keeps its tokens under its own frame name and never touches localStorage.
const framed = window.top !== window;
const keyOf = (who: Exclude<Who, "none">) => KEY[who] + (framed ? "." + window.name : "");

export function getToken(who: Exclude<Who, "none">): string {
  const k = keyOf(who);
  return sessionStorage.getItem(k) ?? (framed ? null : localStorage.getItem(k)) ?? "";
}
export function setToken(who: Exclude<Who, "none">, token: string, thisTabOnly = false): void {
  sessionStorage.setItem(keyOf(who), token);
  if (!thisTabOnly && !framed) localStorage.setItem(keyOf(who), token);
}
export function clearToken(who: Exclude<Who, "none">): void {
  sessionStorage.removeItem(keyOf(who));
  if (!framed) localStorage.removeItem(keyOf(who));
}

export async function api<T>(who: Who, method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (who === "guest") headers["X-Guest"] = getToken("guest");
  if (who === "staff") headers["Authorization"] = `Bearer ${getToken("staff")}`;
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch("/api/v1" + path, { method, headers, body: form ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "offline", "No connection. Nothing was lost, try again in a moment.");
  }
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : await res.blob();
  if (!res.ok) {
    const b = (type.includes("json") ? data : {}) as Record<string, unknown>;
    throw new ApiError(res.status, String(b.code ?? "error"), String(b.message ?? b.detail ?? "Something went wrong. Try again."), b);
  }
  return data as T;
}

export const guestApi = <T>(method: string, path: string, body?: unknown) => api<T>("guest", method, path, body);
export const staffApi = <T>(method: string, path: string, body?: unknown) => api<T>("staff", method, path, body);
