import { describe, expect, it } from "vitest";
import {
  announcementIsEmpty,
  latestAnnouncementAt,
  toggledLove,
  unseenAnnouncements,
} from "@/lib/announcements";
import { lockCodeProblem } from "@/lib/owner-lock";

describe("announcements", () => {
  it("needs text, a picture or a voice note", () => {
    expect(announcementIsEmpty({ title: " ", body: "" })).toBe(true);
    expect(announcementIsEmpty({ body: "", hasAudio: true })).toBe(false);
    expect(announcementIsEmpty({ body: "Nayi novel" })).toBe(false);
  });
  it("notifies a reader about an announcement only once", () => {
    const list = [{ created_at: "2026-12-09T05:00:00Z" }, { created_at: "2026-12-04T12:29:00Z" }];
    expect(unseenAnnouncements(list, null)).toHaveLength(2);
    const seenAt = latestAnnouncementAt(list);
    expect(seenAt).toBe("2026-12-09T05:00:00Z");
    expect(unseenAnnouncements(list, seenAt)).toHaveLength(0);
  });
  it("notifies again only for a newer announcement", () => {
    const list = [{ created_at: "2026-12-09T05:00:00Z" }, { created_at: "2026-12-04T12:29:00Z" }];
    expect(unseenAnnouncements(list, "2026-12-04T12:29:00Z")).toEqual([
      { created_at: "2026-12-09T05:00:00Z" },
    ]);
  });
  it("lets each reader love a message once and take it back", () => {
    const loved = toggledLove({ loves: 4, mine: false });
    expect(loved).toEqual({ loves: 5, mine: true });
    expect(toggledLove(loved)).toEqual({ loves: 4, mine: false });
    expect(toggledLove(undefined)).toEqual({ loves: 1, mine: true });
  });
});
describe("owner lock", () => {
  it("PIN is 4-8 digits, pattern 4+ dots, password 6+ chars", () => {
    expect(lockCodeProblem("pin", "123")).not.toBeNull();
    expect(lockCodeProblem("pin", "1234")).toBeNull();
    expect(lockCodeProblem("pattern", "1-2-3")).not.toBeNull();
    expect(lockCodeProblem("pattern", "1-2-3-6")).toBeNull();
    expect(lockCodeProblem("password", "abc12")).not.toBeNull();
    expect(lockCodeProblem("password", "abc123")).toBeNull();
  });
});
