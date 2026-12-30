/** A place without tables. Nobody walks here, people come up and hold out a number: what can go over the counter, what is being made, who still has to pay.
 *  The number wears the place's cloth, colour and letters, so it looks exactly like the one on the guest's phone. You compare two pictures, not two words. */
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Floor, FloorTable, OrderLine, QueueItem, StaffMe } from "../lib/types";
import { inr } from "../lib/money";
import { cx, Icon, Plate } from "../ui/parts";
import { calm, useFlip } from "./bits";
import { useTokenBills } from "./data";
import { heat } from "./tickets";
import { ago, cap, mins, secs } from "./time";

const waits = (l: OrderLine) => l.status === "placed" || l.status === "cooking";
const dishes = (l: OrderLine[]) => l.map((x) => (x.qty > 1 ? `${x.qty} ${x.name}` : x.name)).join(", ");
const count = (l: OrderLine[]) => l.reduce((n, x) => n + x.qty, 0);
const byAge = (a: { since: string }, b: { since: string }) => a.since.localeCompare(b.since);
interface Row { key: string; t: FloorTable; token: number; lines: OrderLine[]; since: string; due: string; cooking: boolean; ask?: QueueItem }

export function Counter({ f, failed, me, now, queue, tools, tells, card, need, onServe, onAsk, onOpen, onOrder }: {
  f: Floor | undefined; failed: boolean; me: StaffMe; now: number; queue: QueueItem[]; tools: ReactNode; tells: ReactNode; card: ReactNode;
  need: (q: QueueItem) => ReactNode; onServe: (q: QueueItem) => void; onAsk: (q: QueueItem | undefined, t: FloorTable) => void; onOpen: (t: FloorTable) => void; onOrder: () => void;
}) {
  const r = me.restaurant, W = r.words.order, first = r.payment_timing === "before";
  const here = f?.tables.filter((t) => t.session !== null && t.token !== null) ?? [];
  const bills = useTokenBills(here.map((t) => t.id));
  const owes = (t: FloorTable) => { const b = bills.get(t.id); return b ? b.bill?.status !== "paid" : t.state === "bill"; };

  const ready = queue.filter((q) => q.kind === "food").sort(byAge);
  const calls = queue.filter((q) => !["food", "cash", "bill", "clean"].includes(q.kind));
  const making: Row[] = [], unpaid: Row[] = [];
  for (const t of here) {
    const b = bills.get(t.id), orders = b?.orders.filter((o) => o.status !== "cancelled") ?? [];
    const all = orders.flatMap((o) => o.lines).filter((l) => l.status !== "cancelled"), since = t.since ?? new Date(now).toISOString();
    const cooking = b ? all.some(waits) : t.plates.some((p) => p.status === "placed" || p.status === "cooking");
    const row: Row = { key: `t${t.id}`, t, token: t.token!, lines: all, since, cooking, due: b?.bill ? inr(b.bill.due) : `${inr(t.total)} plus tax`, ask: queue.find((q) => q.table === t.number && (q.kind === "cash" || q.kind === "bill")) };
    if (owes(t) && (first || !cooking)) { if (!ready.some((q) => q.table === t.number)) unpaid.push(row); }
    else if (!b) { if (cooking) making.push(row); }
    else for (const o of orders) if (o.lines.some(waits) && !ready.some((q) => q.id === o.id)) making.push({ ...row, key: `o${o.id}`, token: o.number, lines: o.lines.filter(waits), since: o.created_at, cooking: o.lines.some((l) => l.status === "cooking") });
  }
  making.sort(byAge); unpaid.sort((a, b) => Number(!!b.ask) - Number(!!a.ask) || byAge(a, b));
  const choosing = f?.tables.filter((t) => t.session !== null && t.token === null).length ?? 0;
  const next = making.find((x) => x.cooking) ?? making[0];
  const clear = !!f && !ready.length && !calls.length && !making.length && !unpaid.length;

  const rail = useRef<HTMLDivElement>(null);
  useFlip(rail, ready.map((q) => q.key).join());
  return (
    <div className="two ct">
      <div className="left">
        <div className="hdr"><b className="area on">{r.name}</b><span className="sp" />{tools}</div>
        {tells}
        {!clear && <h3>Ready to hand over{ready.length > 0 && <b className="num go">{ready.length}</b>}</h3>}
        {!f ? (failed ? <p className="ct-no1">The {W.toLowerCase()}s can’t be loaded. Trying again by itself.</p> : <div className="ct-rail">{[0, 1].map((i) => <div key={i} className="ct-card sf-sk" />)}</div>)
          : clear ? <div className="calm"><Plate size={92} /><b>The counter is clear</b><span>{choosing ? (choosing > 1 ? `${choosing} people are choosing right now.` : "Someone is choosing right now.") : `New ${W.toLowerCase()}s show up here by themselves.`}</span></div>
          : !ready.length ? <p className="ct-no1">Nothing yet.{next && ` ${W} ${next.token} is next.`}</p>
          : <div className="ct-rail scroll" ref={rail} role="list">{ready.map((q) => {
              const t = here.find((x) => x.number === q.table), o = t && bills.get(t.id)?.orders.find((x) => x.id === q.id);
              return <Ready key={q.key} q={q} W={W} theme={r.theme} now={now} lines={o?.lines.filter((l) => l.status === "ready") ?? []} rest={count(o?.lines.filter(waits) ?? [])} allergy={o?.allergy ?? ""}
                owes={!!t && first && owes(t)} onServe={() => onServe(q)} onPay={() => t && onAsk(queue.find((x) => x.table === t.number && x.kind === "cash"), t)} />;
            })}</div>}
      </div>
      <div className="side">
        <div className="ct-more scroll">
          {card}
          {calls.length > 0 && <><h3>Needs someone<b className="num">{calls.filter((q) => !q.taken_by).length || ""}</b></h3>{calls.map(need)}</>}
          {unpaid.length > 0 && <><h3>Not paid yet<b className="num">{unpaid.length}</b></h3>
            <div className="ct-list">{unpaid.map((x) => (
              <div key={x.key} className="ct-row">
                <button className="tap" onClick={() => onOpen(x.t)} aria-label={`${W} ${x.token}, not paid yet`}>
                  <b className="no num">{x.token}</b>
                  <span className="m"><b>{x.due}</b><small className={cx(x.ask && "late")}>{x.ask ? `${cap(x.ask.title)}, ${ago(x.ask.since, now)}` : dishes(x.lines)}</small></span>
                </button>
                <button className={cx("btn", !x.ask && "lt")} onClick={() => onAsk(x.ask, x.t)}>Take cash</button>
              </div>))}</div></>}
          {making.length > 0 && <><h3>Being made</h3>
            <div className="ct-list">{making.map((x) => {
              const m = mins(x.since, now);
              return (
                <button key={x.key} className="ct-row tap" onClick={() => onOpen(x.t)} aria-label={`${W} ${x.token}, ${dishes(x.lines)}, ${m} minutes`}>
                  <b className="no num">{x.token}</b>
                  <span className="m"><b>{dishes(x.lines) || "One moment"}</b>{!x.cooking && <small>In line</small>}</span>
                  <span className={cx("min num", heat(m))}>{m < 1 ? "Just now" : `${m} min`}</span>
                </button>);
            })}</div></>}
          {choosing > 0 && !clear && <p className="ct-no1">{choosing > 1 ? `${choosing} people are still choosing.` : "One person is still choosing."}</p>}
        </div>
        <button className="btn main" onClick={onOrder}>Take an order</button>
      </div>
    </div>
  );
}

