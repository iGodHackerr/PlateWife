/** 6 and 7: the AI waiter, talking and typing. One conversation, two ways to have it. */
import { useQuery } from "@tanstack/react-query";
import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { guestApi } from "../lib/api";
import { inr } from "../lib/money";
import type { AiReply, AiSuggestion, GuestState } from "../lib/types";
import { cx, Icon, Plate } from "../ui/parts";
import { BackButton, calm, fit, soldOut, tick, useGuest, useNow } from "./lib";
import { PersonButton, useAsk } from "./pay";
import { canHear, listen, say, unlock, type Listening, type Speaking } from "./voice";

interface Config { name: string; mode: "voice" | "text" | "off"; stt: boolean; tts: boolean; llm: boolean; greeting: string }
type Phase = "idle" | "hearing" | "thinking" | "speaking" | "refused";
interface Turn { id: number; who: "me" | "ai"; text: string; reply?: AiReply; failed?: boolean }
interface Show { pieces: { text: string; items: number[] }[]; piece: number; word: number }
type Lang = "en-IN" | "hi-IN";
interface Waiter {
  config?: Config; phase: Phase; turns: Turn[]; show: Show | null; heard: string; level: number; since: number | null; why: string; lang: Lang; setLang: (l: Lang) => void;
  suggestion: AiSuggestion | null; person: boolean; taking: boolean;
  open: () => void; talk: () => void; hush: () => void; send: (text: string, aloud: boolean) => Promise<void>; accept: () => Promise<void>; leave: () => void; toTyping: (why: string) => void;
}
const WCtx = createContext<Waiter | null>(null);
const useWaiter = () => use(WCtx)!;

