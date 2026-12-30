/** /poster/<place>: the code alone, full screen, for the laptop or tablet that stands at that place. Only our own devices can open it. */
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import { BRAND } from "../brand";
import { api, ApiError } from "../lib/api";
import type { Restaurant } from "../lib/types";
import { Icon, Mark } from "../ui/parts";
import { lengthOf, Poster, useScreenOn, type LinkState, type Net } from "./Poster";

interface Data { restaurant: Restaurant; link: LinkState; visit_url: string; visit_svg: string; seated: number }

export default function PosterPage() {
  const { slug = "" } = useParams(), nav = useNavigate();
  const q = useQuery({ queryKey: ["poster", slug], queryFn: () => api<Data>("none", "GET", `/poster/${encodeURIComponent(slug)}`), refetchInterval: 3000, refetchIntervalInBackground: true, retry: false });
  useScreenOn();
  useEffect(() => { document.title = `${q.data?.restaurant.name ?? "Poster"} | ${BRAND}`; }, [q.data]);
  if (!q.data && q.error instanceof ApiError && q.error.status === 404) return <div className="boot"><div style={{ textAlign: "center", padding: 24, fontSize: 24 }}><Mark s={56} /><b style={{ display: "block", marginTop: 18 }}>There is no poster for this place</b></div></div>;
  const d = q.data, r = d?.restaurant;
  // Only this screen lost its line: the code still leads to a living server, so it stays.
  const down = q.error instanceof ApiError && q.error.status >= 500;
  const net: Net = !d || d.link === "starting" ? "getting" : down || d.link === "offline" ? "dropped" : d.link === "local" ? "local" : "online";
  const p = r && { slug: r.slug, name: r.name, theme: r.theme, service_flow: r.service_flow, visit_url: d.visit_url, visit_svg: d.visit_svg, seated: d.seated };
  return (
    <main className="dk dk-2 dk-solo" data-net={net} {...lengthOf(p)}>
      <Poster p={p} net={net} exit={<button className="dk-exit" aria-label="Close the poster" onClick={() => (history.length > 1 ? void nav(-1) : location.assign("/owner"))}><Icon n="x" /></button>} />
    </main>
  );
}
