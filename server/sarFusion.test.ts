import { describe, expect, it } from "vitest";
import { fuseSarWithAis, haversineNm, isValidCoordinate } from "./sarFusion";

describe("SAR/AIS fusion", () => {
  it("rejects invalid or zero GPS coordinates", () => {
    expect(isValidCoordinate(5.25, -3.85)).toBe(true);
    expect(isValidCoordinate("NaN", -3.85)).toBe(false);
    expect(isValidCoordinate(0, -3.85)).toBe(false);
    expect(isValidCoordinate(95, -3.85)).toBe(false);
  });

  it("matches a nearby AIS position and marks an unmatched SAR echo", () => {
    const now = Date.now();
    const result = fuseSarWithAis([
      { id: "near", latitude: 5.25, longitude: -3.85, timestamp: now, confidence: 0.9, source: "sentinel-1" },
      { id: "far", latitude: 6.5, longitude: 1.1, timestamp: now, confidence: 0.8, source: "sentinel-1" },
    ], [{ mmsi: "123456789", latitude: 5.251, longitude: -3.851, timestamp: now, speedKnots: 8 }]);

    expect(result[0]?.status).toBe("matched");
    expect(result[0]?.nearestMmsi).toBe("123456789");
    expect(result[1]?.status).toBe("ghost-candidate");
    expect(haversineNm({ latitude: 5.25, longitude: -3.85 }, { latitude: 5.25, longitude: -3.85 })).toBe(0);
  });
});