export function WaiterProvider({ children }: { children: ReactNode }) {
  const { s, act, go } = useGuest();
  const on = s.restaurant.ai.mode !== "off" && !s.closed;
  const { data: config } = useQuery({ queryKey: ["ai-config"], queryFn: () => guestApi<Config>("GET", "/g/ai/config"), enabled: on, staleTime: 300_000 });
  const [phase, setPhase] = useState<Phase>("idle");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [show, setShow] = useState<Show | null>(null);
  const [heard, setHeard] = useState("");
  const [level, setLevel] = useState(0);
  const [since, setSince] = useState<number | null>(null);
  const [why, setWhy] = useState("");
  const [lang, setLang] = useState<Lang>("en-IN");
  const [suggestion, setSuggestion] = useState<AiSuggestion | null>(null);
  const [person, setPerson] = useState(false);
  const [taking, setTaking] = useState(false);
  const call = useRef<number | null>(null), run = useRef(0), misses = useRef(0);
  const mouth = useRef<Speaking | null>(null), ear = useRef<Listening | null>(null);
  const greeted = useRef(false);

  /** Stop the voice this instant and show the rest of the words. */
  const hush = useCallback(() => {
    run.current++;
    mouth.current?.stop();
    mouth.current = null;
    ear.current?.cancel();
    ear.current = null;
    setLevel(0);
    setPhase("idle");
    setShow((x) => x && { ...x, piece: x.pieces.length, word: Infinity });
  }, []);
  useEffect(() => hush, [hush]);

  const speak = useCallback(async (pieces: Show["pieces"], l: Lang) => {
    const mine = ++run.current;
    mouth.current?.stop();
    setHeard("");
    setShow({ pieces, piece: 0, word: 0 });
    setPhase("speaking");
    let landed = -1;
    const m = say(pieces, l, {
      server: !!config?.tts,
      onWord: (piece, word) => {
        if (mine !== run.current) return;
        if (piece > landed) { landed = piece; if (pieces[piece]?.items.length) tick(6); }
        setShow((x) => (x && (x.piece !== piece || x.word !== word) ? { ...x, piece, word } : x));
      },
    });
    mouth.current = m;
    await m.done;
    if (mine !== run.current) return;
    setShow((x) => x && { ...x, piece: x.pieces.length, word: Infinity });
    setPhase("idle");
  }, [config?.tts]);

  const toTyping = useCallback((text: string) => {
    hush();
    setWhy(text);
    go("waiter/type", { replace: true });
  }, [hush, go]);

  const send = useCallback(async (text: string, aloud: boolean) => {
    const mine = ++run.current;
    mouth.current?.stop();
    setTurns((t) => [...t, { id: Date.now(), who: "me", text }]);
    setPhase("thinking");
    setPerson(false);
    try {
      // The answer often takes 30 ms. Aloud, the lamp needs a moment to show what it looked through, or it only flickers.
      const [r] = await Promise.all([guestApi<AiReply>("POST", "/g/ai/message", { ...(call.current ? { call: call.current } : {}), text }), new Promise((ok) => setTimeout(ok, aloud ? 700 : 250))]);
      call.current = r.ended ? null : r.call;
      misses.current = 0;
      setTurns((t) => [...t, { id: Date.now() + 1, who: "ai", text: r.say.map((p) => p.text).join(" "), reply: r }]);
      setPerson(r.offer_person);
      if (r.suggestion) setSuggestion(r.suggestion);
      if (mine !== run.current) return;
      if (aloud) await speak(r.say, r.lang);
      else setPhase("idle");
    } catch (e) {
      setTurns((t) => [...t, { id: Date.now() + 1, who: "ai", text: `${(e as Error).message} A person can help you right away too.`, failed: true }]);
      setPerson(true);
      if (mine !== run.current) return;
      setPhase("idle");
      setHeard("");
      setShow({ pieces: [{ text: `${(e as Error).message} A person can help you right away too.`, items: [] }], piece: 1, word: Infinity });
    }
  }, [speak]);

  const talk = useCallback(async () => {
    unlock();
    if (phase === "thinking") return;
    if (phase === "hearing") return ear.current?.finish();
    hush();
    const mine = ++run.current;
    tick(10);
    setHeard("");
    setPhase("hearing");
    const l = listen({ server: !!config?.stt, lang, onPartial: (t) => mine === run.current && setHeard(t), onLevel: (v) => mine === run.current && setLevel(v) });
    ear.current = l;
    const got = await l.done;
    if (mine !== run.current) return;
    ear.current = null;
    setLevel(0);
    if ("broken" in got) return got.broken === "denied" ? setPhase("refused") : toTyping("This browser can't listen, so let's type. It's the same waiter.");
    if ("nothing" in got) {
      if (++misses.current >= 2) { misses.current = 0; return toTyping("I couldn't hear you over the room. Typing works just as well."); }
      setPhase("idle");
      return setShow({ pieces: [{ text: "I didn't hear anything. Tap and try once more, a little closer to the phone.", items: [] }], piece: 1, word: Infinity });
    }
    setHeard(got.text);
    await send(got.text, true);
  }, [phase, hush, config?.stt, lang, toTyping, send]);

  const open = useCallback(() => {
    if (!config) return;
    setSince((x) => x ?? Date.now());
    if (greeted.current) return;
    greeted.current = true;
    void speak([{ text: config.greeting, items: [] }], "en-IN");
  }, [config, speak]);

  const leave = useCallback(() => {
    hush();
    if (call.current) void guestApi("POST", "/g/ai/end", { call: call.current }).catch(() => undefined);
    call.current = null;
    setSince(null);
  }, [hush]);

  const accept = useCallback(async () => {
    if (!suggestion || taking) return;
    hush();
    tick([10, 40, 14]);
    setTaking(true);
    const next: GuestState | null = await act("POST", "/g/ai/accept", { suggestion: suggestion.id });
    setTaking(false);
    if (!next) return;
    setSuggestion(null);
    leave();
    go("table");
  }, [suggestion, taking, act, go, hush, leave]);

  const value: Waiter = { config, phase, turns, show, heard, level, since, why, lang, setLang, suggestion, person, taking, open, talk: () => void talk(), hush, send, accept, leave, toTyping };
  return <WCtx value={value}>{children}</WCtx>;
}

