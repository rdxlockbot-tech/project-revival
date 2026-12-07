import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SitePlayer } from "@/components/player/SitePlayer";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  error: undefined as undefined | (() => void),
  ready: undefined as undefined | (() => void),
  stateChange: undefined as undefined | ((e: { data: number }) => void),
  playVideo: vi.fn(),
  pauseVideo: vi.fn(),
  playerState: -1,
}));

vi.mock("@/components/player/youtube-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/player/youtube-api")>()),
  createEmbedPlayer: mocks.create,
}));

type EmbedEvents = {
  onReady(): void;
  onStateChange(e: { data: number }): void;
  onError(): void;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  mocks.error = undefined;
  mocks.ready = undefined;
  mocks.stateChange = undefined;
  mocks.playerState = -1;
  mocks.create.mockImplementation(
    (_host: HTMLElement, _videoId: string, _domain: string, events: EmbedEvents) => {
      mocks.error = events.onError;
      mocks.ready = events.onReady;
      mocks.stateChange = events.onStateChange;
      return {
        playVideo: mocks.playVideo,
        pauseVideo: mocks.pauseVideo,
        seekTo: vi.fn(),
        getCurrentTime: () => 0,
        getDuration: () => 0,
        getPlayerState: () => mocks.playerState,
        mute: vi.fn(),
        unMute: vi.fn(),
        isMuted: () => false,
        setVolume: vi.fn(),
        getVolume: () => 100,
        setPlaybackRate: vi.fn(),
        destroy: vi.fn(),
      };
    },
  );
});

afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

describe("video player recovery", () => {
  it("creates a fresh player when the reader retries after a connection failure", async () => {
    render(<SitePlayer videoId="hKBrXDgq6HM" title="Man Yaram" />);
    expect(mocks.create).toHaveBeenCalledOnce();

    act(() => mocks.error?.());
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    act(() => mocks.error?.());
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(3));
    expect(mocks.create.mock.calls[2]?.[2]).toBe("https://www.youtube-nocookie.com");
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("switches between video and audio mode and opens the screen-off dark overlay", () => {
    const onModeChange = vi.fn();
    const { rerender } = render(
      <SitePlayer
        videoId="hKBrXDgq6HM"
        title="Episode 1"
        novelName="Man Yaram"
        mode="video"
        onModeChange={onModeChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch to audio mode" }));
    expect(onModeChange).toHaveBeenCalledWith("audio");

    rerender(
      <SitePlayer
        videoId="hKBrXDgq6HM"
        title="Episode 1"
        novelName="Man Yaram"
        mode="audio"
        onModeChange={onModeChange}
      />,
    );

    expect(screen.getByLabelText("Audio listening mode")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /screen off/i }));
    const overlay = screen.getByRole("dialog", { name: "Screen off audio mode" });
    expect(overlay).toBeInTheDocument();

    // Double-tap exits the screen-off overlay cleanly.
    fireEvent.click(overlay);
    fireEvent.click(overlay);
    expect(screen.queryByRole("dialog", { name: "Screen off audio mode" })).not.toBeInTheDocument();
  });

  it("keeps resuming audio when backgrounded even after YouTube fires PAUSED, unless user paused", () => {
    vi.useFakeTimers();
    try {
      render(
        <SitePlayer
          videoId="hKBrXDgq6HM"
          title="Episode 1"
          novelName="Man Yaram"
          mode="audio"
        />,
      );
      act(() => {
        mocks.ready?.();
        mocks.playerState = 1;
        mocks.stateChange?.({ data: 1 });
      });
      mocks.playVideo.mockClear();

      // Simulate switching apps / screen lock: document becomes hidden and YouTube emits PAUSED (2).
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
        mocks.playerState = 2;
        mocks.stateChange?.({ data: 2 });
      });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(mocks.playVideo).toHaveBeenCalled();

      // Returning to visible resumes immediately if still paused.
      mocks.playVideo.mockClear();
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(mocks.playVideo).toHaveBeenCalledTimes(1);

      // If the reader explicitly pauses, hiding the tab must NOT auto-resume.
      act(() => {
        mocks.playerState = 1;
        mocks.stateChange?.({ data: 1 });
      });
      fireEvent.click(screen.getAllByRole("button", { name: "Pause" })[0]!);
      mocks.playVideo.mockClear();
      mocks.playerState = 2;
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
        vi.advanceTimersByTime(1500);
      });
      expect(mocks.playVideo).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      vi.useRealTimers();
    }
  });
});
