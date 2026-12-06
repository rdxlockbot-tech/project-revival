// Server-only Safepay helpers (Express / Hosted Checkout).
import { z } from "zod";

export const SAFEPAY_TRACKER = /^track_[A-Za-z0-9-]{8,80}$/;

export function safepayReady() {
  return Boolean(process.env["SAFEPAY_API_KEY"] && process.env["SAFEPAY_SECRET_KEY"]);
}
export function safepayEnv() {
  const env = process.env["SAFEPAY_ENV"] === "production" ? "production" : "sandbox";
  const api =
    env === "production" ? "https://api.getsafepay.com" : "https://sandbox.api.getsafepay.com";
  const checkout =
    env === "production" ? "https://getsafepay.com" : "https://sandbox.api.getsafepay.com";
  return { env, api, checkout };
}

export async function safepayRequest(method: string, path: string, body?: unknown) {
  if (!safepayReady()) throw new Error("Safepay is not configured.");
  const { api } = safepayEnv();
  const res = await fetch(api + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-SFPY-MERCHANT-SECRET": process.env["SAFEPAY_SECRET_KEY"] ?? "",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json().catch(() => null)) as { data?: unknown } | null;
  if (!res.ok) {
    // Provider responses may contain credentials or checkout tokens. Never log them.
    console.error("Safepay request failed", path, res.status);
    throw new Error(`Safepay request failed (${res.status}).`);
  }
  return json?.data;
}

const paidTrackerSchema = z.object({
  tracker: z.object({
    token: z.string().regex(SAFEPAY_TRACKER),
    state: z.literal("TRACKER_ENDED"),
    purchase_totals: z.object({
      quote_amount: z.object({ amount: z.number().int().positive(), currency: z.string().regex(/^[A-Z]{3}$/) }),
    }),
  }),
});

/** Only a provider-confirmed paid tracker supplies the amount/currency used for fulfilment. */
export function paidConfirmation(data: unknown, tracker: string) {
  const result = paidTrackerSchema.safeParse(data);
  if (!result.success || result.data.tracker.token !== tracker) return null;
  const total = result.data.tracker.purchase_totals.quote_amount;
  return { amount: total.amount / 100, currency: total.currency };
}

export async function confirmAndCompletePayment(tracker: string) {
  if (!SAFEPAY_TRACKER.test(tracker)) throw new Error("Invalid payment tracker.");
  const live = await safepayRequest("GET", `/reporter/api/v1/payments/${encodeURIComponent(tracker)}`);
  const paid = paidConfirmation(live, tracker);
  if (!paid) return "pending";
  return completePayment(tracker, paid.amount, paid.currency);
}

export async function hmacHex(
  secret: string,
  message: string,
  hash: "SHA-256" | "SHA-512" = "SHA-512",
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function verifySafepaySignature(raw: string, signature: string, secret: string) {
  if (!secret || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = signature.toLowerCase();
  if (safeEqual(await hmacHex(secret, raw), expected)) return true;
  try {
    return safeEqual(await hmacHex(secret, JSON.stringify(JSON.parse(raw))), expected);
  } catch {
    return false;
  }
}

/** Completes a Safepay payment using Lovable Cloud service-role RPC or GETPAY_DB_TOKEN fallback. */
export async function completePayment(tracker: string, amount: number, currency: string) {
  if (process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("server_complete_safepay", {
      _token: "",
      _tracker: tracker,
      _reference: "",
      _amount: amount,
      _currency: currency,
    });
    if (error) throw new Error(`Could not record Safepay payment (${error.message}).`);
    return String(data);
  }
  const url = import.meta.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"];
  const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || process.env["SUPABASE_PUBLISHABLE_KEY"];
  const token = process.env["GETPAY_DB_TOKEN"];
  if (!url || !key || !token) throw new Error("Payment recording is not configured.");
  const headers = { "Content-Type": "application/json", apikey: key };
  // The token-checked RPC resolves the reference from its private saved order.
  const res = await fetch(`${url}/rest/v1/rpc/server_complete_safepay`, {
    method: "POST",
    headers,
    body: JSON.stringify({ _token: token, _tracker: tracker, _reference: "", _amount: amount, _currency: currency }),
  });
  if (!res.ok) throw new Error(`Could not record Safepay payment (${res.status}).`);
  return String(await res.json());
}
