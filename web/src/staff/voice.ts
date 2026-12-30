/** "Paneer is finished", "paneer khatam ho gaya", "table 7 ready", "saat number taiyar", "mozzarella is back".
 *  Only understands a handful of things and says so when it doesn't. Nothing happens without a tap. */
export interface Named { id: number; name: string }
export interface Vocab { ingredients: Named[]; items: Named[]; tables: number[] }
export type Heard =
  | { do: "out" | "back"; kind: "ingredient" | "item"; id: number; name: string }
  | { do: "ready" | "start"; table: number };

// Hindi speech recognition answers in Devanagari. These are the words a kitchen uses.
const DEVA: [RegExp, string][] = [
  [/ख़?त्म|खतम|ख़तम/g, " khatam "], [/तैयार/g, " taiyar "], [/वापस|वापिस/g, " wapas "], [/शुरू|शुरु/g, " shuru "], [/नहीं|नही/g, " nahi "],
  [/आ\s?गया|आ\s?गई|आ\s?गयी/g, " aagaya "], [/हो\s?गया|हो\s?गई|हो\s?गयी/g, " hogaya "], [/बन\s?गया|बन\s?गई/g, " bangaya "], [/टेबल|टोकन|\btoken\b/g, " table "], [/नंबर|नम्बर/g, " number "],
  [/रेडी/g, " ready "], [/है|हो|का|की|के/g, " "],
  [/पनीर/g, " paneer "], [/मो[ज़ज]़?ा?रेला|मोज़ेरेला|मोजेरेला/g, " mozzarella "], [/चीज़|चीज/g, " cheese "], [/मशरूम/g, " mushroom "], [/टमाटर/g, " tomato "], [/प्याज़|प्याज/g, " onion "],
  [/नींबू/g, " lemon "], [/दूध/g, " milk "], [/मक्खन/g, " butter "], [/तुलसी/g, " basil "], [/पिज़्ज़ा|पिज्जा/g, " pizza "], [/कॉफ़ी|कॉफी/g, " coffee "],
  [/ग्यारह/g, " 11 "], [/बारह/g, " 12 "], [/एक/g, " 1 "], [/दो/g, " 2 "], [/तीन/g, " 3 "], [/चार/g, " 4 "], [/पाँच|पांच/g, " 5 "], [/छह|छः|छे/g, " 6 "], [/सात/g, " 7 "], [/आठ/g, " 8 "], [/नौ/g, " 9 "], [/दस/g, " 10 "],
];
const NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chah: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, das: 10, gyarah: 11, barah: 12,
};
// What a microphone makes of "table 4" and friends.
const MISHEARD: Record<string, number> = { for: 4, to: 2, too: 2, ate: 8, sex: 6, tan: 10, won: 1, free: 3 };

const OUT = /\b(finish(ed|es)?|over|sold out|run(ning)? out|ran out|out of|no more|out|gone|empty|khatam|khatm|khatma|khattam|katam|nahi|nahin|nai|bacha|eighty six|86)\b/g;
const BACK = /\b(is back|back|wapas|vapas|waapas|wapis|aa ?gaya|aa ?gayi|aa ?gya|mil ?gaya|available|in stock|arrived)\b/g;
const READY = /\b(ready|redy|done|taiyar|taiyaar|tayyar|tayar|tyar|ban ?gaya|ban ?gayi|ho ?gaya|ho ?gayi|ho ?gya|pick ?up)\b/g;
const START = /\b(start(ed|ing)?|shuru|begin|chalu)\b/g;
const FILLER = /\b(is|are|the|a|an|we|our|have|has|got|of|all|now|please|chef|bhai|bhaiya|hai|hain|ho|hua|gaya|gayi|gya|ka|ki|ke|ab|abhi|sab|and|it s|its|it|s|in|menu|from|kitchen|order|koi)\b/g;

export function clean(text: string): string {
  let s = ` ${text.toLowerCase()} `;
  s = s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
  for (const [re, w] of DEVA) s = s.replace(re, w);
  return s.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}
const like = (a: string, b: string) => (a && b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 0);

/** How well do these spoken words name this thing? 1 = exactly, plus a hair for longer names, so "paneer tikka" beats "paneer". */
function score(spoken: string[], name: string): number {
  const parts = clean(name).split(" "), whole = parts.join("");
  let best = 0;
  for (let i = 0; i < spoken.length; i++)
    for (let n = 1; n <= parts.length + 1 && i + n <= spoken.length; n++) best = Math.max(best, like(spoken.slice(i, i + n).join(""), whole) + whole.length / 1000);
  // "mozzarella" is enough for "Mozzarella cheese"
  if (parts.length > 1) for (const p of parts) if (p.length >= 5) for (const w of spoken) best = Math.max(best, like(w, p) * 0.86);
  return best;
}

export function understand(text: string, v: Vocab): Heard | null {
  const s = clean(text);
  const has = (re: RegExp) => s.match(re) !== null;
  const table = tableIn(s, v.tables);
  if (table !== null && !has(/\b(finish(ed)?|khatam|khatm|khattam|sold out)\b/g)) {
    if (has(READY)) return { do: "ready", table };
    if (has(START)) return { do: "start", table };
  }
  const out = has(OUT), back = has(BACK);
  if (out === back) return null; // neither, or both: "wapas nahi aaya" is not a command
  const spoken = s.replace(out ? OUT : BACK, " ").replace(FILLER, " ").split(" ").filter(Boolean);
  if (!spoken.length) return null;
  let best: { p: number; kind: "ingredient" | "item"; n: Named } | null = null;
  // "paneer" is what's in the fridge, "paneer tikka" is the dish.
  for (const [kind, list] of [["ingredient", v.ingredients], ["item", v.items]] as const)
    for (const n of list) {
      const p = score(spoken, n.name);
      if (p >= 0.72 && (!best || p > best.p)) best = { p, kind, n };
    }
  return best && { do: out ? "out" : "back", kind: best.kind, id: best.n.id, name: best.n.name };
}

function tableIn(s: string, tables: number[]): number | null {
  const num = (w: string | undefined, after: boolean) => (w === undefined ? null : /^\d+$/.test(w) ? Number(w) : NUM[w] ?? (after ? MISHEARD[w] ?? null : null));
  const w = s.split(" ");
  const is = (n: number | null) => n !== null && tables.includes(n);
  for (let i = 0; i < w.length; i++) {
    if (w[i] === "table" || w[i] === "tables" || w[i] === "tebal") {
      const j = ["number", "no", "nambar"].includes(w[i + 1] ?? "") ? i + 2 : i + 1;
      const n = num(w[j], true);
      if (is(n)) return n;
      const before = num(w[i - 1], false); // "saat table taiyar"
      if (is(before)) return before;
    }
    const glued = /^table(\d+)$/.exec(w[i]!);
    if (glued && is(Number(glued[1]))) return Number(glued[1]);
    if (["number", "nambar"].includes(w[i]!)) for (const n of [num(w[i - 1], false), num(w[i + 1], false)]) if (is(n)) return n;
  }
  // "seven ready": one bare number and nothing else that could be one
  const bare = w.map((x) => num(x, false)).filter((n) => is(n));
  return bare.length === 1 ? bare[0]! : null;
}
