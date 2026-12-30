/** A phone with the REAL guest app in it: same origin, own frame name, scaled. */
import { forwardRef, type CSSProperties } from "react";
import "./phone.css";

export const Phone = forwardRef<HTMLIFrameElement, { src: string | null; k?: number; name?: string; title: string; className?: string; style?: CSSProperties; onKey?: (e: KeyboardEvent) => void }>(
  ({ src, k = 1, name = "guest", title, className, style, onKey }, ref) => {
    // Frames share this tab's sessionStorage under their own frame name (lib/api.ts), so the guest is already signed in when the app starts.
    const token = src && /#token=([^&]+)/.exec(src)?.[1];
    if (token) sessionStorage.setItem(`ros.guest.${name}`, decodeURIComponent(token));
    return (
    <div className={"ph-f " + (className ?? "")} style={{ "--k": k, ...style } as CSSProperties}>
      <div className="ph-i">{src ? <iframe ref={ref} key={src} name={name} title={title} src={src} onLoad={(e) => { if (onKey) e.currentTarget.contentWindow?.addEventListener("keydown", onKey); }} /> : <span className="ph-w" aria-label="Loading"><i /></span>}</div>
    </div>
    );
  },
);
