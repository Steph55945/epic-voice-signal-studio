import { useEffect, useRef, useState } from "react";
import { toWav } from "@/lib/sample-tone";

type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

async function testToneUrl(): Promise<string> {
  const rate = 22050;
  const ctx = new OfflineAudioContext(1, rate * 1.6, rate);
  [523.25, 659.25, 783.99].forEach((f, i) => {
    const osc = ctx.createOscillator(); osc.frequency.value = f;
    const g = ctx.createGain(); const t = i * 0.45;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g).connect(ctx.destination); osc.start(t); osc.stop(t + 0.55);
  });
  return URL.createObjectURL(toWav(await ctx.startRendering()));
}

/** Speaker selection uses the real setSinkId API (Chrome/Edge, recent Firefox). */
export function useAudioOutput() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<SinkAudio | null>(null);
  const url = useRef<string | null>(null);

  async function refresh() {
    try { const list = await navigator.mediaDevices?.enumerateDevices(); setDevices((list ?? []).filter((d) => d.kind === "audiooutput" && d.deviceId && d.deviceId !== "default")); } catch { /* restricted */ }
  }
  useEffect(() => {
    setSupported(typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype);
    void refresh();
    const m = navigator.mediaDevices; const on = () => void refresh();
    m?.addEventListener?.("devicechange", on);
    return () => { m?.removeEventListener?.("devicechange", on); audio.current?.pause(); if (url.current) URL.revokeObjectURL(url.current); };
  }, []);

  async function playTest(deviceId: string, volume: number) {
    setError(null);
    try {
      if (typeof OfflineAudioContext === "undefined") throw new Error("Test sounds aren't supported in this browser.");
      url.current ??= await testToneUrl();
      audio.current?.pause();
      const el: SinkAudio = new Audio(url.current);
      el.volume = Math.max(0, Math.min(1, volume / 100));
      if (deviceId && el.setSinkId) await el.setSinkId(deviceId);
      audio.current = el;
      el.onended = () => setPlaying(false);
      setPlaying(true);
      await el.play();
    } catch (e) {
      setPlaying(false);
      const name = e instanceof DOMException ? e.name : "";
      setError(name === "NotFoundError" ? "That speaker is no longer available. Choose another device." : name === "NotAllowedError" ? "The browser blocked switching speakers. Allow audio output access and try again." : e instanceof Error ? e.message : "The test sound could not play.");
    }
  }
  return { devices, supported, playing, error, refresh, playTest };
}
