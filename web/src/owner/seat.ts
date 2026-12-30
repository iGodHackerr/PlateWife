/** A real seat at a real table, so the phone next to a setting is the guest app itself and not a picture of it. */
import { api } from "../lib/api";
import type { Guest, TableInfo } from "../lib/types";

const KEY = (qr: string) => `ros.preview.${qr}`;
const waiting = new Map<string, Promise<string>>();

export function previewSrc(qr: string): Promise<string> {
  const had = waiting.get(qr);
  if (had) return had;
  const job = (async () => {
    const old = sessionStorage.getItem(KEY(qr));
    if (old && (await fetch("/api/v1/g/state", { headers: { "X-Guest": old } }).then((r) => r.ok, () => false))) return `/t/${qr}#token=${encodeURIComponent(old)}`;
    const t = await api<{ table: TableInfo; guests: Guest[] }>("none", "GET", `/t/${qr}`);
    const seats = t.table.seats.reduce((a, b) => a + b, 0), taken = new Set(t.guests.map((g) => g.seat));
    for (let seat = 0; seat <= seats; seat++) {
      if (taken.has(seat)) continue;
      try {
        const r = await api<{ token: string }>("none", "POST", `/t/${qr}/join`, { name: "You", seat });
        sessionStorage.setItem(KEY(qr), r.token);
        return `/t/${qr}#token=${encodeURIComponent(r.token)}`;
      } catch { /* someone was faster, try the next chair */ }
    }
    return `/t/${qr}`; // the sit-down screen is real too
  })();
  waiting.set(qr, job);
  job.catch(() => waiting.delete(qr));
  return job;
}
