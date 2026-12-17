import { ENV } from "./_core/env";

export type MyshipLiveVessel = {
  mmsi: string;
  name?: string;
  latitude: number;
  longitude: number;
  speedKnots: number;
  heading?: number;
  destination?: string;
  lastSeen: number;
  zone: "abidjan" | "pointe-noire";
  state: "underway" | "moored" | "anchored";
  source: "terrestrial";
};

const ZONES = {
  abidjan: { minlat: 4.8, minlon: -4.8, maxlat: 5.8, maxlon: -3.2 },
  "pointe-noire": { minlat: -5.2, minlon: 11.4, maxlat: -4.4, maxlon: 12.4 },
} as const;
const API_URL = "https://api.myshiptracking.com/api/v2/vessel/zone";
const CACHE_MS = 90_000;
let cache: { fetchedAt: number; vessels: MyshipLiveVessel[] } | null = null;
let runtimeApiKey = ENV.myshipTrackingApiKey;

const currentApiKey = () => runtimeApiKey.trim();

export async function configureMyshipApiKey(value: string) {
  const candidate = value.trim();
  if (!candidate) return { configured: Boolean(currentApiKey()), valid: false, status: 400 as number | null, message: "Clé vide" };
  try {
    const response = await fetch("https://api.myshiptracking.com/api/v2/account/info", { headers: { Authorization: `Bearer ${candidate}`, Accept: "application/json" } });
    if (!response.ok) return { configured: Boolean(currentApiKey()), valid: false, status: response.status, message: "Clé refusée par MyShipTracking" };
    runtimeApiKey = candidate;
    cache = null;
    return { configured: true, valid: true, status: response.status, message: "Clé validée côté serveur" };
  } catch {
    return { configured: Boolean(currentApiKey()), valid: false, status: null as number | null, message: "MyShipTracking est momentanément inaccessible" };
  }
}

export function getMyshipConfigStatus() {
  return { configured: Boolean(currentApiKey()), source: "MyShipTracking" as const, coverage: "terrestrial" as const };
}

export async function validateMyshipApiKey() {
  if (!currentApiKey()) return { configured: false, valid: false, status: null as number | null };
  try {
    const response = await fetch("https://api.myshiptracking.com/api/v2/account/info", { headers: { Authorization: `Bearer ${currentApiKey()}`, Accept: "application/json" } });
    return { configured: true, valid: response.ok, status: response.status };
  } catch {
    return { configured: true, valid: false, status: null as number | null };
  }
}

function navigationState(speed: number, status: unknown): MyshipLiveVessel["state"] {
  const label = String(status ?? "").toLowerCase();
  if (label.includes("anchor") || label.includes("mouillage") || label === "1") return "anchored";
  if (label.includes("moor") || label.includes("quai") || label === "5") return "moored";
  return speed <= 0.5 ? "moored" : "underway";
}

async function fetchZone(zone: keyof typeof ZONES): Promise<MyshipLiveVessel[]> {
  const box = ZONES[zone];
  const endpoint = new URL(API_URL);
  Object.entries(box).forEach(([key, value]) => endpoint.searchParams.set(key, String(value)));
  endpoint.searchParams.set("response", "simple");
  endpoint.searchParams.set("minutesBack", "120");
  const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${currentApiKey()}`, Accept: "application/json" } });
  if (!response.ok) throw new Error(`MyShipTracking ${response.status}`);
  const payload = await response.json() as { status?: string; data?: Array<Record<string, unknown>> };
  return (payload.data ?? []).flatMap((row) => {
    const mmsi = String(row.mmsi ?? "");
    const latitude = Number(row.lat);
    const longitude = Number(row.lng);
    if (!/^\d{9}$/.test(mmsi) || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    const speedKnots = Number(row.speed);
    const received = Date.parse(String(row.received ?? ""));
    return [{ mmsi, name: String(row.vessel_name ?? "").trim() || undefined, latitude, longitude, speedKnots: Number.isFinite(speedKnots) ? speedKnots : 0, heading: Number.isFinite(Number(row.course)) && Number(row.course) <= 360 ? Number(row.course) : undefined, lastSeen: Number.isFinite(received) ? received : Date.now(), destination: String(row.destination ?? "").trim() || undefined, zone, state: navigationState(Number.isFinite(speedKnots) ? speedKnots : 0, row.nav_status), source: "terrestrial" as const }];
  });
}

export async function getMyshipLive() {
  if (!currentApiKey()) return { configured: false, updatedAt: null, vessels: [] as MyshipLiveVessel[], source: "MyShipTracking" as const, coverage: "terrestrial" as const };
  if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return { configured: true, updatedAt: cache.fetchedAt, vessels: cache.vessels, source: "MyShipTracking" as const, coverage: "terrestrial" as const };
  try {
    const vessels = (await Promise.all((Object.keys(ZONES) as Array<keyof typeof ZONES>).map(fetchZone))).flat();
    cache = { fetchedAt: Date.now(), vessels: Array.from(new Map(vessels.map((vessel) => [vessel.mmsi, vessel])).values()) };
    return { configured: true, updatedAt: cache.fetchedAt, vessels: cache.vessels, source: "MyShipTracking" as const, coverage: "terrestrial" as const };
  } catch (error) {
    console.error("MyShipTracking sync failed:", error instanceof Error ? error.message : error);
    return {
      configured: true,
      updatedAt: cache?.fetchedAt ?? null,
      vessels: cache?.vessels ?? [],
      source: "MyShipTracking" as const,
      coverage: "terrestrial" as const,
      error: error instanceof Error && /401/.test(error.message)
        ? "Clé MyShipTracking refusée (HTTP 401) — saisissez une clé active dans la configuration serveur."
        : "Source temporairement indisponible",
    };
  }
}
