import { describe, expect, it } from "vitest";
import { isUnseenPayment, latestPaidAt, paymentDate } from "@/lib/payment-notifications";

describe("owner payment notifications", () => {
  const paid = {
    status: "paid",
    paid_at: "2026-12-03T04:00:00Z",
    created_at: "2026-12-03T03:55:00Z",
  };

  it("alerts for a completed payment the owner has never been told about", () => {
    expect(isUnseenPayment(paid, null)).toBe(true);
  });

  it("does not alert for a pending payment", () => {
    expect(isUnseenPayment({ ...paid, status: "pending", paid_at: null }, null)).toBe(false);
  });

  it("alerts only once: not again after that payment was shown", () => {
    const seenAt = latestPaidAt([paid]);
    expect(seenAt).toBe("2026-12-03T04:00:00Z");
    expect(isUnseenPayment(paid, seenAt)).toBe(false);
  });

  it("still alerts for a newer payment after earlier ones were shown", () => {
    expect(
      isUnseenPayment({ ...paid, paid_at: "2026-12-04T09:00:00Z" }, "2026-12-03T04:00:00Z"),
    ).toBe(true);
  });

  it("ignores pending payments when remembering what was shown", () => {
    expect(
      latestPaidAt([{ status: "pending", paid_at: null, created_at: "2026-12-09T00:00:00Z" }]),
    ).toBeNull();
  });

  it("uses the actual paid time for the notification", () => {
    expect(
      paymentDate({ paid_at: "2026-12-03T04:00:00Z", created_at: "2026-12-03T03:55:00Z" }),
    ).toBe("2026-12-03T04:00:00Z");
  });
});
