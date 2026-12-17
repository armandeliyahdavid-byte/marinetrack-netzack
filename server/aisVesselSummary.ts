import { ENV } from "./_core/env";
import { isCountableVessel } from "../shared/vesselIdentity";
import { getBessRelayPositions } from "./bessRelay";

export type AisVesselSummaryRow = {
  mmsi: string;
  name: string | null;
  latitude: number;
  longitude: number;
  sog: number | null;
  cog: number | null;
  receivedAt: string | null;
};

type ProductionRow = {
  mmsi: string;
  ship_name: string | null;
  latitude: number;
  longitude: number;
  sog: number | null;
  cog: number | null;
  received_at: string | null;
  created_at: string | null;
};

export async function getAisVesselSummary(limit = 1000) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) {
    // Sans Supabase : résumé depuis le relais BESS direct (vrais navires).
    const relay = await getBessRelayPositions();
    const vessels = relay.positions
      .filter((pos) => isCountableVessel({ mmsi: pos.mmsi, name: pos.name }))
      .slice(0, Math.min(Math.max(limit, 1), 5000))
      .map((pos) => ({ mmsi: pos.mmsi, name: pos.name ?? null, latitude: pos.lat, longitude: pos.lon, sog: pos.sog, cog: pos.cog, receivedAt: pos.ts }));
    return { configured: relay.meta.available, updatedAt: Date.now(), vessels, source: "relais-bess" as const, relay: relay.meta };
  }
  const url = new URL(`${ENV.supabaseUrl.replace(/\/$/, "")}/rest/v1/ais_positions`);
  url.searchParams.set("select", "mmsi,ship_name,latitude,longitude,sog,cog,received_at,created_at");
  url.searchParams.set("order", "received_at.desc");
  url.searchParams.set("is_demo", "eq.false");
  url.searchParams.set("provider", "in.(aisstream,vesselapi,kpler,aishub,openwaters,wingo,pelyr)");
  url.searchParams.set("limit", String(Math.min(Math.max(limit, 1), 5000)));
  const response = await fetch(url, { headers: { apikey: ENV.supabaseServiceRoleKey, Authorization: `Bearer ${ENV.supabaseServiceRoleKey}` } });
  if (!response.ok) throw new Error(`Supabase ais_positions error: ${response.status}`);
  const rows = await response.json() as ProductionRow[];
  const latestByMmsi = new Map<string, AisVesselSummaryRow>();
  for (const row of rows) {
    if (latestByMmsi.has(row.mmsi)) continue;
    if (!isCountableVessel({ mmsi: row.mmsi, name: row.ship_name })) continue;
    if (!Number.isFinite(Number(row.latitude)) || !Number.isFinite(Number(row.longitude))) continue;
    latestByMmsi.set(row.mmsi, {
      mmsi: row.mmsi,
      name: row.ship_name,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      sog: row.sog == null ? null : Number(row.sog),
      cog: row.cog == null ? null : Number(row.cog),
      receivedAt: row.received_at ?? row.created_at,
    });
  }
  return { configured: true, updatedAt: Date.now(), vessels: Array.from(latestByMmsi.values()) };
}
