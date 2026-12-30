import { describe, expect, it } from "vitest";
import type { Kitchen } from "../lib/types";
import { back, countsAt, ready, seen, start, ticketsAt } from "./tickets";
import { understand, type Vocab } from "./voice";

const v: Vocab = {
  ingredients: [{ id: 1, name: "Mozzarella" }, { id: 2, name: "Paneer" }, { id: 3, name: "Pizza dough" }, { id: 4, name: "Sweet corn" }, { id: 5, name: "Lemon" }],
  items: [{ id: 11, name: "Paneer Tikka" }, { id: 12, name: "Margherita" }, { id: 13, name: "Masala Lemonade" }, { id: 14, name: "Mushroom Soup" }],
  tables: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
};
const out = (id: number, kind = "ingredient") => expect.objectContaining({ do: "out", kind, id });

describe("what the kitchen says", () => {
  it.each([
    ["paneer is finished", out(2)],
    ["Paneer khatam ho gaya", out(2)],
    ["पनीर खत्म हो गया", out(2)],
    ["we are out of mozarella", out(1)],
    ["Paneer tikka is over", out(11, "item")],
    ["no more margarita", out(12, "item")],
    ["sweet corn nahi hai", out(4)],
    ["masala lemonade sold out", out(13, "item")],
    ["the dough is finished", out(3)],
    ["mozzarella is back", expect.objectContaining({ do: "back", id: 1 })],
    ["mozzarella aa gaya", expect.objectContaining({ do: "back", id: 1 })],
    ["table 7 ready", { do: "ready", table: 7 }],
    ["table for ready", { do: "ready", table: 4 }],
    ["saat number taiyar hai", { do: "ready", table: 7 }],
    ["टेबल सात तैयार", { do: "ready", table: 7 }],
    ["table number twelve is done", { do: "ready", table: 12 }],
    ["start table 3", { do: "start", table: 3 }],
    ["token 5 ready", { do: "ready", table: 5 }],
    ["टोकन सात तैयार", { do: "ready", table: 7 }],
  ])("%s", (said, want) => expect(understand(said, v)).toEqual(want));

  it.each(["hello how are you", "table 77 ready", "mozzarella wapas nahi aaya", "finished", "the car is finished"])("doesn't guess: %s", (said) => expect(understand(said, v)).toBeNull());
});

describe("taps on a ticket", () => {
  const line = (id: number, name: string, station: string, qty = 1) => ({ id, name, detail: "", note: "", qty, station, status: "placed" as const, img: "" });
  const k: Kitchen = {
    stations: [], counts: [], pass: [], held: 0, quote_min: 18, suggested_quote_min: 18,
    tickets: [{ order: 9, number: 1, table: 7, round: 1, placed_at: "2026-12-29T15:00:00Z", allergy: "Nut allergy", allergy_seen_by: "", state: "new", lines: [line(1, "Farmhouse", "oven"), line(2, "Lemonade", "bar", 4)] }],
  };
  it("one station can finish before the other, and undo puts it all back", () => {
    const a = start(9, "bar")(seen(9, "Farida")(k));
    expect(a.tickets[0]).toMatchObject({ state: "cooking", allergy_seen_by: "Farida" });
    expect(ticketsAt(a, "")[0]!.stage).toBe("rest");
    const b = ready(9, "bar", "2026-12-29T15:04:00Z")(a);
    expect(b.pass[0]!.items).toEqual([{ name: "Lemonade", img: "", qty: 4 }]);
    expect(ticketsAt(b, "bar")).toHaveLength(0);
    expect(countsAt(b, "").map((c) => c.name)).toEqual(["Farmhouse"]);
    const c = ready(9, "", "2026-12-29T15:09:00Z")(b);
    expect(c.tickets).toHaveLength(0);
    expect(c.pass[0]!.items).toHaveLength(2);
    expect(ready(9, "", "x")(c)).toBe(c);
    const d = back(a.tickets[0]!)(c);
    expect(d.pass).toHaveLength(0);
    expect(d.tickets[0]).toEqual(a.tickets[0]);
  });
});
