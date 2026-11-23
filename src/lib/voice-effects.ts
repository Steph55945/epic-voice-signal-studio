import type { EffectSettings } from "@/lib/effects";

/**
 * Genuine Web Audio voice effects for local previews.
 * Echo, reverb and enhancement are real audio graphs; pitch uses an offline overlap-add shifter
 * that keeps duration. None of this is AI voice conversion.
 */

/** Builds echo, reverb and enhancement after `input`, ending at `ctx.destination`. */
export function connectVoiceEffects(ctx: BaseAudioContext, input: AudioNode, s: EffectSettings) {
  const on = s.enabled.voice;
  const v = s.values;
  let node: AudioNode = input;
  if (on && v.enhance) {
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 40 + v.enhance;
    const presence = ctx.createBiquadFilter(); presence.type = "peaking"; presence.frequency.value = 3000; presence.gain.value = v.enhance * 0.08;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10 - v.enhance * 0.2; comp.ratio.value = 1 + v.enhance * 0.05;
    node.connect(hp).connect(presence).connect(comp); node = comp;
  }
  const out = ctx.createGain(); out.gain.value = 0.9;
  node.connect(out);
  if (on && v.echo) {
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.28;
    const fb = ctx.createGain(); fb.gain.value = v.echo * 0.006;
    node.connect(delay); delay.connect(fb).connect(delay); fb.connect(out);
  }
  if (on && v.reverb) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 1.8), ir = ctx.createBuffer(1, len, rate), d = ir.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const conv = ctx.createConvolver(); conv.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = v.reverb * 0.008;
    node.connect(conv).connect(wet).connect(out);
  }
  out.connect(ctx.destination);
}

/** Overlap-add time-stretch then resample: shifts pitch by `semitones` while keeping length. */
export function pitchShift(input: Float32Array, semitones: number): Float32Array {
  if (!semitones) return input.slice();
  const ratio = Math.pow(2, semitones / 12);
  const frame = 1024, hopA = 256, hopS = Math.round(hopA * ratio);
  const frames = Math.max(1, Math.floor((input.length - frame) / hopA) + 1);
  const stretchedLen = (frames - 1) * hopS + frame;
  const stretched = new Float32Array(stretchedLen), norm = new Float32Array(stretchedLen);
  const win = new Float32Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1));
  for (let f = 0; f < frames; f++) {
    const a = f * hopA, s = f * hopS;
    for (let i = 0; i < frame; i++) {
      const w = win[i]!;
      stretched[s + i]! += (input[a + i] ?? 0) * w;
      norm[s + i]! += w;
    }
  }
  for (let i = 0; i < stretchedLen; i++) { const n = norm[i]!; if (n > 1e-3) stretched[i]! /= n; }
  const out = new Float32Array(input.length);
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio, j = Math.floor(pos), t = pos - j;
    out[i] = (stretched[j] ?? 0) * (1 - t) + (stretched[j + 1] ?? 0) * t;
  }
  return out;
}

/** Renders a synthetic test tone (not speech) through genuine Web Audio effects. */
export async function renderVoiceEffectPreview(s: EffectSettings): Promise<AudioBuffer> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("Audio effect previews are not supported in this browser.");
  const rate = 22050, seconds = 4;
  const ctx = new OfflineAudioContext(1, rate * seconds, rate);
  const ratio = s.enabled.voice ? Math.pow(2, s.values.pitch / 12) : 1;
  const osc = ctx.createOscillator(); osc.type = "sawtooth";
  for (let t = 0; t < 2.4; t += 0.3) osc.frequency.setValueAtTime(160 * ratio * (1 + 0.1 * Math.sin(t * 3)), t);
  const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = 1200; band.Q.value = 1;
  const amp = ctx.createGain(); amp.gain.value = 0;
  for (let t = 0.1; t < 2.3; t += 0.36) { amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(0.5, t + 0.1); amp.gain.linearRampToValueAtTime(0, t + 0.32); }
  osc.connect(band).connect(amp);
  connectVoiceEffects(ctx, amp, s);
  osc.start(); osc.stop(2.4);
  return ctx.startRendering();
}

export const RECORDING_PREVIEW_SECONDS = 15;

/** Renders the first seconds of one of your session recordings through the same effects. */
export async function renderRecordingEffectPreview(url: string, s: EffectSettings): Promise<AudioBuffer> {
  if (typeof OfflineAudioContext === "undefined" || typeof AudioContext === "undefined") throw new Error("Audio effect previews are not supported in this browser.");
  const bytes = await (await fetch(url)).arrayBuffer();
  const decoder = new AudioContext();
  let decoded: AudioBuffer;
  try { decoded = await decoder.decodeAudioData(bytes); } catch { throw new Error("This recording could not be decoded for the preview."); } finally { void decoder.close(); }
  const rate = decoded.sampleRate;
  const length = Math.min(decoded.length, rate * RECORDING_PREVIEW_SECONDS);
  const mono = new Float32Array(length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const ch = decoded.getChannelData(c);
    for (let i = 0; i < length; i++) mono[i]! += (ch[i] ?? 0) / decoded.numberOfChannels;
  }
  const shifted = s.enabled.voice ? pitchShift(mono, s.values.pitch) : mono;
  const tail = s.enabled.voice && (s.values.echo || s.values.reverb) ? rate * 2 : 0;
  const ctx = new OfflineAudioContext(1, length + tail, rate);
  const buffer = ctx.createBuffer(1, length, rate);
  buffer.getChannelData(0).set(shifted);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  connectVoiceEffects(ctx, src, s);
  src.start();
  return ctx.startRendering();
}
