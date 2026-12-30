/** Table cards (Kia, v2 part 6): four A6 cards on an A4 page, in the restaurant's own cloth and lettering, one real code per table. */
import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";
import { staffApi } from "../lib/api";
import type { Restaurant } from "../lib/types";
import { cx, Tabletop } from "../ui/parts";
import "./cards.css";

export interface Cards { tables: { number: number; url: string; svg: string }[]; restaurant: Restaurant }
/** The server puts in the shared address when there is one, else the address this page was opened with. Not under "owner": the drawings are big and an order changes nothing in them. */
export const useCards = () => useQuery({ queryKey: ["cards"], refetchInterval: 60_000, queryFn: () => staffApi<Cards>("GET", `/setup/qr?base=${encodeURIComponent(location.origin)}`), staleTime: 60_000 });

export function CardSheet({ data }: { data: Cards }) {
  const r = data.restaurant, counter = r.service_flow === "counter";
  return (
    <>
      {data.tables.map((t) => (
        <article key={t.number} className={cx("tcard g", r.theme.cls)}>
          <span className="disp nm">{r.name}</span>
          <div className="qw"><Tabletop w={236}><span className="qrt" role="img" aria-label={`Code for ${r.words.place} ${t.number}`} dangerouslySetInnerHTML={{ __html: t.svg }} />
            {[[50, -6], [106, 50], [50, 106], [-6, 50]].map(([x, y], i) => <span key={i} className="seat" style={{ "--ss": "42px", left: `${x}%`, top: `${y}%`, background: "#fff", boxShadow: "0 0 0 3px var(--ac)" } as CSSProperties} />)}</Tabletop></div>
          <b className="disp num tb0">{counter ? "Counter" : r.words.place} {t.number}</b>
          <p>{counter ? "Scan, order, get your token." : "Scan, tap your seat, order."}{!counter && <><br /><span lang="hi">स्कैन करें, सीट चुनें, ऑर्डर करें।</span></>}</p>
          <small>No app, no login. Prefer paper? Just ask us.</small>
        </article>
      ))}
    </>
  );
}
