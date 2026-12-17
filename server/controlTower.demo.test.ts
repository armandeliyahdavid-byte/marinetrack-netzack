import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const controlTowerPath = resolve(process.cwd(), "client/public/bess-marine-control-tower.html");
const controlTower = readFileSync(controlTowerPath, "utf8");

describe("BESS Marine Control Tower demo", () => {
  it("contient les hubs, le mode démonstration et les contrôles de flotte", () => {
    expect(controlTower).toContain("BESS MARINE");
    expect(controlTower).toContain("MODE DÉMONSTRATION");
    expect(controlTower).toContain("ABIDJAN");
    expect(controlTower).toContain("POINTE-NOIRE");
    expect(controlTower).toContain("SAN-PÉDRO");
    expect(controlTower).toContain('data-focus="sanpedro"');
    expect(controlTower).toContain("sanpedro:[4.7484,-6.6358]");
    expect(controlTower).toContain("GLOBAL WORLD MAP");
    expect(controlTower).toContain("const referenceMap = new Image();");
    expect(controlTower).toContain("function drawLand(){");
    expect(controlTower).toContain("Lancer un ravitaillement");
    expect(controlTower).toContain("Hub BESS · San-Pédro");
    expect(controlTower).toContain('id="sanPedroFleet"');
    expect(controlTower).toContain('id="sanPedroSpeed"');
    expect(controlTower).toContain('id="fpsStat"');
    expect(controlTower).toContain('id="shipCount"');
    expect(controlTower).toContain('id="transitSpeed"');
    expect(controlTower).toContain('id="routeSpeed"');
    expect(controlTower).toContain('id="routeSpeedValue"');
    expect(controlTower).toContain('id="hubTooltip"');
    expect(controlTower).toContain("showHubTooltip");
    expect(controlTower).toContain("OPÉRATIONNEL");
    expect(controlTower).toContain("ctx.shadowBlur=glow");
    expect(controlTower).toContain("ctx.fillRect(2,-2,2,1.5)");
    expect(controlTower).toContain("ctx.lineTo(52,-13)");
  });

  it("reste autonome et ne contient aucun secret ni appel réseau", () => {
    expect(controlTower).not.toMatch(/AISSTREAM_API_KEY|MYSHIPTRACKING_API_KEY|NVIDIA_API_KEY/);
    expect(controlTower).not.toMatch(/supabase\.co|fetch\s*\(|XMLHttpRequest|WebSocket/);
    expect(controlTower).toContain("données fictives");
    expect(controlTower).toContain("ne représentent pas des positions AIS réelles");
    expect(controlTower).toContain("Math.min(window.devicePixelRatio||1,2)");
  });
});
