import { ENV } from "./_core/env";

export const SAIS_ZONES = {
  westAfrica: { label: "Afrique de l’Ouest", south: -6, west: -20, north: 20, east: 13 },
  abidjan: { label: "Abidjan", south: 4.5, west: -4.8, north: 5.6, east: -3.5 },
  pointeNoire: { label: "Pointe-Noire", south: -5.5, west: 11.2, north: -4.2, east: 12.5 },
  sanPedro: { label: "San-Pédro", south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
  gulfOfGuinea: { label: "Golfe de Guinée offshore", south: -8, west: -10, north: 8, east: 15 },
} as const;

export type SaisZoneId = keyof typeof SAIS_ZONES;
export type SaisVessel = { mmsi: string; name?: string; latitude: number; longitude: number; speedKnots: number; heading?: number; destination?: string; lastSeen: number; source: "satellite" };
let runtimeConfig = { provider: ENV.saisProvider, apiUrl: ENV.saisApiUrl, apiKey: ENV.saisApiKey };
let lastSearch: { zone: SaisZoneId; fetchedAt: number; vessels: SaisVessel[] } | null = null;

const configured = () => Boolean(runtimeConfig.apiUrl.trim() && runtimeConfig.apiKey.trim());

export function getSaisConfigStatus() {
  return { configured: configured(), provider: runtimeConfig.provider || "Fournisseur S-AIS", hasEndpoint: Boolean(runtimeConfig.apiUrl.trim()), coverage: "satellite" as const };
}

export async function configureSaisProvider(input: { provider: string; apiUrl: string; apiKey: string }) {
  const provider = input.provider.trim().slice(0, 100);
  const apiUrl = input.apiUrl.trim();
  const apiKey = input.apiKey.trim();
  if (!provider || !apiUrl || !apiKey) return { valid: false, configured: configured(), message: "Fournisseur, endpoint et clé sont obligatoires." };
  try { new URL(apiUrl); } catch { return { valid: false, configured: configured(), message: "Endpoint S-AIS invalide." }; }
  runtimeConfig = { provider, apiUrl, apiKey };
  lastSearch = null;
  return { valid: true, configured: true, message: "Fournisseur S-AIS enregistré côté serveur." };
}

function rowsFromPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.features)) return record.features as unknown[];
  for (const key of ["vessels", "ships", "positions", "data", "results"]) if (Array.isArray(record[key])) return record[key] as unknown[];
  return [];
}

function normalize(row: unknown): SaisVessel | null {
  if (!row || typeof row !== "object") return null;
  const feature = row as Record<string, unknown>;
  const properties = feature.properties && typeof feature.properties === "object" ? feature.properties as Record<string, unknown> : {};
  const geometry = feature.geometry && typeof feature.geometry === "object" ? feature.geometry as Record<string, unknown> : {};
  const coordinates = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
  const r = { ...properties, ...feature } as Record<string, unknown>;
  const mmsi = String(r.mmsi ?? r.MMSI ?? r.imo ?? "");
  const latitude = Number(r.latitude ?? r.lat ?? r.Latitude ?? coordinates[1]);
  const longitude = Number(r.longitude ?? r.lon ?? r.lng ?? r.Longitude ?? coordinates[0]);
  if (!/^\d{9}$/.test(mmsi) || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude === 0 || longitude === 0 || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  const speedKnots = Number(r.sog ?? r.speed ?? r.speedKnots ?? 0);
  const heading = Number(r.cog ?? r.course ?? r.heading);
  const timestamp = Date.parse(String(r.timestamp ?? r.ts ?? r.lastSeen ?? ""));
  return { mmsi, name: String(r.name ?? r.shipName ?? r.ship_name ?? r.vessel_name ?? "").trim() || undefined, latitude, longitude, speedKnots: Number.isFinite(speedKnots) ? speedKnots : 0, heading: Number.isFinite(heading) && heading >= 0 && heading <= 360 ? heading : undefined, destination: String(r.destination ?? "").trim() || undefined, lastSeen: Number.isFinite(timestamp) ? timestamp : Date.now(), source: "satellite" };
}

function buildEndpoint(zone: SaisZoneId) {
  const box = SAIS_ZONES[zone];
  const endpoint = new URL(runtimeConfig.apiUrl);
  if (runtimeConfig.provider.toLowerCase().includes("kpler") || endpoint.hostname === "api.kpler.com") {
    endpoint.search = "";
    endpoint.searchParams.set("filter", `BBOX(positionGeometry, ${box.west}, ${box.south}, ${box.east}, ${box.north})`);
    endpoint.searchParams.set("format", "json");
    return endpoint;
  }
  Object.entries({ south: box.south, west: box.west, north: box.north, east: box.east }).forEach(([key, value]) => endpoint.searchParams.set(key, String(value)));
  return endpoint;
}

export async function searchSais(zone: SaisZoneId) {
  if (!configured()) return { configured: false, provider: runtimeConfig.provider || "Fournisseur S-AIS", zone, updatedAt: null, vessels: [] as SaisVessel[], message: "Aucun fournisseur S-AIS configuré." };
  const endpoint = buildEndpoint(zone);
  try {
    const isKpler = runtimeConfig.provider.toLowerCase().includes("kpler") || endpoint.hostname === "api.kpler.com";
    const response = await fetch(endpoint, { headers: { Authorization: `${isKpler ? "Basic" : "Bearer"} ${runtimeConfig.apiKey}`, "x-api-key": runtimeConfig.apiKey, Accept: "application/json" } });
    if (!response.ok) return { configured: true, provider: runtimeConfig.provider, zone, updatedAt: null, vessels: [] as SaisVessel[], message: `Fournisseur S-AIS HTTP ${response.status}` };
    const payload = await response.json();
    const vessels = rowsFromPayload(payload).map(normalize).filter((vessel): vessel is SaisVessel => Boolean(vessel));
    lastSearch = { zone, fetchedAt: Date.now(), vessels };
    return { configured: true, provider: runtimeConfig.provider, zone, updatedAt: lastSearch.fetchedAt, vessels, message: `${vessels.length} position(s) S-AIS reçue(s)` };
  } catch { return { configured: true, provider: runtimeConfig.provider, zone, updatedAt: null, vessels: lastSearch?.vessels ?? [], message: "Fournisseur S-AIS inaccessible." }; }
}
