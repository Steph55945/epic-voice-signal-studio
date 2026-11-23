import { describe, expect, it } from "vitest";
import { faceUploadPath, isOwnMediaPath, outputPathFor, planWorkerMedia } from "./job-media";

const ME = "aaaaaaaa-0000-0000-0000-000000000001";
const OTHER = "bbbbbbbb-0000-0000-0000-000000000002";

describe("GPU media paths", () => {
  it("accepts files in the caller's own folder", () => {
    expect(isOwnMediaPath(ME, `${ME}/clip.mp4`)).toBe(true);
  });
  it("rejects another user's files", () => {
    expect(isOwnMediaPath(ME, `${OTHER}/clip.mp4`)).toBe(false);
  });
  it("rejects folder traversal", () => {
    expect(isOwnMediaPath(ME, `${ME}/../${OTHER}/clip.mp4`)).toBe(false);
  });
  it("refuses a job that points at someone else's upload", () => {
    expect(planWorkerMedia(ME, { input_path: `${OTHER}/v.mp4` }).ok).toBe(false);
  });
  it("drops browser-supplied links and output targets", () => {
    const plan = planWorkerMedia(ME, { input_url: "https://evil.example/x", output_upload_url: "https://evil.example/y", job_id: "x", settings: { strength: 80 } });
    expect(plan).toEqual({ ok: true, cleaned: { settings: { strength: 80 } }, paths: {} });
  });
  it("writes results into the owner's folder for that job", () => {
    expect(outputPathFor(ME, "job1", "video")).toBe(`${ME}/job1/result.mp4`);
  });
});

describe("live session face uploads", () => {
  it("stores the face in the owner's faces folder", () => {
    expect(faceUploadPath(ME, "sample-portrait", "image/jpeg")).toBe(`${ME}/faces/sample-portrait.jpg`);
  });
  it("produces a path the server accepts as the owner's own", () => {
    expect(isOwnMediaPath(ME, faceUploadPath(ME, "1f0c9e2a-1111-4222-8333-444455556666", "image/png"))).toBe(true);
  });
  it("strips path characters from the face id", () => {
    expect(faceUploadPath(ME, "../x/y", "image/webp")).toBe(`${ME}/faces/xy.webp`);
  });
  it("refuses file types the GPU can't read", () => {
    expect(faceUploadPath(ME, "f", "image/gif")).toBeNull();
  });
});
