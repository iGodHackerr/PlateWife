/** Past bills (Kia, v3 C): every visit is that restaurant's cloth, folded. Read from this phone, so it works without internet. */
import { useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { asText, Invoice } from "../guest/bill";
import { themed, useLater } from "../guest/lib";
import { myPart, removeBill, usePastBills, type PastBill } from "../lib/bills";
import { standalone } from "../lib/install";
import { inr } from "../lib/money";
import { cx, Plate } from "../ui/parts";
import { Own, STEEL } from "./Own";

export function day(iso: string, now = new Date()): string {
  const d = new Date(iso), at = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  const from = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), days = Math.round((from(now) - from(d)) / 86_400_000);
  return `${days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) })}, ${at}`;
}

export default function Bills() {
  const bills = usePastBills(), later = useLater();
  const [open, setOpen] = useState<PastBill | null>(null), [going, setGoing] = useState("");
  const drop = (b: PastBill) => { setOpen(null); setGoing(b.key); later(() => { removeBill(b.key); setGoing(""); }, 280); };
  return (
    <Own color={STEEL}>
      <div className="scr ap-bills">
        <div className="ap-head"><h1 tabIndex={-1}>Past bills</h1></div>
        {bills.length ? (
          <ul className="ap-list scroll">
            {bills.map((b) => {
              const t = themed(b.restaurant), mine = myPart(b);
              return (
                <li key={b.key} className={going === b.key ? "gone" : undefined}>
                  <button className={cx("ap-fold g", t.className)} style={t.style as CSSProperties} onClick={() => setOpen(b)}>
                    <span className="disp">{b.restaurant.name}</span><small>{day(b.at)}{mine != null && `. You paid ${inr(mine, true)}`}</small><b className="num">{inr(b.bill.total, true)}</b>
                    <span className="ap-three" aria-hidden="true">{b.plates.map((p) => <Plate key={p} img={p} size={58} />)}</span>
                  </button>
                </li>
              );
            })}
            <li className="ap-where">{standalone() ? "These bills live on this phone only. Remove the app and they go with it." : "These bills live in this browser only. Clear it and they go with it."}</li>
          </ul>
        ) : <div className="ap-none"><Plate size={170} /><b>No bills yet</b><p>Pay for a meal and its bill stays here, on this phone only. It opens without internet too.</p></div>}
        <div className="foot"><Link className="cta" to="/app">Scan a code</Link></div>
      </div>
      {open && <div style={{ ...themed(open.restaurant).style, display: "contents" }}><Invoice s={open} bill={open.bill} close={() => setOpen(null)} actions={<Acts b={open} close={() => setOpen(null)} remove={() => drop(open)} />} /></div>}
    </Own>
  );
}

function Acts({ b, close, remove }: { b: PastBill; close: () => void; remove: () => void }) {
  const [sure, setSure] = useState(false);
  if (sure) return (
    <div className="ap-acts"><div className="ap-sure" style={{ display: "block" }} role="alertdialog" aria-label="Remove this bill">
      <p>{myPart(b) != null ? "Remove this bill from your phone?" : "Remove this bill? No other phone has it."}</p>
      <div style={{ display: "flex", gap: 8 }}><button className="cta alt sm" onClick={() => setSure(false)}>Keep it</button><button className="cta red sm" onClick={remove}>Remove</button></div>
    </div></div>
  );
  return (
    <div className="ap-acts">
      <a className="cta ink" href={`https://wa.me/?text=${encodeURIComponent(asText(b, b.bill))}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
      <div><button className="cta alt sm" onClick={() => setSure(true)}>Remove from this phone</button><button className="cta alt sm" onClick={close}>Close</button></div>
    </div>
  );
}
