import "dotenv/config";

type Port = "abidjan" | "pointe-noire";
type Zone = { port: Port; south: number; west: number; north: number; east: number };
type VesselApiVessel = Record<string, unknown>;

type NormalizedVessel = {
  mmsi: string;
  name: string;
  lat: number;
  lon: number;
  sog: number | null;
  cog: number | null;
  port: Port;
  ts: string;
  provider: "vesselapi";
  src: "terrestrial";
};

const ENDPOINT = process.env.VESSELAPI_ENDPOINT ?? "https://api.vesselapi.com/v1/location/vessels/bounding-box";
const API_KEY = process.env.VESSELAPI_API_KEY ?? process.env.SAIS_API_KEY ?? "";
const SUPABASE_URL = process.env.SUPABASE_URL ?? "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const INTERVAL_MS = Number(process.env.VESSELAPI_INTERVAL_MS ?? 60_000);
const MOCK = process.env.VESSELAPI_MOCK === "1";
const previousPortByMmsi = new Map<string, Port>();

export const ZONES: Zone[] = [
  { port: "abidjan", south: 4.80, west: -4.80, north: 5.80, east: -3.20 },
  { port: "pointe-noire", south: -5.50, west: 11.20, north: -4.20, east: 12.50 },
];

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function validMmsi(value: unknown): string | null {
  const mmsi = String(value ?? "").trim();
  return /^\d{9}$/.test(mmsi) && mmsi !== "000000000" ? mmsi : null;
}

export function inZone(lat: number, lon: number, zone: Zone): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0
    && lat >= zone.south && lat <= zone.north && lon >= zone.west && lon <= zone.east;
}

function zoneFor(lat: number, lon: number): Port | null {
  return ZONES.find((zone) => inZone(lat, lon, zone))?.port ?? null;
}

function mockPayload(port: Port) {
  return {
    vessels: port === "abidjan"
      ? [
          { mmsi: "636019842", vessel_name: "DEMO ABIDJAN", latitude: 5.29, longitude: -4.02, sog: 11.4, cog: 278 },
          { mmsi: "227881420", vessel_name: "DEMO ABIDJAN ASSIST", latitude: 5.31, longitude: -4.01, sog: 0.4, cog: 188 },
        ]
      : [
          { mmsi: "256909000", vessel_name: "DEMO POINTE-NOIRE", latitude: -4.78, longitude: 11.86, sog: 0.2, cog: 90 },
          { mmsi: "477107100", vessel_name: "DEMO CONGO TRADER", latitude: -4.73, longitude: 11.91, sog: 9.8, cog: 245 },
        ],
  };
}

export function rowsFromPayload(payload: unknown): VesselApiVessel[] {
  if (Array.isArray(payload)) return payload as VesselApiVessel[];
  if (!payload || typeof payload !== "object") return [];
  const body = payload as Record<string, unknown>;
  for (const key of ["vessels", "ships", "positions", "data", "results"]) {
    if (Array.isArray(body[key])) return body[key] as VesselApiVessel[];
  }
  return Array.isArray(body.features) ? body.features as VesselApiVessel[] : [];
}

export function normalizeVessel(raw: VesselApiVessel, zone: Zone): NormalizedVessel | null {
  const properties = raw.properties && typeof raw.properties === "object" ? raw.properties as Record<string, unknown> : {};
  const geometry = raw.geometry && typeof raw.geometry === "object" ? raw.geometry as Record<string, unknown> : {};
  const coordinates = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
  const value = { ...properties, ...raw };
  const lat = number(value.latitude ?? value.lat ?? value.Latitude ?? coordinates[1]);
  const lon = number(value.longitude ?? value.lon ?? value.lng ?? value.Longitude ?? coordinates[0]);
  const mmsi = validMmsi(value.mmsi ?? value.MMSI ?? value.mmsiNumber);
  if (!mmsi || !inZone(lat, lon, zone) || zoneFor(lat, lon) !== zone.port) return null;
  const speed = number(value.sog ?? value.speed ?? value.speedKnots);
  const course = number(value.cog ?? value.course ?? value.heading);
  const rawTs = Date.parse(String(value.timestamp ?? value.ts ?? value.lastSeen ?? ""));
  const ts = Number.isFinite(rawTs) ? new Date(rawTs).toISOString() : new Date().toISOString();
  return {
    mmsi,
    name: String(value.name ?? value.shipName ?? value.ship_name ?? value.vessel_name ?? `MMSI ${mmsi}`).trim(),
    lat,
    lon,
    sog: Number.isFinite(speed) && speed >= 0 && speed <= 102.3 ? speed : null,
    cog: Number.isFinite(course) && course >= 0 && course <= 360 ? course : null,
    port: zone.port,
    ts,
    provider: "vesselapi",
    src: "terrestrial",
  };
}

