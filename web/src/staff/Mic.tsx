/** Hands full of dough: tap once, say it, tap once to confirm. Only drawn where the browser can listen. */
import { useEffect, useRef, useState } from "react";
import { cx, Icon } from "../ui/parts";
import { Pop } from "./bits";
import { understand, type Heard, type Vocab } from "./voice";

interface Rec extends EventTarget {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  start(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
const w = globalThis as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
export const canListen = !!Speech;

const WHY: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in the browser’s address bar, or tap Sold out instead.",
  "service-not-allowed": "This browser doesn’t allow listening. Tap Sold out instead.",
  "audio-capture": "No microphone found.",
  network: "Listening needs the internet, and it’s not there right now.",
  "no-speech": "Didn’t hear anything.",
};

export function Mic({ vocab, onHeard }: { vocab: Vocab; onHeard: (h: Heard, text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [text, setText] = useState("");
  const [why, setWhy] = useState("");
  const [lang, setLang] = useState(() => localStorage.getItem("ros.staff.lang") ?? "en-IN");
  const rec = useRef<Rec | null>(null);
  const know = useRef(vocab);
  know.current = vocab;

  function listen(l = lang) {
    rec.current?.abort();
    const r = new Speech!();
    rec.current = r;
    r.lang = l;
    r.interimResults = true;
    r.maxAlternatives = 4;
    r.continuous = false;
    setText(""); setWhy(""); setLive(true); setOpen(true);
    let done = false;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1]!;
      setText(last[0]!.transcript);
      if (!last.isFinal || done) return;
      const said = Array.from(last, (a) => a.transcript);
      for (const s of said) {
        const h = understand(s, know.current);
        if (h) { done = true; setOpen(false); onHeard(h, s.trim()); return; }
      }
      setWhy("That isn’t something I can do. Try “paneer is finished”, “table 7 ready” or “mozzarella is back”.");
    };
    r.onerror = (e) => { if (e.error !== "aborted" && rec.current === r) setWhy(WHY[e.error] ?? "Listening stopped. Try again."); };
    r.onend = () => { if (rec.current === r) { rec.current = null; setLive(false); } };
    try { r.start(); } catch { setLive(false); setWhy("Listening didn’t start. Try again."); }
  }
  const stop = () => { const r = rec.current; rec.current = null; r?.abort(); setLive(false); setOpen(false); };
  useEffect(() => () => { rec.current?.abort(); }, []);
  if (!Speech) return null;

  return (
    <>
      <button className="stn sf-ib" onClick={() => listen()} aria-label="Say what ran out or which table is ready"><Icon n="mic" /></button>
      {open && (
        <Pop title={live ? "Listening" : text ? `“${text}”` : "Say it again?"} onClose={stop} className="sf-mic">
          <div className={cx("ear", live && "live")} aria-hidden="true"><Icon n="mic" s={44} /></div>
          <p className="said" aria-live="polite">{live ? text || "“Paneer is finished”, “table 7 ready”, “mozzarella is back”" : why || "Didn’t hear anything."}</p>
          <div className="seg" role="group" aria-label="Language">
            {([["en-IN", "English, Hinglish"], ["hi-IN", "हिन्दी"]] as const).map(([l, n]) => (
              <button key={l} className={lang === l ? "on" : ""} aria-pressed={lang === l} onClick={() => { setLang(l); localStorage.setItem("ros.staff.lang", l); listen(l); }}>{n}</button>
            ))}
          </div>
          <div className="acts">
            {!live && <button className="btn" onClick={() => listen()}><Icon n="mic" />Try again</button>}
            <button className="btn lt" onClick={stop}>Close</button>
          </div>
        </Pop>
      )}
    </>
  );
}
