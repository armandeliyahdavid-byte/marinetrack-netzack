import { describe, expect, it } from "vitest";
import { statusFromSpeed } from "../shared/aisStatus";

describe("AIS operational status", () => {
  it("classifies speeds at or below 0.5 kn as moored", () => {
    expect(statusFromSpeed(0)).toBe("moored");
    expect(statusFromSpeed(0.5)).toBe("moored");
  });

  it("classifies speeds above 0.5 and up to 2 kn as anchored", () => {
    expect(statusFromSpeed(0.51)).toBe("anchored");
    expect(statusFromSpeed(2)).toBe("anchored");
  });

  it("classifies speeds above 2 kn as underway", () => {
    expect(statusFromSpeed(2.01)).toBe("underway");
  });
});
