import { describe, expect, it } from "vitest";
import { classifyMonitoringZone, classifyPortPosition, isWithinMonitoringBbox } from "./aisPortTracker";

describe("live Pointe-Noire AIS classification", () => {
  it("classifies slow positions near the port as moored or anchored", () => {
    const moored = classifyPortPosition({ mmsi: "1", latitude: -4.78, longitude: 11.86, speedKnots: 0.2, lastSeen: Date.now() });
    const anchored = classifyPortPosition({ mmsi: "2", latitude: -4.80, longitude: 11.90, speedKnots: 1.2, lastSeen: Date.now() });
    expect(moored?.state).toBe("moored");
    expect(anchored?.state).toBe("anchored");
  });

  it("ignores fast or distant positions", () => {
    expect(classifyPortPosition({ mmsi: "3", latitude: -4.78, longitude: 11.86, speedKnots: 8, lastSeen: Date.now() })).toBeNull();
    expect(classifyPortPosition({ mmsi: "4", latitude: 5.25, longitude: -3.85, speedKnots: 0, lastSeen: Date.now() })).toBeNull();
  });

  it("accepts the five configured BBOXes and rejects positions outside their union", () => {
    expect(isWithinMonitoringBbox(14.72, -17.46)).toBe(true);
    expect(isWithinMonitoringBbox(5.25, -3.95)).toBe(true);
    expect(isWithinMonitoringBbox(-4.78, 11.86)).toBe(true);
    expect(isWithinMonitoringBbox(4.85, 2.0)).toBe(true);
    expect(isWithinMonitoringBbox(16, -17.46)).toBe(false);
    expect(isWithinMonitoringBbox(5.25, -19.0)).toBe(false);
  });

  it("classifies Dakar and Pointe-Noire with explicit port BBOXes", () => {
    expect(classifyMonitoringZone(14.72, -17.46)).toBe("dakar");
    expect(classifyMonitoringZone(-4.78, 11.86)).toBe("pointe-noire");
    expect(classifyMonitoringZone(15.2, -17.46)).toBe("offshore");
  });
});
