import { describe, expect, it } from "vitest";
import { filterVessels, formatCoord, pointeNoireRegister, trackingSources, vesselTypes, vessels } from "../client/src/lib/marinetrack";

describe("MarineTrack vessel catalog", () => {
  it("defines the ten requested vessel types with visual metadata", () => {
    expect(vesselTypes).toHaveLength(10);
    expect(new Set(vesselTypes.map((type) => type.id)).size).toBe(10);
    expect(vesselTypes.every((type) => type.color.startsWith("#") && type.icon)).toBe(true);
  });

  it("filters by category and vessel name or MMSI", () => {
    expect(filterVessels(["tanker"], "")).toHaveLength(2);
    expect(filterVessels(vesselTypes.map((type) => type.id), "atlantic")[0]?.mmsi).toBe("636019842");
    expect(filterVessels(vesselTypes.map((type) => type.id), "636021507")[0]?.name).toBe("GULF TRADER");
    expect(filterVessels(["tanker"], "MSC")).toHaveLength(0);
  });

  it("keeps demo coordinates formatted for the West Africa map", () => {
    expect(vessels).toHaveLength(12);
    expect(formatCoord(5.28, "N", "S")).toBe("5.28° N");
    expect(formatCoord(-4.02, "E", "W")).toBe("4.02° W");
  });

  it("keeps MyShipTracking explicitly secondary and best-effort", () => {
    const source = trackingSources.find((item) => item.id === "myshiptracking");
    expect(source?.role).toBe("secondary");
    expect(source?.status).toBe("best-effort");
    expect(source?.note).toMatch(/sans API officielle/i);
    expect(source?.url).toContain("myshiptracking.com");
  });

  it("excludes expired ETA entries and marks remaining rows as register data", () => {
    expect(pointeNoireRegister).toHaveLength(4);
    expect(pointeNoireRegister.filter((vessel) => vessel.state === "moored")).toHaveLength(3);
    expect(pointeNoireRegister.filter((vessel) => vessel.state === "expected")).toHaveLength(1);
    expect(pointeNoireRegister.some((vessel) => vessel.mmsi === "210639000")).toBe(false);
    expect(pointeNoireRegister.every((vessel) => vessel.source === "register")).toBe(true);
  });
});
