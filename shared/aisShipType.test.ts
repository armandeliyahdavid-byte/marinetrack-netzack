import { describe, expect, it } from "vitest";
import { classifyAisShipType } from "./aisShipType";

describe("AIS ShipType classification", () => {
  it.each([
    [80, "tanker"],
    [70, "cargo"],
    [72, "cargo"],
    [60, "passenger"],
    [30, "fishing"],
    [35, "military"],
    [36, "yacht"],
    [37, "yacht"],
    [50, "service"],
    [52, "service"],
    [40, "service"],
    [21, "tugboat"],
  ] as const)("maps AIS code %s to %s", (code, expected) => {
    expect(classifyAisShipType(code)).toBe(expected);
  });

  it("returns other for absent or invalid values", () => {
    expect(classifyAisShipType(undefined)).toBe("other");
    expect(classifyAisShipType(999)).toBe("other");
  });
});
