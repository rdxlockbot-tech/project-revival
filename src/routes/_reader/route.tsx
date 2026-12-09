import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AnnouncementNotifier } from "@/components/announcements/AnnouncementNotifier";
import { ReaderOnboardingGate } from "@/components/site/ReaderOnboardingGate";

// Every reader page sits behind sign-in: the owner wants no browsing without an account.
// The session lives in the browser, so this layout cannot render on the server.
export const Route = createFileRoute("/_reader")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    let hasSession = false;
    try {
      const { data } = await supabase.auth.getSession();
      hasSession = Boolean(data.session);
    } catch {
      hasSession = false;
    }
    if (!hasSession) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
  component: () => (
    <>
      <Outlet />
      <ReaderOnboardingGate />
      <AnnouncementNotifier />
    </>
  ),
});
