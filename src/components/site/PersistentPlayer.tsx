import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SitePlayer } from "@/components/player/SitePlayer";
import { AudioPocketOverlay } from "@/components/player/AudioPocketOverlay";
import { coverOf, getNovel } from "@/lib/catalog";
import { Moon, X } from "lucide-react";
import { embedUrlFor, isDriveId, isPlayableId } from "@/lib/video";
import { countListen } from "@/lib/listens";
import { useMemberAccess } from "@/lib/membership";
import {
  playEpisode,
  setPlaybackMode,
  setPocketMode,
  stopPlayer,
  useNowPlaying,
  usePlaybackMode,
  usePlayerSlot,
  usePocketMode,
} from "@/lib/now-playing";
import { startAudioKeepAlive } from "@/lib/audio-keepalive";

type Box = { top: number; left: number; width: number; height: number };

export function PersistentPlayer() {
  const np = useNowPlaying();
  const slot = usePlayerSlot();
  const mode = usePlaybackMode();
  const pocket = usePocketMode();
  const [box, setBox] = useState<Box | null>(null);
  const { locked } = useMemberAccess();

  useLayoutEffect(() => {
    if (!slot) {
      setBox(null);
      return;
    }
    const measure = () => {
      const r = slot.getBoundingClientRect();
      setBox({
        top: r.top + window.scrollY,
        left: r.left + window.scrollX,
        width: r.width,
        height: r.height,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(slot);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [slot]);

  const qc = useQueryClient();
  const slug = np?.slug;
  const epId = np?.epId;
  const blocked = !np || locked(np.slug, np.epId);
  // A listen is counted when a part starts playing here, never from YouTube's own numbers.
  const listened = useCallback(() => {
    if (!slug || !epId) return;
    void countListen(slug, epId).then((added) => {
      if (added) void qc.invalidateQueries({ queryKey: ["novel-stats", slug] });
    });
  }, [slug, epId, qc]);
  // Drive videos give no "started" signal, so they count once their player is shown.
  useEffect(() => {
    if (!blocked && epId && isDriveId(epId)) listened();
  }, [blocked, epId, listened]);

  // Paid parts never play for readers without an approved plan.
  if (!np || locked(np.slug, np.epId)) return null;
  const docked = !!(slot && box);
  const novel = getNovel(np.slug);
  const cover = np.cover ?? (novel ? coverOf(novel) : null);
  const nextIndex = novel
    ? novel.eps.findIndex((e, i) => i > np.index && isPlayableId(e.id) && !locked(np.slug, e.id))
    : -1;
  const next = novel && nextIndex >= 0 ? novel.eps[nextIndex] : undefined;
  const playNext =
    next && novel
      ? () =>
          playEpisode({
            slug: np.slug,
            index: nextIndex,
            epId: next.id,
            title: next.t,
            novelName: novel.name,
            cover: coverOf(novel),
          })
      : undefined;

  return (
    <div
      className={
        docked
          ? "absolute z-10 overflow-hidden rounded-xl"
          : "fixed bottom-20 right-2 z-40 w-72 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-border bg-card shadow-2xl lg:bottom-4"
      }
      style={
        docked && box
          ? { top: box.top, left: box.left, width: box.width, height: box.height }
          : undefined
      }
    >
      {!docked && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs">
          <Link
            to="/novels/$slug"
            params={{ slug: np.slug }}
            className="min-w-0 flex-1 truncate font-medium hover:text-primary"
          >
            {np.novelName} · {np.title}
          </Link>
          <button
            type="button"
            aria-label="Screen off audio mode"
            title="Screen off"
            onClick={() => {
              startAudioKeepAlive();
              setPocketMode(true);
            }}
            className="rounded p-1 hover:bg-muted hover:text-primary"
          >
            <Moon className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Close player"
            onClick={stopPlayer}
            className="rounded p-1 hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className={docked ? "relative h-full w-full" : "relative aspect-video w-full"}>
        {isDriveId(np.epId) ? (
          <>
            <iframe
              key={np.epId}
              src={embedUrlFor(np.epId)}
              title={np.title}
              allow="autoplay; encrypted-media; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="h-full w-full"
            />
            {mode === "audio" && docked && (
              <button
                type="button"
                onClick={() => {
                  startAudioKeepAlive();
                  setPocketMode(true);
                }}
                className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-border bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground backdrop-blur transition hover:border-primary hover:text-primary"
              >
                <Moon className="h-3.5 w-3.5" /> Screen off
              </button>
            )}
            {pocket && (
              <AudioPocketOverlay
                title={np.title}
                novelName={np.novelName}
                playing={true}
                onClose={() => setPocketMode(false)}
              />
            )}
          </>
        ) : (
          <SitePlayer
            key={np.epId}
            videoId={np.epId}
            title={np.title}
            novelName={np.novelName}
            cover={cover}
            compact={!docked}
            mode={mode}
            onModeChange={setPlaybackMode}
            pocketOpen={pocket}
            onPocketChange={setPocketMode}
            hasNext={!!playNext}
            onStarted={listened}
            {...(playNext ? { onEnded: playNext } : {})}
          />
        )}
        {/* Blocks Drive's pop-out button so the video stays on the site. */}
        {isDriveId(np.epId) && (
          <div aria-hidden className="absolute right-0 top-0 h-[68px] w-[68px] bg-transparent" />
        )}
      </div>
    </div>
  );
}
