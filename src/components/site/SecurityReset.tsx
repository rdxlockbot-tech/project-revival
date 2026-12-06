import { useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { SUPPORT_WHATSAPP_DISPLAY, supportWhatsAppLink } from "@/lib/support";

/** Forgot password: answer your own security questions and pick a new password. */
export function SecurityReset({
  initialEmail,
  onDone,
}: {
  initialEmail: string;
  onDone: () => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [questions, setQuestions] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [noQuestions, setNoQuestions] = useState(false);

  const loadQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNoQuestions(false);
    const { data, error } = await supabase.rpc("get_security_questions", {
      _email: email.trim().toLowerCase(),
    });
    setBusy(false);
    const row = data?.[0];
    if (error || !row?.q1 || !row.q2 || !row.q3) {
      setNoQuestions(true);
      return;
    }
    setQuestions([row.q1, row.q2, row.q3]);
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    if (pw !== pw2) {
      toast.error("The two passwords don't match.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("reset_password_with_answers", {
      _email: email.trim().toLowerCase(),
      _a1: answers[0] ?? "",
      _a2: answers[1] ?? "",
      _a3: answers[2] ?? "",
      _new_password: pw,
    });
    setBusy(false);
    if (error) {
      toast.error("Could not reset the password. Please try again.");
      return;
    }
    if (data === "ok") {
      toast.success("Password changed. Sign in with your new password.");
      onDone();
      return;
    }
    if (data === "locked") {
      toast.error("Too many wrong answers. Try again after 1 hour.");
      return;
    }
    toast.error("One or more answers are wrong.");
  };

  return (
    <div className="mt-8 rounded-2xl border border-primary/40 bg-primary/5 p-6">
      <div className="text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-primary" />
        <p className="mt-3 font-medium">Reset with your security questions</p>
      </div>
      {!questions ? (
        <form onSubmit={loadQuestions} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="reset-email">Email</Label>
            <Input
              id="reset-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11"
            />
          </div>
          <Button type="submit" variant="gold" size="lg" className="w-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Show my questions
          </Button>
          {noQuestions && (
            <div className="rounded-md border border-border bg-background/40 p-3 text-center text-sm text-muted-foreground">
              No security questions found for this email. Contact Sardar (helper) on{" "}
              {SUPPORT_WHATSAPP_DISPLAY} for help.
              <Button variant="whatsapp" size="sm" className="mt-2 w-full" asChild>
                <a href={supportWhatsAppLink(email)} target="_blank" rel="noopener noreferrer">
                  <MessageCircle /> Open WhatsApp
                </a>
              </Button>
            </div>
          )}
        </form>
      ) : (
        <form onSubmit={reset} className="mt-4 space-y-3">
          {questions.map((q, i) => (
            <div key={q} className="space-y-1.5">
              <Label htmlFor={`reset-a${i}`}>{q}</Label>
              <Input
                id={`reset-a${i}`}
                required
                value={answers[i]}
                onChange={(e) => setAnswers((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
                className="h-11"
              />
            </div>
          ))}
          <div className="space-y-1.5">
            <Label htmlFor="reset-pw">New password</Label>
            <Input
              id="reset-pw"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reset-pw2">Confirm new password</Label>
            <Input
              id="reset-pw2"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={pw2}
              onChange={(e) => setPw2(e.target.value)}
              className="h-11"
            />
          </div>
          <Button type="submit" variant="gold" size="lg" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} Change password
          </Button>
          <div className="rounded-md border border-border bg-background/40 p-3 text-center text-sm text-muted-foreground">
            Answers bhi bhool gaye? Sardar (helper) se contact karein — wo aapka password reset kar
            denge. WhatsApp {SUPPORT_WHATSAPP_DISPLAY} ya email sardarrdxhelp@gmail.com
            <Button variant="whatsapp" size="sm" className="mt-2 w-full" asChild>
              <a href={supportWhatsAppLink(email)} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> Contact Sardar on WhatsApp
              </a>
            </Button>
          </div>
        </form>
      )}
      <Button variant="link" className="mt-2 w-full" onClick={onDone}>
        Back to sign in
      </Button>
    </div>
  );
}
