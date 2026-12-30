/** A bell for new tickets and hot food. Drawn in code, no audio files. Browsers allow sound only after the first tap. */
import { useEffect, useSyncExternalStore } from "react";

const KEY = "ros.staff.mute";
let ctx: AudioContext | undefined;
let muted = localStorage.getItem(KEY) === "1";
let state: "locked" | "on" | "muted" = muted ? "muted" : "locked";
const subs = new Set<() => void>();
function refresh() {
  const next = muted ? "muted" : ctx?.state === "running" ? "on" : "locked";
  if (next !== state) { state = next; subs.forEach((f) => f()); }
}
async function unlock() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") await ctx.resume();
  } catch { /* no audio device: the screen still says everything */ }
  refresh();
}

/** A struck bell: a few partials that aren't quite harmonic, each dying at its own speed. */
function strike(at: number, hz: number, loud: number, long: number) {
  if (!ctx) return;
  for (const [ratio, level, life] of [[1, 1, 1], [2.76, 0.42, 0.45], [5.4, 0.16, 0.2]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz * ratio;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(loud * level, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long * life);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + long * life + 0.02);
  }
}
export function ring(kind: "ticket" | "ready" | "alarm") {
  if (muted || ctx?.state !== "running") return;
  const t = ctx.currentTime + 0.01;
  if (kind === "ticket") { strike(t, 784, 0.3, 1.1); strike(t + 0.17, 1047, 0.32, 1.5); }
  else if (kind === "ready") strike(t, 1319, 0.26, 1.3);
  else { strike(t, 523, 0.36, 0.5); strike(t + 0.14, 440, 0.36, 0.7); }
}
export function toggleSound() {
  if (state === "locked") { void unlock().then(() => ring("ready")); return; }
  muted = !muted;
  localStorage.setItem(KEY, muted ? "1" : "0");
  refresh();
  if (!muted) void unlock().then(() => ring("ready"));
}
/** The first tap anywhere wakes the bell. */
export function useSound() {
  useEffect(() => {
    if (ctx?.state === "running") return;
    const go = () => void unlock();
    addEventListener("pointerdown", go, { once: true });
    addEventListener("keydown", go, { once: true });
    return () => { removeEventListener("pointerdown", go); removeEventListener("keydown", go); };
  }, []);
  return useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => state);
}
