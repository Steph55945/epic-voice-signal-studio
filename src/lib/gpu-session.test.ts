import { describe, expect, it } from "vitest";
import { signStreamToken, signUsageReport, verifyStreamToken, verifyUsageReport } from "./gpu-session";

const SECRET = "x".repeat(40);
const claims = { v: 1 as const, job: "11111111-1111-1111-1111-111111111111", sub: "u", exp: 2_000_000_000, max: 600, quality: "standard" as const };

describe("GPU stream session tokens", () => {
  it("accepts a token signed with the shared secret", async () => {
    expect((await verifyStreamToken(SECRET, await signStreamToken(SECRET, claims), 1000))?.job).toBe(claims.job);
  });
  it("rejects a token signed with another secret", async () => {
    expect(await verifyStreamToken("y".repeat(40), await signStreamToken(SECRET, claims), 1000)).toBeNull();
  });
  it("rejects an expired token", async () => {
    expect(await verifyStreamToken(SECRET, await signStreamToken(SECRET, { ...claims, exp: 100 }), 101)).toBeNull();
  });
  it("rejects a token whose time limit was edited", async () => {
    const [, sig] = (await signStreamToken(SECRET, claims)).split(".");
    const [forged] = (await signStreamToken(SECRET, { ...claims, max: 99999 })).split(".");
    expect(await verifyStreamToken(SECRET, `${forged}.${sig}`, 1000)).toBeNull();
  });
  it("refuses short secrets", async () => {
    await expect(signStreamToken("short", claims)).rejects.toThrow();
  });
});

describe("GPU usage report signatures", () => {
  it("accepts a fresh, correctly signed report", async () => {
    const sig = await signUsageReport(SECRET, "1700000000", '{"a":1}');
    expect(await verifyUsageReport(SECRET, "1700000000", '{"a":1}', sig, 1700000100)).toBe(true);
  });
  it("rejects a changed body", async () => {
    const sig = await signUsageReport(SECRET, "1700000000", '{"seconds":10}');
    expect(await verifyUsageReport(SECRET, "1700000000", '{"seconds":9999}', sig, 1700000000)).toBe(false);
  });
  it("rejects reports older than 5 minutes", async () => {
    const sig = await signUsageReport(SECRET, "1700000000", "{}");
    expect(await verifyUsageReport(SECRET, "1700000000", "{}", sig, 1700000301)).toBe(false);
  });
  it("rejects when no secret is configured", async () => {
    expect(await verifyUsageReport(undefined, "1700000000", "{}", "abc", 1700000000)).toBe(false);
  });
});
