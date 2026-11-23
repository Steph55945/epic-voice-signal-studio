import { describe, expect, it } from "vitest";
import { audioPeaks, prepareVoice, validateVoiceDuration, validateVoiceFile, voiceTransition, VoiceOutputPipeline, type VoiceProfile } from "./voice-transformation";

describe("truthful voice preparation", () => {
  it("start and resume await integration, never processing success", () => {
    expect(voiceTransition("idle", "start")).toBe("awaiting-engine");
    expect(voiceTransition("awaiting-engine", "pause")).toBe("paused");
    expect(voiceTransition("paused", "start")).toBe("awaiting-engine");
    expect(voiceTransition("awaiting-engine", "stop")).toBe("stopped");
    expect(voiceTransition("stopped", "reset")).toBe("idle");
  });
  it("requires a reference and active mic for microphone input", () => {
    const profile = { id: "reference" } as VoiceProfile;
    expect(prepareVoice(undefined, "recording", false)).not.toBeNull();
    expect(prepareVoice(profile, "microphone", false)).not.toBeNull();
    expect(prepareVoice(profile, "microphone", true)).toBeNull();
    expect(prepareVoice(profile, "recording", false)).toBeNull();
  });
  it("output stays empty until real transformed audio arrives", () => {
    const pipeline = new VoiceOutputPipeline();
    expect(pipeline.audio).toBeNull();
    const buffer = { duration: 2 } as AudioBuffer;
    pipeline.receiveTransformedAudio(buffer);
    expect(pipeline.audio).toBe(buffer);
    pipeline.reset();
    expect(pipeline.audio).toBeNull();
  });
});
describe("voice recording validation and measured waveforms", () => {
  it("rejects non-audio, empty and oversized uploads", () => {
    expect(validateVoiceFile({ name: "voice.mp3", type: "audio/mpeg", size: 100 })).toBeNull();
    expect(validateVoiceFile({ name: "file.txt", type: "text/plain", size: 100 })).not.toBeNull();
    expect(validateVoiceFile({ name: "voice.wav", type: "audio/wav", size: 0 })).not.toBeNull();
    expect(validateVoiceFile({ name: "voice.wav", type: "audio/wav", size: 26 * 1024 * 1024 })).not.toBeNull();
  });
  it("accepts supported duration and rejects unreadable or out-of-range lengths", () => {
    expect(validateVoiceDuration(1)).toBeNull();
    expect(validateVoiceDuration(300)).toBeNull();
    expect(validateVoiceDuration(0.5)).not.toBeNull();
    expect(validateVoiceDuration(301)).not.toBeNull();
    expect(validateVoiceDuration(NaN)).not.toBeNull();
  });
  it("waveforms reflect input samples rather than invented activity", () => {
    expect(audioPeaks(new Float32Array([0, -0.5, 0.8, 0.1]), 2)).toEqual([0.5, expect.closeTo(0.8)]);
    expect(audioPeaks(new Float32Array(8), 4)).toEqual([0, 0, 0, 0]);
  });
});