import { describe, expect, it } from "vitest";

describe("Supabase production Bess Marine Track", () => {
  it.skipIf(!process.env.SUPABASE_URL)("expose ais_positions avec la configuration de production", async () => {
    const baseUrl = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";

    expect(baseUrl).toMatch(/^https:\/\/[a-z0-9-]+\.supabase\.co$/);
    expect(key, "SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_ANON_KEY est requis pour ce test").toBeTruthy();

    const response = await fetch(`${baseUrl}/rest/v1/ais_positions?select=id&limit=1`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });

    expect([200, 206]).toContain(response.status);
  }, 30_000);
});
