import { describe, expect, it } from "vitest";

// Run against Cloud with a temporary reader/owner session. Never store tokens.
const url = process.env["SUPABASE_URL"];
const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
const token = process.env["MEMBER_PRIVACY_TEST_TOKEN"];
const role = process.env["MEMBER_PRIVACY_TEST_ROLE"];

async function report(name: string, bearer?: string) {
  if (!url || !key) throw new Error("Cloud test settings are required");
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: "{}",
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

describe.runIf(Boolean(url && key && token && role))("owner-only member reports", () => {
  for (const name of ["get_member_counts", "get_reader_countries"]) {
    it(`${name} denies signed-out visitors`, async () => {
      const result = await report(name);
      expect(result.status).toBe(401);
      expect(result.body).toMatchObject({ code: "42501" });
    });

    it(`${name} only permits the owner, not readers or helpers`, async () => {
      const result = await report(name, token);
      if (role === "admin") {
        expect(result.status).toBe(200);
        expect(Array.isArray(result.body)).toBe(true);
      } else {
        expect(result.status).toBe(403);
        expect(result.body).toMatchObject({ code: "42501" });
      }
    });
  }
});
