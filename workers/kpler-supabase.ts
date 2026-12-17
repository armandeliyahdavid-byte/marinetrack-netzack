import "dotenv/config";

const KPLER_URL = process.env.KPLER_BASE_URL ?? "https://api.kpler.com/v2/maritime/ais-latest";
const KPLER_API_KEY = process.env.KPLER_API_KEY ?? process.env.SAIS_API_KEY ?? "";
const SUPABASE_URL = process.env.SUPABASE_URL ?? "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const INTERVAL_MS = 60_000;

const ZONES = [
  { port: "abidjan", filter: "BBOX(positionGeometry, -4.80, 4.50, -3.50, 5.60)" },
  { port: "pointe-noire", filter: "BBOX(positionGeometry, 11.20, -5.50, 12.50, -4.20)" },
] as const;

type KplerFeature = { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } };

function requireConfig() {
  const missing = [!KPLER_API_KEY && "KPLER_API_KEY/SAIS_API_KEY", !SUPABASE_URL && "SUPABASE_URL", !SUPABASE_SERVICE_ROLE_KEY && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean);
  if (missing.length) throw new Error(`Configuration Kpler manquante: ${missing.join(", ")}`);
}

function apiUrl(resource: string) { return `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${resource}`; }
function number(value: unknown, fallback = 0) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function validMmsi(value: unknown) { const mmsi = String(value ?? ""); return /^\d{9}$/.test(mmsi) ? mmsi : null; }
function validCoordinates(lat: number, lon: number) { return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0 && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180; }

async function supabaseUpsert(resource: string, rows: unknown[]) {
  if (!rows.length) return;
  const response = await fetch(apiUrl(resource), {
    method: "POST",
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  if (!response.ok) throw new Error(`Supabase ${resource} HTTP ${response.status}: ${await response.text()}`);
}

async function fetchZone(zone: (typeof ZONES)[number]) {
  const url = new URL(KPLER_URL);
  url.searchParams.set("filter", zone.filter);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "500");
  const response = await fetch(url, { headers: { Authorization: `Basic ${KPLER_API_KEY}`, Accept: "application/json" } });
  if (!response.ok) throw new Error(`Kpler ${zone.port} HTTP ${response.status}`);
  const payload = await response.json() as { features?: KplerFeature[] };
  return (payload.features ?? []).flatMap((feature) => {
    const p = feature.properties ?? {};
    const coordinates = feature.geometry?.coordinates;
    const pair = Array.isArray(coordinates) ? coordinates : [p.longitude, p.latitude];
    const lon = number(pair[0], Number.NaN);
    const lat = number(pair[1], Number.NaN);
    const mmsi = validMmsi(p.mmsi ?? p.MMSI);
    if (!mmsi || !validCoordinates(lat, lon)) return [];
    const sog = Math.max(0, Math.min(102.3, number(p.sog)));
    const cogRaw = number(p.heading, number(p.cog));
    const cog = cogRaw >= 0 && cogRaw <= 360 ? cogRaw : 0;
    const timestamp = Date.parse(String(p.posDt ?? p.timestamp ?? ""));
    const ts = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : new Date().toISOString();
    const source = String(p.posSrc ?? "").toUpperCase() === "SAT" ? "satellite" as const : "terrestrial" as const;
    const status = Number(p.navStatus) === 1 || Number(p.navStatus) === 5 || sog < 0.5 ? "anchored" : "under_way";
    const vesselName = String(p.vesselName ?? p.name ?? "").trim() || `MMSI ${mmsi}`;
    const vesselType = String(p.shipType ?? p.vesselType ?? "Autres");
    return [{ position: { mmsi, latitude: lat, longitude: lon, sog, cog, src: source, provider: "kpler", is_demo: false, port: zone.port, ts }, vessel: { mmsi, nom: vesselName, name: vesselName, type_navire: vesselType, latitude: lat, longitude: lon, vitesse: sog, cap: cog, statut: status, src: source, port: zone.port, updated_at: ts } }];
  });
}

let running = false;
export async function syncKpler() {
  if (running) return;
  running = true;
  try {
    requireConfig();
    const all = [] as Awaited<ReturnType<typeof fetchZone>>;
    for (const zone of ZONES) {
      try {
        const rows = await fetchZone(zone);
        all.push(...rows);
        console.log(JSON.stringify({ event: "kpler_zone", port: zone.port, vessels: rows.length }));
      } catch (error) {
        console.error(JSON.stringify({ event: "kpler_zone_error", port: zone.port, message: error instanceof Error ? error.message : String(error) }));
      }
    }
    await supabaseUpsert("ais_positions", all.map((row) => row.position));
    console.log(JSON.stringify({ event: "kpler_sync", positions: all.length, at: new Date().toISOString() }));
  } finally { running = false; }
}

void syncKpler().catch((error) => console.error(error instanceof Error ? error.message : error));
setInterval(() => void syncKpler().catch((error) => console.error(error instanceof Error ? error.message : error)), INTERVAL_MS);
