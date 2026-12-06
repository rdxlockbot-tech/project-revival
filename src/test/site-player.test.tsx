import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SitePlayer } from "@/components/player/SitePlayer";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  error: undefined as undefined | (() => void),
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
  mocks.error = undefined;
  mocks.create.mockImplementation(
    (_host: HTMLElement, _videoId: string, _domain: string, events: EmbedEvents) => {
      mocks.error = events.onError;
      return {
        playVideo: vi.fn(),
        pauseVideo: vi.fn(),
        seekTo: vi.fn(),
        getCurrentTime: () => 0,
        getDuration: () => 0,
        getPlayerState: () => -1,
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
});
