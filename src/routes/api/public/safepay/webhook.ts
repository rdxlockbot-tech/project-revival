import { createFileRoute } from "@tanstack/react-router";

// Safepay calls this when a payment succeeds, even if the reader closes the page.
export const Route = createFileRoute("/api/public/safepay/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifySafepaySignature, confirmAndCompletePayment, SAFEPAY_TRACKER } = await import("@/lib/safepay.server");
        const secret = process.env["SAFEPAY_WEBHOOK_SECRET"];
        if (!secret) return new Response("Not configured", { status: 503 });
        const raw = await request.text();
        const sig = (request.headers.get("x-sfpy-signature") ?? "").trim().toLowerCase();
        let event: {
          type?: string;
          data?: { tracker?: string; state?: string; reference?: string };
        };
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        const ok = await verifySafepaySignature(raw, sig, secret);
        if (!ok) return new Response("Invalid signature", { status: 401 });
        const d = event.data;
        if (event.type === "payment.succeeded" && d?.state === "TRACKER_ENDED" && d.tracker && SAFEPAY_TRACKER.test(d.tracker)) {
          try {
            const result = await confirmAndCompletePayment(d.tracker);
            if (result !== "paid" && result !== "already_paid")
              return new Response("Payment confirmation pending", { status: 503 });
          } catch (e) {
            console.error("Safepay webhook", e);
            return new Response("Could not record the payment", { status: 500 });
          }
        }
        return Response.json({ ok: true });
      },
    },
  },
});
