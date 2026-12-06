import { afterEach, describe, expect, it, vi } from "vitest";
import {
  confirmAndCompletePayment,
  hmacHex,
  paidConfirmation,
  safepayEnv,
  verifySafepaySignature,
} from "@/lib/safepay.server";

const tracker = "track_12345678-abcd-1234-abcd-123456789abc";
const paid = {
  tracker: {
    token: tracker,
    state: "TRACKER_ENDED",
    purchase_totals: { quote_amount: { amount: 45000, currency: "PKR" } },
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Safepay confirmation", () => {
  it("uses production API and checkout for the owner's Live account", () => {
    vi.stubEnv("SAFEPAY_ENV", "production");
    expect(safepayEnv()).toEqual({
      env: "production",
      api: "https://api.getsafepay.com",
      checkout: "https://getsafepay.com",
    });
  });

  it("converts confirmed minor units without changing the currency", () => {
    expect(paidConfirmation(paid, tracker)).toEqual({ amount: 450, currency: "PKR" });
  });

  it("does not fulfil a started, failed, authorized or refunded tracker", () => {
    for (const state of ["TRACKER_STARTED", "TRACKER_FAILED", "TRACKER_AUTHORIZED", "TRACKER_REFUNDED"]) {
      expect(paidConfirmation({ tracker: { ...paid.tracker, state } }, tracker)).toBeNull();
    }
  });

  it("does not fulfil a different tracker", () => {
    expect(paidConfirmation(paid, "track_87654321-abcd-1234-abcd-123456789abc")).toBeNull();
  });

  it("requires a positive integral amount and explicit currency", () => {
    for (const amount of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(paidConfirmation({ tracker: { ...paid.tracker, purchase_totals: { quote_amount: { amount, currency: "PKR" } } } }, tracker)).toBeNull();
    }
    expect(paidConfirmation({ tracker: { ...paid.tracker, purchase_totals: {} } }, tracker)).toBeNull();
  });

  it("never calls the provider or grants membership for an invalid tracker", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(confirmAndCompletePayment("pay_invalid")).rejects.toThrow("Invalid payment tracker");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not call payment completion when Safepay says payment is pending", async () => {
    vi.stubEnv("SAFEPAY_API_KEY", "test-account");
    vi.stubEnv("SAFEPAY_SECRET_KEY", "test-authentication");
    const fetcher = vi.fn().mockResolvedValue(Response.json({ data: { tracker: { ...paid.tracker, state: "TRACKER_STARTED" } } }));
    vi.stubGlobal("fetch", fetcher);
    expect(await confirmAndCompletePayment(tracker)).toBe("pending");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("Safepay webhook signatures", () => {
  const secret = "test-webhook-secret-not-a-real-credential";
  const raw = JSON.stringify({ type: "payment.succeeded", data: { tracker } });

  it("accepts a signed raw body", async () => {
    expect(await verifySafepaySignature(raw, await hmacHex(secret, raw), secret)).toBe(true);
  });

  it("rejects changes to a signed body", async () => {
    expect(await verifySafepaySignature(raw.replace("succeeded", "failed"), await hmacHex(secret, raw), secret)).toBe(false);
  });

  it("refuses unsigned callbacks or an unconfigured webhook", async () => {
    expect(await verifySafepaySignature(raw, "", secret)).toBe(false);
    expect(await verifySafepaySignature(raw, await hmacHex(secret, raw), "")).toBe(false);
  });

  it("supports Safepay's compact JSON signature fallback", async () => {
    const formatted = JSON.stringify(JSON.parse(raw), null, 2);
    expect(await verifySafepaySignature(formatted, await hmacHex(secret, raw), secret)).toBe(true);
  });
});