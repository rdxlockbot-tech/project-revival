import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  announcementsQuery,
  latestAnnouncementAt,
  loadNewsSeenAt,
  saveNewsSeenAt,
  unseenAnnouncements,
} from "@/lib/announcements";
import { useOwnerPhoto } from "@/lib/site-settings";

/** Tells every signed-in reader about a new announcement, once per announcement. */
export function AnnouncementNotifier() {
  const navigate = useNavigate();
  const ownerPhoto = useOwnerPhoto();
  const { data } = useQuery({ ...announcementsQuery(), refetchInterval: 60_000 });
  // undefined = not loaded yet; null = this reader has never been notified.
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void loadNewsSeenAt().then((value) => {
      if (active) setSeenAt(value);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (seenAt === undefined || !data) return;
    const fresh = unseenAnnouncements(data, seenAt);
    const latest = latestAnnouncementAt(fresh);
    if (!latest) return;
    setSeenAt(latest);
    void saveNewsSeenAt(latest);
    // Already reading the news page: the message is on screen, no popup needed.
    if (window.location.pathname.startsWith("/announcements")) return;
    const newest = fresh[0];
    const text = newest?.title || newest?.body || "Nayi announcement aayi hai.";
    toast(
      fresh.length > 1
        ? `Nadia Nawaz ke ${fresh.length} naye paighamaat`
        : "Nadia Nawaz ka naya paigham",
      {
        description: text.length > 90 ? `${text.slice(0, 90)}…` : text,
        duration: 12_000,
        icon: (
          <img src={ownerPhoto} alt="" className="size-8 max-w-none rounded-full object-cover" />
        ),
        action: { label: "Dekhein", onClick: () => void navigate({ to: "/announcements" }) },
      },
    );
  }, [data, seenAt, navigate, ownerPhoto]);

  return null;
}
