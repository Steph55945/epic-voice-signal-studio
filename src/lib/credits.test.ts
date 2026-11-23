import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { CREDITS_PER_MINUTE, creditsForSeconds, holdForEstimate, minutesForCredits, toMinor } from "./credits";
import { verifyPaystackSignature } from "./webhook-signature";

describe("credit rules", () => {
  it("charges 120 credits per minute", () => {
    expect(CREDITS_PER_MINUTE).toBe(120);
    expect(creditsForSeconds(60)).toBe(120);
    expect(creditsForSeconds(300)).toBe(600);
  });

  it("charges actual usage per started second", () => {
    expect(creditsForSeconds(1)).toBe(2);
    expect(creditsForSeconds(61)).toBe(122);
    expect(creditsForSeconds(0.4)).toBe(1);
    expect(creditsForSeconds(0)).toBe(0);
    expect(creditsForSeconds(-5)).toBe(0);
  });

  it("holds credits for the estimate and rejects invalid estimates", () => {
    expect(holdForEstimate(2.5)).toBe(300);
    expect(() => holdForEstimate(0)).toThrow();
    expect(() => holdForEstimate(-1)).toThrow();
    expect(() => holdForEstimate(121)).toThrow();
  });

  it("Starter's 360 credits cover 3 minutes and Creator's 14,400 cover 120", () => {
    expect(minutesForCredits(360)).toBe(3);
    expect(minutesForCredits(14400)).toBe(120);
  });

  it("converts naira prices to kobo for Paystack", () => {
    expect(toMinor(19999)).toBe(1999900);
    expect(toMinor(649999)).toBe(64999900);
  });
});

describe("Paystack webhook signature", () => {
  const secret = "sk_test_example";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "EY-1" } });
  const sig = createHmac("sha512", secret).update(body).digest("hex");

  it("accepts a correctly signed body", async () => {
    expect(await verifyPaystackSignature(secret, body, sig)).toBe(true);
  });
  it("rejects a tampered body", async () => {
    expect(await verifyPaystackSignature(secret, body.replace("EY-1", "EY-2"), sig)).toBe(false);
  });
  it("rejects a missing signature or secret", async () => {
    expect(await verifyPaystackSignature(secret, body, null)).toBe(false);
    expect(await verifyPaystackSignature(undefined, body, sig)).toBe(false);
  });
});