// ───────── 6. Talking ─────────
const LAMP: Record<number, [number, number, number][]> = {
  1: [[50, 50, 178]], 2: [[31, 50, 120], [69, 50, 120]], 3: [[50, 27, 106], [29, 67, 106], [71, 67, 106]],
  4: [[31, 25, 84], [70, 24, 80], [30, 67, 122], [73, 66, 122]], 5: [[50, 21, 84], [22, 43, 84], [78, 43, 84], [33, 77, 84], [67, 77, 84]],
  6: [[32, 21, 78], [68, 21, 78], [18, 52, 78], [50, 52, 78], [82, 52, 78], [50, 83, 74]],
};
const BARS = Array.from({ length: 60 }, (_, i) => ({ "--a": `${i * 6}deg`, "--v": (0.5 + 1.1 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.63))).toFixed(2), "--d": `${(0.28 + (i % 7) * 0.06).toFixed(2)}s` }) as React.CSSProperties);

const CAND = [[50, 18], [77, 31], [82, 60], [62, 82], [33, 80], [16, 55], [24, 28], [50, 50]] as const;
function Lamp({ size }: { size: number }) {
  const { items, menu, s, quick } = useGuest();
  const { show, phase, level, suggestion, config } = useWaiter();
  const plates = useMemo(() => {
    const seen = new Set<number>(), list: { id: number; piece: number; copy: number }[] = [];
    const qty = (id: number) => suggestion?.lines.filter((l) => l.item === id).reduce((a, l) => a + l.qty, 0) || 1;
    show?.pieces.forEach((p, n) => p.items.forEach((id) => { if (!seen.has(id) && items.has(id)) { seen.add(id); list.push({ id, piece: n, copy: 0 }); } }));
    // Two of something are two plates, as long as the lamp has room.
    const all = list.flatMap((x) => Array.from({ length: Math.min(qty(x.id), 4) }, (_, copy) => ({ ...x, copy })));
    const use = all.length <= 6 ? all : list.slice(0, 6), slots = LAMP[use.length] ?? [];
    if (use.length !== 4) return use.map((x, n) => ({ ...x, at: slots[n]! }));
    const big = (x: { id: number }) => { const i = items.get(x.id)!; return i.halfable || (i.course === "main" && i.serves > 1); };
    const free = [0, 1, 2, 3], order = [...use].sort((a, b) => Number(big(b)) - Number(big(a)));
    const slot = new Map(order.map((x, n) => [x, free[(n + 2) % 4]!]));
    return use.map((x) => ({ ...x, at: slots[slot.get(x)!]! }));
  }, [show?.pieces, items, suggestion]);
  if (!config || phase === "refused") {
    return (
      <div className="lamp dim" style={{ zoom: size / 286 } as React.CSSProperties} aria-hidden="true">
        {phase === "refused" ? <span className="on nomic"><Icon n="mic" s={92} /><i /></span> : <div className="voice sweep low">{BARS.map((b, i) => <i key={i} style={{ ...b, "--n": i, "--v": 0.5 } as React.CSSProperties} />)}</div>}
      </div>
    );
  }
  if (phase === "thinking") {
    // The dishes it can choose from: what doesn't fit this guest, or is sold out, steps back.
    const list = [...(menu?.items ?? [])].sort((a, b) => Number(!!b.badge) - Number(!!a.badge)).slice(0, 8);
    return (
      <div className="lamp" style={{ zoom: size / 286 } as React.CSSProperties} aria-hidden="true">
        <div className="voice sweep">{BARS.map((b, i) => <i key={i} style={{ ...b, "--n": i, "--v": 0.7 } as React.CSSProperties} />)}</div>
        {list.map((i, n) => { const ok = !soldOut(i) && fit(i, s.me, quick) !== "no"; return <span key={i.id} className={cx("on cand", !ok && "no")} style={{ left: `${CAND[n]![0]}%`, top: `${CAND[n]![1]}%` }}><Plate img={i.img} size={i.course === "drink" ? 56 : 70} c={ok ? "" : "off"} /></span>; })}
      </div>
    );
  }
  return (
    <div className={cx("lamp", phase)} style={{ zoom: size / 286, "--lv": level } as React.CSSProperties} aria-hidden="true">
      <div className={cx("voice", phase === "hearing" && "you")}>{BARS.map((b, i) => <i key={i} style={b} />)}</div>
      {plates.map((p) => (show!.piece >= p.piece ? <span className="on" key={`${p.id}-${p.copy}`} style={{ left: `${p.at[0]}%`, top: `${p.at[1]}%` }}><Plate img={items.get(p.id)!.img} size={p.at[2]} c={cx("land", soldOut(items.get(p.id)!) && "off")} delay={p.copy * 90} /></span> : null))}
    </div>
  );
}

