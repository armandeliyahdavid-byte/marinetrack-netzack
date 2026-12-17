import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const AISHUB_URL = "https://data.aishub.net/ws.php";
const REGION_BBOX = { latmin: -6, latmax: 15, lonmin: -18, lonmax: 13 };
const PORT_RADIUS_NM = 35;

const PORTS = [
  { name: "dakar", label: "Dakar", lat: 14.6937, lon: -17.4441, unlocode: "SNDKR", country: "SN" },
  { name: "abidjan", label: "Abidjan", lat: 5.31653, lon: -4.02668, unlocode: "CIABJ", country: "CI" },
  { name: "accra", label: "Accra", lat: 5.55602, lon: -0.1969, unlocode: "GHACC", country: "GH" },
  { name: "lome", label: "Lome", lat: 6.1256, lon: 1.2253, unlocode: "TMLFW", country: "TG" },
  { name: "cotonou", label: "Cotonou", lat: 6.3654, lon: 2.4183, unlocode: "BJCOO", country: "BJ" },
  { name: "lagos", label: "Lagos", lat: 6.4474, lon: 3.4022, unlocode: "NGLOS", country: "NG" },
  { name: "douala", label: "Douala", lat: 4.0511, lon: 9.7679, unlocode: "CMDLA", country: "CM" },
  { name: "malabo", label: "Malabo", lat: 3.7557, lon: 8.7817, unlocode: "GQSSG", country: "GQ" },
  { name: "port-gentil", label: "Port-Gentil", lat: -0.7193, lon: 8.7815, unlocode: "GAPOG", country: "GA" },
  { name: "pointe-noire", label: "Pointe-Noire", lat: -4.7667, lon: 11.8639, unlocode: "CGPNR", country: "CG" },
] as const;

type AishubVessel = Record<string, unknown>;

function numberOrNull(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function textOrNull(...values: unknown[]): string | null {
  const value = values.find((candidate) => typeof candidate === "string" && candidate.trim());
  return typeof value === "string" ? value.trim() : null;
}

function distanceNm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 3440.065 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function classifyPort(lat: number, lon: number) {
  const nearest = PORTS
    .map((port) => ({ port, distance: distanceNm(lat, lon, port.lat, port.lon) }))
    .sort((a, b) => a.distance - b.distance)[0];
  return nearest && nearest.distance <= PORT_RADIUS_NM ? nearest.port : null;
}

function validMmsi(value: unknown): value is string {
  return /^\d{9}$/.test(String(value ?? ""));
}

function normalizeVessel(raw: AishubVessel) {
  const mmsi = String(raw.MMSI ?? "");
  const latitude = numberOrNull(raw.LATITUDE);
  const longitude = numberOrNull(raw.LONGITUDE);
  if (!validMmsi(mmsi) || latitude === null || longitude === null || latitude === 0 || longitude === 0) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;

  const rawSog = numberOrNull(raw.SOG);
  const rawCog = numberOrNull(raw.COG);
  const rawHeading = numberOrNull(raw.HEADING);
  const epoch = numberOrNull(raw.TIME);
  const ts = epoch !== null && epoch > 0 ? new Date(epoch * 1000).toISOString() : new Date().toISOString();
  const port = classifyPort(latitude, longitude);

  return {
    mmsi,
    latitude,
    longitude,
    sog: rawSog !== null && rawSog < 102.4 ? rawSog : null,
    cog: rawCog !== null && rawCog < 360 ? rawCog : null,
    src: "terrestrial" as const,
    provider: "aishub",
    port: port?.name ?? "offshore",
    ts,
    name: textOrNull(raw.NAME, raw.VESSEL_NAME, raw.SHIPNAME),
    destination: textOrNull(raw.DEST, raw.DESTINATION),
    vessel_type: numberOrNull(raw.TYPE),
    heading: rawHeading !== null && rawHeading < 511 ? rawHeading : null,
    dwt: numberOrNull(raw.DWT ?? raw.DEADWEIGHT),
    length: numberOrNull(raw.LENGTH ?? raw.L ?? raw.LOA),
    unlocode: port?.unlocode ?? null,
    country: port?.country ?? null,
  };
}

export async function handler(req: Request) {
  if (req.method !== "GET" && req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const username = Deno.env.get("AISHUB_USERNAME")?.trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!username || !supabaseUrl || !serviceRoleKey) {
    return Response.json({ success: false, error: "AISHUB_USERNAME ou secrets Supabase manquants" }, { status: 503 });
  }

  const url = new URL(AISHUB_URL);
  url.search = new URLSearchParams({
    username,
    format: "1",
    output: "json",
    compress: "0",
    ...Object.fromEntries(Object.entries(REGION_BBOX).map(([key, value]) => [key, String(value)])),
  }).toString();

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`AISHub HTTP ${response.status}`);
    const payload = await response.json();
    const rawRows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
    const vessels = rawRows.map(normalizeVessel).filter((vessel): vessel is NonNullable<ReturnType<typeof normalizeVessel>> => vessel !== null);
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const positions = vessels.map((vessel) => ({
      mmsi: vessel.mmsi,
      latitude: vessel.latitude,
      longitude: vessel.longitude,
      sog: vessel.sog,
      cog: vessel.cog,
      src: vessel.src,
      provider: vessel.provider,
      port: vessel.port,
      ts: vessel.ts,
      vessel_name: vessel.name,
      dwt: vessel.dwt,
      length: vessel.length,
      unlocode: vessel.unlocode,
      country: vessel.country,
    }));
    const { error: positionsError } = positions.length
      ? await supabase.from("ais_positions").upsert(positions, { onConflict: "mmsi,ts,provider", ignoreDuplicates: true })
      : { error: null };
    if (positionsError) throw new Error(`Supabase ais_positions: ${positionsError.message}`);

    const snapshots = vessels.map((vessel) => ({
      mmsi: vessel.mmsi,
      name: vessel.name,
      nom: vessel.name,
      destination: vessel.destination,
      type_navire: vessel.vessel_type === null ? null : String(vessel.vessel_type),
      latitude: vessel.latitude,
      longitude: vessel.longitude,
      vitesse: vessel.sog,
      cap: vessel.cog,
      src: vessel.src,
      port: vessel.port,
      updated_at: vessel.ts,
    }));
    const { error: snapshotsError } = snapshots.length
      ? await supabase.from("navires").upsert(snapshots, { onConflict: "mmsi" })
      : { error: null };
    if (snapshotsError) throw new Error(`Supabase navires: ${snapshotsError.message}`);

    const ports = PORTS.map((port) => ({ port: port.name, unlocode: port.unlocode, vessels: vessels.filter((vessel) => vessel.port === port.name).length }));
    return Response.json({ success: true, provider: "aishub", total_vessels: vessels.length, ports, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("AISHub ingestion failed", error instanceof Error ? error.message : "unknown error");
    return Response.json({ success: false, error: error instanceof Error ? error.message : "AISHub indisponible" }, { status: 502 });
  }
}

Deno.serve(handler);
