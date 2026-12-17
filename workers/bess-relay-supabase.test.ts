import { describe, expect, it } from "vitest";
import { normalizeArrival, rowsFromRelay } from "./bess-relay-supabase";

describe("pont relais BESS -> ais_positions", () => {
  it("normalise une arrivée Wingo Abidjan", () => {
    const r = normalizeArrival({ mmsi: 636019842, name: "TEST", zone: "Abidjan", lat: 5.29, lon: -4.02, sog: 11, cog: 278, at: "2026-12-16T10:00:00Z", origin: "wingo" });
    expect(r).toMatchObject({ mmsi: "636019842", port: "abidjan", provider: "wingo", src: "terrestrial" });
  });
  it("étiquette Pelyr et Pointe-Noire", () => {
    const r = normalizeArrival({ mmsi: "256909000", zone: "Pointe-Noire", lat: -4.78, lon: 11.86, origin: "alerte_pelyr" });
    expect(r).toMatchObject({ port: "pointe-noire", provider: "pelyr" });
  });
  it("rejette MMSI invalide et coordonnées nulles", () => {
    expect(normalizeArrival({ mmsi: 123, lat: 5, lon: -4 })).toBeNull();
    expect(normalizeArrival({ mmsi: "636019842", lat: 0, lon: 0 })).toBeNull();
  });
  it("déduplique et ignore les entrées cassées", () => {
    const a = { mmsi: "636019842", zone: "Abidjan", lat: 5.29, lon: -4.02, at: "2026-12-16T10:00:00Z", origin: "wingo" };
    expect(rowsFromRelay({ arrivals: [a, a, { mmsi: "x" }] })).toHaveLength(1);
    expect(rowsFromRelay({})).toEqual([]);
  });
});
