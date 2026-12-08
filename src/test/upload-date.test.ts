import { describe, expect, it } from "vitest";
import { buildCatalog, formatUploadedAt } from "@/lib/catalog";

const novel = {
  slug: "dated-novel",
  name: "Dated Novel",
  urdu: null,
  subtitle: null,
  author: null,
  cats: [],
  format: "series" as const,
  playlist: null,
  hidden: false,
  updated_at: "2026-12-01T00:00:00Z",
};
const video = (id: string, ep: number, published_at: string | null, created_at: string) => ({
  video_id: id,
  novel_slug: "dated-novel",
  title: `Episode ${ep}`,
  ep,
  season: null,
  duration_sec: 1800,
  views: 0,
  hidden: false,
  published_at,
  created_at,
});

describe("upload date and time", () => {
  it("shows the date with the time in Pakistan time", () => {
    expect(formatUploadedAt("2026-12-08T05:31:00Z")).toBe("8 Dec 2026, 10:31 AM");
  });

  it("shows only the date when the time is unknown", () => {
    expect(formatUploadedAt("2026-12-08")).toBe("8 Dec 2026");
    expect(formatUploadedAt(null)).toBe("");
  });

  it("gives each uploaded part its time and the novel its newest one", () => {
    const view = buildCatalog({
      version: "d1",
      novels: [novel],
      videos: [
        video("gd-dated-ep1", 1, null, "2026-12-01T09:00:00Z"),
        video("gd-dated-ep2", 2, "2026-12-08T05:31:00Z", "2026-12-08T05:40:00Z"),
      ],
      categories: [],
    });
    const n = view.novels.find((x) => x.slug === "dated-novel");
    expect(n?.eps.map((e) => e.at)).toEqual(["2026-12-01T09:00:00Z", "2026-12-08T05:31:00Z"]);
    expect(n?.lastAt).toBe("2026-12-08T05:31:00Z");
  });

  it("leaves novels from the original library without a date", () => {
    const view = buildCatalog({ version: "d2", novels: [], videos: [], categories: [] });
    expect(view.novels.every((x) => !x.lastAt)).toBe(true);
  });
});
