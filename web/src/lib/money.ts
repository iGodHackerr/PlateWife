import type { Paise } from "./types";

/** ₹1,450 for whole rupees, ₹527.63 when there are paise. `dec` forces two decimals (bills). */
export function inr(paise: Paise, dec = paise % 100 !== 0): string {
  const digits = dec ? 2 : 0;
  return "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
