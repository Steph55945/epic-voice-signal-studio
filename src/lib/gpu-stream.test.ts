import { describe, expect, it } from "vitest";
import { buildInitMessage, buildSettingsMessage, parseServerMessage } from "./gpu-stream";

describe("GPU stream protocol", () => {
  it("sends session id, access token, face link and settings in the init message", () => {
    const init = buildInitMessage({ sessionId: "job-1", accessToken: "tok", quality: "standard", faceImageUrl: "https://x/face", settings: { strength: 80, blending: 40, preserve_expression: true } });
    expect(init).toEqual({ type: "init", session_id: "job-1", access_token: "tok", quality: "standard", face_image_url: "https://x/face", width: 640, height: 480, settings: { strength: 80, blending: 40, preserve_expression: true } });
  });
  it("reads ready, skip, error, stop and stopped messages", () => {
    expect(parseServerMessage('{"type":"ready"}')).toEqual({ type: "ready", blendingSupported: false });
    expect(parseServerMessage('{"type":"skip","reason":"no_face"}')).toEqual({ type: "skip", reason: "no_face" });
    expect(parseServerMessage('{"type":"error","message":"Session not authorised"}')).toEqual({ type: "error", message: "Session not authorised" });
    expect(parseServerMessage('{"type":"stop","reason":"time_limit"}')).toEqual({ type: "stop", reason: "time_limit" });
    expect(parseServerMessage('{"type":"stopped"}')).toEqual({ type: "stopped" });
  });
  it("enables Blending only when the real worker advertises processing support", () => {
    expect(parseServerMessage('{"type":"ready","capabilities":["blending"]}')).toEqual({ type: "ready", blendingSupported: true });
  });
  it("treats an unknown stop reason as the server closing the session", () => {
    expect(parseServerMessage('{"type":"stop","reason":"weird"}')).toEqual({ type: "stop", reason: "server_closed" });
  });
  it("builds a live settings update with quality and engine values", () => {
    expect(buildSettingsMessage({ strength: 82, blending: 35, preserve_expression: false }, "high")).toEqual({
      type: "settings",
      quality: "high",
      settings: { strength: 82, blending: 35, preserve_expression: false },
    });
  });
  it("reads acknowledged live settings", () => {
    expect(parseServerMessage('{"type":"settings_updated","quality":"low","settings":{"strength":60,"blending":45,"preserve_expression":true,"max_faces":1}}')).toEqual({
      type: "settings_updated",
      quality: "low",
      settings: { strength: 60, blending: 45, preserve_expression: true },
    });
  });
  it("keeps a rejected settings update separate from a terminal engine error", () => {
    expect(parseServerMessage('{"type":"settings_error","message":"quality must be low, standard or high"}')).toEqual({
      type: "settings_error",
      message: "quality must be low, standard or high",
    });
  });
  it("ignores malformed messages and incomplete settings acknowledgements", () => {
    expect(parseServerMessage("not json")).toEqual({ type: "unknown" });
    expect(parseServerMessage('{"type":"settings_updated","quality":"high"}')).toEqual({ type: "unknown" });
  });
});
