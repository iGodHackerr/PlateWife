/** THE CONTRACT. Backend answers in exactly these shapes, web reads exactly these shapes. Base path /api/v1.
 *  Money: whole paise, always. Times: ISO strings. Ids: numbers. Errors: {code, message} with a message fit to show people.
 *  Only Kate edits this file. Need a field? Write it under "NEEDS" in your handoff and use a local type until it lands. */
export type Paise = number;
export type Iso = string;

// ───────── Live ─────────
export type Topic = "menu" | "floor" | "kitchen" | "owner" | "engine" | `session.${number}`;
export interface LiveEvent { id: number; type: EventType | "hello" | "pong"; topics: Topic[]; payload: Record<string, unknown>; at: Iso }
export type EventType =
  | "menu.availability"   // {items:[{id,state,left}], cause}       topics: menu kitchen owner
  | "session.joined"      // {session, table, guest:{id,name,seat,color}}   session floor
  | "cart.changed"        // {session, by, item?, action:"add"|"change"|"remove"}   session
  | "order.placed"        // {order, number, table, session, total, held_for}  session kitchen floor owner
  | "order.accepted"      // {order, table}                          session kitchen floor owner
  | "line.status"         // {order, table, lines:[id], status}      session kitchen floor
  | "allergy.seen"        // {order, by}                             kitchen session
  | "request.opened"      // {request, kind, table}                  session floor
  | "request.changed"     // {request, by, state:"taken"|"done"}     session floor
  | "bill.changed"        // {bill, table}                           session floor
  | "payment.confirmed"   // {payment, amount, table, paid_in_full}  session floor owner
  | "session.closed"      // {session, table}                        session floor owner
  | "kitchen.link"        // {online, since, orders:[ids nobody saw]}  floor kitchen owner
  | "kitchen.guests"      // {online}                               session.<id> of every seated table
  | "order.told"          // {order, table, by}                      floor kitchen
  | "kitchen.pace"        // {quote_min}                             session-less: menu kitchen
  | "stock.changed"       // {ingredients:[id]}                      kitchen owner
  | "alert"               // {kind, title, table?}                   owner floor
  | "engine.step";        // {proof, text, ok?}                      engine

// ───────── Restaurant (what a guest may know) ─────────
export interface Restaurant {
  slug: string; name: string; preset: string;
  theme: { cls: "c-pizza" | "c-bakery" | "c-cafe" | "c-family" | "c-fine"; face: string; accent?: string };
  service_flow: "table" | "counter"; payment_timing: "after" | "before";
  menu_layout: "runner" | "tray" | "usual" | "list" | "courses";
  words: { order: string; place: string };      // "Order" / "Table", "Token" / "Counter", ...
  tagline: string;                              // "Out of the oven at 7:10 this morning"
  ai: { mode: "voice" | "text" | "off"; name: string; langs: string[] };
  tax_bp: number; fssai: string; gstin: string;
}
export type Allergen = "nuts" | "milk" | "gluten" | "egg" | "soy" | "sesame" | "mustard";

// ───────── Menu ─────────
export interface Availability { state: "ok" | "low" | "out"; left: number | null; back_at: Iso | null }
export interface Variant { id: number; label: string; note: string; price: Paise; serves: number; default: boolean; available: boolean }
export interface MenuOption { id: number; name: string; price: Paise; available: boolean }
export interface OptionGroup { id: number; name: string; min: number; max: number; options: MenuOption[] }
export interface MenuItem {
  id: number; slug: string; category: number; name: string; name_local: string; description: string;
  img: string;                                   // full url, "/food/farmhouse.webp"
  price: Paise; unit: string; diet: "veg" | "egg" | "nonveg"; jain: "yes" | "on_request" | "no";
  allergens: Allergen[] | null;                  // null = the chef hasn't confirmed. Then nobody claims anything.
  serves: number; prep_min: number; spice: number; calories: number | null;
  course: "starter" | "main" | "bread" | "rice" | "side" | "dessert" | "drink"; tags: string[];
  badge: string;                                 // "Most ordered", "Today's special", "Only 3 left", ""
  halfable: boolean; variants: Variant[]; option_groups: OptionGroup[]; availability: Availability;
}
export interface Menu { categories: { id: number; name: string; name_local: string; station: string }[]; items: MenuItem[] }
// GET /menu  (guest or staff token)                                                    -> Menu

