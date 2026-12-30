/** The back camera as a video, only while the scanner is on screen. */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type Camera = "ask" | "on" | "off";
type Light = MediaTrackCapabilities & { torch?: boolean };

export function useCamera(video: RefObject<HTMLVideoElement | null>) {
  const [state, setState] = useState<Camera>("ask");
  const [allowed, setAllowed] = useState(false); // said yes before: nothing to ask, so nothing to explain
  const [torch, setTorch] = useState<boolean | null>(null); // null = this phone has none
  const [round, setRound] = useState(0);
  const track = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    let gone = false, turn = 0;
    void navigator.permissions?.query({ name: "camera" as PermissionName }).then((p) => { if (!gone) setAllowed(p.state === "granted"); }).catch(() => { /* Safari, Firefox */ });
    const stop = () => {
      turn++;
      track.current?.stop();
      track.current = null;
      setTorch(null);
      if (video.current) video.current.srcObject = null;
    };
    const start = async () => {
      if (gone || document.hidden || track.current) return;
      const mine = ++turn;
      setState("ask");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        const t = stream.getVideoTracks()[0], v = video.current;
        if (gone || mine !== turn || !t || !v) return stream.getTracks().forEach((x) => x.stop());
        track.current = t;
        t.onended = () => { stop(); if (!document.hidden) void start(); }; // a call came in, or another app took it
        v.srcObject = stream;
        await v.play().catch(() => { /* it starts by itself */ });
        const can = (t.getCapabilities?.() ?? {}) as Light;
        setTorch(can.torch ? false : null);
        setState("on");
      } catch { if (!gone && mine === turn) setState("off"); }
    };
    const seen = () => (document.hidden ? stop() : void start());
    void start();
    document.addEventListener("visibilitychange", seen);
    return () => { gone = true; document.removeEventListener("visibilitychange", seen); stop(); };
  }, [video, round]);

  const light = useCallback(() => {
    const on = !torch;
    void track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).then(() => setTorch(on)).catch(() => setTorch(null));
  }, [torch]);
  return { state, allowed, torch, light, retry: useCallback(() => setRound((n) => n + 1), []) };
}
