import { useCallback, useEffect, useRef, useState } from "react";
import {
  Headphones,
  Loader2,
  Maximize,
  Minimize,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import { thumb } from "@/lib/catalog";
import { startAudioKeepAlive, stopAudioKeepAlive } from "@/lib/audio-keepalive";
import type { PlaybackMode } from "@/lib/now-playing";
import { cn } from "@/lib/utils";
import { AudioPocketOverlay } from "./AudioPocketOverlay";
import { keepScreenAwake } from "@/lib/screen-awake";
import { createEmbedPlayer, YT_STATE, type YTPlayer } from "./youtube-api";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

type Props = {
  videoId: string;
  title: string;
  novelName?: string;
  cover?: string | null;
  compact?: boolean;
  mode?: PlaybackMode;
  onModeChange?: (next: PlaybackMode) => void;
  pocketOpen?: boolean;
  onPocketChange?: (open: boolean) => void;
  /** Called when the part finishes; the site moves on to the next part. */
  onEnded?: () => void;
  hasNext?: boolean;
  /** Called once, when the part really starts playing. */
  onStarted?: () => void;
};

/**
 * The site's own player for YouTube parts: YouTube's buttons, title, logo and suggestions are hidden
 * and covered, and every control is drawn by the site, so the episode feels like it plays here.
 */
export function SitePlayer({
  videoId,
  title,
  novelName,
  cover,
  compact = false,
  mode = "video",
  onModeChange,
  pocketOpen,
  onPocketChange,
  onEnded,
  hasNext = false,
  onStarted,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const startedRef = useRef(onStarted);
  startedRef.current = onStarted;

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<number>(-1);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [localPocket, setLocalPocket] = useState(false);
  const pocket = pocketOpen ?? localPocket;
  const setPocket = useCallback(
    (next: boolean) => {
      if (next) {
        startAudioKeepAlive();
        keepScreenAwake();
      }
      if (onPocketChange) onPocketChange(next);
      else setLocalPocket(next);
    },
    [onPocketChange],
  );
  const started = useRef(false);
  const wantPlayingRef = useRef(false);
  const audioModeRef = useRef(mode === "audio");
  audioModeRef.current = mode === "audio";
  const pocketRef = useRef(pocket);
  pocketRef.current = pocket;
  const hasNextRef = useRef(hasNext);
  hasNextRef.current = hasNext;
  const resumeTimers = useRef<number[]>([]);

  const clearResumeTimers = useCallback(() => {
    resumeTimers.current.forEach((id) => window.clearTimeout(id));
    resumeTimers.current = [];
  }, []);

  const scheduleBackgroundResume = useCallback(() => {
    if (!audioModeRef.current || !wantPlayingRef.current) return;
    clearResumeTimers();
    for (const delay of [150, 550, 1200]) {
      const id = window.setTimeout(() => {
        if (!audioModeRef.current || !wantPlayingRef.current) return;
        try {
          const p = player.current;
          if (!p) return;
          const st = p.getPlayerState();
          if (st !== YT_STATE.PLAYING && st !== YT_STATE.BUFFERING) {
            startAudioKeepAlive();
            p.playVideo();
          }
        } catch {
          /* ignore */
        }
      }, delay);
      resumeTimers.current.push(id);
    }
  }, [clearResumeTimers]);
  // 0 = privacy host, 1 = main YouTube host; YouTube's own controls are never shown.
  const [attempt, setAttempt] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  useEffect(() => setAttempt(0), [videoId]);
  const retry = () => {
    setAttempt(0);
    setRetryKey((key) => key + 1);
  };

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setFailed(false);
    setState(-1);
    setTime(0);
    setDur(0);
    started.current = false;
    const host = document.createElement("div");
    mount.current?.appendChild(host);
    const domain = attempt === 0 ? "https://www.youtube-nocookie.com" : "https://www.youtube.com";
    player.current = createEmbedPlayer(host, videoId, domain, {
      onReady: () => {
        if (cancelled) return;
        setReady(true);
        wantPlayingRef.current = true;
        if (audioModeRef.current) startAudioKeepAlive();
        player.current?.playVideo();
      },
      onStateChange: (e) => {
        if (cancelled) return;
        setState(e.data);
        if (e.data === YT_STATE.PLAYING) {
          wantPlayingRef.current = true;
          clearResumeTimers();
          if (audioModeRef.current) startAudioKeepAlive();
          if (!started.current) {
            started.current = true;
            startedRef.current?.();
          }
        }
        if (
          e.data === YT_STATE.PAUSED &&
          audioModeRef.current &&
          wantPlayingRef.current &&
          (document.visibilityState === "hidden" || pocketRef.current)
        ) {
          scheduleBackgroundResume();
        }
        if (e.data === YT_STATE.ENDED) {
          wantPlayingRef.current = false;
          if (!hasNextRef.current) stopAudioKeepAlive();
          endedRef.current?.();
        }
      },
      onError: () => {
        if (cancelled) return;
        if (attempt === 0) setAttempt(1);
        else setFailed(true);
      },
    });
    return () => {
      cancelled = true;
      clearResumeTimers();
      try {
        player.current?.destroy();
      } catch {
        /* already gone */
      }
      player.current = null;
      host.remove();
    };
  }, [videoId, attempt, retryKey, clearResumeTimers, scheduleBackgroundResume]);

  useEffect(() => () => stopAudioKeepAlive(), []);

  // Progress clock.
  useEffect(() => {
    if (!ready) return;
    const t = window.setInterval(() => {
      const p = player.current;
      if (!p) return;
      try {
        setTime(p.getCurrentTime());
        const d = p.getDuration();
        if (d) setDur(d);
      } catch {
        /* player switching */
      }
    }, 500);
    return () => window.clearInterval(t);
  }, [ready]);

  useEffect(() => {
    const f = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  // Controls fade while playing and the reader is not touching the player.
  const idleTimer = useRef<number | undefined>(undefined);
  const wake = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2800);
  }, []);
  useEffect(() => () => window.clearTimeout(idleTimer.current), []);

  const playing = state === YT_STATE.PLAYING || state === YT_STATE.BUFFERING;
  const audioMode = mode === "audio";
  const artwork = cover || thumb(videoId, "hq");

  // Wire lock-screen / notification media controls (Media Session API) for audio & background listening.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      if (typeof MediaMetadata !== "undefined") {
        ms.metadata = new MediaMetadata({
          title,
          artist: novelName || "Novels Forever",
          album: "Novels Forever",
          artwork: [{ src: artwork, sizes: "480x360", type: "image/jpeg" }],
        });
      }
      const setHandler = (
        action: MediaSessionAction,
        handler: MediaSessionActionHandler | null,
      ) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          /* unsupported action in this browser */
        }
      };
      setHandler("play", () => {
        wantPlayingRef.current = true;
        if (audioModeRef.current) startAudioKeepAlive();
        player.current?.playVideo();
      });
      setHandler("pause", () => {
        wantPlayingRef.current = false;
        clearResumeTimers();
        stopAudioKeepAlive();
        player.current?.pauseVideo();
      });
      setHandler("seekbackward", (d) => {
        const p = player.current;
        if (!p) return;
        p.seekTo(Math.max(0, p.getCurrentTime() - (d.seekOffset ?? 10)), true);
      });
      setHandler("seekforward", (d) => {
        const p = player.current;
        if (!p) return;
        p.seekTo(p.getCurrentTime() + (d.seekOffset ?? 10), true);
      });
      setHandler("seekto", (d) => {
        if (typeof d.seekTime === "number") player.current?.seekTo(d.seekTime, true);
      });
      setHandler("nexttrack", hasNext && endedRef.current ? () => endedRef.current?.() : null);
      return () => {
        setHandler("play", null);
        setHandler("pause", null);
        setHandler("seekbackward", null);
        setHandler("seekforward", null);
        setHandler("seekto", null);
        setHandler("nexttrack", null);
      };
    } catch {
      return undefined;
    }
  }, [title, novelName, artwork, hasNext, clearResumeTimers]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = playing ? "playing" : "paused";
      if (dur > 0 && typeof navigator.mediaSession.setPositionState === "function") {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: speed,
          position: Math.min(Math.max(0, time), dur),
        });
      }
    } catch {
      /* ignore */
    }
  }, [playing, dur, time, speed]);

  // Sync silent native <audio> keep-alive when switching between video and audio modes.
  useEffect(() => {
    if (audioMode && playing) startAudioKeepAlive();
    else if (!audioMode) stopAudioKeepAlive();
  }, [audioMode, playing]);

  // When listening in audio mode and the screen locks or user switches apps, keep nudging resume
  // (tracked via wantPlayingRef so transient PAUSED events never cancel the timers), and auto-resume
  // on return if the OS forcibly suspended the iframe while backgrounded.
  useEffect(() => {
    if (!audioMode) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (wantPlayingRef.current) {
          startAudioKeepAlive();
          scheduleBackgroundResume();
        }
      } else if (wantPlayingRef.current) {
        try {
          const p = player.current;
          if (p && p.getPlayerState() !== YT_STATE.PLAYING) {
            startAudioKeepAlive();
            p.playVideo();
          }
        } catch {
          /* ignore */
        }
      }
    };
    const onReturn = () => {
      if (!wantPlayingRef.current) return;
      try {
        const p = player.current;
        if (p && p.getPlayerState() !== YT_STATE.PLAYING) {
          startAudioKeepAlive();
          p.playVideo();
        }
      } catch {
        /* ignore */
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("focus", onReturn);
      clearResumeTimers();
    };
  }, [audioMode, scheduleBackgroundResume, clearResumeTimers]);

  useEffect(() => {
    if (!audioMode && pocket) setPocket(false);
  }, [audioMode, pocket, setPocket]);

  const toggle = () => {
    const p = player.current;
    if (!p) return;
    if (playing) {
      wantPlayingRef.current = false;
      clearResumeTimers();
      stopAudioKeepAlive();
      p.pauseVideo();
    } else {
      wantPlayingRef.current = true;
      if (audioMode) startAudioKeepAlive();
      p.playVideo();
    }
    wake();
  };
  const jump = (by: number) => {
    const p = player.current;
    if (!p) return;
    const to = Math.min(Math.max(0, p.getCurrentTime() + by), dur || Infinity);
    p.seekTo(to, true);
    setTime(to);
    wake();
  };
  const seek = (to: number) => {
    player.current?.seekTo(to, true);
    setTime(to);
  };
  const toggleMute = () => {
    const p = player.current;
    if (!p) return;
    if (p.isMuted()) {
      p.unMute();
      setMuted(false);
    } else {
      p.mute();
      setMuted(true);
    }
  };
  const cycleSpeed = () => {
    const next =
      SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length] ?? 1;
    player.current?.setPlaybackRate(next);
    setSpeed(next);
  };
  const toggleFull = () => {
    const el = wrap.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      jump(-10);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      jump(10);
    } else if (e.key === "m") toggleMute();
    else if (e.key === "f") toggleFull();
  };

  // Our cover hides YouTube's own screens before start, on pause ("more videos") and at the end.
  const showCover =
    !started.current ||
    state === YT_STATE.PAUSED ||
    state === YT_STATE.ENDED ||
    state === YT_STATE.CUED;
  const loading =
    !failed && (!ready || state === YT_STATE.BUFFERING || (state === -1 && !started.current));
  const pct = dur ? (time / dur) * 100 : 0;
  const btn =
    "grid place-items-center rounded-full text-foreground transition hover:bg-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div
      ref={wrap}
      tabIndex={0}
      role="region"
      aria-label={`Player: ${title}`}
      onKeyDown={onKey}
      onPointerMove={wake}
      onPointerDown={wake}
      className="group/player relative h-full w-full select-none overflow-hidden bg-background outline-none"
    >
      {/* Taller than the box and shifted up, so YouTube's top title bar and bottom logo fall outside.
          Kept mounted (never display:none) in audio mode so switching modes never interrupts playback. */}
      <div
        ref={mount}
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 -top-[60px] z-0 h-[calc(100%+120px)] [&_iframe]:h-full [&_iframe]:w-full [&>div]:h-full",
          audioMode && "opacity-[0.01]",
        )}
      />

      {audioMode && (
        <div
          aria-label="Audio listening mode"
          className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center overflow-hidden bg-ink"
        >
          <img
            src={artwork}
            alt=""
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-2xl"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/50 via-background/70 to-background/95" />
          <div className="relative flex max-w-[85%] items-center gap-4 px-4 pb-10">
            <div
              className={cn(
                "relative shrink-0 overflow-hidden rounded-xl border border-primary/40 shadow-2xl",
                compact ? "h-14 w-14" : "h-24 w-24 sm:h-28 sm:w-28",
              )}
            >
              <img src={artwork} alt="" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0 text-left">
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-primary">
                <Headphones className="h-3.5 w-3.5" />
                {playing ? "Audio playing" : "Audio mode"}
              </p>
              {novelName && !compact ? (
                <p className="mt-1 truncate font-display text-xl text-foreground sm:text-2xl">
                  {novelName}
                </p>
              ) : null}
              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground sm:text-sm">
                {title}
              </p>
            </div>
          </div>
        </div>
      )}

      {!audioMode && showCover && (
        <img
          src={thumb(videoId, "hq")}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      {!audioMode && showCover && (
        <div className="pointer-events-none absolute inset-0 bg-background/40" />
      )}

      {/* Catches every tap so nothing ever opens YouTube. */}
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={toggle}
        onDoubleClick={toggleFull}
        className="absolute inset-0 z-[2] cursor-pointer"
      />

      {audioMode && !compact && !failed && (
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPocket(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground backdrop-blur transition hover:border-primary hover:text-primary"
          >
            <Moon className="h-3.5 w-3.5" /> Screen off
          </button>
        </div>
      )}

      {(!audioMode && (showCover || !playing) && !loading && !failed) && (
        <button
          type="button"
          aria-label="Play"
          onClick={toggle}
          className={cn(
            "absolute left-1/2 top-1/2 z-[3] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary text-primary-foreground shadow-xl transition hover:scale-105",
            compact ? "p-3" : "p-5",
          )}
        >
          <Play className={cn("fill-current", compact ? "h-5 w-5" : "h-8 w-8")} />
        </button>
      )}
      {state === YT_STATE.ENDED && hasNext && !compact && (
        <p className="pointer-events-none absolute inset-x-0 top-[62%] text-center text-sm font-medium text-foreground">
          Next part is starting…
        </p>
      )}
      {loading && (
        <Loader2 className="pointer-events-none absolute left-1/2 top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 animate-spin text-primary" />
      )}
      {failed && (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center bg-background/85 p-4 text-center text-sm"
        >
          <div>
            <p>This part could not play. Check your internet connection and try again.</p>
            <button
              type="button"
              onClick={retry}
              className={cn(
                btn,
                "mx-auto mt-4 gap-2 bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90",
              )}
            >
              <RotateCcw className="h-4 w-4" /> Try again
            </button>
          </div>
        </div>
      )}

      {/* Site controls */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-[4] bg-gradient-to-t from-background/95 via-background/70 to-transparent px-3 pb-2 pt-8 transition-opacity duration-300",
          !audioMode && playing && idle ? "opacity-0" : "opacity-100",
        )}
      >
        <input
          type="range"
          min={0}
          max={dur || 0}
          step={1}
          value={Math.min(time, dur || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          className="block h-1.5 w-full cursor-pointer accent-primary"
          style={{
            background: `linear-gradient(to right, var(--color-primary) ${pct}%, color-mix(in oklab, var(--color-foreground) 25%, transparent) ${pct}%)`,
          }}
        />
        <div className="mt-1.5 flex items-center gap-1 text-xs">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play"}
            className={cn(btn, "h-9 w-9")}
          >
            {playing ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current" />
            )}
          </button>
          {!compact && (
            <>
              <button
                type="button"
                onClick={() => jump(-10)}
                aria-label="Back 10 seconds"
                className={cn(btn, "h-9 w-9")}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => jump(10)}
                aria-label="Forward 10 seconds"
                className={cn(btn, "h-9 w-9")}
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className={cn(btn, "h-9 w-9")}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <span className="ml-1 tabular-nums text-foreground/90">
            {clock(time)} / {clock(dur)}
          </span>
          <span className="flex-1" />
          {onModeChange && (
            <button
              type="button"
              onClick={() => {
                const next: PlaybackMode = audioMode ? "video" : "audio";
                if (next === "audio") startAudioKeepAlive();
                else stopAudioKeepAlive();
                onModeChange(next);
              }}
              aria-label={audioMode ? "Switch to video mode" : "Switch to audio mode"}
              className={cn(btn, "h-9 gap-1 px-2.5 text-xs font-medium")}
            >
              {audioMode ? <Video className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
              {!compact && <span>{audioMode ? "Video" : "Audio"}</span>}
            </button>
          )}
          {hasNext && !compact && onEnded && (
            <button
              type="button"
              onClick={onEnded}
              aria-label="Next part"
              className={cn(btn, "h-9 w-9")}
            >
              <SkipForward className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label="Playback speed"
            className={cn(btn, "h-9 min-w-9 px-2 font-semibold")}
          >
            {speed}x
          </button>
          <button
            type="button"
            onClick={toggleFull}
            aria-label={full ? "Exit full screen" : "Full screen"}
            className={cn(btn, "h-9 w-9")}
          >
            {full ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {pocket && (
        <AudioPocketOverlay
          title={title}
          {...(novelName ? { novelName } : {})}
          playing={playing}
          onTogglePlay={toggle}
          onClose={() => setPocket(false)}
        />
      )}
    </div>
  );
}
