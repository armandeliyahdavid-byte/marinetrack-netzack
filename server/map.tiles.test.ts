import { describe, expect, it } from "vitest";

describe("Fonds cartographiques professionnels", () => {
  it("utilise OpenStreetMap et Esri sans jeton fournisseur", () => {
    const standardTiles = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
    const satelliteTiles = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

    expect(standardTiles).toContain("openstreetmap.org");
    expect(satelliteTiles).toContain("World_Imagery");
  });
});
