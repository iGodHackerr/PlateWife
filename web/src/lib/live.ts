import { QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getToken } from "./api";
import type { LiveEvent, Topic } from "./types";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: true } },
});

/** Query keys start with the topic they depend on: ["menu"], ["session"], ["kitchen"], ["floor"], ["owner", ...], ["engine"].
 *  An event on a topic refetches every query under it. So a screen only declares useQuery + useLive and is always right. */
const topicKey = (t: Topic) => (t.startsWith("session.") ? "session" : t);

type Listener = (e: LiveEvent) => void;
export type LinkState = "connecting" | "live" | "offline";

class Link {
  private ws?: WebSocket;
  private listeners = new Set<Listener>();
  private states = new Set<(s: LinkState) => void>();
  private last = 0;
  private tries = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private ping?: ReturnType<typeof setInterval>;
  private dirty = new Set<string>();
  private users = 0;
  state: LinkState = "connecting";
  /** The engine room pulls this plug to prove catch-up works. */
  held = false;

  constructor(private token: string) {}

  private set(s: LinkState) {
    this.state = s;
    this.states.forEach((f) => f(s));
  }
  open() {
    if (this.held || this.ws) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws/live?token=${encodeURIComponent(this.token)}&after=${this.last}`);
    this.ws = ws;
    ws.onmessage = (m) => {
      const e = JSON.parse(m.data as string) as LiveEvent & { last_id?: number };
      if (e.type === "hello") {
        const again = this.tries > 0;
        this.tries = 0;
        if (!this.last) this.last = e.last_id ?? 0;
        this.set("live");
        if (again) void queryClient.invalidateQueries();
        return;
      }
      if (e.type === "pong") return;
      this.last = Math.max(this.last, e.id);
      this.listeners.forEach((f) => f(e));
      e.topics.forEach((t) => this.dirty.add(topicKey(t)));
      queueMicrotask(() => this.flush());
    };
    ws.onclose = (e) => {
      clearInterval(this.ping);
      this.ws = undefined;
      if (e.code === 4401 || !this.users) return;
      this.tries++;
      this.set("offline");
      this.timer = setTimeout(() => this.open(), Math.min(400 * 2 ** this.tries, 5000));
    };
    this.ping = setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 20_000);
  }
  private flush() {
    const keys = [...this.dirty];
    this.dirty.clear();
    keys.forEach((k) => void queryClient.invalidateQueries({ queryKey: [k] }));
  }
  /** A phone that was locked can hold a dead socket that never says so. Start a fresh one, it catches up from `last`. */
  wake() {
    if (this.held || !this.users) return;
    clearTimeout(this.timer);
    clearInterval(this.ping);
    if (this.ws) {
      this.ws.onclose = this.ws.onmessage = null;
      this.ws.close();
      this.ws = undefined;
    }
    this.tries = Math.max(1, this.tries);
    this.open();
  }
  hold(on: boolean) {
    this.held = on;
    if (on) {
      clearTimeout(this.timer);
      this.ws?.close();
      this.tries = 1;
      this.set("offline");
    } else this.open();
  }
  use(onState: (s: LinkState) => void, onEvent?: Listener) {
    this.users++;
    this.states.add(onState);
    if (onEvent) this.listeners.add(onEvent);
    this.open();
    return () => {
      this.states.delete(onState);
      if (onEvent) this.listeners.delete(onEvent);
      // Wait a beat: React remounts in development, and routes swap.
      setTimeout(() => {
        if (--this.users === 0) {
          clearTimeout(this.timer);
          this.ws?.close();
          links.delete(this.token);
        }
      }, 300);
    };
  }
}
const links = new Map<string, Link>();
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 5000) links.forEach((l) => l.wake());
});
window.addEventListener("online", () => links.forEach((l) => l.wake()));
export function linkFor(who: "guest" | "staff"): Link {
  const token = getToken(who);
  let l = links.get(token);
  if (!l) links.set(token, (l = new Link(token)));
  return l;
}

/** Keep this screen live. Returns the link state for the offline strip. `onEvent` is for motion and sound, not for data. */
export function useLive(who: "guest" | "staff", onEvent?: Listener): LinkState {
  const [state, setState] = useState<LinkState>("connecting");
  useEffect(() => {
    if (!getToken(who)) return;
    const link = linkFor(who);
    setState(link.state);
    return link.use(setState, onEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who]);
  return state;
}
