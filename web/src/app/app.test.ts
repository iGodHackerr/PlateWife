// @ts-expect-error this project has no types for node, and only this test reads a file
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { GuestState } from "../lib/types";

// A phone's storage, the little of it these files touch.
const kept = new Map<string, string>();
beforeAll(() => {
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const w = { addEventListener: () => {}, location: { host: "here.example" } } as Record<string, unknown>;
  w.top = w;
  vi.stubGlobal("window", w);
  vi.stubGlobal("location", w.location);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("localStorage", store);
  vi.stubGlobal("document", { createElement: () => ({}) });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

describe("which codes are ours", () => {
  it("reads tables, the shared code and our own devices", async () => {
    const { readCode } = await import("./scan");
    expect(readCode("https://here.example/visit")).toBe("/visit");
    expect(readCode(" https://here.example/visit?place=kaapi-lane&x=1 ")).toBe("/visit?place=kaapi-lane");
    expect(readCode("https://here.example/open/2345678abc")).toBe("/open/2345678abc");
    expect(readCode("https://here.example/t/0123456789abcdef0123?scan=1")).toBe("/t/0123456789abcdef0123");
    expect(readCode("https://yesterday.trycloudflare.com/t/0123456789abcdef0123")).toBe("/t/0123456789abcdef0123"); // a printed card outlives its address
  });
  it("never follows anything else", async () => {
    const { readCode } = await import("./scan");
    for (const x of ["", "hello", "upi://pay?pa=a@b", "https://evil.example/visit", "https://evil.example/open/2345678abc", "javascript:alert(1)", "https://here.example/owner", "https://here.example/",
      "https://here.example/t/../owner/today", "https://here.example/t/short", "https://here.example/t/0123456789abcdef0123/../../owner", "WIFI:S:x;;"]) expect(readCode(x), x).toBeNull();
    expect(readCode("https://here.example/visit?place=../owner")).toBe("/visit");
  });
});

describe("who can install", () => {
  const A = "Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
  const I = (v: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Mobile/15E148 Safari/604.1`;
  it("knows the phones", async () => {
    const { byHand } = await import("../lib/install");
    expect(byHand(A, 5)).toBe("menu");
    expect(byHand(I("18.6"), 5)).toBe("ios");
    expect(byHand(I("26.1"), 5)).toBe("ios-dots");
    expect(byHand(I("26.1").replace("Version/26.1", "CriOS/159.0"), 5)).toBe("ios");
    expect(byHand("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15", 5)).toBe("ios"); // an iPad says it is a Mac
  });
  it("leaves computers and other apps' browsers alone", async () => {
    const { byHand } = await import("../lib/install");
    expect(byHand("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.6 Safari/605.1.15", 0)).toBeNull();
    expect(byHand("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0 Safari/537.36", 10)).toBeNull();
    expect(byHand(A + " Instagram 400.0", 5)).toBeNull();
    expect(byHand(A.replace("K)", "K; wv)"), 5)).toBeNull();
    expect(byHand(I("18.6").replace(" Safari/604.1", ""), 5)).toBeNull();
  });
});

describe("past bills", () => {
  const line = (img: string, total: number, course = "main", status = "served") => ({ img, total, qty: 1, course, status });
  const visit = (slug: string, id: number, at: string, status = "paid") => ({
    restaurant: { slug, name: slug }, table: { number: 3 }, me: { id: 1 }, guests: [{ id: 1, name: "Asha", seat: 0, color: 2, allergy: "nuts", diet: "jain" }],
    orders: [{ status: "accepted", lines: [line("/food/lemonade.webp", 90000, "drink"), line("/food/a.webp", 100), line("/food/b.webp", 900), line("/food/c.webp", 5000, "main", "cancelled")] }],
    bill: { id, status, paid_at: at, total: 1000, lines: [], payments: [{ status: "confirmed", guest: 1, amount: 1000 }] },
  }) as unknown as GuestState;
  it("keeps each paid visit once, newest first, without what's private", async () => {
    const { keepBill, removeBill } = await import("../lib/bills");
    const all = () => JSON.parse(kept.get("bundels.bills") ?? "[]") as { key: string; plates: string[] }[];
    keepBill(visit("pizza", 1, "2026-12-29T10:00:00Z", "open"));
    expect(all()).toHaveLength(0);
    keepBill(visit("pizza", 1, "2026-12-29T10:00:00Z"));
    keepBill(visit("pizza", 1, "2026-12-29T10:00:00Z"));
    keepBill(visit("cafe", 1, "2026-12-29T11:00:00Z"));
    expect(all().map((b) => b.key)).toEqual(["cafe:1", "pizza:1"]);
    expect(all()[0]!.plates).toEqual(["/food/b.webp", "/food/a.webp"]); // dearest first, no drink, nothing cancelled
    expect(kept.get("bundels.bills")).not.toMatch(/nuts|jain/);
    removeBill("cafe:1");
    expect(all().map((b) => b.key)).toEqual(["pizza:1"]);
  });
  it("says what this phone paid only when others paid too", async () => {
    const { myPart } = await import("../lib/bills");
    const b = (p: object[]) => ({ me: 1, bill: { total: 1000, payments: p } }) as unknown as Parameters<typeof myPart>[0];
    expect(myPart(b([{ status: "confirmed", guest: 1, amount: 1000 }]))).toBeNull();
    expect(myPart(b([{ status: "confirmed", guest: 1, amount: 400 }, { status: "confirmed", guest: 2, amount: 600 }]))).toBe(400);
    expect(myPart(b([{ status: "confirmed", guest: 2, amount: 1000 }]))).toBeNull();
  });
});

describe("the service worker", () => {
  const src = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  const decide = new Function("self", "caches", "fetch", src + "\nreturn decide;")({ addEventListener() {}, location: { origin: "https://x" } }, {}, () => {}) as (m: string, mode: string, u: URL, o: string) => string | null;
  const on = (path: string, mode = "cors", method = "GET") => decide(method, mode, new URL(path, "https://x"), "https://x");
  it("keeps the guest's app and nothing with people's data in it", () => {
    for (const p of ["/app", "/app/bills", "/t/abc/menu"]) expect(on(p, "navigate"), p).toBe("page");
    for (const p of ["/", "/owner", "/staff/kitchen", "/desk", "/visit", "/open/abc", "/apple", "/poster/x"]) expect(on(p, "navigate"), p).toBeNull();
    for (const p of ["/api/v1/g/state", "/api/v1/menu", "/visit", "/ws/live", "/media/a.webp", "/sw.js", "/manifest.webmanifest"]) expect(on(p), p).toBeNull();
    expect(on("/assets/Guest-abc.js")).toBe("kept");
    expect(on("/food/farmhouse.webp")).toBe("photo");
    expect(on("/assets/x.js", "cors", "POST")).toBeNull();
    expect(on("https://other/food/farmhouse.webp")).toBeNull();
  });
  it("has the two lines the build fills in", () => { expect(src).toContain('const BUILD = "dev";'); expect(src).toContain('const SHELL = ["/index.html"];'); });
});
