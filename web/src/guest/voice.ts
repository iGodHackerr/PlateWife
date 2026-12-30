/** Ears and a mouth. Each has a best way, a second way, and an honest "not on this phone". */
import { ApiError, guestApi } from "../lib/api";

type Lang = "en-IN" | "hi-IN";

// ───────── Hearing ─────────
interface RecEvent { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
interface Rec {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: RecEvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; onspeechstart: (() => void) | null;
}
const Recogniser = (): (new () => Rec) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const canRecord = () => !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
let serverEars = true; // until the server says it has none
let browserEars = true; // until this browser fails for good (Brave has the button but no service behind it)
export const canHear = (server: boolean) => (server && serverEars && canRecord()) || (browserEars && !!Recogniser() && window.isSecureContext);

export type Heard = { text: string } | { nothing: true } | { broken: "denied" | "unsupported" };
export interface Listening { done: Promise<Heard>; finish(): void; cancel(): void }

export function listen(o: { server: boolean; lang: Lang; onPartial: (t: string) => void; onLevel: (v: number) => void }): Listening {
  return o.server && serverEars && canRecord() ? record(o) : recognise(o);
}

function recognise(o: { lang: Lang; onPartial: (t: string) => void }): Listening {
  const R = Recogniser();
  if (!R || !browserEars || !window.isSecureContext) return { done: Promise.resolve({ broken: "unsupported" }), finish() {}, cancel() {} };
  const r = new R();
  let text = "", settled = false, quiet: ReturnType<typeof setTimeout>;
  let settle!: (h: Heard) => void;
  const done = new Promise<Heard>((ok) => (settle = (h) => { if (!settled) { settled = true; clearTimeout(quiet); ok(h); } }));
  const wait = (ms: number) => { clearTimeout(quiet); quiet = setTimeout(() => { try { r.stop(); } catch { /* already over */ } setTimeout(() => settle(text ? { text } : { nothing: true }), 700); }, ms); };
  r.lang = o.lang;
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  r.onresult = (e) => {
    text = Array.from(e.results, (x) => x[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
    o.onPartial(text);
    if (e.results[e.results.length - 1]?.isFinal) settle({ text });
    else wait(2600);
  };
  r.onerror = (e) => {
    if (e.error === "not-allowed") settle({ broken: "denied" });
    else if (e.error === "service-not-allowed" || e.error === "network" || e.error === "language-not-supported" || e.error === "audio-capture") { browserEars = false; settle({ broken: "unsupported" }); }
    else if (e.error !== "aborted") settle(text ? { text } : { nothing: true });
  };
  r.onend = () => settle(text ? { text } : { nothing: true });
  try { r.start(); wait(8000); } catch { browserEars = false; settle({ broken: "unsupported" }); }
  return { done, finish: () => { try { r.stop(); } catch { /* over */ } setTimeout(() => settle(text ? { text } : { nothing: true }), 900); }, cancel: () => { settle({ nothing: true }); try { r.abort(); } catch { /* over */ } } };
}

function record(o: { lang: Lang; onPartial: (t: string) => void; onLevel: (v: number) => void }): Listening {
  let stop = () => {}, cancelled = false, early = false;
  const done = (async (): Promise<Heard> => {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { return { broken: (e as DOMException).name === "NotAllowedError" ? "denied" : "unsupported" }; }
    const off = () => stream.getTracks().forEach((t) => t.stop());
    if (cancelled) { off(); return { nothing: true }; }
    const rec = new MediaRecorder(stream), parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const ended = new Promise<void>((ok) => (rec.onstop = () => ok()));
    stop = () => rec.state !== "inactive" && rec.stop();
    const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(1024);
    an.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(an);
    const from = performance.now();
    let spoke = 0, last = from, floor = 0.01;
    const watch = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      const v = Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length), t = performance.now();
      if (t - from < 300) floor = Math.max(floor, v * 1.6); // the room's own noise
      if (v > Math.max(0.015, Math.min(0.06, floor))) { spoke += 60; last = t; }
      o.onLevel(Math.min(1, v * 9));
      // A pause after speech, silence from the start, or far too long.
      if ((spoke > 240 && t - last > 1300) || (spoke <= 240 && t - from > 7000) || t - from > 20_000) stop();
    }, 60);
    rec.start();
    if (early) stop();
    await ended;
    clearInterval(watch);
    off();
    void ctx.close();
    if (cancelled || spoke <= 180) return { nothing: true };
    const form = new FormData(), type = rec.mimeType || "audio/webm";
    form.append("audio", new Blob(parts, { type }), type.includes("mp4") ? "voice.mp4" : type.includes("ogg") ? "voice.ogg" : "voice.webm");
    form.append("lang", o.lang);
    try {
      const { text } = await guestApi<{ text: string }>("POST", "/g/ai/stt", form);
      return text.trim() ? { text: text.trim() } : { nothing: true };
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_configured") serverEars = false;
      return canHear(false) ? { nothing: true } : { broken: "unsupported" };
    }
  })();
  return { done, finish: () => { early = true; stop(); }, cancel: () => { cancelled = true; stop(); } };
}

