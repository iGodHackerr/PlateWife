/** Kitchen and waiter tablets. /staff (sign in), /staff/kitchen, /staff/floor, /staff/order/:table, /staff/bill/:table */
import { lazy, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { ApiError } from "../lib/api";
import type { StaffMe } from "../lib/types";
import { hasToken, pullPlug, signOut, takeTokenFromUrl, useMe, words } from "./data";
import Login from "./Login";
import { Toasts } from "./toast";
import css from "./staff.css?inline";

const Kitchen = lazy(() => import("./Kitchen"));
const Floor = lazy(() => import("./Floor"));
const TakeOrder = lazy(() => import("./TakeOrder"));
const TableBill = lazy(() => import("./TableBill"));

export default function Staff() {
  // Before anything asks the server: /live opens us with #token=..., and it shouldn't stay readable in the address bar.
  const [, setTaken] = useState(takeTokenFromUrl);
  useEffect(() => {
    const hash = () => { if (takeTokenFromUrl()) location.reload(); setTaken(true); };
    const msg = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.ros === "offline") pullPlug(!!e.data.on); };
    addEventListener("hashchange", hash);
    addEventListener("message", msg);
    return () => { removeEventListener("hashchange", hash); removeEventListener("message", msg); };
  }, []);
  return (
    <>
      {/* Only while a staff screen is open, so its short class names never reach the other areas. */}
      <style>{css}</style>
      <Routes>
        <Route index element={<Login />} />
        <Route path="kitchen" element={<Guard>{(me, sw) => <Kitchen me={me} onSwitch={sw} />}</Guard>} />
        <Route path="floor" element={<Guard>{(me, sw) => <Floor me={me} onSwitch={sw} />}</Guard>} />
        <Route path="order/:table" element={<Guard>{(me) => <TakeOrder me={me} />}</Guard>} />
        <Route path="bill/:table" element={<Guard>{(me) => <TableBill me={me} />}</Guard>} />
        <Route path="*" element={<Navigate to="/staff" replace />} />
      </Routes>
      <Toasts />
    </>
  );
}

function Guard({ children }: { children: (me: StaffMe, onSwitch: () => void) => ReactNode }) {
  const { data: me, error, refetch } = useMe();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const refused = error instanceof ApiError && (error.status === 401 || error.status === 403);
  useEffect(() => { if (refused) signOut(); }, [refused]);
  if (!hasToken() || refused) return <Navigate to={`/staff?next=${encodeURIComponent(pathname)}`} replace />;
  if (me) return children(me, () => nav("/staff?switch=1"));
  if (error) return <main className="scr st sf-login"><div className="mid"><h1>Can’t reach the restaurant right now.</h1><p>{words(error)}</p><button className="btn" onClick={() => void refetch()}>Try again</button></div></main>;
  return <div className="boot" aria-label="Loading"><i /></div>;
}
