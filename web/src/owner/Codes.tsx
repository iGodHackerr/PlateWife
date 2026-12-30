/** Table codes: every table's own code under its number, to scan straight from this screen or to print. A tap shows one large. */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { staffApi } from "../lib/api";
import type { Floor } from "../lib/types";
import { cx, Icon } from "../ui/parts";
import { State } from "./bits";
import { useCards, type Cards } from "./CardSheet";

export default function Codes() {
  const q = useCards(), floor = useQuery({ queryKey: ["floor"], queryFn: () => staffApi<Floor>("GET", "/floor") });
  const [pick, setPick] = useState<number | null>(null);
  const d = q.data;
  if (!d) return <State error={q.error} retry={() => void q.refetch()} />;
  const place = d.restaurant.words.place, here = new Map(floor.data?.tables.map((t) => [t.number, t.guests.length]));
  const large = d.tables.find((t) => t.number === pick);
  return (
    <div className="o-page">
      <header className="o-title"><div><h1>A code for every table</h1><p>Everyone who scans the same code shares that table: one order, one bill.</p></div><Link className="btn" to="/owner/cards">Print table cards</Link></header>
      <div className="codes">
        {d.tables.map((t) => {
          const n = here.get(t.number);
          return (
            <button key={t.number} className="card code" onClick={() => setPick(t.number)} aria-label={`${place} ${t.number}${n ? `, ${n} here` : ""}. Show its code large`}>
              <span className="qr" dangerouslySetInnerHTML={{ __html: t.svg }} />
              <span className="ln"><b>{place} {t.number}</b><span className={cx(!!n && "in")}>{n == null ? "" : n ? `${n} here` : "Free"}</span></span>
            </button>
          );
        })}
      </div>
      {large && <Large t={large} r={d.restaurant} close={() => setPick(null)} />}
    </div>
  );
}

function Large({ t, r, close }: { t: Cards["tables"][number]; r: Cards["restaurant"]; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={cx("code-l g", r.theme.cls)} aria-label={`Code for ${r.words.place} ${t.number}`} onCancel={(e) => { e.preventDefault(); close(); }} onPointerDown={(e) => { if (e.target === ref.current) close(); }}>
      <div className="in">
        <button className="x" aria-label="Close" onClick={close}><Icon n="x" /></button>
        <span className="disp nm">{r.name}</span>
        <span className="qr" dangerouslySetInnerHTML={{ __html: t.svg }} />
        <b className="disp num">{r.words.place} {t.number}</b>
        <p>Scan, tap your seat, order.</p>
      </div>
    </dialog>
  );
}
