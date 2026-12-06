import { describe, expect, it } from "vitest";

import { extractAnabotText } from "@/lib/ai/anabot";
import { buildLibrarianInstructions, findSimilarNovels, localLibrarianReply, similarNovelReply } from "@/lib/ai/librarian";
import { novels } from "@/lib/catalog";

describe("Vercel-compatible librarian", () => {
  it("finds a real title despite missing letters and alternate Roman Urdu spelling", () => {
    expect(findSimilarNovels("mujhe man yram novel dikhao").map((n) => n.slug)).toContain("man-yaram");
  });

  it("finds titles even when their words are joined", () => {
    expect(findSimilarNovels("manyaram").map((n) => n.slug)).toContain("man-yaram");
  });

  it("returns every similar title, ranked with the exact title first", () => {
    const base = novels.find((n) => n.slug === "man-yaram");
    if (!base) throw new Error("Expected Man Yaram in the real catalog");
    const list = [
      { ...base, name: "Man Yaram", slug: "exact", views: 1 },
      { ...base, name: "Mann Yaram", slug: "variant", views: 99 },
      { ...base, name: "Man Yaram Returns", slug: "sequel", views: 10 },
      { ...base, name: "Unrelated Story", slug: "unrelated" },
    ];
    const matches = findSimilarNovels("Man Yaram", list);
    expect(matches.at(0)?.slug).toBe("exact");
    expect(new Set(matches.map((n) => n.slug))).toEqual(new Set(["exact", "variant", "sequel"]));
    const reply = similarNovelReply("Man Yaram", matches);
    for (const n of matches) expect(reply).toContain(`](/novels/${n.slug})`);
    expect(matches.some((n) => n.slug === "unrelated")).toBe(false);
  });

  it("does not turn generic or unrelated questions into title matches", () => {
    expect(findSimilarNovels("novels please")).toEqual([]);
    expect(findSimilarNovels("romantic novels")).toEqual([]);
    expect(findSimilarNovels("zzzxqqvvv")).toEqual([]);
  });

  it("matches the Urdu title with a small spelling error", () => {
    const base = novels.at(0);
    if (!base) throw new Error("Expected a nonempty catalog");
    expect(findSimilarNovels("مجھے جننت کے پتے ناول دکھاؤ", [
      { ...base, name: "Jannat Ke Pattay", urdu: "جنت کے پتے", slug: "jannat" },
    ]).map((n) => n.slug)).toEqual(["jannat"]);
  });

  it("gives the remote AI every novel page in the catalog", () => {
    const instructions = buildLibrarianInstructions();
    for (const novel of novels) expect(instructions).toContain(`/novels/${novel.slug}`);
  });

  it("answers an author question from the library without AI", () => {
    const reply = localLibrarianReply("Anna Ilyas ke best novels konse hain?");
    expect(reply).toContain("/authors/anna-ilyas");
    expect(reply).toContain("[Tery Mery Darmiyaan](/novels/tery-mery-darmiyaan)");
  });

  it("answers category and complete-novel requests without AI", () => {
    const reply = localLibrarianReply("Best complete rude hero romantic novel for tonight?");
    expect(reply).toContain("Rude Hero / Heroine + Romantic Love Stories");
    expect(reply).toContain("complete");
    expect(reply).toContain("/novels/");
  });

  it("knows that Nadia Nawaz owns the channel and narrates every video", () => {
    const reply = localLibrarianReply("Channel owner kaun hai aur videos kis ki voice mein hain?");
    expect(reply).toContain("Nadia Nawaz");
    expect(reply).toContain("tamam videos unhi ki awaaz mein");
    expect(reply).not.toContain("Sardar Rdx");
  });

  it("keeps PDF and WhatsApp help available without AI", () => {
    expect(localLibrarianReply("PDF kaise download karun?")).toContain("/pdfs");
    const contact = localLibrarianReply("WhatsApp number kya hai?");
    expect(contact).toContain("/contact");
    expect(contact).not.toMatch(/\d{7,}/);
  });

  it("reads common Anabot answer shapes but rejects service errors", () => {
    expect(extractAnabotText({ success: true, result: "Hello" })).toBe("Hello");
    expect(extractAnabotText({ success: true, data: { answer: "A novel reply" } })).toBe(
      "A novel reply",
    );
    expect(extractAnabotText({ success: false, error: "Internal Server Error" })).toBeNull();
  });
});
