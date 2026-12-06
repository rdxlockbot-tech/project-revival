/** Questions a reader picks from to recover their password without email. */
export const SECURITY_QUESTIONS = [
  "What is your mother's first name?",
  "What was the name of your first school?",
  "In which city were you born?",
  "What is your favourite novel?",
  "What is your best friend's name?",
  "What was the name of your first pet?",
  "What is your favourite food?",
  "What is your father's first name?",
];

export const ANSWER_MIN = 2;
export const ANSWER_MAX = 100;

/** Three different questions, each with a 2–100 character answer. */
export function validSecuritySetup(items: { q: string; a: string }[]): string | null {
  if (items.length !== 3) return "Choose three questions.";
  const qs = items.map((i) => i.q.trim().toLowerCase());
  if (qs.some((q) => !q)) return "Choose three questions.";
  if (new Set(qs).size !== 3) return "Choose three different questions.";
  for (const i of items) {
    const a = i.a.trim().replace(/\s+/g, " ");
    if (a.length < ANSWER_MIN || a.length > ANSWER_MAX)
      return `Each answer must be ${ANSWER_MIN} to ${ANSWER_MAX} characters.`;
  }
  return null;
}
