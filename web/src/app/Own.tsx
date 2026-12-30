import { useEffect, type ReactNode } from "react";
import { BRAND } from "../brand";
import { tint } from "../guest/lib";

export const INK = "#13201F", STEEL = "#E6EDEF";
/** No restaurant yet, so no cloth: ink, steel and the mark. */
export function Own({ children, color }: { children: ReactNode; color: string }) {
  useEffect(() => { document.title = BRAND; tint(color); }, [color]);
  return <div className="outer g ap-own"><main className="col">{children}</main></div>;
}