function Caption() {
  const { show, heard, phase, config } = useWaiter();
  const ref = useRef<HTMLParagraphElement>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(".now");
    if (el && ref.current) ref.current.scrollTo({ top: Math.max(0, el.offsetTop - 60), behavior: calm() ? "auto" : "smooth" });
  }, [show?.piece, show?.word]);
  if (!config) return <p className="cap" ref={ref}>{slow ? "This is taking long. " : "Getting the AI waiter. "}<span className="soft">{slow ? "Type instead?" : "Two seconds, usually."}</span></p>;
  if (phase === "refused") return <p className="cap" ref={ref} role="alert">Your phone didn't allow the microphone. <span className="soft">Type instead, it's the same waiter.</span></p>;
  if (phase === "hearing") return <p className="cap" ref={ref}><i className="lb-s">Listening</i>{heard ? <>“{heard.split(" ").slice(0, -2).join(" ")} <span className="un">{heard.split(" ").slice(-2).join(" ")}…”</span></> : <span className="un"> Tell me how many you are and what you feel like.</span>}</p>;
  if (phase === "thinking") return <p className="cap" ref={ref}><i className="lb-s">Checking tonight's menu</i><span className="un">{heard ? `“${heard}”` : "One moment."}</span></p>;
  if (!show) return <p className="cap" ref={ref}><span className="un">{config?.greeting ?? "Calling the AI waiter."}</span></p>;
  return (
    <p className="cap" ref={ref} aria-hidden="true">
      {show.pieces.map((p, n) => {
        let w = -1;
        return p.text.split(/(\s+)/).map((t, k) => {
          if (!t.trim()) return t;
          w++;
          const said = n < show.piece || (n === show.piece && w <= show.word);
          return <span key={`${n}-${k}`} className={cx(!said && "un", n === show.piece && w === show.word && "now")}>{t}</span>;
        }).concat(" ");
      })}
    </p>
  );
}

