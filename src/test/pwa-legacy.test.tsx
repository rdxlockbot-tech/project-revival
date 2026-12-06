import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useInstallApp } from "@/lib/pwa";

function InstallState() {
  const { installed } = useInstallApp();
  return <output>{installed ? "Installed" : "Not installed"}</output>;
}

const originalMatchMedia = window.matchMedia;

beforeEach(() => {
  Object.defineProperty(window.navigator, "standalone", { configurable: true, value: false });
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  delete (window.navigator as Navigator & { standalone?: boolean }).standalone;
});

describe("older iPhone and iPad browsers", () => {
  it("uses legacy media-query listeners to detect installation without crashing", async () => {
    const media = {
      matches: false,
      media: "(display-mode: standalone)",
      addListener: vi.fn(),
      removeListener: vi.fn(),
    };
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => media),
    });

    render(<InstallState />);
    expect(screen.getByText("Not installed")).toBeInTheDocument();
    await waitFor(() => expect(media.addListener).toHaveBeenCalledOnce());

    media.matches = true;
    act(() => media.addListener.mock.calls[0]?.[0]());
    expect(await screen.findByText("Installed")).toBeInTheDocument();
  });
});
