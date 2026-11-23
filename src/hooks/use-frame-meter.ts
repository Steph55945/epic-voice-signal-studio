import { useEffect, useState } from "react";

type VideoWithFrames = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (id: number) => void };

/** Measures real frames per second: page rendering via rAF and, when given, camera frames via requestVideoFrameCallback. */
export function useFrameMeter(video: React.RefObject<HTMLVideoElement | null>, cameraActive: boolean) {
  const [renderFps, setRenderFps] = useState<number | null>(null);
  const [cameraFps, setCameraFps] = useState<number | null>(null);
  const [history, setHistory] = useState<{ render: number[]; camera: number[] }>({ render: [], camera: [] });
  const [cameraMeterSupported, setSupported] = useState(true);
  useEffect(() => { setSupported("requestVideoFrameCallback" in HTMLVideoElement.prototype); }, []);

  useEffect(() => {
    let frames = 0, cam = 0, raf = 0, vfc = 0, last = performance.now();
    const v = video.current as VideoWithFrames | null;
    const canVfc = !!v?.requestVideoFrameCallback && cameraActive;
    const tick = () => { frames++; raf = requestAnimationFrame(tick); };
    const onVideo = () => { cam++; if (v?.requestVideoFrameCallback) vfc = v.requestVideoFrameCallback(onVideo); };
    raf = requestAnimationFrame(tick);
    if (canVfc && v) vfc = v.requestVideoFrameCallback!(onVideo);
    const id = setInterval(() => {
      const now = performance.now(), secs = (now - last) / 1000;
      const r = Math.round(frames / secs), c = canVfc ? Math.round(cam / secs) : null;
      frames = 0; cam = 0; last = now;
      setRenderFps(r); setCameraFps(c);
      setHistory((h) => ({ render: [...h.render, r].slice(-40), camera: c === null ? [] : [...h.camera, c].slice(-40) }));
    }, 1000);
    return () => { cancelAnimationFrame(raf); clearInterval(id); if (vfc && v?.cancelVideoFrameCallback) v.cancelVideoFrameCallback(vfc); };
  }, [video, cameraActive]);

  return { renderFps, cameraFps, history, cameraMeterSupported };
}
