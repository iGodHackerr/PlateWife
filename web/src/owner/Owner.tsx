import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router";
import { BRAND } from "../brand";
import { ApiError, clearToken, getToken, setToken, staffApi } from "../lib/api";
import { queryClient, useLive } from "../lib/live";
import type { StaffMe } from "../lib/types";
import { cx, Mark } from "../ui/parts";
import { State, Toasts } from "./bits";
import SignIn from "./SignIn";
import Tonight from "./Tonight";
import "./owner.css";

const MenuProfit = lazy(() => import("./MenuProfit"));
const Stock = lazy(() => import("./Stock"));
const Reports = lazy(() => import("./Reports"));
const People = lazy(() => import("./People"));
const Setup = lazy(() => import("./Setup"));
const Cards = lazy(() => import("./Cards"));
const Codes = lazy(() => import("./Codes"));

const PAGES = [["", "Tonight"], ["menu", "Menu"], ["stock", "Stock"], ["reports", "Reports"], ["staff", "Staff"], ["codes", "Table codes"], ["setup", "Setup"]] as const;

/** /live opens this page in a frame with #token=. It counts for this tab only and leaves the address bar at once. */
function takeHashToken() {
  const t = /[#&]token=([^&]+)/.exec(location.hash)?.[1];
  if (!t) return;
  setToken("staff", decodeURIComponent(t), true);
  history.replaceState(history.state, "", location.pathname + location.search);
}
takeHashToken();

/** tables: a counter has one code for everybody, that is the poster. */
export function Shell({ name, slug, tables, children, live = "live", onOut }: { name: string; slug?: string; tables?: boolean; children: React.ReactNode; live?: string; onOut?: () => void }) {
  return (
    <div className="o o-shell">
      <nav className="nav" aria-label="Owner pages">
        <span className="o-brand"><Mark s={26} /><span>{name}</span></span>
        {PAGES.filter(([to]) => tables || to !== "codes").map(([to, label]) => (
          <NavLink key={to} to={to ? `/owner/${to}` : "/owner"} end={!to} className={({ isActive }) => cx("o-link", isActive && "on")}>{label}</NavLink>
        ))}
        {slug && <a className="o-link o-code" href={`/poster/${slug}`}>Guests' code</a>}
        {onOut && <button className="o-out" onClick={onOut}>Sign out</button>}
      </nav>
      <main className="bd">
        {live === "offline" && <p className="o-off" role="status">No connection right now. These are the last numbers we got.</p>}
        <Suspense fallback={<State />}>{children}</Suspense>
      </main>
      <Toasts />
    </div>
  );
}

export default function Owner() {
  const [token, setTok] = useState(() => getToken("staff"));
  const me = useQuery({ queryKey: ["owner", "me", token], queryFn: () => staffApi<StaffMe>("GET", "/staff/me"), enabled: !!token, staleTime: 60_000 });
  const refused = me.error instanceof ApiError && (me.error.status === 401 || me.error.status === 403);
  const out = () => { clearToken("staff"); queryClient.clear(); setTok(""); };
  useEffect(() => { if (refused) out(); }, [refused]);
  useEffect(() => { document.title = `${me.data?.restaurant.name ?? "Owner"} | ${BRAND}`; }, [me.data]);

  const signedIn = !!token && !refused;
  const tables = me.data?.restaurant.service_flow === "table";
  const boss = me.data?.roles.some((r) => r === "owner" || r === "manager");
  return (
    <Routes>
      <Route path="setup" element={<Shell name={signedIn && me.data ? me.data.restaurant.name : "New place"} tables={signedIn && tables} onOut={signedIn ? out : undefined}><Setup signedIn={signedIn} onNew={setTok} /></Shell>} />
      <Route path="cards" element={signedIn ? <Suspense fallback={<State />}><Cards /></Suspense> : <Navigate to="/owner" replace />} />
      <Route path="*" element={
        !signedIn ? <SignIn onIn={setTok} />
        : me.data && !boss ? <NotBoss name={me.data.name} out={out} />
        : <Inside key={token} name={me.data?.restaurant.name ?? ""} slug={me.data?.restaurant.slug} tables={tables} out={out} />
      } />
    </Routes>
  );
}

function NotBoss({ name, out }: { name: string; out: () => void }) {
  const go = useNavigate();
  return (
    <div className="o o-gate"><div className="o-state"><Mark s={44} /><b>{name}, these pages are for the owner and managers.</b>
      <span style={{ display: "flex", gap: 10 }}><button className="btn" onClick={() => go("/staff")}>Go to your screen</button><button className="btn lt" onClick={out}>Sign in as someone else</button></span></div></div>
  );
}

function Inside({ name, slug, tables, out }: { name: string; slug?: string; tables: boolean; out: () => void }) {
  const live = useLive("staff");
  return (
    <Shell name={name} slug={slug} tables={tables} live={live} onOut={out}>
      <Routes>
        <Route index element={<Tonight />} />
        <Route path="menu" element={<MenuProfit />} />
        <Route path="stock" element={<Stock />} />
        <Route path="reports" element={<Reports />} />
        <Route path="staff" element={<People />} />
        <Route path="codes" element={<Codes />} />
        <Route path="*" element={<Navigate to="/owner" replace />} />
      </Routes>
    </Shell>
  );
}
