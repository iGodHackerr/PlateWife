/** Small things every owner page uses. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../lib/api";

export const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

/** A number that counts up to its new value (Kia: 700 ms). */
export function useCount(value: number, ms = 700): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = from.current;
    if (a === value) return;
    if (calm()) { from.current = value; setShown(value); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const q = Math.min(1, (t - t0) / ms), v = a + (value - a) * (1 - (1 - q) ** 3);
      from.current = v;
      setShown(q < 1 ? Math.round(v / 100) * 100 : value);
      if (q < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/** Size of an element that may mount later than the component (after loading). */
export function useSize<T extends HTMLElement>() {
  const [el, ref] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, size] as const;
}

export const words = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

/** Loading, error and empty states in one place, so no page forgets one. */
export function State({ error, retry, what }: { error?: unknown; retry?: () => void; what?: string }) {
  if (error) {
    return (
      <div className="o-state" role="alert">
        <span className="pl blank ghost" style={{ "--s": "84px" } as React.CSSProperties} />
        <b>{words(error)}</b>
        {retry && <button className="btn lt" onClick={retry}>Try again</button>}
      </div>
    );
  }
  if (what) return <div className="o-state"><span className="pl blank" style={{ "--s": "84px" } as React.CSSProperties} /><b>{what}</b></div>;
  return <div className="o-state o-load" aria-label="Loading" aria-busy="true"><i /><i /><i /></div>;
}

export function Title({ children, sub, right }: { children: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="o-title"><div><h1>{children}</h1>{sub && <p>{sub}</p>}</div>{right}</header>
  );
}

let say: (text: string, bad?: boolean) => void = () => {};
export const toast = (text: string, bad = false) => say(text, bad);
export function Toasts() {
  const [t, setT] = useState<{ text: string; bad: boolean; id: number } | null>(null);
  useEffect(() => { say = (text, bad = false) => setT({ text, bad, id: Date.now() }); return () => { say = () => {}; }; }, []);
  useEffect(() => { if (!t) return; const h = setTimeout(() => setT(null), t.bad ? 6000 : 3200); return () => clearTimeout(h); }, [t]);
  return <div className="o-toasts" role="status">{t && <span key={t.id} className={t.bad ? "bad" : ""}>{t.text}</span>}</div>;
}
