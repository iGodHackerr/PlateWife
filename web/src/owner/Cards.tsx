import { useNavigate } from "react-router";
import { CardSheet, useCards } from "./CardSheet";
import { State } from "./bits";

export default function Cards() {
  const q = useCards(), nav = useNavigate();
  if (!q.data) return <div className="o o-gate"><State error={q.error} retry={() => void q.refetch()} /></div>;
  const pages = Math.ceil(q.data.tables.length / 4), host = q.data.tables[0] ? new URL(q.data.tables[0].url).host : "";
  return (
    <div className="cards">
      <header className="cards-h">
        <button className="btn lt" onClick={() => (history.length > 1 ? void nav(-1) : void nav("/owner/codes"))}>Back</button>
        <div><b>Table cards for {q.data.restaurant.name}</b><span>{q.data.tables.length} cards on {pages} A4 {pages === 1 ? "page" : "pages"}. Cut along the middle.</span></div>
        <button className="btn" onClick={() => print()}>Print</button>
      </header>
      {/^(localhost|127\.)/.test(host) && <p className="cards-w">These codes lead to {host}, and phones can't reach that. Start with a public address first, then print.</p>}
      {/\.trycloudflare\.com$/.test(host) && <p className="cards-w">Print after the last start. The address in these codes is new each time Bundels starts, and older cards then stop opening.</p>}
      <div className="sheet"><CardSheet data={q.data} /></div>
    </div>
  );
}
