/** The same evening on the four real apps, side by side. A line follows what just happened from one screen to the next. */
import { useEffect, useState, type CSSProperties } from "react";
import type { LiveEvent } from "../lib/types";
import { cx } from "../ui/parts";
import type { Stage } from "./director";
import type { Demo } from "./parts/demo";
import { Phone } from "./parts/Phone";
import type { Fact } from "./Wall";

type Who = "guest" | "kitchen" | "waiter" | "owner";
// centre of each screen, for the line
const AT: Record<Who, [number, number]> = { guest: [246, 590], kitchen: [864, 360], waiter: [1520, 360], owner: [1192, 826] };
const PATH: Partial<Record<LiveEvent["type"], [Who, Who]>> = {
  "order.placed": ["guest", "kitchen"], "order.accepted": ["waiter", "kitchen"], "request.opened": ["guest", "waiter"], "request.changed": ["waiter", "guest"],
  "allergy.seen": ["kitchen", "guest"], "payment.confirmed": ["guest", "owner"], "stock.changed": ["kitchen", "owner"], "menu.availability": ["kitchen", "guest"],
};
const TURN: Record<Stage, Who> = { idle: "guest", cart: "guest", placed: "kitchen", cook: "kitchen", ready: "waiter", served: "guest", paid: "owner" };

export function Screens({ demo, phone, line, fact, event, table, stage }: { demo: Demo; phone: string; line: string; fact: Fact | null; event: LiveEvent | null; table: number; stage: Stage }) {
  const [trace, setTrace] = useState<{ id: number; a: Who; b: Who } | null>(null);
  useEffect(() => {
    if (!event || (event.payload.table != null && event.payload.table !== table)) return;
    const s = event.payload.status, way = event.type === "line.status" ? (s === "ready" ? (["kitchen", "waiter"] as const) : s === "served" ? (["waiter", "guest"] as const) : (["kitchen", "guest"] as const)) : PATH[event.type as LiveEvent["type"]];
    if (way) setTrace({ id: event.id, a: way[0], b: way[1] });
  }, [event, table]);
  const url = (path: string, token: string) => `${path}#token=${encodeURIComponent(token)}`;
  const on = TURN[stage];
  return (
    <div className="scrs">
      <div className="cap2"><h1 aria-live="polite">{line}</h1>{fact && <span><b className="num">{fact.big}</b>{fact.small}</span>}</div>
      <figure className={cx(on === "guest" && "act")} style={{ left: 62, top: 200 }}><figcaption>Guest</figcaption><Phone src={phone} k={0.94} title="A guest's phone" /></figure>
      <Frame who="kitchen" on={on} title="Kitchen" src={url("/staff/kitchen", demo.kitchen_token)} x={554} y={180} w={1280} h={800} k={0.484} />
      <Frame who="waiter" on={on} title="Waiter" src={url("/staff/floor", demo.waiter_token)} x={1210} y={180} w={1280} h={800} k={0.484} />
      <Frame who="owner" on={on} title="Owner" src={url("/owner", demo.owner_token)} x={866} y={632} w={1440} h={900} k={0.452} />
      <svg className="trace" viewBox="0 0 1920 1080" aria-hidden="true">{trace && <Trace key={trace.id} a={AT[trace.a]} b={AT[trace.b]} />}</svg>
    </div>
  );
}
function Frame({ who, on, title, src, x, y, w, h, k }: { who: Who; on: Who; title: string; src: string; x: number; y: number; w: number; h: number; k: number }) {
  return (
    <figure className={cx(on === who && "act")} style={{ left: x, top: y }}><figcaption>{title}</figcaption>
      <div className="frm" style={{ "--fw": w, "--fh": h, "--k": k } as CSSProperties}><iframe name={who} title={title} src={src} /></div>
    </figure>
  );
}
function Trace({ a, b }: { a: [number, number]; b: [number, number] }) {
  return <><path pathLength={1} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} /><circle cx={b[0]} cy={b[1]} r="13" /></>;
}
