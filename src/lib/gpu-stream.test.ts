import { describe, expect, it } from "vitest";
import { buildInitMessage, buildSettingsMessage, parseServerMessage } from "./gpu-stream";

describe("GPU stream protocol", () => {
  it("sends session id, access token, face link and settings in the init message", () => {
    const init = buildInitMessage({ sessionId: "job-1", accessToken: "tok", quality: "standard", faceImageUrl: "https://x/face", settings: { strength: 80, blending: 40, preserve_expression: true } });
    expect(init).toEqual({ type: "init", session_id: "job-1", access_token: "tok", quality: "standard", face_image_url: "https://x/face", width: 640, height: 480, settings: { strength: 80, blending: 40, preserve_expression: true } });
  });
  it("reads ready, skip, error, stop and stopped messages", () => {
    expect(parseServerMessage('{"type":"ready"}')).toEqual({ type: "ready" });
    expect(parseServerMessage('{"type":"skip","reason":"no_face"}')).toEqual({ type: "skip", reason: "no_face" });
    expect(parseServerMessage('{"type":"error","message":"Session not authorised"}')).toEqual({ type: "error", message: "Session not authorised" });
    expect(parseServerMessage('{"type":"stop","reason":"time_limit"}')).toEqual({ type: "stop", reason: "time_limit" });
    expect(parseServerMessage('{"type":"stopped"}')).toEqual({ type: "stopped" });
  });
  it("treats an unknown stop reason as the server closing the session", () => {
    expect(parseServerMessage('{"type":"stop","reason":"weird"}')).toEqual({ type: "stop", reason: "server_closed" });
  });
  it("ignores malformed messages", () => {
    expect(parseServerMessage("not json")).toEqual({ type: "unknown" });
  });
});
