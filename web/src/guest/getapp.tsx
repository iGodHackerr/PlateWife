/** Get the app (Kia, v3 A). The first thing after scanning in a browser: one reason, one button, one clear way past it. */
import { useEffect, useState } from "react";
import { BRAND } from "../brand";
import { install, useInstall, type InstallKind } from "../lib/install";
import { cx, Icon, Plate } from "../ui/parts";
import type { IconName } from "../ui/icons";
import type { Place } from "./join";
import { Sheet, tick, useLater } from "./lib";

const SKIP = "bundels.skipped", NIGHT = 12 * 3600_000;
const skips = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SKIP) ?? "{}") as Record<string, number>; } catch { return {}; } };
/** Skipped once: not again at this place tonight. */
export const skippedAt = (slug: string) => Date.now() - (skips()[slug] ?? 0) < NIGHT;
const skip = (slug: string) => { try { localStorage.setItem(SKIP, JSON.stringify({ ...skips(), [slug]: Date.now() })); } catch { /* private window */ } };

const CLOTHS = [["c-pizza", "farmhouse"], ["c-cafe", "coffee"], ["c-family", "thali"], ["c-bakery", "croissant"]] as const;
const Step = ({ icon, w, t, s }: { icon: IconName; w?: number; t: string; s: string }) => <li><span className="ap-key"><Icon n={icon} s={26} w={w} /></span><span><b>{t}</b><small>{s}</small></span></li>;

export function Steps({ kind }: { kind: "menu" | "ios" | "ios-dots" }) {
  return (
    <ol className="ap-steps">
      {kind === "menu" ? <Step icon="dots" w={4} t="Open the browser menu" s="The three dots at the top" />
        : kind === "ios" ? <Step icon="share" t="Tap Share" s="In the bar with the address" />
        : <Step icon="dotsh" w={4} t="Tap the three dots, then Share" s="In the bar with the address" />}
      {kind === "menu" ? <Step icon="home" t="Tap Add to Home screen" s="Some phones say Install app" /> : <Step icon="home" t="Tap Add to Home Screen" s="A little down the list" />}
    </ol>
  );
}

export function GetApp({ place, onPast }: { place: Place; onPast: () => void }) {
  const r = place.restaurant, found = useInstall(), later = useLater();
  const [adding, setAdding] = useState(false);
  const kind: InstallKind = adding && found !== "done" ? "prompt" : found; // the browser forgets its prompt once it was used, the button must not
  const counter = r.service_flow === "counter";
  const past = () => { skip(r.slug); onPast(); };
  useEffect(() => { if (!kind) onPast(); }, [kind, onPast]);
  const go = async () => {
    if (adding) return;
    tick();
    setAdding(true);
    if (!(await install())) return past(); // "no" in the browser's own box is an answer
    later(() => setAdding(false), 45_000); // the phone never reported back: then by hand
  };
  if (!kind) return null;
  return (
    <div className="scr">
      <div className="ap-top">
        <span className="disp ap-at">{r.name}</span>
        <h1 className="disp h-xl" tabIndex={-1}>{kind === "done" ? "It's on your phone" : "One app for every table"}</h1>
        {kind !== "done" && <p className="lead">Scan, order, pay. Your bills stay on your phone.</p>}
      </div>
      <div className="fill">
        {kind === "done" ? <div className="ap-home" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => (i === 5 ? <img key={i} className="ap-ic" src="/icon.svg" alt="" /> : <i key={i} />))}</div> : (
          <div className="ap-quilt" aria-hidden="true">
            {CLOTHS.map(([c, p]) => <i key={c} className={c}><Plate img={`/food/${p}.webp`} size={96} /></i>)}
            <img className="ap-ic" src="/icon.svg" alt="" />
          </div>
        )}
      </div>
      <div className="panel">
        <div className="ap-area ap-swap" key={kind}>
          {kind === "prompt" ? (
            <>
              <div className="ap-app"><img className="ap-ic" src="/icon.svg" alt="" /><span><b>{BRAND}</b><small>No app store, no account.</small></span></div>
              <button className="cta" aria-disabled={adding} onClick={() => void go()}>{adding ? "Adding it" : "Install"}</button>
              <button className="cta bare" onClick={past}>Skip, order here</button>
            </>
          ) : kind === "done" ? (
            <>
              <ol className="ap-steps">
                <li><img className="ap-ic" src="/icon.svg" alt="" /><span><b>Open {BRAND}</b><small>Look on your home screen</small></span></li>
                <Step icon="code" t="Scan this code again" s={counter ? "Then order" : "Then pick your seat"} />
              </ol>
              <button className="cta alt" onClick={past}>Order here instead</button>
            </>
          ) : <><Steps kind={kind} /><button className="cta alt" onClick={past}>Skip, order here</button></>}
        </div>
      </div>
    </div>
  );
}

/** On the paid screen, only in a browser: the app would have kept this bill. */
export function KeepBills() {
  const kind = useInstall();
  const [how, setHow] = useState(false), [busy, setBusy] = useState(false);
  if (kind === "done") return <p className="ap-keep">{BRAND} is on your home screen.</p>;
  if (!kind) return null;
  if (kind === "ios" || kind === "ios-dots") return <p className="ap-keep">Next time, use the app. It keeps your bills.</p>;
  return (
    <>
      <p className={cx("ap-keep")}>The app keeps your bills.{kind === "prompt"
        ? <button className="link" aria-disabled={busy} onClick={() => { if (busy) return; setBusy(true); void install().finally(() => setBusy(false)); }}>Install</button>
        : <button className="link" onClick={() => setHow(true)}>Show me how</button>}</p>
      {how && kind === "menu" && <Sheet label="Put the app on your phone" onClose={() => setHow(false)}><Steps kind="menu" /><button className="cta ink" onClick={() => setHow(false)}>Close</button></Sheet>}
    </>
  );
}
