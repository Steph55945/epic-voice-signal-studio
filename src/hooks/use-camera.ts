import { useCallback, useEffect, useRef, useState } from "react";
import { CameraController, type CameraOptions, type CameraSnapshot } from "@/lib/camera";

export function useCamera(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const controller = useRef<CameraController | null>(null);
  const [snapshot, setSnapshot] = useState<CameraSnapshot>({ phase: "off", stream: null, devices: [], actual: null, error: null });
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  useEffect(() => {
    const media = navigator.mediaDevices;
    const camera = new CameraController(media, setSnapshot);
    controller.current = camera;
    const changed = () => void camera.refreshDevices();
    void camera.refreshDevices();
    media?.addEventListener?.("devicechange", changed);
    return () => {
      media?.removeEventListener?.("devicechange", changed);
      camera.dispose();
      controller.current = null;
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    video.srcObject = snapshot.stream;
    setPlaybackError(null);
    if (snapshot.stream) {
      void video.play().catch(() => {
        if (cancelled) return;
        controller.current?.stop();
        setPlaybackError("The video preview could not play. Restart the camera or try another browser.");
      });
    }
    return () => { cancelled = true; video.pause(); video.srcObject = null; };
  }, [snapshot.stream, videoRef]);

  const start = useCallback((options: CameraOptions) => {
    setPlaybackError(null);
    return controller.current?.start(options);
  }, []);
  const stop = useCallback(() => { setPlaybackError(null); controller.current?.stop(); }, []);
  const refreshDevices = useCallback(() => controller.current?.refreshDevices(), []);
  return { ...snapshot, error: playbackError ?? snapshot.error, start, stop, refreshDevices };
}