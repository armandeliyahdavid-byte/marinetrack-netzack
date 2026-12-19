import { ENV } from "./_core/env";
import type { SupabasePosition } from "./supabasePositions";

/**
 * Lecture directe du relais BESS public (Wingo + Pelyr).
 * Aucun paramètre refresh n'est jamais envoyé : le relais sert son cache (éco : 12 h Abidjan/Pointe-Noire, 24 h San-Pédro).
 * Cache mémoire serveur 5 min pour ne pas marteler le relais (le front
 * interroge toutes les 15-60 s). Supabase reste optionnel (historique).
 */
export const BESS_RELAY_DEFAULT_URL = "https://bess-pelyr.armandeliyahdavid.workers.dev/";
export const RELAY_CACHE_MS = 5 * 60 * 1000;
export const RELAY_MAX_AGE_MS = 24 * 60 * 60 * 1000; // fenêtre 24 h du relais

export type RelayMeta = {
  available: boolean;
  updated: string | null;
  count: number;
  creditsRemaining: string | null;
  zones: Record<string, { count: number; cacheAgeMin: number | null }>;
  error: string | null;
};

type CacheEntry = { at: number; positions: SupabasePosition[]; meta: RelayMeta };
let cache: CacheEntry | null = null;
let inflight: Promise<CacheEntry> | null = null;

export function relayUrl(): string {
  const raw = (ENV.bessRelayUrl || BESS_RELAY_DEFAULT_URL).trim();
  const url = new URL(raw);
  url.searchParams.delete("refresh"); // jamais de renouvellement forcé (crédits)
  return url.toString();
}

const CATEGORY_TO_TYPE: Record<string, string> = {
  tanker: "tanker", cargo: "cargo", tug: "tugboat", passenger: "passenger",
  fishing: "fishing", high_speed: "service", special: "service",
  pleasure: "yacht", other: "other", unknown: "other",
};

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function normalizeRelayArrival(a: Record<string, unknown>, index = 0): SupabasePosition | null {
  const mmsi = String(a.mmsi ?? "").trim();
  const lat = num(a.lat ?? a.latitude), lon = num(a.lon ?? a.longitude);
  if (!/^\d{9}$/.test(mmsi) || mmsi === "000000000") return null;
  if (lat === null || lon === null || lat === 0 || lon === 0) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const tsMs = Date.parse(String(a.at ?? a.ts ?? ""));
  const ts = Number.isFinite(tsMs) ? new Date(tsMs).toISOString() : new Date().toISOString();
  if (Date.now() - Date.parse(ts) > RELAY_MAX_AGE_MS) return null;
  const zone = String(a.zone ?? "").toLowerCase();
  const port = zone.includes("abidjan") ? "abidjan" : zone.includes("pointe") ? "pointe-noire" : zone.includes("san") ? "san-pedro" : "offshore";
  const origin = String(a.origin ?? "wingo").toLowerCase();
  const category = String(a.category ?? "unknown").toLowerCase();
  const sog = num(a.sog), cog = num(a.cog);
  const name = a.name ? String(a.name).trim() : undefined;
  return {
    id: -(index + 1), // ids négatifs : source relais, pas une ligne Supabase
    mmsi, lat, lon, latitude: lat, longitude: lon,
    sog: sog !== null && sog >= 0 && sog <= 102.3 ? sog : null,
    cog: cog !== null && cog >= 0 && cog <= 360 ? cog : null,
    src: "terrestrial",
    provider: origin.includes("pelyr") ? "pelyr" : "wingo",
    isDemo: false, port, ts, receivedAt: ts, createdAt: null,
    name, vessel_name: name ?? null,
    destination: a.destination ? String(a.destination) : undefined,
    shipType: num(a.subtype ?? a.shipType),
    vesselType: CATEGORY_TO_TYPE[category] ?? "other",
    dwt: null, length: null,
  } as SupabasePosition;
}

export function positionsFromRelay(payload: unknown): { positions: SupabasePosition[]; meta: RelayMeta } {
  const p = (payload ?? {}) as Record<string, any>;
  const arrivals = Array.isArray(p.arrivals) ? p.arrivals : [];
  const byMmsi = new Map<string, SupabasePosition>();
  arrivals.forEach((a: Record<string, unknown>, i: number) => {
    const pos = normalizeRelayArrival(a, i);
    if (!pos) return;
    const prev = byMmsi.get(pos.mmsi);
    if (!prev || Date.parse(pos.ts) > Date.parse(prev.ts)) byMmsi.set(pos.mmsi, pos);
  });
  const positions = [...byMmsi.values()].sort((x, y) => Date.parse(y.ts) - Date.parse(x.ts));
  const zones: RelayMeta["zones"] = {};
  for (const [name, z] of Object.entries(p.zones ?? {})) {
    const zz = z as Record<string, unknown>;
    zones[name] = { count: Number(zz.count ?? 0), cacheAgeMin: num(zz.cacheAgeMin) };
  }
  return {
    positions,
    meta: {
      available: true,
      updated: typeof p.updated === "string" ? p.updated : null,
      count: positions.length,
      creditsRemaining: p.creditsRemaining != null ? String(p.creditsRemaining) : null,
      zones,
      error: typeof p.error === "string" ? p.error : null,
    },
  };
}

async function fetchRelay(): Promise<CacheEntry> {
  const res = await fetch(relayUrl(), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Relais BESS HTTP ${res.status}`);
  const { positions, meta } = positionsFromRelay(await res.json());
  return { at: Date.now(), positions, meta };
}

export async function getBessRelayPositions(): Promise<{ positions: SupabasePosition[]; meta: RelayMeta }> {
  if (cache && Date.now() - cache.at < RELAY_CACHE_MS) return cache;
  inflight ??= fetchRelay()
    .then((entry) => { cache = entry; return entry; })
    .catch((error) => {
      if (cache) return cache; // dernier cache connu plutôt qu'un écran vide
      throw error;
    })
    .finally(() => { inflight = null; });
  try {
    return await inflight;
  } catch (error) {
    return {
      positions: [],
      meta: { available: false, updated: null, count: 0, creditsRemaining: null, zones: {}, error: error instanceof Error ? error.message : "Relais BESS indisponible" },
    };
  }
}

/** Fusion relais + Supabase : par MMSI, la position la plus récente gagne. */
export function mergePositions(relay: SupabasePosition[], persisted: SupabasePosition[]): SupabasePosition[] {
  const byMmsi = new Map<string, SupabasePosition>();
  for (const pos of [...persisted, ...relay]) {
    const prev = byMmsi.get(pos.mmsi);
    if (!prev || Date.parse(pos.ts) >= Date.parse(prev.ts)) byMmsi.set(pos.mmsi, pos);
  }
  return [...byMmsi.values()].sort((x, y) => Date.parse(y.ts) - Date.parse(x.ts));
}
