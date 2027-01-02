import { describe, expect, it } from "vitest";
import { changedValues, gpuReady, podReady, presenceOf, saveIntegrationInput } from "./integration-settings";

describe("GPU integration keys", () => {
  it("GPU processing can be turned on once the API key, Pod ID and stream secret are saved", () => {
    const has = presenceOf({ RUNPOD_API_KEY: "rpa_x", RUNPOD_POD_ID: "abc123", GPU_STREAM_SECRET: "s".repeat(32) });
    expect(podReady(has)).toBe(true);
    expect(gpuReady(has)).toBe(true);
  });

  it("the real-time card stays pending with only Pod ID and stream secret (no API key)", () => {
    const has = presenceOf({ RUNPOD_POD_ID: "abc123", GPU_STREAM_SECRET: "s".repeat(32) });
    expect(podReady(has)).toBe(false);
    expect(gpuReady(has)).toBe(false);
  });

  it("blank fields are not sent, so saved values are kept", () => {
    expect(changedValues({ RUNPOD_POD_ID: " abc123 ", RUNPOD_API_KEY: "  " })).toEqual({ RUNPOD_POD_ID: "abc123" });
  });

  it("rejects a stream secret shorter than 32 characters and a non-wss stream URL", () => {
    expect(saveIntegrationInput.safeParse({ GPU_STREAM_SECRET: "short" }).success).toBe(false);
    expect(saveIntegrationInput.safeParse({ GPU_STREAM_URL: "https://x.proxy.runpod.net/ws" }).success).toBe(false);
    expect(saveIntegrationInput.safeParse({ GPU_STREAM_URL: "wss://abc-8765.proxy.runpod.net/ws" }).success).toBe(true);
  });

  it("requires the JoyAI endpoint to use a secure WebSocket /ws route", () => {
    expect(saveIntegrationInput.safeParse({ JOYAI_WS_URL: "wss://joyai.example:8080/ws" }).success).toBe(true);
    expect(saveIntegrationInput.safeParse({ JOYAI_WS_URL: "wss://joyai.example:8080" }).success).toBe(false);
    expect(saveIntegrationInput.safeParse({ JOYAI_WS_URL: "https://joyai.example:8080/ws" }).success).toBe(false);
  });
});