// ───────── Speaking ─────────
let player: HTMLAudioElement | null = null;
const SILENCE = "data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
let serverMouth = true, browserMouth = true;
/** Call from a tap: phones only let sound start from one. */
export function unlock(): void {
  if (player) return;
  player = new Audio(SILENCE);
  player.play().catch(() => undefined);
  try {
    // iPhones: the first words have to start inside the tap. An empty breath now lets the real ones come later.
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch { /* no voice here, captions do the work */ }
}
const starts = (text: string) => [...text.matchAll(/\S+/g)].map((m) => m.index);

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis?.getVoices() ?? [], norm = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  const want = lang === "hi-IN" ? ["hi-in", "hi"] : ["en-in", "en-gb", "en-us", "en"];
  for (const w of want) { const v = all.find((x) => norm(x).startsWith(w)); if (v) return v; }
  return null;
}
async function voices(lang: Lang): Promise<SpeechSynthesisVoice | null> {
  const synth = window.speechSynthesis;
  if (!synth || !browserMouth) return null;
  if (!synth.getVoices().length) await new Promise<void>((ok) => { synth.addEventListener("voiceschanged", () => ok(), { once: true }); setTimeout(ok, 500); });
  return voiceFor(lang);
}

export interface Speaking { done: Promise<void>; stop(): void }
/** Says the pieces in order. `onWord(piece, word)` drives the captions, whether there is sound or not. */
export function say(pieces: { text: string }[], lang: Lang, o: { server: boolean; onWord: (piece: number, word: number) => void }): Speaking {
  let live = true, cut = () => {};
  const clips = new Map<number, Promise<Blob | null>>();
  const clip = (n: number) => {
    if (!o.server || !serverMouth || !pieces[n]?.text) return null;
    if (!clips.has(n)) clips.set(n, guestApi<Blob>("POST", "/g/ai/tts", { text: pieces[n]!.text, lang }).then((b) => (b instanceof Blob && b.size > 0 ? b : null)).catch(() => { serverMouth = false; return null; }));
    return clips.get(n)!;
  };
  const one = async (n: number) => {
    const text = pieces[n]!.text, at = starts(text), upTo = (char: number) => { let w = 0; while (w + 1 < at.length && at[w + 1]! <= char) w++; return w; };
    const word = (w: number) => live && o.onWord(n, w);
    word(0);
    /** Captions at reading speed, no sound. */
    const silent = () => new Promise<void>((ok) => {
      const from = performance.now(), per = 58;
      const t = setInterval(() => { const c = (performance.now() - from) / per; word(upTo(c)); if (c > text.length + 5) { clearInterval(t); ok(); } }, 50);
      cut = () => { clearInterval(t); ok(); };
    });
    const blob = await clip(n);
    void clip(n + 1);
    if (!live) return;
    if (blob) {
      const a = (player ??= new Audio()), url = URL.createObjectURL(blob);
      let raf = 0;
      const ok = await new Promise<boolean>((end) => {
        a.src = url;
        a.onended = () => end(true);
        a.onerror = () => end(false);
        cut = () => { a.pause(); end(true); };
        const step = () => { if (a.duration > 0) word(upTo((a.currentTime / a.duration) * text.length)); raf = requestAnimationFrame(step); };
        a.play().then(step, () => end(false));
      });
      cancelAnimationFrame(raf);
      URL.revokeObjectURL(url);
      if (ok || !live) return;
    }
    const voice = await voices(lang);
    if (!live) return;
    if (!voice) return silent();
    const spoken = await new Promise<boolean>((end) => {
      const u = new SpeechSynthesisUtterance(text);
      let marks = false, begun = 0, tick: ReturnType<typeof setInterval>;
      const finish = (v: boolean) => { clearInterval(tick); clearTimeout(never); clearTimeout(max); end(v); };
      const never = setTimeout(() => { browserMouth = false; speechSynthesis.cancel(); finish(false); }, 1500);
      const max = setTimeout(() => { speechSynthesis.cancel(); finish(true); }, 4000 + text.length * 170);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 1.03;
      u.onstart = () => { clearTimeout(never); begun = performance.now(); tick = setInterval(() => !marks && word(upTo((performance.now() - begun) / 64)), 60); };
      u.onboundary = (e) => { marks = true; word(upTo(e.charIndex)); };
      u.onend = () => finish(true);
      u.onerror = () => finish(begun > 0);
      cut = () => { speechSynthesis.cancel(); finish(true); };
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    });
    if (!spoken && live) await silent();
  };
  const done = (async () => {
    for (let n = 0; n < pieces.length && live; n++) {
      await one(n);
      if (live) o.onWord(n, Infinity);
    }
  })();
  return { done, stop: () => { live = false; cut(); } };
}
