import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Moon, Pause, Play } from "lucide-react";
import { startAudioKeepAlive } from "@/lib/audio-keepalive";

type WakeLockSentinelLike = { release: () => Promise<void> };

type Props = {
  title: string;
  novelName?: string;
  playing: boolean;
  onTogglePlay?: () => void;
  onClose: () => void;
};

/**
 * Pure-dark OLED pocket/night screen for uninterrupted audio listening.
 * Requests Screen Wake Lock when supported so mobile browsers keep the audio playing
 * while the screen stays pitch-black and protected from accidental taps.
 */
export function AudioPocketOverlay({ title, novelName, playing, onTogglePlay, onClose }: Props) {
  const [hint, setHint] = useState(false);
  const lastTap = useRef(0);
  const lockRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    let active = true;
    if (playing) startAudioKeepAlive();
    const requestLock = async () => {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock?.request || !active) return;
      try {
        lockRef.current = await nav.wakeLock.request("screen");
      } catch {
        /* unsupported or battery-saver mode */
      }
    };
    void requestLock();
    const onVisible = () => {
      if (document.visibilityState === "visible") void requestLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      void lockRef.current?.release().catch(() => undefined);
      lockRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (playing) startAudioKeepAlive();
  }, [playing]);

  const handleSurfaceTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 380) {
      onClose();
      return;
    }
    lastTap.current = now;
    setHint(true);
    window.setTimeout(() => setHint(false), 1800);
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Screen off audio mode"
      onClick={handleSurfaceTap}
      className="fixed inset-0 z-[120] flex select-none flex-col items-center justify-center bg-screen-off px-6 text-center text-foreground/40"
    >
      <Moon className="h-7 w-7 text-primary/40" />
      {novelName ? (
        <p className="mt-4 max-w-xs truncate text-xs uppercase tracking-[0.2em] text-foreground/35">
          {novelName}
        </p>
      ) : null}
      <p className="mt-1 line-clamp-2 max-w-xs text-sm text-foreground/45">{title}</p>
      <p className="mt-2 text-[11px] text-foreground/30">
        {playing ? "Screen off mode active — audio playing" : "Paused"}
      </p>
      {onTogglePlay ? (
        <button
          type="button"
          aria-label={playing ? "Pause audio" : "Play audio"}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePlay();
          }}
          className="mt-8 grid h-14 w-14 place-items-center rounded-full border border-foreground/15 text-foreground/45 transition hover:border-primary/40 hover:text-foreground/70"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
      ) : null}
      <p className="mt-10 text-xs text-foreground/35">
        {hint ? "Tap once more to wake screen" : "Double-tap anywhere to turn screen back on"}
      </p>
      <p className="mt-2 max-w-xs text-[11px] text-foreground/25">
        Keep this screen open instead of pressing the power button so audio does not pause.
      </p>
    </div>,
    document.body,
  );
}