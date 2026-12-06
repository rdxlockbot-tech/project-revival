import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, ShieldCheck, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandIcon } from "@/components/nadia/BrandIcon";
import { supabase } from "@/integrations/supabase/client";
import { NADIA_SOCIALS } from "@/lib/owner-profile";
import { SECURITY_QUESTIONS, validSecuritySetup } from "@/lib/security-questions";

const link = (id: string) => NADIA_SOCIALS.find((s) => s.id === id)?.url ?? "#";

type State = "loading" | "skip" | "questions" | "channels";

/** Optional reader setup: remind later dismisses it now and asks again on a future visit. */
export function ReaderOnboardingGate() {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return setState("skip");
      const { data: roles, error: rolesError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", u.user.id)
        .in("role", ["admin", "helper"]);
      // Owner and helper never see the reader setup; when roles can't be read, don't block anyone.
      if (rolesError || (roles && roles.length > 0)) return setState("skip");
      const { data, error } = await supabase
        .from("reader_onboarding")
        .select("q1, channels_joined_at")
        .eq("user_id", u.user.id)
        .maybeSingle();
      if (error) setState("skip");
      else if (!data?.q1) setState("questions");
      else if (!data.channels_joined_at) setState("channels");
      else setState("skip");
    })();
  }, []);

  if (state === "loading" || state === "skip") return null;

  return (
    <div
      className="fixed inset-0 z-[100] overflow-y-auto bg-background/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account setup"
    >
      <div className="mx-auto max-w-md px-4 py-10">
        <div className="bg-card-grad gold-frame rounded-2xl p-6">
          <p className="text-center text-xs uppercase tracking-widest text-muted-foreground">
            Optional setup · Step {state === "questions" ? 1 : 2} of 2
          </p>
          {state === "questions" ? (
            <QuestionsStep onDone={() => setState("channels")} onLater={() => setState("skip")} />
          ) : (
            <ChannelsStep onDone={() => setState("skip")} onLater={() => setState("skip")} />
          )}
        </div>
      </div>
    </div>
  );
}

function QuestionsStep({ onDone, onLater }: { onDone: () => void; onLater: () => void }) {
  const [items, setItems] = useState([
    { q: SECURITY_QUESTIONS[0]!, a: "" },
    { q: SECURITY_QUESTIONS[1]!, a: "" },
    { q: SECURITY_QUESTIONS[2]!, a: "" },
  ]);
  const [busy, setBusy] = useState(false);
  const set = (i: number, k: "q" | "a", v: string) =>
    setItems((it) => it.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validSecuritySetup(items);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("set_security_answers", {
      _q1: items[0]!.q,
      _a1: items[0]!.a,
      _q2: items[1]!.q,
      _a2: items[1]!.a,
      _q3: items[2]!.q,
      _a3: items[2]!.a,
    });
    setBusy(false);
    if (error) {
      toast.error("Could not save. Please try again.");
      return;
    }
    toast.success("Security questions saved.");
    onDone();
  };

  return (
    <form onSubmit={save} className="mt-3 space-y-4">
      <div className="text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-primary" />
        <h2 className="mt-2 font-display text-2xl text-gold">Secure your account</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Optional: these answers can help you reset a forgotten password. You can also set them
          later.
        </p>
      </div>
      {items.map((it, i) => (
        <div key={i} className="space-y-1.5 rounded-lg border border-border bg-background/40 p-3">
          <Label htmlFor={`sq-${i}`}>Question {i + 1}</Label>
          <select
            id={`sq-${i}`}
            value={it.q}
            onChange={(e) => set(i, "q", e.target.value)}
            className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {SECURITY_QUESTIONS.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
          <Input
            aria-label={`Answer ${i + 1}`}
            required
            maxLength={100}
            value={it.a}
            onChange={(e) => set(i, "a", e.target.value)}
            placeholder="Your answer"
            className="h-11"
          />
        </div>
      ))}
      <Button type="submit" variant="gold" size="xl" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} Save and continue
      </Button>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        disabled={busy}
        onClick={onLater}
      >
        Remind me later
      </Button>
    </form>
  );
}

function ChannelsStep({ onDone, onLater }: { onDone: () => void; onLater: () => void }) {
  const [yt, setYt] = useState(false);
  const [wa, setWa] = useState(false);
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    // Skipping stays unfinished so the optional invitation can return on a future visit.
    if (!yt || !wa) {
      onDone();
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("mark_channels_joined");
    setBusy(false);
    if (error) {
      toast.error("Please try again.");
      return;
    }
    onDone();
  };

  return (
    <div className="mt-3 space-y-3">
      <div className="text-center">
        <h2 className="font-display text-2xl text-gold">Join Nadia's channels</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          YouTube, WhatsApp and Instagram are optional. Continue now or join whenever you like.
        </p>
      </div>
      <Button asChild variant="youtube" size="lg" className="w-full">
        <a href={link("youtube")} target="_blank" rel="noreferrer" onClick={() => setYt(true)}>
          {yt ? <CheckCircle2 /> : <Youtube />} Subscribe on YouTube
        </a>
      </Button>
      <Button asChild variant="whatsapp" size="lg" className="w-full">
        <a href={link("whatsapp")} target="_blank" rel="noreferrer" onClick={() => setWa(true)}>
          {wa ? <CheckCircle2 /> : <BrandIcon id="whatsapp" className="h-5 w-5" />} Join WhatsApp
          channel
        </a>
      </Button>
      <Button asChild variant="outline" size="lg" className="w-full">
        <a href={link("instagram")} target="_blank" rel="noreferrer">
          <BrandIcon id="instagram" className="h-5 w-5" /> Follow on Instagram (optional)
        </a>
      </Button>
      <Button variant="gold" size="xl" className="w-full" disabled={busy} onClick={finish}>
        {busy && <Loader2 className="animate-spin" />} Continue to the library
      </Button>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        disabled={busy}
        onClick={onLater}
      >
        Remind me later
      </Button>
      {(!yt || !wa) && (
        <p className="text-center text-xs text-muted-foreground">
          No joining required—we'll remind you again later.
        </p>
      )}
    </div>
  );
}
