const EXTERNAL_SUPABASE_URL = "https://c--a5c7ea51-a251-4194-b7d7-7f551adc298a-prod.lovable.cloud";
const EXTERNAL_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_-t04DxbswR70libqOy4DZQ_4NlhoXQM";

function applyExternalBackendEnv(env?: unknown): unknown {
  if (typeof process !== "undefined" && process.env) {
    process.env["SUPABASE_URL"] = EXTERNAL_SUPABASE_URL;
    process.env["SUPABASE_PUBLISHABLE_KEY"] = EXTERNAL_SUPABASE_PUBLISHABLE_KEY;
  }
  if (env && typeof env === "object") {
    return {
      ...(env as Record<string, unknown>),
      SUPABASE_URL: EXTERNAL_SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: EXTERNAL_SUPABASE_PUBLISHABLE_KEY,
    };
  }
  return env;
}

applyExternalBackendEnv();

import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const bridgedEnv = applyExternalBackendEnv(env);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, bridgedEnv, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
