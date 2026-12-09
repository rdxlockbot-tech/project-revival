import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const ANNOUNCEMENT_BUCKET = "announcements";
export const MAX_ANNOUNCEMENT_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_ANNOUNCEMENT_AUDIO_BYTES = 15 * 1024 * 1024;

export type Announcement = {
  id: string;
  title: string | null;
  body: string;
  created_at: string;
  imageUrl: string | null;
  audioUrl: string | null;
  image_path: string | null;
  audio_path: string | null;
};

/** An announcement needs at least some text, a picture or a voice note. */
export function announcementIsEmpty(input: {
  title?: string;
  body?: string;
  hasImage?: boolean;
  hasAudio?: boolean;
}) {
  return !input.title?.trim() && !input.body?.trim() && !input.hasImage && !input.hasAudio;
}

export const announcementsQuery = () =>
  queryOptions({
    queryKey: ["announcements"],
    queryFn: async (): Promise<Announcement[]> => {
      const { data, error } = await supabase
        .from("announcements")
        .select("id, title, body, image_path, audio_path, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      const rows = data ?? [];
      const paths = rows
        .flatMap((r) => [r.image_path, r.audio_path])
        .filter((p): p is string => !!p);
      const urls = new Map<string, string>();
      if (paths.length) {
        const { data: signed } = await supabase.storage
          .from(ANNOUNCEMENT_BUCKET)
          .createSignedUrls(paths, 60 * 60 * 6);
        for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
      }
      return rows.map((r) => ({
        ...r,
        imageUrl: r.image_path ? (urls.get(r.image_path) ?? null) : null,
        audioUrl: r.audio_path ? (urls.get(r.audio_path) ?? null) : null,
      }));
    },
  });

async function uploadFile(file: Blob, ext: string, type: string) {
  const name = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(ANNOUNCEMENT_BUCKET)
    .upload(name, file, { contentType: type, cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return name;
}

export async function createAnnouncement(input: {
  title: string;
  body: string;
  image: File | null;
  audio: Blob | null;
}) {
  if (announcementIsEmpty({ ...input, hasImage: !!input.image, hasAudio: !!input.audio })) {
    throw new Error("Kuch likhein, picture lagayen ya voice record karein.");
  }
  if (input.image && !input.image.type.startsWith("image/"))
    throw new Error("Sirf picture file chunein.");
  if (input.image && input.image.size > MAX_ANNOUNCEMENT_IMAGE_BYTES)
    throw new Error("Picture 8 MB se bari hai.");
  if (input.audio && input.audio.size > MAX_ANNOUNCEMENT_AUDIO_BYTES)
    throw new Error("Voice note bohat lamba hai.");
  const image_path = input.image
    ? await uploadFile(input.image, input.image.type.split("/")[1] ?? "jpg", input.image.type)
    : null;
  const audioType = input.audio?.type || "audio/webm";
  const audio_path = input.audio
    ? await uploadFile(
        input.audio,
        audioType.includes("mp4") ? "m4a" : audioType.includes("ogg") ? "ogg" : "webm",
        audioType,
      )
    : null;
  const { error } = await supabase.from("announcements").insert({
    title: input.title.trim() || null,
    body: input.body.trim(),
    image_path,
    audio_path,
  });
  if (error) throw new Error(error.message);
}

export async function deleteAnnouncement(
  a: Pick<Announcement, "id" | "image_path" | "audio_path">,
) {
  const { error } = await supabase.from("announcements").delete().eq("id", a.id);
  if (error) throw new Error(error.message);
  const files = [a.image_path, a.audio_path].filter((p): p is string => !!p);
  if (files.length) await supabase.storage.from(ANNOUNCEMENT_BUCKET).remove(files);
}

/**
 * Announcements a reader has not been notified about yet. Each one notifies once:
 * only those newer than the last one already shown count.
 */
export function unseenAnnouncements<T extends Pick<Announcement, "created_at">>(
  list: readonly T[],
  seenAt: string | null,
): T[] {
  if (!seenAt) return [...list];
  const seen = new Date(seenAt).getTime();
  return list.filter((a) => new Date(a.created_at).getTime() > seen);
}

/** Newest announcement time in a list, or null when it is empty. */
export function latestAnnouncementAt(
  list: readonly Pick<Announcement, "created_at">[],
): string | null {
  let latest: string | null = null;
  for (const a of list) {
    if (!latest || new Date(a.created_at).getTime() > new Date(latest).getTime())
      latest = a.created_at;
  }
  return latest;
}

const NEWS_SEEN_KEY = "nf-news-seen-at";
const NEWS_SEEN_META = "nf_news_seen_at";

const validTime = (value: unknown): string | null =>
  typeof value === "string" && !Number.isNaN(new Date(value).getTime()) ? value : null;

/** Reads how far this reader has been notified, from this browser and from their account. */
export async function loadNewsSeenAt(): Promise<string | null> {
  let local: string | null = null;
  try {
    local = validTime(window.localStorage.getItem(NEWS_SEEN_KEY));
  } catch {
    local = null;
  }
  try {
    const { data } = await supabase.auth.getUser();
    const remote = validTime(data.user?.user_metadata?.[NEWS_SEEN_META]);
    if (!local) return remote;
    if (!remote) return local;
    return new Date(local).getTime() >= new Date(remote).getTime() ? local : remote;
  } catch {
    return local;
  }
}

/** Remembers the position in this browser and on the account, so no device repeats it. */
export async function saveNewsSeenAt(seenAt: string): Promise<void> {
  try {
    window.localStorage.setItem(NEWS_SEEN_KEY, seenAt);
  } catch {
    // Blocked storage: the account copy below still remembers it.
  }
  try {
    await supabase.auth.updateUser({ data: { [NEWS_SEEN_META]: seenAt } });
  } catch {
    // Offline: the browser copy still prevents repeats on this device.
  }
}

export type LoveState = { loves: number; mine: boolean };
export type LoveMap = Record<string, LoveState>;

/** One love per reader per announcement: tapping adds it, tapping again takes it back. */
export function toggledLove(current: LoveState | undefined): LoveState {
  const now = current ?? { loves: 0, mine: false };
  return now.mine
    ? { loves: Math.max(0, now.loves - 1), mine: false }
    : { loves: now.loves + 1, mine: true };
}

export const announcementLovesQuery = () =>
  queryOptions({
    queryKey: ["announcement-loves"],
    refetchInterval: 60_000,
    retry: false,
    queryFn: async (): Promise<LoveMap> => {
      const { data, error } = await supabase.rpc("get_announcement_loves");
      if (error) throw error;
      const map: LoveMap = {};
      for (const row of data ?? []) {
        map[row.announcement_id] = { loves: Number(row.loves), mine: Boolean(row.mine) };
      }
      return map;
    },
  });

/** Adds the signed-in reader's love, or removes it when `loved` is false. */
export async function setAnnouncementLove(announcementId: string, loved: boolean) {
  if (loved) {
    const { error } = await supabase
      .from("announcement_reactions")
      .upsert(
        { announcement_id: announcementId },
        { onConflict: "announcement_id,user_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
    return;
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Sign in first.");
  const { error } = await supabase
    .from("announcement_reactions")
    .delete()
    .eq("announcement_id", announcementId)
    .eq("user_id", data.user.id);
  if (error) throw new Error(error.message);
}
