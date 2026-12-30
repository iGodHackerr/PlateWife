/** One plain line at the bottom: what happened, and Undo while it still makes sense. */
import { useSyncExternalStore } from "react";
import { cx } from "../ui/parts";

interface Toast { id: number; text: string; tone: "" | "bad" | "good"; undo?: () => void; undoLabel?: string }
let list: Toast[] = [];
let seq = 0;
const subs = new Set<() => void>();
const set = (l: Toast[]) => { list = l; subs.forEach((f) => f()); };
const drop = (id: number) => set(list.filter((t) => t.id !== id));

export function say(text: string, o: { tone?: "bad" | "good"; undo?: () => void; undoLabel?: string } = {}) {
  const t: Toast = { id: ++seq, text, tone: o.tone ?? "", undo: o.undo, undoLabel: o.undoLabel };
  set([...list.filter((x) => x.text !== text).slice(-1), t]);
  setTimeout(() => drop(t.id), o.undo ? 9000 : 6000);
}

export function Toasts() {
  const l = useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => list);
  return (
    <div className="sf-toasts" role="status" aria-live="polite">
      {l.map((t) => (
        <div key={t.id} className={cx("sf-toast", t.tone)}>
          <span>{t.text}</span>
          {t.undo && <button onClick={() => { t.undo!(); drop(t.id); }}>{t.undoLabel ?? "Undo"}</button>}
          <button className="x" onClick={() => drop(t.id)} aria-label="Close this message">×</button>
        </div>
      ))}
    </div>
  );
}
