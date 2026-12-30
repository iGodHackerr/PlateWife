/** Putting the app on the phone. The browser's own prompt can come long before or long after the page with the button, so it is caught at startup. */
import { useSyncExternalStore } from "react";

interface PromptEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
/** prompt = the browser asks for us | menu = Android, by hand | ios, ios-dots = Safari, by hand | done = it's on the phone | null = not here */
export type InstallKind = "prompt" | "menu" | "ios" | "ios-dots" | "done" | null;

const FLAG = "bundels.installed";
const ua = navigator.userAgent;
const read = () => { try { return localStorage.getItem(FLAG) === "1"; } catch { return false; } };
const flag = (on: boolean) => { try { if (on) localStorage.setItem(FLAG, "1"); else localStorage.removeItem(FLAG); } catch { /* private window */ } };

export const standalone = () => matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** What this phone can do by hand. Another app's own browser (Instagram, WhatsApp, Google) can't install anything. */
export function byHand(agent = ua, touch = navigator.maxTouchPoints): "menu" | "ios" | "ios-dots" | null {
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|GSA\/|; wv\)/.test(agent)) return null;
  if (/Android/.test(agent)) return "menu";
  if (!/iPhone|iPad|iPod/.test(agent) && !(/Macintosh/.test(agent) && touch > 1)) return null;
  if (!/Safari\//.test(agent)) return null;
  // Since Safari 26 Share sits behind three dots. The other browsers on an iPhone still show it.
  const v = /Version\/(\d+)/.exec(agent);
  return v && Number(v[1]) >= 26 && !/CriOS|FxiOS|EdgiOS/.test(agent) ? "ios-dots" : "ios";
}

let event: PromptEvent | null = null, done = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

/** Once, before React starts. */
export function catchPrompt(): void {
  if (standalone()) flag(true);
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    event = e as PromptEvent;
    flag(false); // the browser only offers it while it isn't installed
    tell();
  });
  addEventListener("appinstalled", () => { event = null; done = true; flag(true); tell(); });
}

const kind = (): InstallKind => (standalone() ? null : done ? "done" : event && /Android/.test(ua) ? "prompt" : read() ? null : byHand());
export const useInstall = (): InstallKind => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, kind);

/** true = they said yes, `appinstalled` follows when the phone is finished. A prompt works once. */
export async function install(): Promise<boolean> {
  const e = event;
  if (!e) return false;
  try {
    await e.prompt();
    const yes = (await e.userChoice).outcome === "accepted";
    event = null;
    if (!yes) tell();
    return yes;
  } catch { event = null; tell(); return false; }
}

/** Keeps the guest's screens on the phone: past bills open without internet, and the app starts at once on a slow line. */
export function keepOffline(): void {
  if (!import.meta.env.PROD || window.top !== window || !("serviceWorker" in navigator)) return;
  const go = () => void navigator.serviceWorker.register("/sw.js").catch(() => { /* the app works without it */ });
  if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
}
