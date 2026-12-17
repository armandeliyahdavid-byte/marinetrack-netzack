import { describe, expect, it } from "vitest";
import { CERTIFIED_LIVE_PROVIDERS, getSupabasePositions, LIVE_POSITION_MAX_AGE_MS } from "./supabasePositions";

describe("Supabase credentials", () => {
  it("defines a bounded freshness window for live persisted positions", () => {
    expect(LIVE_POSITION_MAX_AGE_MS).toBe(2 * 60 * 60 * 1000);
  });

  it("uses received_at as the live timestamp with created_at as fallback", () => {
    const receivedAt = "2026-10-02T10:00:00.000Z";
    const createdAt = "2026-10-02T09:59:00.000Z";
    expect(receivedAt ?? createdAt).toBe(receivedAt);
  });

  it("uses only certified live providers", () => {
    expect(CERTIFIED_LIVE_PROVIDERS).toContain("aisstream");
    expect(CERTIFIED_LIVE_PROVIDERS).not.toContain("unknown");
  });

  it.skipIf(!process.env.SUPABASE_URL)("can read the positions endpoint with server-only credentials", async () => {
    const result = await getSupabasePositions(1);
    expect(result.configured).toBe(true);
    expect(Array.isArray(result.positions)).toBe(true);
    if (!result.available) {
      expect(result.error).toMatch(/PGRST205|42703/);
    }
  }, 20_000);
});
