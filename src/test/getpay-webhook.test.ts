import { afterEach, describe, expect, it, vi } from "vitest";

import { completePayment, hmacHex, verifyGetpaySignature } from "@/lib/getpay.server";

const SECRET = "whsec_test_123";
const BODY = JSON.stringify({
  type: "payment.paid",
  data: { payment: { id: "pay_1", status: "PAID" } },
});
const NOW = 1_760_184_000;

async function sign(secret: string, timestamp: string, raw: string) {
  return hmacHex(secret, `${timestamp}.${raw}`);
}

describe("GetPay webhook signature", () => {
  it("accepts a delivery signed over timestamp dot raw body", async () => {
    const signature = await sign(SECRET, String(NOW), BODY);
    expect(
      await verifyGetpaySignature({
        raw: BODY,
        timestamp: String(NOW),
        signature,
        secret: SECRET,
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });

  it("rejects a body that was changed after signing", async () => {
    const signature = await sign(SECRET, String(NOW), BODY);
    const tampered = BODY.replace('"PAID"', '"COMPLETED"');
    expect(
      await verifyGetpaySignature({
        raw: tampered,
        timestamp: String(NOW),
        signature,
        secret: SECRET,
        nowSeconds: NOW,
      }),
    ).toBe(false);
  });

  it("rejects a delivery whose timestamp is more than five minutes off", async () => {
    const signature = await sign(SECRET, String(NOW), BODY);
    expect(
      await verifyGetpaySignature({
        raw: BODY,
        timestamp: String(NOW),
        signature,
        secret: SECRET,
        nowSeconds: NOW + 301,
      }),
    ).toBe(false);
    expect(
      await verifyGetpaySignature({
        raw: BODY,
        timestamp: String(NOW),
        signature,
        secret: SECRET,
        nowSeconds: NOW + 300,
      }),
    ).toBe(true);
  });

  it("still accepts a rotated secret through the previous-signature header", async () => {
    const signature = await sign("whsec_old", String(NOW), BODY);
    expect(
      await verifyGetpaySignature({
        raw: BODY,
        timestamp: String(NOW),
        signature: "",
        previous: signature,
        secret: SECRET,
        nowSeconds: NOW,
      }),
    ).toBe(false);
    expect(
      await verifyGetpaySignature({
        raw: BODY,
        timestamp: String(NOW),
        signature: "",
        previous: signature,
        secret: "whsec_old",
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });

  it("refuses a delivery with no secret configured", async () => {
    const signature = await sign(SECRET, String(NOW), BODY);
    expect(
      await verifyGetpaySignature({
        raw: BODY,
        timestamp: String(NOW),
        signature,
        secret: "",
        nowSeconds: NOW,
      }),
    ).toBe(false);
  });
});

describe("GetPay server completion bridge", () => {
  const origUrl = process.env["SUPABASE_URL"];
  const origKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const origToken = process.env["GETPAY_DB_TOKEN"];

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = origUrl;
    if (origKey === undefined) delete process.env["SUPABASE_PUBLISHABLE_KEY"];
    else process.env["SUPABASE_PUBLISHABLE_KEY"] = origKey;
    if (origToken === undefined) delete process.env["GETPAY_DB_TOKEN"];
    else process.env["GETPAY_DB_TOKEN"] = origToken;
  });

  it("calls server_complete_getpay with GETPAY_DB_TOKEN and omits Bearer for sb_publishable_ keys", async () => {
    process.env["SUPABASE_URL"] = "https://bridged.example.cloud";
    process.env["SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_test_key";
    process.env["GETPAY_DB_TOKEN"] = "db_tok_123";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify("paid"), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await completePayment("pay_123", "ref_456", 500);
    expect(result).toBe("paid");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://bridged.example.cloud/rest/v1/rpc/server_complete_getpay");
    const headers = init.headers as Record<string, string>;
    expect(headers["apikey"]).toBe("sb_publishable_test_key");
    expect(headers["Authorization"]).toBeUndefined();
    expect(JSON.parse(String(init.body))).toEqual({
      _token: "db_tok_123",
      _tracker: "pay_123",
      _reference: "ref_456",
      _amount: 500,
    });
  });
});