// ───────── Guest ─────────
export interface Guest { id: number; name: string; seat: number; color: number; diet: "any" | "veg" | "jain" | "egg"; avoid: Allergen[]; allergy: string }
export interface TableInfo { id: number; number: number; area: string; seats: [number, number, number, number] }  // top right bottom left
export interface CartLine {
  id: number; item: number; half: number | null; variant: number | null; options: number[]; qty: number; note: string;
  name: string; detail: string; img: string; half_img: string | null; unit_price: Paise; total: Paise;
  eaters: number[]; added_by: number | null; source: "guest" | "ai" | "waiter";
  problem: null | { code: "out" | "low" | "option_out"; message: string; similar: number[] };   // sold out meanwhile
}
export type LineStatus = "placed" | "cooking" | "ready" | "served" | "cancelled";
export interface OrderLine {
  id: number; item: number; half: number | null; name: string; detail: string; img: string; half_img: string | null; qty: number; note: string;
  total: Paise; eaters: number[]; added_by: number | null; station: string; course: string;
  status: LineStatus; eta: Iso | null; started_at: Iso | null; prep_min: number; rating: "clean" | "fine" | "left" | null;
}
export interface Order {
  id: number; number: number; round: number; status: "held" | "accepted" | "cancelled"; held_for: "" | "first_order" | "kitchen" | "limit" | "payment";
  allergy: string; created_at: Iso; lines: OrderLine[]; total: Paise;
}
export interface Share { guest: number; amount: Paise; dishes: number; shared: number; paid: boolean }
export interface Payment { id: number; ref: string; method: "upi" | "card" | "cash"; amount: Paise; status: "pending" | "confirmed" | "failed"; guest: number | null; upi_url: string }
export interface Bill {
  id: number; number: string; lines: { name: string; detail: string; qty: number; total: Paise }[];
  subtotal: Paise; discount: Paise; tax: Paise; cgst: Paise; sgst: Paise; tip: Paise; rounding?: number; total: Paise; paid: Paise; due: Paise;
  split_mode: "dish" | "equal" | "amount"; shares: Share[]; payments: Payment[]; status: "open" | "paying" | "paid" | "unpaid"; paid_at: Iso | null;
}
export interface ServiceRequest { id: number; kind: "person" | "water" | "cutlery" | "wipe" | "bill" | "cash" | "first_order" | "unhappy"; note: string; table: number; created_at: Iso; taken_by: string; done: boolean }
export interface GuestState {
  restaurant: Restaurant; table: TableInfo; session: number; me: Guest; guests: Guest[];
  cart: CartLine[]; cart_total: Paise; orders: Order[]; bill: Bill | null; requests: ServiceRequest[];
  quote_min: number; kitchen_online: boolean; closed: boolean;
}
// GET    /t/{qr}                                         (no auth) -> {restaurant, table, guests}
// POST   /t/{qr}/join          {name?, seat}                       -> {token, state}         409 seat_taken
// GET    /g/state                                                  -> GuestState
// PATCH  /g/me                 {name?, diet?, avoid?, allergy?}    -> GuestState
// POST   /g/cart               {item, half?, variant?, options?, qty?, note?, eaters?}  -> GuestState
// PATCH  /g/cart/{id}          {qty?, note?, eaters?, options?}    -> GuestState     qty 0 removes
// POST   /g/orders             {key}                               -> GuestState     409 sold_out {items:[..]} (cart lines get .problem)
// POST   /g/requests           {kind, note?}                       -> GuestState
// POST   /g/bill               {split_mode?, tip?}                 -> GuestState     (opens the bill, or changes how it's split)
// POST   /g/pay                {method, amount?, covers?:[guest]}  -> {payment, state}   covers defaults to me; amount only for split_mode "amount"
// POST   /g/feedback           {line, rating}                      -> GuestState
// POST   /sandbox/pay/{ref}    {result:"success"|"fail"}  (no auth) -> {ok}   test UPI app: it calls our webhook with a signature
// POST   /webhooks/payments    signed                              -> {ok, duplicate}

