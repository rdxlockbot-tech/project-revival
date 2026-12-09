import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PaymentNotice = {
  id: string;
  user_id: string;
  plan_name: string;
  amount: number;
  currency: string;
  status: string;
  paid_at: string | null;
  created_at: string;
  email: string | null;
};

/** A payment alerts the owner once: only when completed and newer than the last one already shown. */
export function isUnseenPayment(
  payment: Pick<PaymentNotice, "status" | "paid_at" | "created_at">,
  seenAt: string | null,
): boolean {
  if (payment.status !== "paid") return false;
  if (!seenAt) return true;
  return new Date(paymentDate(payment)).getTime() > new Date(seenAt).getTime();
}

/** Newest completed-payment time in a list, or null when it has none. */
export function latestPaidAt(
  payments: readonly Pick<PaymentNotice, "status" | "paid_at" | "created_at">[],
): string | null {
  let latest: string | null = null;
  for (const payment of payments) {
    if (payment.status !== "paid") continue;
    const at = paymentDate(payment);
    if (!latest || new Date(at).getTime() > new Date(latest).getTime()) latest = at;
  }
  return latest;
}

/** The later of two "seen up to" times; either may be missing. */
export function laterTime(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

export function paymentDate(payment: Pick<PaymentNotice, "paid_at" | "created_at">): string {
  return payment.paid_at ?? payment.created_at;
}

const SEEN_KEY = "nf-owner-payments-seen-at";
const SEEN_META = "nf_payments_seen_at";

const validTime = (value: unknown): string | null =>
  typeof value === "string" && !Number.isNaN(new Date(value).getTime()) ? value : null;

function readLocalSeenAt(): string | null {
  try {
    return validTime(window.localStorage.getItem(SEEN_KEY));
  } catch {
    return null;
  }
}

/** Reads how far the owner has been alerted, from this browser and from the owner's account. */
export async function loadPaymentsSeenAt(): Promise<string | null> {
  const local = readLocalSeenAt();
  try {
    const { data } = await supabase.auth.getUser();
    return laterTime(local, validTime(data.user?.user_metadata?.[SEEN_META]));
  } catch {
    return local;
  }
}

/** Remembers the alert position in this browser and on the account, so other devices do not repeat it. */
export async function savePaymentsSeenAt(seenAt: string): Promise<void> {
  try {
    window.localStorage.setItem(SEEN_KEY, seenAt);
  } catch {
    // Blocked storage: the account copy below still remembers it.
  }
  try {
    await supabase.auth.updateUser({ data: { [SEEN_META]: seenAt } });
  } catch {
    // Offline: the browser copy still prevents repeats on this device.
  }
}

export const paymentNotificationsQuery = () =>
  queryOptions({
    queryKey: ["admin-payment-notifications"],
    refetchInterval: 15_000,
    queryFn: async (): Promise<PaymentNotice[]> => {
      const [payments, readers] = await Promise.all([
        supabase
          .from("payments")
          .select("id, user_id, plan_name, amount, currency, status, paid_at, created_at")
          .eq("status", "paid")
          .order("paid_at", { ascending: false, nullsFirst: false })
          .limit(50),
        supabase.from("member_keys").select("user_id, email").limit(1000),
      ]);
      if (payments.error) throw payments.error;
      if (readers.error) throw readers.error;
      const emails = new Map((readers.data ?? []).map((reader) => [reader.user_id, reader.email]));
      return (payments.data ?? []).map((payment) => ({
        ...payment,
        amount: Number(payment.amount),
        email: emails.get(payment.user_id) ?? null,
      }));
    },
  });
