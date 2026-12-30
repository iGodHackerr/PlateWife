/** Small parts both staff screens use, built from Kia's. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cx } from "../ui/parts";
import type { Iso } from "../lib/types";
import { ago, useNow, useWall } from "./time";

/** Icons Kia's set doesn't have yet, same grid and stroke. */
const EXTRA = {
  bellOn: "M5 9.5v5h3.5L13 18.5v-13L8.5 9.5zM16.5 9a4.2 4.2 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
  bellOff: "M5 9.5v5h3.5L13 18.5v-13L8.5 9.5zM16.5 9.5l5 5M21.5 9.5l-5 5",
  undo: "M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3",
  del: "M9 6h11v12H9l-6-6zM12.5 9.8l4.4 4.4M16.9 9.8l-4.4 4.4",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.4 15.4L20 20",
  cut: "M4 4l16 16M3 9.5a14 14 0 0 1 4.6-2.7M12 6.4a14 14 0 0 1 9 3.1M6.5 13.5a8.5 8.5 0 0 1 4.6-1.9M12 18h.01",
} as const;
export const Ico = ({ n, s = 22 }: { n: keyof typeof EXTRA; s?: number }) => (
  <svg className="ic" width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"><path d={EXTRA[n]} /></svg>
);

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function useNarrow(px = 760) {
  const q = `(max-width: ${px}px)`;
  const [n, set] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q), f = () => set(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return n;
}
export function useSize(ref: RefObject<HTMLElement | null>) {
  const [s, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => set((o) => (o.w === el.clientWidth && o.h === el.clientHeight ? o : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return s;
}

/** Kia's pop as a real dialog: focus stays inside, Esc and a tap outside close it. */
export function Pop({ title, children, onClose, className, style, wide }: { title: ReactNode; children: ReactNode; onClose: () => void; className?: string; style?: CSSProperties; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className={cx("sf-pop", wide && "wide", className)} style={style} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="in">
        <h3 tabIndex={-1} autoFocus>{title}</h3>
        {children}
      </div>
    </dialog>
  );
}

/** Things that change places slide there. Elements are found by data-flip, so any list works. */
export function useFlip(ref: RefObject<HTMLElement | null>, order: string) {
  const old = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>();
    ref.current?.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const k = el.dataset.flip!, at = { x: el.offsetLeft, y: el.offsetTop }, was = old.current.get(k);
      next.set(k, at);
      if (was && (was.x !== at.x || was.y !== at.y) && !calm())
        el.animate([{ transform: `translate(${was.x - at.x}px,${was.y - at.y}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.3,0,.1,1)" });
    });
    old.current = next;
  }, [ref, order]);
}

/** Four digits and done. Typing on a keyboard works too. */
export function PinPad({ onPin, busy, error, label = "PIN" }: { onPin: (pin: string) => void; busy?: boolean; error?: { text: string } | null; label?: string }) {
  const [pin, setPin] = useState("");
  const [shown, setShown] = useState("");
  const add = (d: string) => {
    if (busy || pin.length >= 4) return;
    setShown("");
    const next = pin + d;
    setPin(next);
    if (next.length === 4) onPin(next);
  };
  const del = () => !busy && setPin(pin.slice(0, -1));
  useEffect(() => { if (error) { setPin(""); setShown(error.text); } }, [error]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key) && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); add(e.key); }
      else if (e.key === "Backspace" && !(e.target instanceof HTMLInputElement)) del();
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });
  return (
    <div className="sf-pin">
      <div className={cx("dots", shown && "no", busy && "busy")} role="img" aria-label={`${label}: ${pin.length} of 4 digits`}>
        {[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? "on" : ""} />)}
      </div>
      <p className="err" role="alert">{shown}</p>
      <div className="keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
          k === "" ? <span key={i} /> : k === "del" ? (
            <button key={i} type="button" onClick={del} aria-label="Delete the last digit"><Ico n="del" s={26} /></button>
          ) : <button key={i} type="button" onClick={() => add(k)}>{k}</button>)}
      </div>
    </div>
  );
}

/** Seconds matter only while something is wrong, so this ticks on its own. */
export const Clock = ({ now, place }: { now: number; place?: Iso }) => <b className="num clock">{useWall(now, place)}</b>;

export function Since({ at }: { at: number }) {
  const now = useNow();
  return <span className="num">{ago(new Date(at).toISOString(), now)}</span>;
}
/** When did the connection go? null while it's fine. A blink under 1.2 s isn't worth a word. */
export function useDown(bad: boolean) {
  const [since, set] = useState<number | null>(null);
  useEffect(() => {
    if (!bad) { set(null); return; }
    const at = Date.now();
    const t = setTimeout(() => set(at), 1200);
    return () => clearTimeout(t);
  }, [bad]);
  return since;
}
