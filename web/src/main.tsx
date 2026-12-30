import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { catchPrompt } from "./lib/install";
import { queryClient } from "./lib/live";
import "./styles/fonts.css";
import "./styles/kia.css";
import "./styles/app.css";

// One folder per area, one entry per folder. Each entry owns its own sub-routes and css.
const Home = lazy(() => import("./home/Home"));
const Guest = lazy(() => import("./guest/Guest"));
const Staff = lazy(() => import("./staff/Staff"));
const Owner = lazy(() => import("./owner/Owner"));
const Live = lazy(() => import("./show/Live"));
const Engine = lazy(() => import("./show/Engine"));
const Desk = lazy(() => import("./show/Desk"));
const Poster = lazy(() => import("./show/PosterPage"));
const App = lazy(() => import("./app/App"));

catchPrompt();
// The app is for guests. A kitchen tablet or the owner's laptop shouldn't be offered it.
if (!/^\/(app|t)(\/|$)/.test(location.pathname)) document.querySelector('link[rel="manifest"]')?.remove();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<div className="boot" aria-label="Loading"><i /></div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/t/:qr/*" element={<Guest />} />
            <Route path="/staff/*" element={<Staff />} />
            <Route path="/owner/*" element={<Owner />} />
            <Route path="/live" element={<Live />} />
            <Route path="/engine" element={<Engine />} />
            <Route path="/desk" element={<Desk />} />
            <Route path="/poster/:slug" element={<Poster />} />
            <Route path="/app/*" element={<App />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
