import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SAFEPAY_TRACKER, safepayEnv, safepayReady, safepayRequest } from "./safepay.server";

/** Starts a Safepay hosted checkout for one plan and returns the page to send the reader to. */
export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ planId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const apiKey = process.env["SAFEPAY_API_KEY"];
    if (!apiKey || !safepayReady())
      return { url: null, error: "Online payment is not set up yet." };
    const { data: u } = await context.supabase.auth.getUser();
    const userId = u.user?.id;
    if (!userId) return { url: null, error: "Please sign in first." };

    const { data: rows, error: startError } = await context.supabase.rpc("start_safepay_payment", {
      _plan_id: data.planId,
    });
    const plan = rows?.[0];
    if (startError || !plan) return { url: null, error: "This plan is not available." };

    const { env, checkout: checkoutBase } = safepayEnv();
    let tracker: string | undefined;
    let tbt: string | undefined;
    try {
      const session = (await safepayRequest("POST", "/order/payments/v3/", {
        merchant_api_key: apiKey,
        intent: "CYBERSOURCE",
        mode: "payment",
        currency: plan.currency || "PKR",
        amount: Math.round(Number(plan.amount) * 100),
        metadata: { order_id: plan.payment_id },
        include_fees: false,
      })) as { tracker?: { token?: string } } | undefined;
      tracker = session?.tracker?.token;
      tbt = (await safepayRequest("POST", "/client/passport/v1/token")) as string | undefined;
    } catch {
      /* logged in safepayRequest */
    }
    if (!tracker || !SAFEPAY_TRACKER.test(tracker) || typeof tbt !== "string" || !tbt)
      return { url: null, error: "Payment could not start. Please try again." };
    const { data: saved, error } = await context.supabase.rpc("set_safepay_tracker", {
      _payment_id: plan.payment_id,
      _tracker: tracker,
    });
    if (error || !saved) return { url: null, error: "Could not save the payment. Please try again." };

    const origin = new URL(getRequest().url).origin;
    const q = new URLSearchParams({
      tbt,
      tracker,
      environment: env,
      source: "hosted",
      order_id: plan.payment_id,
      redirect_url: `${origin}/api/public/safepay/return`,
      cancel_url: `${origin}/plans?payment=cancelled`,
    });
    return { url: `${checkoutBase}/embedded/?${q}`, error: null };
  });

/** Recover confirmed Safepay payments when the reader returns without a callback. */
export const syncMySafepayPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!safepayReady()) return { activated: 0 };
    const { confirmAndCompletePayment } = await import("./safepay.server");
    const { data: rows, error } = await context.supabase
      .from("payments")
      .select("tracker")
      .eq("user_id", context.userId)
      .eq("status", "pending")
      .like("tracker", "track_%")
      .order("created_at", { ascending: false })
      .limit(5);
    if (error) throw new Error("Could not check your payments.");
    let activated = 0;
    for (const row of rows ?? []) {
      if (!row.tracker || !SAFEPAY_TRACKER.test(row.tracker)) continue;
      try {
        if ((await confirmAndCompletePayment(row.tracker)) === "paid") activated++;
      } catch {
        // Leave pending for a later visit or provider callback.
      }
    }
    return { activated };
  });
