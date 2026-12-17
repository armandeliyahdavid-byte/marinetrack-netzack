import { describe, expect, it } from "vitest";
import { isCountableVessel } from "./vesselIdentity";

describe("AIS vessel identity", () => {
  it("excludes a known fixed pontoon or station MMSI", () => {
    expect(isCountableVessel({ mmsi: "999909999", name: "MOC JETTY OFFICE" })).toBe(false);
  });

  it("excludes fixed equipment names even when the MMSI is otherwise valid", () => {
    expect(isCountableVessel({ mmsi: "636123456", name: "JETTY STATION" })).toBe(false);
  });

  it("keeps a real vessel with a valid MMSI", () => {
    expect(isCountableVessel({ mmsi: "636123456", name: "MV ATLANTIC DAWN" })).toBe(true);
  });
});
