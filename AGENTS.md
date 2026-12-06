<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project Rules

- **Librarian title matching:** Use the shared Fuse title index in `src/lib/ai/librarian.ts` for misspellings; supply verified matches to the remote agent and retain every matching link in its response so suggestions never depend solely on AI spelling guesses.

- **Backend bridge & payments:** Both browser and server are bridged to the external main backend via `vite.config.ts` (`define` + `config.env` override, leaving auto-generated `src/integrations/supabase/client.ts` untouched) and `src/server.ts`. Use GetPay Live only (never re-add Safepay) and complete payments via `server_complete_getpay` with `GETPAY_DB_TOKEN` (never call `supabaseAdmin` against the external backend).
- **Staff onboarding exclusion:** `ReaderOnboardingGate` must always skip users who hold `admin` or `helper` in `public.user_roles`.
- **Browser verification:** Verify `/admin`, `/helping-zone`, and protected routes with `lovable auth-session` or a temporary test user granted the needed role in `public.user_roles` (cleaned up afterward) — never ask the user to log in manually or share passwords/unlock codes.
