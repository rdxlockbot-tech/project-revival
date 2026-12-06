import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReaderOnboardingGate } from "@/components/site/ReaderOnboardingGate";

const mocks = vi.hoisted(() => ({
  onboarding: null as { q1: string | null; channels_joined_at: string | null } | null,
  roles: [] as { role: string }[],
  rpc: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: "reader-1" } } })),
    },
    from: (table: string) =>
      table === "user_roles"
        ? {
            select: () => ({
              eq: () => ({ in: async () => ({ data: mocks.roles, error: null }) }),
            }),
          }
        : {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: mocks.onboarding, error: null }),
              }),
            }),
          },
    rpc: mocks.rpc,
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.onboarding = null;
  mocks.roles = [];
  mocks.rpc.mockResolvedValue({ error: null });
});

afterEach(cleanup);

describe("optional reader onboarding", () => {
  it("lets readers dismiss security questions with Remind me later without saving answers", async () => {
    render(<ReaderOnboardingGate />);

    fireEvent.click(await screen.findByRole("button", { name: "Remind me later" }));

    expect(screen.queryByRole("dialog", { name: "Account setup" })).not.toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("continues without YouTube or WhatsApp clicks and does not mark channels joined", async () => {
    mocks.onboarding = { q1: "A saved question", channels_joined_at: null };
    render(<ReaderOnboardingGate />);

    const continueButton = await screen.findByRole("button", { name: "Continue to the library" });
    expect(continueButton).toBeEnabled();
    fireEvent.click(continueButton);

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Account setup" })).not.toBeInTheDocument(),
    );
    expect(mocks.rpc).not.toHaveBeenCalledWith("mark_channels_joined");
  });

  it("never shows onboarding popups to owner (admin) accounts", async () => {
    mocks.roles = [{ role: "admin" }];
    render(<ReaderOnboardingGate />);

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Account setup" })).not.toBeInTheDocument();
    });
  });

  it("never shows onboarding popups to helper accounts", async () => {
    mocks.roles = [{ role: "helper" }];
    render(<ReaderOnboardingGate />);

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Account setup" })).not.toBeInTheDocument();
    });
  });
});
