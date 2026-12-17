import { describe, expect, it } from "vitest";
import { mergePositions, normalizeRelayArrival, positionsFromRelay, relayUrl } from "./bessRelay";

const now = new Date().toISOString();
describe("relais BESS direct (sans Supabase)", () => {
  it("normalise un navire Wingo Pointe-Noire réel", () => {
    const p = normalizeRelayArrival({ mmsi: 563059200, name: "MAERSK HERRERA", zone: "Pointe-Noire", category: "cargo", subtype: 71, destination: "CIABJ>CGPNR", at: now, lat: -4.7428245, lon: 11.7388068, sog: 0, cog: 160, origin: "wingo" });
    expect(p).toMatchObject({ mmsi: "563059200", port: "pointe-noire", provider: "wingo", vesselType: "cargo", shipType: 71, isDemo: false });
  });
  it("mappe tug/high_speed et Abidjan", () => {
    expect(normalizeRelayArrival({ mmsi: "636019842", zone: "Abidjan", category: "tug", at: now, lat: 5.29, lon: -4.02 })?.vesselType).toBe("tugboat");
    expect(normalizeRelayArrival({ mmsi: "636019843", zone: "Abidjan", category: "high_speed", at: now, lat: 5.29, lon: -4.02 })?.vesselType).toBe("service");
  });
  it("rejette invalides et signaux > 24 h", () => {
    expect(normalizeRelayArrival({ mmsi: 123, lat: 5, lon: -4, at: now })).toBeNull();
    expect(normalizeRelayArrival({ mmsi: "636019842", lat: 0, lon: 0, at: now })).toBeNull();
    expect(normalizeRelayArrival({ mmsi: "636019842", lat: 5, lon: -4, at: new Date(Date.now() - 25 * 3600e3).toISOString() })).toBeNull();
  });
  it("déduplique par MMSI et expose les métadonnées", () => {
    const a = { mmsi: "636019842", name: "A", zone: "Abidjan", at: now, lat: 5.29, lon: -4.02, origin: "wingo" };
    const { positions, meta } = positionsFromRelay({ updated: now, creditsRemaining: "125", zones: { Abidjan: { count: 47, cacheAgeMin: 347 } }, arrivals: [a, a, { mmsi: "x" }] });
    expect(positions).toHaveLength(1);
    expect(meta).toMatchObject({ available: true, creditsRemaining: "125", zones: { Abidjan: { count: 47, cacheAgeMin: 347 } } });
  });
  it("ne demande jamais refresh=1", () => {
    expect(relayUrl()).not.toContain("refresh");
  });
  it("fusionne relais + Supabase, plus récent gagne", () => {
    const relay = positionsFromRelay({ arrivals: [{ mmsi: "636019842", name: "RELAIS", zone: "Abidjan", at: now, lat: 5.3, lon: -4.0 }] }).positions;
    const old = [{ ...relay[0], name: "SUPABASE", ts: new Date(Date.now() - 3600e3).toISOString() }];
    expect(mergePositions(relay, old)[0].name).toBe("RELAIS");
    expect(mergePositions([], old)).toHaveLength(1);
  });
});
