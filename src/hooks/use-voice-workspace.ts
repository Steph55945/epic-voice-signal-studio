import { useEffect, useRef, useState } from "react";
import { audioPeaks, DEFAULT_VOICE_SETTINGS, prepareVoice, validateVoiceDuration, validateVoiceFile, voiceTransition, type VoiceAction, type VoicePhase, type VoiceProfile, type VoiceSettings } from "@/lib/voice-transformation";
import { useVoiceLibrary, voiceLibrary } from "@/lib/voice-library-store";
import { findVoice } from "@/lib/voice-catalog";

export function useVoiceWorkspace() {
  const library = useVoiceLibrary();
  const profiles = library.uploads;
  const setProfiles = voiceLibrary.setUploads;
  const target = library.targetId ? findVoice(library.targetId) : undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, setSettings] = useState<VoiceSettings>({ ...DEFAULT_VOICE_SETTINGS });
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [input, setInput] = useState<"recording" | "microphone">("recording");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  const uploadingRef = useRef(false);
  const decoders = useRef(new Set<AudioContext>());
  const selected = profiles.find((profile) => profile.id === selectedId);
  useEffect(() => {
    mounted.current = true;
    // Uploads belong to the session library and outlive this page, so URLs are revoked only on remove.
    return () => { mounted.current = false; decoders.current.forEach((ctx) => { void ctx.close(); }); decoders.current.clear(); };
  }, []);
  function invalidate() { setPhase("idle"); setError(null); }
  async function upload(files: File[]) {
    if (!files.length || uploadingRef.current) return;
    uploadingRef.current = true;
    setUploading(true); setError(null); setMessage("");
    const failures: string[] = [];
    const added: VoiceProfile[] = [];
    try {
      for (const file of files) {
        const invalid = validateVoiceFile(file);
        if (invalid) { failures.push(`${file.name}: ${invalid}`); continue; }
        let ctx: AudioContext | undefined;
        try {
          if (typeof AudioContext === "undefined") throw new Error("Audio previews are unsupported in this browser.");
          ctx = new AudioContext(); decoders.current.add(ctx);
          const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
          const durationError = validateVoiceDuration(buffer.duration);
          if (durationError) throw new Error(durationError);
          if (!mounted.current) break;
          const url = URL.createObjectURL(file); urls.current.add(url);
          added.push({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ""), url, duration: buffer.duration, sampleRate: buffer.sampleRate, waveform: audioPeaks(buffer.getChannelData(0)), size: file.size });
        } catch (cause) {
          failures.push(`${file.name}: ${cause instanceof Error && (cause.message.startsWith("Choose") || cause.message.startsWith("Audio previews")) ? cause.message : "Unable to decode this recording. Try a WAV or MP3 file supported by your browser."}`);
        } finally { if (ctx) { decoders.current.delete(ctx); if (ctx.state !== "closed") await ctx.close(); } }
      }
      if (!mounted.current) return;
      if (added.length) { setProfiles((current) => [...current, ...added]); setSelectedId(added[0]?.id ?? null); voiceLibrary.clearTarget(); setPhase("idle"); setMessage(`${added.length} reference recording${added.length === 1 ? "" : "s"} added · No voice cloned.`); }
      setError(failures.length ? failures.join(" ") : null);
    } finally { uploadingRef.current = false; if (mounted.current) setUploading(false); }
  }
  function remove(id: string) {
    const profile = profiles.find((item) => item.id === id);
    if (profile) { URL.revokeObjectURL(profile.url); urls.current.delete(profile.url); }
    setProfiles((current) => current.filter((item) => item.id !== id));
    if (selectedId === id) { setSelectedId(null); invalidate(); }
  }
  function rename(id: string, name: string) { setProfiles((current) => current.map((profile) => profile.id === id ? { ...profile, name: name.trim() || "Untitled voice" } : profile)); }
  function select(id: string) { setSelectedId(id); voiceLibrary.clearTarget(); invalidate(); }
  function clearTarget() { voiceLibrary.clearTarget(); invalidate(); }
  useEffect(() => {
    if (!library.targetId) return;
    const upload = library.uploads.find((item) => item.id === library.targetId);
    setSelectedId(upload ? upload.id : null); setPhase("idle"); setError(null);
    if (upload) voiceLibrary.clearTarget();
  }, [library.targetId, library.uploads]);
  function updateSettings(patch: Partial<VoiceSettings>) { setSettings((current) => ({ ...current, ...patch })); invalidate(); }
  function changeInput(next: "recording" | "microphone") { setInput(next); invalidate(); }
  function control(action: VoiceAction, micActive: boolean) {
    if (action === "start") { const invalid = prepareVoice(selected ?? target, input, micActive); if (invalid) { setError(invalid); return; } }
    setError(null); setPhase((current) => voiceTransition(current, action));
    if (action === "reset") { setSettings({ ...DEFAULT_VOICE_SETTINGS }); setInput("recording"); setSelectedId(null); voiceLibrary.clearTarget(); }
  }
  return { profiles, selected, target, clearTarget, settings, phase, input, uploading, message, error, upload, remove, rename, select, updateSettings, changeInput, control };
}
export type VoiceWorkspaceState = ReturnType<typeof useVoiceWorkspace>;