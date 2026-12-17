import assert from "node:assert/strict";
import { normalizeVessel, rowsFromPayload, ZONES } from "../workers/vesselapi-supabase";

const abidjan = ZONES.find((zone) => zone.port === "abidjan")!;
const pointeNoire = ZONES.find((zone) => zone.port === "pointe-noire")!;

const mockPayload = {
  vessels: [
    {
      mmsi: "636019842",
      vessel_name: "DEMO ABIDJAN",
      latitude: 5.29,
      longitude: -4.02,
      sog: 11.4,
      cog: 278,
      timestamp: "2026-10-09T20:00:00Z",
    },
    {
      properties: { MMSI: "227881420", name: "DEMO ABIDJAN ASSIST", speed: 0.4, course: 188 },
      geometry: { coordinates: [-4.01, 5.31] },
    },
    {
      mmsi: "256909000",
      name: "DEMO POINTE-NOIRE",
      lat: -4.78,
      lon: 11.86,
      sog: 0.2,
      cog: 90,
    },
    {
      mmsi: "000000000",
      name: "INVALID MMSI",
      latitude: 5.30,
      longitude: -4.00,
    },
    {
      mmsi: "636019843",
      name: "OUTSIDE TARGET ZONE",
      latitude: 7.0,
      longitude: -4.0,
    },
  ],
};

const rows = rowsFromPayload(mockPayload);
assert.equal(rows.length, 5, "Le payload mock doit contenir cinq entrées brutes");

const abidjanRows = rows
  .map((row) => normalizeVessel(row, abidjan))
  .filter((row): row is NonNullable<typeof row> => Boolean(row));
const pointeNoireRows = rows
  .map((row) => normalizeVessel(row, pointeNoire))
  .filter((row): row is NonNullable<typeof row> => Boolean(row));

assert.equal(abidjanRows.length, 2, "Deux navires valides doivent être classés à Abidjan");
assert.equal(pointeNoireRows.length, 1, "Un navire valide doit être classé à Pointe-Noire");
assert.equal(abidjanRows[0]?.provider, "vesselapi");
assert.equal(abidjanRows[0]?.src, "terrestrial");
assert.equal(abidjanRows[0]?.port, "abidjan");
assert.equal(abidjanRows[0]?.sog, 11.4);
assert.equal(abidjanRows[1]?.name, "DEMO ABIDJAN ASSIST");
assert.equal(pointeNoireRows[0]?.port, "pointe-noire");
assert.equal(pointeNoireRows[0]?.sog, 0.2);

assert.equal(normalizeVessel(rows[3]!, abidjan), null, "Un MMSI nul doit être rejeté");
assert.equal(normalizeVessel(rows[4]!, abidjan), null, "Une position hors zone doit être rejetée");

console.log(JSON.stringify({
  ok: true,
  mode: "mock",
  rawRows: rows.length,
  accepted: abidjanRows.length + pointeNoireRows.length,
  rejected: 2,
  byZone: { abidjan: abidjanRows.length, "pointe-noire": pointeNoireRows.length },
  supabaseTarget: "public.ais_positions",
}, null, 2));
