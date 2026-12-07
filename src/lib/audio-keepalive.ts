/**
 * Plays a tiny silent WAV loop on a native <audio> element while Audio mode is active.
 * Mobile browsers ignore parent-page Media Session controls and suspend background JS
 * when only a cross-origin YouTube iframe is playing; an active native <audio> session
 * registers lock-screen / notification controls and keeps audio focus alive.
 */

let audioEl: HTMLAudioElement | null = null;
let blobUrl: string | null = null;

function buildSilentWavUrl(): string | null {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const sampleRate = 8000;
  const dataSize = sampleRate * 2; // 2 seconds of unsigned 8-bit mono silence
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  // Unsigned 8-bit PCM silence is 0x80 (128).
  new Uint8Array(buf, 44).fill(0x80);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

function ensureAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!audioEl) {
    if (!blobUrl) blobUrl = buildSilentWavUrl();
    if (!blobUrl) return null;
    const el = new Audio(blobUrl);
    el.loop = true;
    el.preload = "auto";
    el.setAttribute("playsinline", "");
    // Keep volume non-zero so mobile OS does not ignore muted media for Media Session;
    // the PCM samples themselves are exact digital silence (0x80).
    el.volume = 0.01;
    audioEl = el;
  }
  return audioEl;
}

/**
 * iPhone/iPad Safari lets only one page media session own the speaker: starting this
 * silent <audio> there can pause the YouTube novel itself, so it is skipped on iOS.
 */
export function isAppleMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

export function startAudioKeepAlive(): void {
  if (isAppleMobile()) return;
  const el = ensureAudio();
  if (!el) return;
  try {
    if (!el.paused) return;
    const p = el.play();
    if (p && typeof p.catch === "function") void p.catch(() => undefined);
  } catch {
    /* autoplay or unsupported environment */
  }
}

export function stopAudioKeepAlive(): void {
  if (!audioEl) return;
  try {
    if (audioEl.paused) return;
    audioEl.pause();
  } catch {
    /* ignore */
  }
}