function Ready({ q, W, theme, now, lines, rest, allergy, owes, onServe, onPay }: { q: QueueItem; W: string; theme: StaffMe["restaurant"]["theme"]; now: number; lines: OrderLine[]; rest: number; allergy: string; owes: boolean; onServe: () => void; onPay: () => void }) {
  const [gone, setGone] = useState(false), n = q.token ?? 0, s = secs(q.since, now);
  // it slides over the counter first, then the list closes up. The card is gone by the time the server says no, so a refusal brings back a fresh one.
  const give = () => { if (gone) return; if (calm()) return onServe(); setGone(true); setTimeout(onServe, 190); };
  return (
    <div className={cx("ct-card", gone && "gone")} role="listitem" data-flip={q.key} aria-label={`${W} ${n}`}>
      <span className={cx("no disp", theme.cls, n > 99 && "long")} style={{ "--face": `'${theme.face}'`, ...(theme.accent ? { "--ac": theme.accent } : {}) } as CSSProperties}><small>{W}</small>{n}</span>
      <div className="m">
        {allergy && <span className="al">{allergy}</span>}
        {lines.length ? lines.map((l) => <p key={l.id}><b className="num">{l.qty}</b><span>{l.name}{(l.detail || l.note) && <small>{[l.detail, l.note].filter(Boolean).join(", ")}</small>}</span></p>)
          : <p><span>{q.title.replace(/ (is|are) ready$/, "")}</span></p>}
        <small className={cx("since num", (owes || s >= 180) && "late")}>{owes && "Not paid yet. "}{s < 5 ? "Just now" : `Ready for ${ago(q.since, now)}`}{rest > 0 && `, ${rest} more being made`}</small>
        {owes ? <div className="two-b"><button className="btn" onClick={onPay}>Take cash</button><button className="btn lt" onClick={give} aria-label={`Hand over ${W} ${n} anyway`}>Hand over</button></div>
          : <button className="btn gr" onClick={give}><Icon n="check" />Handed over</button>}
      </div>
    </div>
  );
}