// ───────── AI waiter ─────────
export interface AiSuggestion {
  id: number; total: Paise; lines: { item: number; variant: number | null; name: string; detail: string; img: string; qty: number; note: string; total: Paise; why: string }[];
}
export interface AiReply {
  call: number;
  say: { text: string; items: number[] }[];      // spoken in order; `items` land under the lamp while that piece is spoken
  lang: "en-IN" | "hi-IN"; suggestion: AiSuggestion | null;
  offer_person: boolean; ended: boolean; brain: "llm" | "rules"; ms: number;
}
// GET    /g/ai/config                                              -> {name, mode, stt:boolean, tts:boolean, llm:boolean, greeting:string}
// POST   /g/ai/message         {call?, text}                       -> AiReply
// POST   /g/ai/accept          {suggestion}                        -> GuestState
// POST   /g/ai/end             {call}                              -> {ok}
// POST   /g/ai/stt             multipart audio                     -> {text, lang}          503 not_configured
// POST   /g/ai/tts             {text, lang}                        -> audio                 503 not_configured

// ───────── Staff ─────────
export type Role = "waiter" | "chef" | "cashier" | "manager" | "owner";
export interface StaffMe { id: number; name: string; roles: Role[]; restaurant: Restaurant }
// GET    /staff/places                                   (no auth) -> {slug, name, preset, staff:[{id,name,roles}]}[]
// POST   /staff/login          {staff, pin}              (no auth) -> {token, me}           429 after 5 wrong pins
// GET    /staff/me                                                 -> StaffMe

export interface Ticket {
  order: number; number: number; table: number; round: number;                    // table = the number people call: at a counter it is the token
  placed_at: Iso; allergy: string; allergy_seen_by: string; told_by?: string;   // told_by: no new-order sound
  state: "new" | "cooking"; lines: { id: number; name: string; detail: string; note: string; qty: number; station: string; status: LineStatus; img: string }[];
}
export interface Kitchen {
  now?: Iso;                                                                      // the place's own clock, for the wall
  stations: { key: string; name: string }[]; tickets: Ticket[];                    // oldest first
  counts: { item: number; name: string; img: string; qty: number }[];              // "to make right now"
  pass: { order: number; table: number; ready_at: Iso; taken_by: string; items: { name: string; img: string; qty: number }[] }[];
  held: number; quote_min: number; suggested_quote_min: number;
}
// GET    /kitchen?station=                                         -> Kitchen
// POST   /kitchen/orders/{id}/start | ready | recall  {station?}   -> Kitchen        409 allergy_unread
// POST   /kitchen/orders/{id}/allergy-seen                         -> Kitchen
// POST   /kitchen/lines/{id}/cant-make    {reason}                 -> Kitchen
// POST   /kitchen/pace         {quote_min}                         -> Kitchen
// POST   /kitchen/heartbeat    {offline?}                          -> {ok}           every 5 s; 15 s of silence = offline. offline:true cuts the link at once
//                                                                                    (stage demo, other screens can't undo it for 3 min), offline:false brings it back
// GET    /kitchen/sold-out                                         -> {ingredients:[{id,name,unit,free,out,back_at, items:[{id,name,img}]}], items:[{id,name,img,out,back_at}]}
// POST   /kitchen/sold-out     {ingredient? | item?, back:"hour"|"tomorrow"|"manual"|"now"}  -> same

