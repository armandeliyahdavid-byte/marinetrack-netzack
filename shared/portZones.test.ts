import { describe, expect, it } from "vitest";
import { classifyPortZone, isWithinMonitoringBbox } from "./portZones";

describe("zones AIS surveillées", () => {
  it("classe les positions par coordonnées et non par une valeur de port persistée", () => {
    expect(classifyPortZone(5.255, -4.02)).toBe("abidjan");
    expect(classifyPortZone(-4.78, 11.865)).toBe("pointe-noire");
    expect(classifyPortZone(4.7483699, -6.6357778)).toBe("san-pedro");
    expect(classifyPortZone(4.694, 7.158)).toBe("offshore");
  });

  it("conserve la BBOX étendue du Golfe de Guinée", () => {
    expect(isWithinMonitoringBbox(5.255, -4.02)).toBe(true);
    expect(isWithinMonitoringBbox(-4.78, 11.865)).toBe(true);
    expect(isWithinMonitoringBbox(4.7483699, -6.6357778)).toBe(true);
    expect(isWithinMonitoringBbox(30, 2)).toBe(false);
  });
});
