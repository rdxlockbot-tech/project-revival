/**
 * Keeps the phone screen from auto-locking while the in-app "Screen off" mode is open.
 * Uses the Screen Wake Lock API when available, and falls back to a tiny muted looping
 * video (the NoSleep technique) for phones/PWAs where Wake Lock is missing or refused.
 * The fallback video is muted, so it never steals audio focus from the novel player.
 */

type Sentinel = { release: () => Promise<void> };
type WakeLockNav = Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } };

let sentinel: Sentinel | null = null;
let video: HTMLVideoElement | null = null;
let active = false;

function ensureVideo(): HTMLVideoElement | null {
  if (typeof document === "undefined") return null;
  if (!video) {
    const el = document.createElement("video");
    el.muted = true;
    el.defaultMuted = true;
    el.loop = true;
    el.playsInline = true;
    el.setAttribute("playsinline", "");
    el.setAttribute("muted", "");
    el.setAttribute("aria-hidden", "true");
    el.style.cssText =
      "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:-1;";
    const webm = document.createElement("source");
    webm.src = "/media/keep-awake.webm";
    webm.type = "video/webm";
    const mp4 = document.createElement("source");
    mp4.src = "/media/keep-awake.mp4";
    mp4.type = "video/mp4";
    el.append(webm, mp4);
    document.body.appendChild(el);
    video = el;
  }
  return video;
}

function playFallbackVideo() {
  const el = ensureVideo();
  if (!el) return;
  try {
    const p = el.play();
    if (p && typeof p.catch === "function") void p.catch(() => undefined);
  } catch {
    /* ignore */
  }
}

async function requestLock() {
  if (!active || typeof navigator === "undefined") return;
  const nav = navigator as WakeLockNav;
  // Always run the muted video too: some phones grant Wake Lock but still dim/lock in PWAs.
  playFallbackVideo();
  if (!nav.wakeLock?.request || sentinel) return;
  try {
    sentinel = await nav.wakeLock.request("screen");
    const s = sentinel as Sentinel & { addEventListener?: (t: string, f: () => void) => void };
    s.addEventListener?.("release", () => {
      sentinel = null;
    });
  } catch {
    sentinel = null;
  }
}

function onVisibility() {
  if (document.visibilityState === "visible") void requestLock();
}

/** Call from a user tap (e.g. the Screen off button) so the fallback video may start. */
export function keepScreenAwake(): void {
  if (typeof document === "undefined") return;
  if (!active) {
    active = true;
    document.addEventListener("visibilitychange", onVisibility);
  }
  void requestLock();
}

export function releaseScreenAwake(): void {
  if (!active) return;
  active = false;
  if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
  void sentinel?.release().catch(() => undefined);
  sentinel = null;
  try {
    video?.pause();
  } catch {
    /* ignore */
  }
}