export type TableState = "free" | "check" | "choosing" | "cooking" | "ready" | "eating" | "bill" | "cleaning";
export interface FloorTable {
  id: number; number: number; x: number; y: number; w: number; h: number; seats: [number, number, number, number]; area: string;
  state: TableState; since: Iso | null; session: number | null; guests: Guest[]; plates: { img: string; status: LineStatus }[]; call: string; total: Paise;
  token: number | null;                                                           // at a counter: the newest number on that guest's phone. null = still choosing, or a table place
}
export interface QueueItem {
  key: string; kind: "food" | ServiceRequest["kind"]; id: number;                  // food: id = order. others: id = request
  table: number; token: number | null; title: string; since: Iso; taken_by: string; action: string;      // action = the button's words, token = as above
}
export interface Unseen { order: number; table: number; allergy: string; told_by: string; placed_at: Iso; lines: { qty: number; name: string; detail: string; note: string }[] }
export interface Floor { now?: Iso; areas: string[]; tables: FloorTable[]; queue: QueueItem[]; kitchen_online: boolean; me: string; unseen?: Unseen[] }   // unseen: only while the kitchen is offline
// POST   /floor/orders/{id}/told                                   -> Floor          a waiter read it out in the kitchen
// GET    /floor                                                    -> Floor
// POST   /floor/food/{order}/take | serve                          -> Floor
// POST   /floor/requests/{id}/take | done                          -> Floor
// POST   /floor/sessions/{id}/hello                                -> Floor          "They're here": releases the held order
// POST   /floor/tables/{id}/clean                                  -> Floor
// POST   /floor/tables/{id}/move         {to}                      -> Floor
// POST   /floor/tables/{id}/order        {lines:[{item, variant?, options?, qty, seat?, note?}], key}  -> Floor
// GET    /floor/tables/{id}/bill                                   -> {bill: Bill|null, orders: Order[]}
// POST   /floor/tables/{id}/bill         {discount?, pin?}         -> {bill, orders}
// POST   /floor/tables/{id}/cash         {amount, covers?}         -> {bill, orders}
// POST   /floor/lines/{id}/void          {reason, pin}             -> {bill, orders}

// ───────── Stock ─────────
export interface StockRow {
  id: number; name: string; unit: "g" | "ml" | "pc"; mode: "auto" | "warn" | "off"; on_hand: number; reserved: number; free: number; low_at: number;
  portions_left: number | null; runs_out_at: Iso | null; expires_on: string | null; supplier: string; cost_per_1000: Paise; state: "ok" | "low" | "out"; used_in: { id: number; name: string; img: string }[];
}
export interface Stock { rows: StockRow[]; expiring: { ingredient: number; name: string; amount: string; days: number; suggest: { item: number; name: string; img: string } | null }[]; shopping: { ingredient: number; name: string; amount: string; by: string; why: string }[]; history: { id: number; name: string; delta: number; unit: string; reason: string; by: string; at: Iso; note: string }[] }
// GET    /stock                                                    -> Stock
// POST   /stock/move           {ingredient, reason:"receive"|"waste"|"count", amount, note?}   -> Stock
// POST   /stock/special        {item, on:boolean}                  -> Stock          today's special (badge + the AI mentions it)

