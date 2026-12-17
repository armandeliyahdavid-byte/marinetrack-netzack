import { describe, expect, it } from "vitest";
import { detectAisAlerts } from "./riskPersistence";

describe("AIS alert scope", () => {
  it("never creates an alert for an offshore vessel", () => {
    const now = Date.parse("2026-10-08T22:00:00.000Z");
    const result = detectAisAlerts([{
      mmsi: "636123458",
      ship_name: "GULF OF GUINEA STAR",
      latitude: 6.115,
      longitude: -4.315,
      sog: 9.2,
      cog: 180,
      ts: "2026-10-08T20:00:00.000Z",
      received_at: "2026-10-08T20:00:00.000Z",
    }], now);

    expect(result.latestCount).toBe(1);
    expect(result.detections).toHaveLength(0);
  });

  it("still detects a monitored-port speed violation", () => {
    const result = detectAisAlerts([{
      mmsi: "636123457",
      ship_name: "COTE D IVOIRE EXPRESS",
      latitude: 5.27,
      longitude: -4.055,
      sog: 15.4,
      cog: 248,
      ts: "2026-10-08T22:00:00.000Z",
      received_at: "2026-10-08T22:00:00.000Z",
    }], Date.parse("2026-10-08T22:01:00.000Z"));

    expect(result.detections.map((alert) => alert.alert_type)).toContain("excessive_speed");
  });
});
