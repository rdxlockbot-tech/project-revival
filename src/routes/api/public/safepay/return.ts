import { createFileRoute } from "@tanstack/react-router";

// Safepay sends the reader back here with ?tracker=...; we ask Safepay directly whether it was paid.
async function handle(request: Request) {
  const { confirmAndCompletePayment, SAFEPAY_TRACKER } = await import("@/lib/safepay.server");
  const url = new URL(request.url);
  const tracker = url.searchParams.get("tracker") ?? "";
  const back = (s: string) => Response.redirect(`${url.origin}/plans?payment=${s}`, 303);
  if (!SAFEPAY_TRACKER.test(tracker)) return back("failed");
  try {
    const result = await confirmAndCompletePayment(tracker);
    if (result === "pending" || result === "not_found") return back("pending");
    if (result !== "paid" && result !== "already_paid") return back("failed");
  } catch (e) {
    console.error("Safepay return", e);
    return back("failed");
  }
  return back("success");
}

export const Route = createFileRoute("/api/public/safepay/return")({
  server: {
    handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) },
  },
});