// ───────── Owner ─────────
export interface OwnerToday {
  date: string; net: Paise; bills: { at: Iso; net: Paise }[]; forecast: { likely: Paise; low: Paise; high: Paise; learning: boolean; rest: { at: Iso; net: Paise }[] };
  average: Paise; tables_busy: number; tables: number; hours: [number, number];
  needs_you: { key: string; tone: "warm" | "hot" | "ink"; title: string; detail: string; action: string; to: string; approval?: number }[];
  best: { item: number; name: string; img: string; qty: number; keep: Paise }[]; ai: { calls: number; accepted: number; value: Paise };
}
export interface ProfitRow {
  item: number; name: string; img: string; price: Paise; cost: Paise; keep: Paise; sold: number; corner: "keep" | "hidden" | "thin" | "rethink";
  costs: { name: string; cost: Paise }[]; note: string;
}
export interface Forecast { days: { day: string; low: Paise; likely: Paise; high: Paise; actual: Paise | null; note: string }[]; accuracy: { within: number; of: number; error_pct: number; baseline_error_pct: number }; prep: { name: string; amount: string; for: string }[]; learning: boolean }
// GET    /owner/today | /owner/profit | /owner/forecast            -> OwnerToday | ProfitRow[] | Forecast
// POST   /owner/what-if        {item, price}                       -> {weekly: Paise, breakeven_drop_pct: number, text: string}
// PATCH  /owner/items/{id}     {price?, push?, active?}            -> ProfitRow[]
// GET    /owner/brief                                              -> {text: string, points: {title, detail}[], brain: "llm"|"rules"}
// GET    /owner/reports?days=7|30                                  -> {net, bills, average, by_day:[{day,net}], by_hour:[{hour,net}], by_item:[{name,img,qty,net}], by_method:[{method,net}]}
// GET    /owner/staff                                              -> {staff:[{id,name,roles,active}], log:[{actor,action,detail,at}]}
// POST   /owner/staff          {name, roles, pin} ; PATCH /owner/staff/{id} {active?, roles?, pin?}

// ───────── Setup ─────────
export interface Preset { key: string; type: string; sample_name: string; img: string; theme: Restaurant["theme"]; rows: { label: string; value: string }[]; ready: boolean }
export interface DraftDish { name: string; name_local: string; price: Paise; category: string; diet: "veg" | "egg" | "nonveg" | "unknown"; description: string; img: string; check: string[]; keep: boolean }
// GET    /setup/presets                                            -> Preset[]
// POST   /setup/draft          multipart photo | {text}            -> {id, status, name, preset, dishes: DraftDish[], brain}   (poll GET /setup/draft/{id})
// POST   /setup/restaurants    {preset, name, tables, draft?, dishes?}  -> {slug, owner_token, tables:[{number, qr}]}
// GET    /setup/qr?base=       (owner)                             -> {tables:[{number, url, svg}], restaurant}

// ───────── Engine room (staff token of the demo place, or no auth when DEBUG) ─────────
export interface Proof { id: number; kind: "race" | "webhook" | "offline" | "tenant"; ok: boolean; ms: number; at: Iso; result: Record<string, unknown> }
// GET    /engine               -> {proofs: Proof[] (last of each kind), totals:{events, orders, movements}, latency:{p50_ms, p95_ms, samples}, rush: boolean}
// POST   /engine/race          {phones:50, portions:5}  -> Proof  result {won, sold_out, errors, oversold, stock_after, timeline:[{phone, ms, ok}]}
// POST   /engine/webhook       {times:3}                -> Proof  result {deliveries, payments, duplicates_ignored}
// POST   /engine/offline       {orders:4}               -> Proof  result {placed_while_offline, missed, replayed, duplicated, order_kept}
// POST   /engine/tenant                                 -> Proof  result {attempts, leaked, tries:[{what, status}]}
// POST   /engine/rush          {on, pace?:1|2|4}        -> {on}   a simulated Saturday night, through the real services
export interface Demo { place: string; guest_token: string; qr: string; visit_url: string; public: boolean; kitchen_token: string; waiter_token: string; owner_token: string }
// GET    /demo?place=<slug>    (no auth, only when DEMO=1) -> Demo      for /live. visit_url is what the audience scans
// POST   /demo/reset?place=<slug>|all -> {ok}  the demo place (or one, or every event place) back to its evening
// GET    /demo/desk            -> {link, places:[{slug, name, theme, service_flow, visit_url, visit_svg, seated, orders, doors:[{role, url, svg, connected}]}]}
// GET    /poster/{slug}        -> {restaurant, link, visit_url, visit_svg, seated}   on the public server only for our own devices
// GET    /visit[?place=]  with "Accept: application/json" (not under /api) -> {qr, place:{restaurant, table, guests}}   503 full {restaurant}   404 unknown_place
