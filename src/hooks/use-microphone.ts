import { useEffect, useRef, useState } from "react";
import { audioPeaks } from "@/lib/voice-transformation";

type Capture = { stream: MediaStream; ctx: AudioContext; raf: number; gain: GainNode };
export function useMicrophone() {
  const [phase, setPhase] = useState<"off" | "starting" | "active" | "error">("off");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [noise, setNoise] = useState(true);
  const [muted, setMuted] = useState(false);
  const [gain, setGain] = useState(100);
  const [level, setLevel] = useState(0);
  const [waveform, setWaveform] = useState<number[]>(Array(64).fill(0));
  const [error, setError] = useState<string | null>(null);
  const capture = useRef<Capture | null>(null);
  const request = useRef(0);
  const mounted = useRef(true);
  const mutedRef = useRef(false);
  const gainRef = useRef(100);
  const active = phase === "active";
  function release() {
    const current = capture.current; capture.current = null;
    if (!current) return;
    cancelAnimationFrame(current.raf); current.stream.getTracks().forEach((track) => track.stop());
    if (current.ctx.state !== "closed") void current.ctx.close();
  }
  function stop() { request.current++; release(); if (mounted.current) { setPhase("off"); setLevel(0); setWaveform(Array(64).fill(0)); setError(null); } }
  async function refreshDevices() {
    try { const list = await navigator.mediaDevices?.enumerateDevices(); if (mounted.current) setDevices((list ?? []).filter((device) => device.kind === "audioinput" && device.deviceId)); } catch { /* Capture reports permission errors. */ }
  }
  async function start(id = deviceId, suppress = noise) {
    const token = ++request.current; release(); setPhase("starting"); setError(null); setLevel(0); setWaveform(Array(64).fill(0));
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") throw new Error("Microphone monitoring is not supported. Use a current browser on HTTPS.");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), noiseSuppression: suppress, echoCancellation: true } });
      if (token !== request.current || !mounted.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser(); analyser.fftSize = 512;
      const gainNode = ctx.createGain(); gainNode.gain.value = gainRef.current / 100;
      ctx.createMediaStreamSource(stream).connect(gainNode).connect(analyser);
      // Never connect to speakers: input monitoring is visual and cannot cause feedback.
      capture.current = { stream, ctx, gain: gainNode, raf: 0 };
      await ctx.resume();
      if (token !== request.current || !mounted.current) { stream.getTracks().forEach((track) => track.stop()); if (ctx.state !== "closed") void ctx.close(); return; }
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error("No microphone audio track was received.");
      track.enabled = !mutedRef.current;
      track.addEventListener("ended", () => { if (token !== request.current || !mounted.current) return; release(); setPhase("error"); setLevel(0); setWaveform(Array(64).fill(0)); setError("Microphone disconnected. Choose another device and restart."); });
      const actualId = track.getSettings().deviceId; if (actualId) setDeviceId(actualId);
      const samples = new Float32Array(analyser.fftSize); let last = 0;
      const tick = (time: number) => {
        if (token !== request.current || !capture.current) return;
        if (time - last > 80) { analyser.getFloatTimeDomainData(samples); const peaks = audioPeaks(samples, 64); setWaveform(mutedRef.current ? Array(64).fill(0) : peaks); setLevel(mutedRef.current ? 0 : Math.min(100, Math.max(...peaks) * 100)); last = time; }
        capture.current.raf = requestAnimationFrame(tick);
      };
      capture.current.raf = requestAnimationFrame(tick); setPhase("active"); void refreshDevices();
    } catch (cause) {
      stream?.getTracks().forEach((track) => track.stop()); if (ctx && ctx.state !== "closed") void ctx.close();
      if (token !== request.current || !mounted.current) return;
      release(); setPhase("error");
      const name = cause instanceof Error || cause instanceof DOMException ? cause.name : "";
      setError(name === "NotAllowedError" ? "Microphone permission denied. Allow access in your browser and try again." : name === "NotFoundError" || name === "OverconstrainedError" ? "Selected microphone unavailable. Choose another device." : name === "NotReadableError" ? "Microphone is busy or unavailable. Close other applications and retry." : cause instanceof Error ? cause.message : "Unable to start microphone.");
    }
  }
  useEffect(() => {
    mounted.current = true; void refreshDevices();
    const media = navigator.mediaDevices; const changed = () => { void refreshDevices(); }; media?.addEventListener("devicechange", changed);
    return () => { mounted.current = false; request.current++; release(); media?.removeEventListener("devicechange", changed); };
  }, []);
  function changeDevice(id: string) { setDeviceId(id); if (active || phase === "starting") void start(id); }
  function changeNoise(next: boolean) { setNoise(next); if (active || phase === "starting") void start(deviceId, next); }
  function changeMute(next: boolean) { mutedRef.current = next; setMuted(next); capture.current?.stream.getAudioTracks().forEach((track) => { track.enabled = !next; }); }
  function changeGain(next: number) { gainRef.current = next; setGain(next); if (capture.current) capture.current.gain.gain.value = next / 100; }
  return { phase, active, devices, deviceId, noise, muted, gain, level, waveform, error, start, stop, refreshDevices, changeDevice, changeNoise, changeMute, changeGain };
}
export type MicrophoneState = ReturnType<typeof useMicrophone>;