export function Call() {
  const { s, go } = useGuest();
  const w = useWaiter();
  const now = useNow(1000);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(286);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setSize(Math.max(150, Math.min(286, el.clientHeight - 84, el.clientWidth - 96))));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const { config, open, toTyping, hush } = w;
  useEffect(() => {
    if (!config) return;
    if (config.mode !== "voice" || !canHear(config.stt)) return toTyping(config.mode === "voice" ? "This browser can't listen, so let's type. It's the same waiter." : "");
    const t = setTimeout(open, 0);
    return () => clearTimeout(t);
  }, [config, open, toTyping]);
  useEffect(() => hush, [hush]);
  const sec = w.since ? Math.max(0, Math.floor((now - w.since) / 1000)) : 0;
  const said = w.turns[w.turns.length - 1];
  const main = { idle: ["mic", "Tap to talk"], hearing: ["check", "I'm done"], thinking: ["mic", "Hold on"], speaking: ["mic", "Tap to interrupt"], refused: ["mic", "Try again"] }[w.phase] as ["mic" | "check", string];
  const talks = s.restaurant.ai.langs.some((l) => l.startsWith("hi"));
  return (
    <div className={cx("scr g call", w.phase === "speaking" && "speak")}>
      <header className="ghd" style={{ paddingTop: 12 }}>
        <BackButton />
        <span style={{ lineHeight: 1.2, flex: 1, minWidth: 0 }}><h1 tabIndex={-1} style={{ fontSize: 19, fontWeight: 720 }}>{w.config?.name || "AI waiter"}</h1><span style={{ color: "var(--tx2)", fontSize: 15.5 }}>{w.phase === "refused" ? "" : `AI at ${s.restaurant.name}, `}<span className="num">{!w.config ? "connecting" : w.phase === "refused" ? "Microphone is off" : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`}</span></span></span>
        {talks && <button className="t7 dk" aria-label={w.lang === "hi-IN" ? "I speak Hindi. Switch to English" : "I speak English. Switch to Hindi"} onClick={() => w.setLang(w.lang === "hi-IN" ? "en-IN" : "hi-IN")}>{w.lang === "hi-IN" ? "हिंदी" : "English"}</button>}
      </header>
      <div className="lampbox" ref={box}><Lamp size={size} /></div>
      <Caption />
      <div className="sr" role="log" aria-live="polite">{said?.who === "ai" ? said.text : ""}</div>
      {w.phase === "refused" ? (
        <div className="refuse">
          <button className="cta" style={{ background: "#fff", color: "var(--ink)" }} onClick={() => { hush(); go("waiter/type", { replace: true }); }}><Icon n="key" s={24} />Type instead</button>
          <div><button className="cta alt sm" onClick={w.talk}>Try the mic again</button><PersonButton className="cta alt sm" s={20} /></div>
        </div>
      ) : <><div className="take">
        {w.suggestion ? <button className="cta warm" aria-disabled={w.taking} onClick={() => void w.accept()}>{w.taking ? "Putting it down" : "Put it on our table"} <b className="num">{inr(w.suggestion.total)}</b></button>
          : w.person ? <CallPerson /> : null}
      </div>
      <div className="cbtns">
        <button className="cbtn" onClick={() => { hush(); go("waiter/type", { replace: true }); }}><span><Icon n="key" s={26} /></span>Type</button>
        <button className={cx("cbtn main", w.phase, (!w.config || w.phase === "thinking") && "off")} aria-disabled={!w.config || w.phase === "thinking"} onClick={w.talk}><span><Icon n={main[0]} s={34} /></span>{w.config ? main[1] : "One moment"}</button>
        <CallBell />
      </div></>}
    </div>
  );
}
function CallBell() {
  const { ask, open } = useAsk();
  const r = open("person");
  return <button className={cx("cbtn", r && "asked")} onClick={() => void ask("person")}><span><Icon n="bell" s={26} /></span>{r ? (r.taken_by ? "Coming" : "Called") : "Person"}</button>;
}
function CallPerson() {
  const { s } = useGuest();
  const { ask, open } = useAsk();
  const r = open("person");
  return <button className="cta ink" style={{ marginTop: 12, minHeight: 50, fontSize: 16.5 }} onClick={() => void ask("person")}><Icon n="bell" s={20} />{r ? (r.taken_by ? `${r.taken_by} is coming` : "Someone is on the way") : `Call a person to ${s.restaurant.words.place.toLowerCase() === "table" ? `Table ${s.table.number}` : "me"}`}</button>;
}

// ───────── 7. Typing ─────────
export function Chat() {
  const { s, go, items } = useGuest();
  const w = useWaiter();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const { config, phase } = w;
  // A new answer starts at the top of the free space, so a long one is read from its beginning.
  useEffect(() => {
    const box = end.current, bubs = box?.querySelectorAll<HTMLElement>(".bub.turn"), newest = bubs?.[bubs.length - 1];
    if (!box) return;
    const top = newest?.classList.contains("ai") ? Math.min(newest.offsetTop - 14, box.scrollHeight) : box.scrollHeight;
    box.scrollTo({ top, behavior: calm() ? "auto" : "smooth" });
  }, [w.turns.length, phase]);
  const go1 = (t: string) => { if (t.trim() && phase !== "thinking") { tick(); setText(""); void w.send(t.trim(), false); } };
  const submit = (e: FormEvent) => { e.preventDefault(); if (matchMedia("(pointer: coarse)").matches) (document.activeElement as HTMLElement | null)?.blur(); go1(text); };
  const voice = config?.mode === "voice" && canHear(config.stt);
  const n = s.guests.length;
  const starters = [n > 1 ? `We're ${n}. What should we share?` : "What's good for one person?", "Something quick and not too heavy", "What's Jain here?"];
  // A suggestion is shown where it was made or changed, not again under every later answer.
  const shown = new Set<number>();
  let before = 0;
  for (const t of w.turns) { const x = t.reply?.suggestion; if (x && x.id !== before) { shown.add(t.id); before = x.id; } }
  const last = w.turns.filter((t) => shown.has(t.id)).pop();
  return (
    <div className="scr">
      <header className="ghd">
        <BackButton to="menu" />
        <span style={{ lineHeight: 1.2, flex: 1, minWidth: 0 }}><h1 tabIndex={-1} style={{ fontSize: 19, fontWeight: 720 }}>{config?.name || "AI waiter"}</h1><span style={{ color: "var(--tx2)", fontSize: 15 }}>An AI. Typing instead of talking</span></span>
        {voice ? <button className="t7" onClick={() => { unlock(); go("waiter", { replace: true }); }}><Icon n="mic" s={20} />Talk</button> : <PersonButton className="t7" s={20} />}
      </header>
      <div className="chat scroll" ref={end} role="log" aria-live="polite">
        <span className="grow1" />
        {w.why && <p className="whyline">{w.why}</p>}
        {config?.greeting && <span className="bub ai">{config.greeting}</span>}
        {w.turns.map((t) => (
          <div key={t.id} className={cx("bub turn", t.who)}>
            {t.text}
            {t.reply?.suggestion && shown.has(t.id) && (
              <span className="sugg">
                {t.reply.suggestion.lines.map((l, i) => <button key={i} onClick={() => go(`dish/${l.item}`)}><Plate img={items.get(l.item)?.img ?? l.img} size={t.reply!.suggestion!.lines.length > 2 ? 74 : 100} c={items.get(l.item) && soldOut(items.get(l.item)!) ? "off" : "land"} delay={i * 90} />{l.qty > 1 && <i className="cnt num">{l.qty}</i>}<b>{l.name}</b><small>{l.note || l.detail || inr(l.total)}</small></button>)}
              </span>
            )}
            {t.reply?.suggestion && t === last && w.suggestion && <button className="cta" style={{ marginTop: 12, minHeight: 52 }} aria-disabled={w.taking} onClick={() => void w.accept()}>{w.taking ? "Putting it down" : "Put it on our table"} <b className="num">{inr(w.suggestion.total)}</b></button>}
            {(t.reply?.offer_person || t.failed) && <CallPerson />}
          </div>
        ))}
        {phase === "thinking" && <span className="bub ai dots" aria-label="Thinking"><i /><i /><i /></span>}
        {!w.turns.length && <div className="chips" style={{ justifyContent: "flex-end" }}>{starters.map((t) => <button key={t} className="chip" onClick={() => go1(t)}>{t}</button>)}</div>}
      </div>
      <form className="say" onSubmit={submit}>
        <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Ask about any dish" aria-label="Your message" enterKeyHint="send" autoComplete="off" />
        <button className="add" style={{ background: "var(--ink)", color: "#fff" }} aria-label="Send" aria-disabled={!text.trim() || phase === "thinking"}><Icon n="send" s={22} /></button>
      </form>
    </div>
  );
}
