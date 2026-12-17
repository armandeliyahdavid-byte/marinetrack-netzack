import { ENV } from "./_core/env";
import { classifyPortZone } from "../shared/portZones";
import { getBessRelayPositions, mergePositions } from "./bessRelay";

export const CERTIFIED_LIVE_PROVIDERS = ["aisstream", "vesselapi", "kpler", "aishub", "openwaters", "wingo", "pelyr"] as const;

export type SupabasePosition = {
  id: number;
  mmsi: string;
  latitude?: number;
  longitude?: number;
  lat: number;
  lon: number;
  sog: number | null;
  cog: number | null;
  src: "terrestrial" | "satellite" | "demo";
  provider: string;
  isDemo: boolean;
  port: string;
  ts: string;
  receivedAt?: string | null;
  createdAt?: string | null;
  name?: string;
  destination?: string;
  vessel_name?: string | null;
  shipType?: number | null;
  vesselType?: string | null;
  dwt?: number | null;
  length?: number | null;
};

export const LIVE_POSITION_MAX_AGE_MS = 2 * 60 * 60 * 1000;

type SupabasePositionRecord = {
  id: number;
  mmsi: string;
  latitude: number;
  longitude: number;
  sog: number | null;
  cog: number | null;
  ship_name: string | null;
  ship_type: number | null;
  vessel_type: string | null;
  nav_status: string | null;
  received_at: string | null;
  created_at: string | null;
  src: string | null;
  provider: string | null;
  is_demo: boolean | null;
};
type SupabaseWriteRecord = { id: number; created_at: string | null };

function configured() {
  return Boolean(ENV.supabaseUrl && ENV.supabaseServiceRoleKey);
}

async function getRows<T>(resource: string, params: Record<string, string>) {
  const url = new URL(`${ENV.supabaseUrl.replace(/\/$/, "")}/rest/v1/${resource}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url, { headers: { apikey: ENV.supabaseServiceRoleKey, Authorization: `Bearer ${ENV.supabaseServiceRoleKey}` } });
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/g, " ").slice(0, 180);
    throw new Error(`Supabase ${resource} error: ${response.status}${detail ? ` — ${detail}` : ""}`);
  }
  return response.json() as Promise<T[]>;
}

/**
 * Positions opérationnelles : relais BESS direct (Wingo/Pelyr, vrais navires
 * Abidjan/Pointe-Noire même sans Supabase) fusionné avec l'historique
 * Supabase quand il est configuré. Par MMSI, la plus récente gagne.
 * `configured` = au moins une source réelle répond (relais ou Supabase).
 */
export async function getSupabasePositions(limit = 500) {
  const relay = await getBessRelayPositions();
  const supabaseConfigured = configured();
  let persisted: SupabasePosition[] = [];
  let supabaseError: string | undefined;
  let lastWriteAt: string | null = null;
  if (supabaseConfigured) {
    try {
      const rows = await getRows<SupabasePositionRecord>("ais_positions", {
        select: "id,mmsi,latitude,longitude,sog,cog,ship_name,ship_type,vessel_type,nav_status,received_at,created_at,src,provider,is_demo",
        order: "received_at.desc",
        received_at: `gte.${new Date(Date.now() - LIVE_POSITION_MAX_AGE_MS).toISOString()}`,
        is_demo: "eq.false",
        provider: `in.(${CERTIFIED_LIVE_PROVIDERS.join(",")})`,
        limit: String(Math.min(Math.max(limit, 1), 1000)),
      });
      persisted = rows
        .filter((row) => typeof row.id === "number" && typeof row.mmsi === "string" && /^\d{9}$/.test(row.mmsi) && Number.isFinite(Number(row.latitude)) && Number.isFinite(Number(row.longitude)) && Number(row.latitude) !== 0 && Number(row.longitude) !== 0)
        .map((row) => {
          const ts = row.received_at ?? row.created_at ?? new Date().toISOString();
          return {
            id: row.id, mmsi: row.mmsi,
            latitude: Number(row.latitude), longitude: Number(row.longitude),
            lat: Number(row.latitude), lon: Number(row.longitude),
            sog: row.sog == null ? null : Number(row.sog),
            cog: row.cog == null ? null : Number(row.cog),
            src: row.is_demo ? "demo" as const : row.src === "satellite" ? "satellite" as const : "terrestrial" as const,
            provider: row.provider || "legacy-unclassified", isDemo: row.is_demo === true,
            port: classifyPortZone(Number(row.latitude), Number(row.longitude)), ts,
            receivedAt: row.received_at, createdAt: row.created_at,
            name: row.ship_name ?? undefined, vessel_name: row.ship_name,
            shipType: row.ship_type == null ? null : Number(row.ship_type),
            vesselType: row.vessel_type ?? null, dwt: null, length: null,
            destination: undefined,
          };
        });
      try {
        const writes = await getRows<SupabaseWriteRecord>("ais_positions", { select: "id,created_at", order: "created_at.desc", limit: "1" });
        lastWriteAt = writes[0]?.created_at ?? null;
      } catch { /* audit optionnel */ }
    } catch (error) {
      supabaseError = error instanceof Error ? error.message : "Supabase positions indisponible";
      console.warn("Supabase indisponible ; relais BESS direct utilisé", supabaseError);
    }
  }
  const positions = mergePositions(relay.positions, persisted).slice(0, Math.min(Math.max(limit, 1), 1000));
  const available = relay.meta.available || persisted.length > 0;
  return {
    configured: relay.meta.available || supabaseConfigured,
    available,
    positions,
    fetchedAt: Date.now(),
    lastWriteAt,
    source: relay.meta.available && persisted.length ? "relais-bess+supabase" : relay.meta.available ? "relais-bess" : "supabase",
    supabaseConfigured,
    relay: relay.meta,
    ...(supabaseError && !relay.meta.available ? { error: supabaseError } : {}),
    ...(relay.meta.error && !available ? { error: relay.meta.error } : {}),
  };
}
