import { describe, expect, it } from "vitest";
import { validateMyshipApiKey } from "./myshipTracking";

describe("MyShipTracking integration", () => {
  it("reports the configured server key without requiring a live provider response", async () => {
    const result = await validateMyshipApiKey();
    expect(typeof result.configured).toBe("boolean");
    expect(typeof result.valid).toBe("boolean");
    expect(result.status === null || typeof result.status === "number").toBe(true);
  }, 20_000);
});
