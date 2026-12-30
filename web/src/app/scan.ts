/** Reading a code: which codes are ours, and getting one out of a camera picture. Every picture stays on the phone. */

/** The path a code leads to on OUR server, or null. The scanner never opens anybody else's link. */
export function readCode(text: string, host = location.host): string | null {
  let u: URL;
  try { u = new URL(text.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const path = u.pathname.replace(/\/$/, "");
  // A table's card is known by its own long number, whatever address was printed with it. /visit and /open are plain words, so there the address counts.
  if (/^\/t\/[\w-]{12,40}$/.test(path)) return path;
  if (u.host !== host) return null;
  if (/^\/open\/[a-z0-9]{6,40}$/.test(path)) return path;
  if (path !== "/visit") return null;
  const place = u.searchParams.get("place");
  return place && /^[\w-]{1,50}$/.test(place) ? `/visit?place=${place}` : "/visit";
}

interface Detector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };
let native: Detector | null | undefined;
async function phones(): Promise<Detector | null> {
  if (native !== undefined) return native;
  native = null;
  try {
    const D = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (D && (await D.getSupportedFormats()).includes("qr_code")) native = new D({ formats: ["qr_code"] });
  } catch { /* ours then */ }
  return native;
}

const canvas = document.createElement("canvas");
/** One look at a picture. The phone's own reader first where there is one, ours (iPhone, Firefox) otherwise. */
export async function look(source: HTMLVideoElement | HTMLImageElement, most = 960): Promise<string | null> {
  const [w, h] = source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.naturalWidth, source.naturalHeight];
  if (!w || !h) return null;
  const own = await phones();
  if (own) {
    try { const hit = (await own.detect(source))[0]?.rawValue; if (hit) return hit; } catch { native = null; /* some phones promise it and can't */ }
    if (native && source instanceof HTMLVideoElement) return null;
  }
  const { decodeQR } = await import("qr/decode.js");
  const k = Math.min(1, most / Math.max(w, h));
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  c.drawImage(source, 0, 0, canvas.width, canvas.height);
  try { return decodeQR(c.getImageData(0, 0, canvas.width, canvas.height)) || null; } catch { return null; }
}

export async function lookAtPhoto(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    for (const size of [1000, 1800, 600]) { const hit = await look(img, size); if (hit) return hit; }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
