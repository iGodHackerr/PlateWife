/** Kia's shared parts as components. Markup and class names match design/v1/src/screens.js, so kia.css styles them. */
import type { CSSProperties, ReactNode } from "react";
import { ICONS, type IconName } from "./icons";

const css = (o: Record<string, string | number | undefined>) => o as CSSProperties;
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Icon({ n, s = 22, w }: { n: IconName; s?: number; w?: number }) {
  return (
    <svg className="ic" width={s} height={s} viewBox="0 0 24 24" aria-hidden="true" style={w ? { strokeWidth: w } : undefined}>
      <path d={ICONS[n]} />
    </svg>
  );
}

/** The mark: a plate on a table. Also the QR corner. */
export function Mark({ s = 22 }: { s?: number }) {
  return <span className="mk" aria-hidden="true" style={{ width: s, height: s, borderWidth: s * 0.14, borderRadius: s * 0.27 }} />;
}

export interface PlateProps {
  img?: string | null; // none = an empty plate
  size: number;
  half?: string | null; // second photo for half and half
  c?: string; // land | off | ghost | cook | ready
  progress?: number; // 0..100 draws the ring
  ring?: string; // ring colour
  delay?: number;
  alt?: string;
}
export function Plate({ img, size, half, c, progress, ring, delay, alt = "" }: PlateProps) {
  const style = css({ "--s": `${size}px`, "--p": progress, "--rc": ring, animationDelay: delay != null ? `${delay}ms` : undefined });
  if (!img) return <span className={cx("pl blank", c)} style={style} />;
  if (half) {
    return (
      <span className="half" style={css({ "--s": `${size}px` })} role={alt ? "img" : undefined} aria-label={alt || undefined}>
        <Plate img={img} size={size} c={c} progress={progress} delay={delay} />
        <Plate img={half} size={size} c={c} delay={delay} />
        <i />
      </span>
    );
  }
  return (
    <span className={cx("pl", c)} style={style}>
      <img src={img} alt={alt} loading="lazy" decoding="async" draggable={false} />
      {(progress != null || c?.includes("ready")) && <span className="ring" />}
    </span>
  );
}

/** Something at x%, y% of a tabletop. */
export function At({ x, y, children, className, style }: { x: number; y: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <span className={cx("on", className)} style={{ left: `${x}%`, top: `${y}%`, ...style }}>
      {children}
    </span>
  );
}

/** The tabletop. Guest's table, AI's suggestion, bill split and the waiter's room are all this. */
export function Tabletop({ w, h, color = "#fff", border, bw = 0, children }: { w: number; h?: number; color?: string; border?: string; bw?: number; children?: ReactNode }) {
  return (
    <div className="tt" style={css({ "--w": `${w}px`, "--h": h ? `${h}px` : undefined, "--topc": color, "--bc": border, "--bw": border ? `${bw}px` : undefined })}>
      <div className="top" />
      {children}
    </div>
  );
}

/** Seat centres in % of the tabletop for seats = [top, right, bottom, left], clockwise from the top left. `out` = distance off the edge in %. */
export function seatSpots(seats: readonly number[], out = 6): { x: number; y: number }[] {
  const [t = 0, r = 0, b = 0, l = 0] = seats;
  const spread = (n: number, f: (v: number) => { x: number; y: number }) => Array.from({ length: n }, (_, i) => f(((i + 1) / (n + 1)) * 100));
  return [
    ...spread(t, (v) => ({ x: v, y: -out })),
    ...spread(r, (v) => ({ x: 100 + out, y: v })),
    ...spread(b, (v) => ({ x: 100 - v, y: 100 + out })),
    ...spread(l, (v) => ({ x: -out, y: 100 - v })),
  ];
}

/** Where dishes sit on a square table: x, y in %, r = radius in %. Big plates first, drinks go to the seats' edges. */
export const PLATE_SPOTS: { x: number; y: number; r: number }[] = [
  { x: 33, y: 35, r: 20.5 }, { x: 66, y: 66, r: 20.5 }, { x: 70, y: 28, r: 14.5 }, { x: 28, y: 72, r: 14.5 },
  { x: 89, y: 11, r: 9.5 }, { x: 11, y: 89, r: 9.5 }, { x: 50, y: 50, r: 10 },
];
export const GLASS_SPOTS: { x: number; y: number; r: number }[] = [
  { x: 50, y: 10, r: 7.2 }, { x: 90, y: 47, r: 7.2 }, { x: 50, y: 90, r: 7.2 }, { x: 10, y: 53, r: 7.2 },
];

/** Guest colours, by Guest.color. White text on each passes 4.5:1. */
export const PEOPLE = ["#1F6382", "#A8452C", "#5F5420", "#6B3F73", "#2E6B4F", "#8A3A5B", "#3E4F8A", "#7A4A1E"] as const;
export const personColor = (i: number) => PEOPLE[i % PEOPLE.length]!;
export function Who({ name, color, s = 24 }: { name: string; color: number; s?: number }) {
  return (
    <span className="who" title={name || "Guest"} style={{ background: personColor(color), width: s, height: s, fontSize: s * 0.48 }}>
      {(name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

export function VegMark({ diet }: { diet: "veg" | "egg" | "nonveg" }) {
  const label = diet === "egg" ? "Contains egg" : diet === "veg" ? "Veg" : "Non-veg";
  return <span className={cx("vm", diet === "egg" && "egg", diet === "nonveg" && "nv")} role="img" aria-label={label} title={label} />;
}
