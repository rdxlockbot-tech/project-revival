import { useSyncExternalStore } from "react";

/** The novel episode playing site-wide. One player lives in the root layout so navigating never stops it. */
export type PlaybackMode = "video" | "audio";

export type NowPlaying = {
  slug: string;
  index: number;
  epId: string;
  title: string;
  novelName: string;
  cover?: string | null;
} | null;

const MODE_KEY = "nf-player-mode";
let state: NowPlaying = null;
let slot: HTMLElement | null = null;
let mode: PlaybackMode = "video";
let pocketOpen = false;
let modeLoaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

function ensureModeLoaded() {
  if (modeLoaded || typeof window === "undefined") return;
  modeLoaded = true;
  try {
    const saved = window.localStorage.getItem(MODE_KEY);
    if (saved === "audio" || saved === "video") mode = saved;
  } catch {
    /* restricted storage */
  }
}

export const playEpisode = (next: NonNullable<NowPlaying>) => {
  state = next;
  emit();
};
export const stopPlayer = () => {
  state = null;
  pocketOpen = false;
  emit();
};
export const getNowPlaying = () => state;
export const getPlaybackMode = (): PlaybackMode => {
  ensureModeLoaded();
  return mode;
};
export const setPlaybackMode = (next: PlaybackMode) => {
  modeLoaded = true;
  const nextPocket = next === "video" ? false : pocketOpen;
  if (mode === next && pocketOpen === nextPocket) return;
  mode = next;
  pocketOpen = nextPocket;
  try {
    window.localStorage.setItem(MODE_KEY, next);
  } catch {
    /* restricted storage */
  }
  emit();
};
export const setPocketMode = (open: boolean) => {
  modeLoaded = true;
  const nextMode: PlaybackMode = open ? "audio" : mode;
  if (pocketOpen === open && mode === nextMode) return;
  pocketOpen = open;
  if (mode !== nextMode) {
    mode = nextMode;
    try {
      window.localStorage.setItem(MODE_KEY, nextMode);
    } catch {
      /* restricted storage */
    }
  }
  emit();
};
/** The novel page offers a box where the player docks; elsewhere it floats as a mini player. */
export const setPlayerSlot = (el: HTMLElement | null) => {
  if (slot !== el) {
    slot = el;
    emit();
  }
};

export const useNowPlaying = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
export const usePlayerSlot = () =>
  useSyncExternalStore(
    subscribe,
    () => slot,
    () => null,
  );
export const usePlaybackMode = () =>
  useSyncExternalStore(
    subscribe,
    () => getPlaybackMode(),
    () => "video" as PlaybackMode,
  );
export const usePocketMode = () =>
  useSyncExternalStore(
    subscribe,
    () => pocketOpen,
    () => false,
  );
