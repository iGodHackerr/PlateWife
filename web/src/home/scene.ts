/** The drawn evening on the front page, used only while there is no demo restaurant to show for real. */
import type { RoomPlate } from "../show/parts/Room";

const pl = (k: string, x: number, y: number, r: number): RoomPlate => ({ img: `/food/${k}.webp`, x, y, r });
export const DINNER: RoomPlate[] = [pl("farmhouse_xl", 33, 35, 20.5), pl("margherita_xl", 66, 66, 20.5), pl("paneertikka", 70, 28, 14.5), pl("garlicbread", 28, 72, 14.5), pl("lemonade", 50, 10, 7.2), pl("lemonade", 90, 47, 7.2), pl("lemonade", 50, 90, 7.2), pl("lemonade", 10, 53, 7.2)];
const day = new Date(); day.setHours(0, 0, 0, 0);
export const NOW = day.getTime() + (20 * 60 + 46) * 60_000;
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const mk = (per: [number, number][], from = 0, to = 1) => per.flatMap(([h, c]) => Array.from({ length: c }, (_, i) => ({ at: new Date(day.getTime() + (h + from + ((i + 0.5) / c) * (to - from)) * 3_600_000).toISOString(), net: Math.round(320 + rnd() * 880) * 100 }))).sort((a, b) => a.at.localeCompare(b.at));
export const BILLS = [...mk([[12, 4], [13, 6], [14, 3], [15, 1], [16, 2], [17, 3], [18, 5], [19, 8]]), ...mk([[20, 9]], 0, 0.74)];
export const REST = [...mk([[20, 2]], 0.8, 1), ...mk([[21, 8], [22, 4]])];
export const HOURS: [number, number] = [12, 23];
