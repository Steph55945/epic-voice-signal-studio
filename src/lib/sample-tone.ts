import type { CatalogVoice } from "@/lib/voice-catalog";
import { audioPeaks } from "@/lib/voice-transformation";

// Synthesizes a short, clearly labelled demo tone from a voice's tone parameters.
// It is NOT speech and NOT derived from any real person's voice.
const cache = new Map<string, Promise<{ url: string; waveform: number[] }>>();

export function toWav(buffer: AudioBuffer): Blob {
  const data = buffer.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); out.setUint32(4, 36 + data.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, buffer.sampleRate, true); out.setUint32(28, buffer.sampleRate * 2, true);
  out.setUint16(32, 2, true); out.setUint16(34, 16, true); str(36, "data"); out.setUint32(40, data.length * 2, true);
  data.forEach((s, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([out], { type: "audio/wav" });
}

export function sampleTone(voice: CatalogVoice) {
  let job = cache.get(voice.id);
  if (!job) {
    job = (async () => {
      if (typeof OfflineAudioContext === "undefined") throw new Error("Sample previews are not supported in this browser.");
      const rate = 22050, seconds = 3;
      const ctx = new OfflineAudioContext(1, rate * seconds, rate);
      const osc = ctx.createOscillator(); osc.type = "sawtooth";
      const { base, brightness, rate: syllables } = voice.tone;
      for (let t = 0; t < seconds; t += 0.25) osc.frequency.setValueAtTime(base * (1 + 0.08 * Math.sin(t * 2.3 + base)), t);
      const filter = ctx.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = 600 + brightness * 2200; filter.Q.value = 1.2;
      const amp = ctx.createGain(); amp.gain.value = 0;
      const step = 1 / syllables;
      for (let t = 0.1; t < seconds - 0.2; t += step) {
        amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(0.5, t + step * 0.3); amp.gain.linearRampToValueAtTime(0, t + step * 0.9);
      }
      osc.connect(filter).connect(amp).connect(ctx.destination); osc.start();
      const buffer = await ctx.startRendering();
      return { url: URL.createObjectURL(toWav(buffer)), waveform: audioPeaks(buffer.getChannelData(0), 48) };
    })();
    job.catch(() => cache.delete(voice.id));
    cache.set(voice.id, job);
  }
  return job;
}