function requireConfig() {
  const missing = [
    !API_KEY && "VESSELAPI_API_KEY/SAIS_API_KEY",
    !SUPABASE_URL && "SUPABASE_URL",
    !SUPABASE_SERVICE_ROLE_KEY && "SUPABASE_SERVICE_ROLE_KEY",
  ].filter(Boolean);
  if (!MOCK && missing.length) throw new Error(`Configuration manquante: ${missing.join(", ")}`);
}

async function fetchZone(zone: Zone): Promise<NormalizedVessel[]> {
  const payload = MOCK
    ? mockPayload(zone.port)
    : await (async () => {
        const url = new URL(ENDPOINT);
        url.searchParams.set("filter.latBottom", String(zone.south));
        url.searchParams.set("filter.latTop", String(zone.north));
        url.searchParams.set("filter.lonLeft", String(zone.west));
        url.searchParams.set("filter.lonRight", String(zone.east));
        const response = await fetch(url, { headers: { Authorization: `Bearer ${API_KEY}`, Accept: "application/json" } });
        if (!response.ok) throw new Error(`VesselAPI ${zone.port} HTTP ${response.status}`);
        return response.json();
      })();
  return rowsFromPayload(payload).map((row) => normalizeVessel(row, zone)).filter((row): row is NormalizedVessel => Boolean(row));
}

async function supabaseUpsert(resource: string, rows: unknown[]) {
  if (!rows.length || MOCK) return;
  const response = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${resource}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!response.ok) throw new Error(`Supabase ${resource} HTTP ${response.status}: ${await response.text()}`);
}

async function writeZoneTransitionAlerts(rows: NormalizedVessel[]) {
  const alerts = [] as Array<Record<string, unknown>>;
  const now = Date.now();
  for (const row of rows) {
    const previous = previousPortByMmsi.get(row.mmsi);
    previousPortByMmsi.set(row.mmsi, row.port);
    if (!previous || previous === row.port) continue;
    const cooldown = Math.floor(now / (30 * 60_000));
    alerts.push(
      {
        mmsi: row.mmsi,
        vessel_name: row.name,
        port: row.port,
        severity: "warning",
        alert_type: "zone_entry",
        message: `Navire observé entrant dans la zone ${row.port} depuis ${previous}.`,
        lat: row.lat,
        lon: row.lon,
        sog: row.sog,
        cog: row.cog,
        detected_at: new Date(now).toISOString(),
        cooldown_key: `${row.mmsi}:zone_entry:${previous}:${row.port}:${cooldown}`,
      },
      {
        mmsi: row.mmsi,
        vessel_name: row.name,
        port: previous,
        severity: "warning",
        alert_type: "zone_exit",
        message: `Navire observé quittant la zone ${previous} vers ${row.port}.`,
        lat: row.lat,
        lon: row.lon,
        sog: row.sog,
        cog: row.cog,
        detected_at: new Date(now).toISOString(),
        cooldown_key: `${row.mmsi}:zone_exit:${previous}:${row.port}:${cooldown}`,
      },
    );
  }
  if (alerts.length) {
    await supabaseUpsert("maritime_alerts", alerts);
    console.log(JSON.stringify({ event: "zone_transition_alerts", alerts: alerts.length, mock: MOCK }));
  }
}

export async function syncVesselApi() {
  requireConfig();
  const rows: NormalizedVessel[] = [];
  for (const zone of ZONES) {
    try {
      const result = await fetchZone(zone);
      rows.push(...result);
      console.log(JSON.stringify({ event: "vesselapi_zone", port: zone.port, vessels: result.length, mock: MOCK }));
    } catch (error) {
      console.error(JSON.stringify({ event: "vesselapi_zone_error", port: zone.port, message: error instanceof Error ? error.message : String(error) }));
    }
  }
  await writeZoneTransitionAlerts(rows);
  // Source unique de production : public.ais_positions.
  // Limiter le payload aux colonnes actuellement exposées par Supabase.
  // La zone et la provenance restent disponibles dans la normalisation et
  // pourront être ajoutées après la migration de compatibilité des colonnes.
  await supabaseUpsert("ais_positions", rows.map(({ mmsi, name, lat, lon, sog, cog, ts }) => {
    const receivedAt = new Date().toISOString();
    return {
      mmsi,
      ship_name: name,
      latitude: lat,
      longitude: lon,
      sog,
      cog,
      heading: cog,
      nav_status: sog !== null && sog <= 0.5 ? 5 : 0,
      ts,
      received_at: receivedAt,
      created_at: receivedAt,
      src: "terrestrial",
      provider: "vesselapi",
      is_demo: false,
      port: row.port,
    };
  }));
  console.log(JSON.stringify({ event: "vesselapi_sync", positions: rows.length, mock: MOCK, at: new Date().toISOString() }));
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void syncVesselApi().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
  if (!MOCK) setInterval(() => void syncVesselApi().catch((error) => console.error(error instanceof Error ? error.message : error)), INTERVAL_MS);
}
