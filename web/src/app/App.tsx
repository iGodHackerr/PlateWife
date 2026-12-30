/** The installed app outside any restaurant: it opens with the scanner, past bills are one tap away. */
import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router";
import { keepOffline } from "../lib/install";
import "../guest/css";
import Bills from "./Bills";
import Scanner from "./Scanner";

export default function App() {
  useEffect(() => {
    keepOffline();
    const t = setTimeout(() => void import("../guest/Guest"), 600); // the next screen, so the table opens without a wait
    return () => clearTimeout(t);
  }, []);
  return (
    <Routes>
      <Route index element={<Scanner />} />
      <Route path="bills" element={<Bills />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}
