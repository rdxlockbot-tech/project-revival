import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/anabot", () => ({ askAnabot: vi.fn(async () => "No exact title found.") }));
vi.mock("@/lib/catalog-live", () => ({ loadCatalog: vi.fn(async () => undefined) }));

import { handleChat } from "@/lib/ai/chat.server";
import { findSimilarNovels } from "@/lib/ai/librarian";

describe("librarian chat spelling suggestions", () => {
  it("keeps every verified similar-title link even when the remote agent omits them", async () => {
    const question = "yaram";
    const matches = findSimilarNovels(question);
    expect(matches.length).toBeGreaterThan(1);
    const response = await handleChat(new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{
        id: "spelling-test", role: "user", parts: [{ type: "text", text: question }],
      }] }),
    }));
    expect(response.status).toBe(200);
    const stream = await response.text();
    const answer = stream.split("\n").filter((line) => line.startsWith("data: {")).map((line) => {
      const event = JSON.parse(line.slice(6)) as { type: string; delta?: string };
      return event.type === "text-delta" ? event.delta ?? "" : "";
    }).join("");
    for (const novel of matches) expect(answer).toContain(`](/novels/${novel.slug})`);
  });
});