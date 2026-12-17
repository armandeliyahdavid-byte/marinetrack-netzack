import "dotenv/config";

/**
 * Pont BESS MARINE -> MarineTrack.
 * Lit le relais AIS déjà déployé (Wingo primaire + alertes Pelyr, cache 6 h)
 * et écrit les positions validées dans public.ais_positions (Supabase).
 * Ne demande JAMAIS ?refresh=1 : aucun crédit Wingo n'est dépensé ici,
 * le relais sert son cache. Attribution Wingo/Pelyr conservée via provider.
 */
export type RelayArrival = Record<string, unknown>;
export type PositionRow = {
  mmsi: string; vessel_name: string | null; ship_name: string | null;
  latitude: number; longitude: number; sog: number | null; cog: number | null;
  heading: number | null; nav_status: number | null;
  src: "terrestrial"; provider: string; port: "abidjan" | "pointe-noire" | "offshore"; ts: string;
};

const RELAY_URL = process.env.BESS_RELAY_URL ?? "https://bess-pelyr.armandeliyahdavid.workers.dev/";
const SUPABASE_URL = process.env.SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const INTERVAL_MS = Number(process.env.BESS_RELAY_INTERVAL_MS ?? 1_800_000); // 30 min
const MOCK = process.env.BESS_RELAY_MOCK === "1";

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
export function portOf(zone: unknown, lat: number, lon: number): PositionRow["port"] {
  const z = String(zone ?? "").toLowerCase();
  if (z.includes("abidjan")) return "abidjan";
  if (z.includes("pointe")) return "pointe-noire";
  if (lat >= 4.8 && lat <= 5.8 && lon >= -4.8 && lon <= -3.2) return "abidjan";
  if (lat >= -5.5 && lat <= -4.2 && lon >= 11.2 && lon <= 12.5) return "pointe-noire";
  return "offshore";
}
export function normalizeArrival(a: RelayArrival): PositionRow | null {
  const mmsi = String(a.mmsi ?? "").trim();
  const lat = num(a.lat ?? a.latitude), lon = num(a.lon ?? a.longitude);
  if (!/^\d{9}$/.test(mmsi) || mmsi === "000000000") return null;
  if (lat === null || lon === null || lat === 0 || lon === 0) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const sog = num(a.sog), cog = num(a.cog);
  const tsRaw = Date.parse(String(a.at ?? a.ts ?? ""));
  const origin = String(a.origin ?? "wingo").toLowerCase();
  return {
    mmsi,
    vessel_name: a.name ? String(a.name).trim() : null,
    ship_name: a.name ? String(a.name).trim() : null,
    latitude: lat, longitude: lon,
    sog: sog !== null && sog >= 0 && sog <= 102.3 ? sog : null,
    cog: cog !== null && cog >= 0 && cog <= 360 ? cog : null,
    heading: null,
    nav_status: num(a.navStatus ?? a.nav_status),
    src: "terrestrial",
    provider: origin.includes("pelyr") ? "pelyr" : "wingo",
    port: portOf(a.zone, lat, lon),
    ts: Number.isFinite(tsRaw) ? new Date(tsRaw).toISOString() : new Date().toISOString(),
  };
}
export function rowsFromRelay(payload: unknown): PositionRow[] {
  const arrivals = (payload as { arrivals?: unknown })?.arrivals;
  if (!Array.isArray(arrivals)) return [];
  const seen = new Set<string>(); const rows: PositionRow[] = [];
  for (const a of arrivals as RelayArrival[]) {
    const r = normalizeArrival(a);
    if (!r) continue;
    const k = `${r.mmsi}|${r.port}|${r.ts}`;
    if (seen.has(k)) continue;
    seen.add(k); rows.push(r);
  }
  return rows;
}
async function runOnce(): Promise<number> {
  const payload = MOCK
    ? { arrivals: [{ mmsi: 636019842, name: "DEMO", zone: "Abidjan", lat: 5.29, lon: -4.02, sog: 1, cog: 90, at: new Date().toISOString(), origin: "wingo" }] }
    : await (await fetch(RELAY_URL, { headers: { accept: "application/json" } })).json();
  const rows = rowsFromRelay(payload);
  if (MOCK || !rows.length) { console.log(JSON.stringify({ event: "bess_relay_rows", count: rows.length, mock: MOCK })); return rows.length; }
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Configuration manquante: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/ais_positions?on_conflict=mmsi,ts,provider`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}`, "content-type": "application/json", prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`Supabase HTTP ${res.status}`);
  console.log(JSON.stringify({ event: "bess_relay_inserted", count: rows.length }));
  return rows.length;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  runOnce().catch((e) => { console.error(String(e)); process.exitCode = 1; });
  if (!MOCK && INTERVAL_MS > 0 && !process.argv.includes("--once")) setInterval(() => runOnce().catch((e) => console.error(String(e))), INTERVAL_MS);
}
