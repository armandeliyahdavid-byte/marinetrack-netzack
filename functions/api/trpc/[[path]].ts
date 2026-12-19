/**
 * MarineTrack — API tRPC en Cloudflare Pages Function (runtime Workers).
 * Remplace le serveur Express/tRPC de Render : aucun processus permanent,
 * aucun sommeil, démarrage à la demande à l'edge.
 *
 * Source opérationnelle : relais BESS public (Wingo/Pelyr), trois ports
 * Abidjan / Pointe-Noire / San-Pédro, positions réelles horodatées.
 * JAMAIS de paramètre refresh : le relais sert son cache et sa garde
 * réserve 2 000 crédits ; cette Function ne force aucune lecture Wingo.
 * Supabase reste optionnel (historique/alertes/rapports) et n'est lu que
 * si SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY sont définis en secrets
 * Pages (compte d'Armand uniquement). Aucun secret dans ce fichier.
 * Authentification Manus/OAuth non migrée : les procédures protégées
 * répondent UNAUTHORIZED, comme sur Render sans session.
 */
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { z } from "zod";

export interface Env {
  BESS_RELAY_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SAIS_PROVIDER?: string;
  SAIS_API_URL?: string;
  SAIS_API_KEY?: string;
  MYSHIPTRACKING_API_KEY?: string;
  NVIDIA_MODEL_ADVANCED?: string;
}

type Ctx = { env: Env };
const t = initTRPC.context<Ctx>().create({ transformer: superjson });
const publicProcedure = t.procedure;
const protectedProcedure = t.procedure.use(async () => {
  throw new TRPCError({ code: "UNAUTHORIZED", message: "Please login (10001)" });
});

/* ------------------------------------------------------------------ */
/* Relais BESS — même normalisation que server/bessRelay.ts (patch     */
/* San-Pédro compteurs), adaptée au runtime Workers (env en paramètre, */
/* cache mémoire d'isolat 5 min, aucun refresh forcé).                 */
/* ------------------------------------------------------------------ */

const BESS_RELAY_DEFAULT_URL = "https://bess-pelyr.armandeliyahdavid.workers.dev/";
const RELAY_CACHE_MS = 5 * 60 * 1000;
const RELAY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Position = {
  id: number; mmsi: string; latitude: number; longitude: number;
  lat: number; lon: number; sog: number | null; cog: number | null;
  src: "terrestrial" | "satellite" | "demo"; provider: string;
  isDemo: boolean; port: string; ts: string;
  receivedAt: string | null; createdAt: string | null;
  name?: string; destination?: string; vessel_name: string | null;
  shipType: number | null; vesselType: string | null;
  dwt: number | null; length: number | null;
};
type RelayMeta = {
  available: boolean; updated: string | null; count: number;
  creditsRemaining: string | null;
  zones: Record<string, { count: number; cacheAgeMin: number | null }>;
  error: string | null;
};

const CATEGORY_TO_TYPE: Record<string, string> = {
  tanker: "tanker", cargo: "cargo", tug: "tugboat", passenger: "passenger",
  fishing: "fishing", high_speed: "service", special: "service",
  pleasure: "yacht", other: "other", unknown: "other",
};
const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeRelayArrival(a: Record<string, unknown>, index = 0): Position | null {
  const mmsi = String(a.mmsi ?? "").trim();
  const lat = num(a.lat ?? a.latitude), lon = num(a.lon ?? a.longitude);
  if (!/^\d{9}$/.test(mmsi) || mmsi === "000000000") return null;
  if (lat === null || lon === null || lat === 0 || lon === 0) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const tsMs = Date.parse(String(a.at ?? a.ts ?? ""));
  const ts = Number.isFinite(tsMs) ? new Date(tsMs).toISOString() : new Date().toISOString();
  if (Date.now() - Date.parse(ts) > RELAY_MAX_AGE_MS) return null;
  const zone = String(a.zone ?? "").toLowerCase();
  const port = zone.includes("abidjan") ? "abidjan"
    : zone.includes("pointe") ? "pointe-noire"
    : zone.includes("san") ? "san-pedro" : "offshore";
  const origin = String(a.origin ?? "wingo").toLowerCase();
  const category = String(a.category ?? "unknown").toLowerCase();
  const sog = num(a.sog), cog = num(a.cog);
  const name = a.name ? String(a.name).trim() : undefined;
  return {
    id: -(index + 1), mmsi, lat, lon, latitude: lat, longitude: lon,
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
  };
}

export function positionsFromRelay(payload: unknown): { positions: Position[]; meta: RelayMeta } {
  const p = (payload ?? {}) as Record<string, any>;
  const arrivals = Array.isArray(p.arrivals) ? p.arrivals : [];
  const byMmsi = new Map<string, Position>();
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

type CacheEntry = { at: number; positions: Position[]; meta: RelayMeta };
let cache: CacheEntry | null = null;
let inflight: Promise<CacheEntry> | null = null;

export function relayUrl(env: Env): string {
  const url = new URL((env.BESS_RELAY_URL || BESS_RELAY_DEFAULT_URL).trim());
  url.searchParams.delete("refresh"); // jamais de renouvellement forcé (crédits)
  return url.toString();
}

async function getRelayPositions(env: Env): Promise<{ positions: Position[]; meta: RelayMeta }> {
  if (cache && Date.now() - cache.at < RELAY_CACHE_MS) return cache;
  inflight ??= (async () => {
    const res = await fetch(relayUrl(env), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Relais BESS HTTP ${res.status}`);
    const { positions, meta } = positionsFromRelay(await res.json());
    return { at: Date.now(), positions, meta };
  })()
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

/* ------------------------------------------------------------------ */
/* Supabase optionnel — lecture REST, mêmes requêtes que le serveur    */
/* Render (server/supabasePositions.ts, maritimeAlerts, riskReports).  */
/* ------------------------------------------------------------------ */

const CERTIFIED = ["aisstream", "vesselapi", "kpler", "aishub", "openwaters", "wingo", "pelyr"];
const supabaseConfigured = (env: Env) => Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);

async function supabaseRows<T>(env: Env, table: string, params: Record<string, string>): Promise<T[]> {
  const url = new URL(`${env.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1/${table}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Supabase ${table} ${res.status}`);
  return res.json() as Promise<T[]>;
}

function classifyPortZone(lat: number, lon: number): string {
  const inBox = (s: number, w: number, n: number, e: number) => lat >= s && lat <= n && lon >= w && lon <= e;
  if (inBox(4.8, -4.8, 5.8, -3.2)) return "abidjan";
  if (inBox(-5.5, 11.2, -4.2, 12.5)) return "pointe-noire";
  if (inBox(4.55, -6.85, 4.95, -6.35)) return "san-pedro";
  return "offshore";
}

async function getPositions(env: Env, limit = 500) {
  const relay = await getRelayPositions(env);
  const configured = supabaseConfigured(env);
  let persisted: Position[] = [];
  let supabaseError: string | undefined;
  let lastWriteAt: string | null = null;
  if (configured) {
    try {
      const rows = await supabaseRows<any>(env, "ais_positions", {
        select: "id,mmsi,latitude,longitude,sog,cog,ship_name,ship_type,vessel_type,nav_status,received_at,created_at,src,provider,is_demo",
        order: "received_at.desc",
        received_at: `gte.${new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()}`,
        is_demo: "eq.false",
        provider: `in.(${CERTIFIED.join(",")})`,
        limit: String(Math.min(Math.max(limit, 1), 1000)),
      });
      persisted = rows
        .filter((r) => typeof r.id === "number" && /^\d{9}$/.test(String(r.mmsi)) && Number(r.latitude) !== 0 && Number(r.longitude) !== 0)
        .map((r) => {
          const ts = r.received_at ?? r.created_at ?? new Date().toISOString();
          return {
            id: r.id, mmsi: String(r.mmsi),
            latitude: Number(r.latitude), longitude: Number(r.longitude),
            lat: Number(r.latitude), lon: Number(r.longitude),
            sog: r.sog == null ? null : Number(r.sog),
            cog: r.cog == null ? null : Number(r.cog),
            src: r.src === "satellite" ? "satellite" as const : "terrestrial" as const,
            provider: r.provider || "legacy-unclassified", isDemo: false,
            port: classifyPortZone(Number(r.latitude), Number(r.longitude)), ts,
            receivedAt: r.received_at, createdAt: r.created_at,
            name: r.ship_name ?? undefined, vessel_name: r.ship_name,
            shipType: r.ship_type == null ? null : Number(r.ship_type),
            vesselType: r.vessel_type ?? null, dwt: null, length: null,
          };
        });
      try {
        const writes = await supabaseRows<any>(env, "ais_positions", { select: "id,created_at", order: "created_at.desc", limit: "1" });
        lastWriteAt = writes[0]?.created_at ?? null;
      } catch { /* audit optionnel */ }
    } catch (error) {
      supabaseError = error instanceof Error ? error.message : "Supabase positions indisponible";
    }
  }
  const byMmsi = new Map<string, Position>();
  for (const pos of [...persisted, ...relay.positions]) {
    const prev = byMmsi.get(pos.mmsi);
    if (!prev || Date.parse(pos.ts) >= Date.parse(prev.ts)) byMmsi.set(pos.mmsi, pos);
  }
  const positions = [...byMmsi.values()]
    .sort((x, y) => Date.parse(y.ts) - Date.parse(x.ts))
    .slice(0, Math.min(Math.max(limit, 1), 1000));
  const available = relay.meta.available || persisted.length > 0;
  return {
    configured: relay.meta.available || configured,
    available,
    positions,
    fetchedAt: Date.now(),
    lastWriteAt,
    source: relay.meta.available && persisted.length ? "relais-bess+supabase" : relay.meta.available ? "relais-bess" : "supabase",
    supabaseConfigured: configured,
    relay: relay.meta,
    ...(supabaseError && !relay.meta.available ? { error: supabaseError } : {}),
    ...(relay.meta.error && !available ? { error: relay.meta.error } : {}),
  };
}

const FIXED_EQUIPMENT = /\b(?:JETTY|PONTOON|PONTON|BUOY|BOU[ÉE]E|BEACON|BALISE|FIXED|STATION|SHORE|TERMINAL EQUIPMENT|MOC OFFICE)\b/i;
const isCountableVessel = (mmsi?: string | null, name?: string | null) =>
  String(mmsi ?? "").trim() !== "999909999" &&
  !(name && FIXED_EQUIPMENT.test(name)) &&
  /^\d{9}$/.test(String(mmsi ?? "").trim());

async function getVesselsSummary(env: Env, limit = 1000) {
  if (!supabaseConfigured(env)) {
    const relay = await getRelayPositions(env);
    const vessels = relay.positions
      .filter((p) => isCountableVessel(p.mmsi, p.name))
      .slice(0, Math.min(Math.max(limit, 1), 5000))
      .map((p) => ({ mmsi: p.mmsi, name: p.name ?? null, latitude: p.lat, longitude: p.lon, sog: p.sog, cog: p.cog, receivedAt: p.ts }));
    return { configured: relay.meta.available, updatedAt: Date.now(), vessels, source: "relais-bess" as const, relay: relay.meta };
  }
  const rows = await supabaseRows<any>(env, "ais_positions", {
    select: "mmsi,ship_name,latitude,longitude,sog,cog,received_at,created_at",
    order: "received_at.desc", is_demo: "eq.false",
    provider: `in.(${CERTIFIED.join(",")})`,
    limit: String(Math.min(Math.max(limit, 1), 5000)),
  });
  const latest = new Map<string, any>();
  for (const r of rows) {
    if (latest.has(r.mmsi) || !isCountableVessel(r.mmsi, r.ship_name)) continue;
    if (!Number.isFinite(Number(r.latitude)) || !Number.isFinite(Number(r.longitude))) continue;
    latest.set(r.mmsi, {
      mmsi: r.mmsi, name: r.ship_name, latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      sog: r.sog == null ? null : Number(r.sog),
      cog: r.cog == null ? null : Number(r.cog),
      receivedAt: r.received_at ?? r.created_at,
    });
  }
  return { configured: true, updatedAt: Date.now(), vessels: [...latest.values()] };
}

/* S-AIS / MyShipTracking : mêmes formes que le serveur Render, lus      */
/* depuis les secrets Pages quand ils existent, sinon non configurés.   */
const SAIS_ZONES = {
  westAfrica: { label: "Afrique de l’Ouest", south: -6, west: -20, north: 20, east: 13 },
  abidjan: { label: "Abidjan", south: 4.5, west: -4.8, north: 5.6, east: -3.5 },
  pointeNoire: { label: "Pointe-Noire", south: -5.5, west: 11.2, north: -4.2, east: 12.5 },
  sanPedro: { label: "San-Pédro", south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
  gulfOfGuinea: { label: "Golfe de Guinée offshore", south: -8, west: -10, north: 8, east: 15 },
} as const;
type SaisZoneId = keyof typeof SAIS_ZONES;

async function searchSais(env: Env, zone: SaisZoneId) {
  const provider = env.SAIS_PROVIDER || "Kpler";
  if (!env.SAIS_API_URL || !env.SAIS_API_KEY) {
    return { configured: false, provider, zone, updatedAt: null, vessels: [] as any[], message: "Aucun fournisseur S-AIS configuré." };
  }
  const box = SAIS_ZONES[zone];
  const endpoint = new URL(env.SAIS_API_URL);
  const isKpler = provider.toLowerCase().includes("kpler") || endpoint.hostname === "api.kpler.com";
  if (isKpler) {
    endpoint.search = "";
    endpoint.searchParams.set("filter", `BBOX(positionGeometry, ${box.west}, ${box.south}, ${box.east}, ${box.north})`);
    endpoint.searchParams.set("format", "json");
  } else {
    Object.entries({ south: box.south, west: box.west, north: box.north, east: box.east })
      .forEach(([k, v]) => endpoint.searchParams.set(k, String(v)));
  }
  try {
    const res = await fetch(endpoint, {
      headers: { Authorization: `${isKpler ? "Basic" : "Bearer"} ${env.SAIS_API_KEY}`, "x-api-key": env.SAIS_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { configured: true, provider, zone, updatedAt: null, vessels: [] as any[], message: `Fournisseur S-AIS HTTP ${res.status}` };
    const payload: any = await res.json();
    const rows: any[] = Array.isArray(payload) ? payload
      : Array.isArray(payload?.features) ? payload.features
      : ["vessels", "ships", "positions", "data", "results"].map((k) => payload?.[k]).find(Array.isArray) ?? [];
    const vessels = rows.map((row: any) => {
      const props = row?.properties ?? {};
      const coords = row?.geometry?.coordinates ?? [];
      const r = { ...props, ...row };
      const mmsi = String(r.mmsi ?? r.MMSI ?? r.imo ?? "");
      const latitude = Number(r.latitude ?? r.lat ?? r.Latitude ?? coords[1]);
      const longitude = Number(r.longitude ?? r.lon ?? r.lng ?? r.Longitude ?? coords[0]);
      if (!/^\d{9}$/.test(mmsi) || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude === 0 || longitude === 0) return null;
      const heading = Number(r.cog ?? r.course ?? r.heading);
      const ts = Date.parse(String(r.timestamp ?? r.ts ?? r.lastSeen ?? ""));
      return {
        mmsi, name: String(r.name ?? r.shipName ?? r.ship_name ?? r.vessel_name ?? "").trim() || undefined,
        latitude, longitude,
        speedKnots: Number.isFinite(Number(r.sog ?? r.speed ?? r.speedKnots)) ? Number(r.sog ?? r.speed ?? r.speedKnots) : 0,
        heading: Number.isFinite(heading) && heading >= 0 && heading <= 360 ? heading : undefined,
        destination: String(r.destination ?? "").trim() || undefined,
        lastSeen: Number.isFinite(ts) ? ts : Date.now(), source: "satellite" as const,
      };
    }).filter(Boolean);
    return { configured: true, provider, zone, updatedAt: Date.now(), vessels, message: `${vessels.length} position(s) S-AIS reçue(s)` };
  } catch {
    return { configured: true, provider, zone, updatedAt: null, vessels: [] as any[], message: "Fournisseur S-AIS inaccessible." };
  }
}

/* ------------------------------------------------------------------ */
/* Routeur — mêmes procédures que server/routers.ts. Les sources       */
/* AISstream/SAR, désactivées sur Render, restent honnêtement vides.   */
/* ------------------------------------------------------------------ */

const aisstreamStatus = (env: Env) => ({
  configured: false, connected: false, lastMessageAt: null, lastPositionAt: null,
  receivedPositionReports: 0, receivedPositionFrames: 0, rejectedPositionReports: 0,
  rejectedByReason: {} as Record<string, number>, receivedStaticData: 0,
  source: "AISstream" as const, serverOnly: true as const,
});

export const appRouter = t.router({
  system: t.router({
    health: publicProcedure
      .input(z.object({ timestamp: z.number().min(0) }))
      .query(() => ({ ok: true })),
    notifyOwner: protectedProcedure
      .input(z.object({ title: z.string().min(1), content: z.string().min(1) }))
      .mutation(() => ({ success: false as const })),
  }),
  auth: t.router({
    me: publicProcedure.query(() => null),
    logout: publicProcedure.mutation(() => ({ success: true as const })),
  }),
  sar: t.router({
    latest: publicProcedure.query(() => ({ detections: [] as any[], source: "Sentinel-1", generatedAt: Date.now() })),
    status: publicProcedure.query(({ ctx }) => aisstreamStatus(ctx.env)),
  }),
  portRegister: t.router({
    live: publicProcedure.query(() => ({ port: "Pointe-Noire", updatedAt: Date.now(), vessels: [] as any[], source: "AISstream" as const })),
    myshipLive: publicProcedure.query(({ ctx }) => ({
      configured: Boolean(ctx.env.MYSHIPTRACKING_API_KEY),
      updatedAt: null, vessels: [] as any[],
      source: "MyShipTracking" as const, coverage: "terrestrial" as const,
    })),
  }),
  settings: t.router({
    myshipStatus: protectedProcedure.query(() => ({ configured: false, source: "MyShipTracking" as const, coverage: "terrestrial" as const })),
    setMyshipApiKey: protectedProcedure.input(z.object({ apiKey: z.string().min(1).max(512) }))
      .mutation(() => ({ configured: false, valid: false, status: null, message: "Non migré" })),
    saisStatus: protectedProcedure.query(() => ({ configured: false, provider: "Fournisseur S-AIS", hasEndpoint: false, coverage: "satellite" as const })),
    setSaisConfig: protectedProcedure.input(z.object({ provider: z.string().min(1).max(100), apiUrl: z.string().url().max(500), apiKey: z.string().min(1).max(512) }))
      .mutation(() => ({ valid: false, configured: false, message: "Non migré" })),
  }),
  ais: t.router({
    global: publicProcedure.query(() => ({ updatedAt: Date.now(), vessels: [] as any[], source: "AISstream" as const })),
    history: publicProcedure.query(() => ({ updatedAt: Date.now(), frames: [] as any[], source: "AISstream" as const })),
    offshore: publicProcedure.query(() => ({ updatedAt: Date.now(), horizonMinutes: 30, predictions: [] as any[], source: "AISstream + trajectory estimate" as const })),
  }),
  supabase: t.router({
    positions: publicProcedure.query(({ ctx }) => getPositions(ctx.env)),
    vesselsSummary: publicProcedure.query(({ ctx }) => getVesselsSummary(ctx.env)),
  }),
  aishub: t.router({
    refresh: protectedProcedure.mutation(() => ({ success: false })),
  }),
  maritimeAlerts: t.router({
    recent: publicProcedure.query(async ({ ctx }) => {
      if (!supabaseConfigured(ctx.env)) return { configured: false, alerts: [] as any[], fetchedAt: Date.now() };
      try {
        const alerts = await supabaseRows<any>(ctx.env, "maritime_alerts", {
          select: "id,mmsi,vessel_name,port,severity,alert_type,message,lat,lon,sog,cog,detected_at",
          severity: "eq.critical", order: "detected_at.desc", limit: "20",
        });
        return { configured: true, alerts, fetchedAt: Date.now() };
      } catch (error) {
        return { configured: true, alerts: [] as any[], fetchedAt: Date.now(), error: error instanceof Error ? error.message : "Alertes indisponibles" };
      }
    }),
    acknowledge: protectedProcedure.input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input }) => ({ success: true, id: input.id })),
  }),
  riskReports: t.router({
    dashboard: publicProcedure.query(async ({ ctx }) => {
      if (!supabaseConfigured(ctx.env)) return { configured: false, reports: [] as any[], alerts: [] as any[], fetchedAt: Date.now() };
      try {
        const [reports, alerts] = await Promise.all([
          supabaseRows<any>(ctx.env, "ai_risk_reports", {
            select: "id,created_at,generated_at,model,ports,sources,lookback_minutes,positions_count,analysis,usage,status,error_message",
            order: "generated_at.desc", limit: "20",
          }),
          supabaseRows<any>(ctx.env, "maritime_alerts", {
            select: "id,mmsi,vessel_name,port,severity,alert_type,message,lat,lon,detected_at,acknowledged_at",
            acknowledged_at: "is.null", severity: "in.(warning,critical)",
            order: "detected_at.desc", limit: "20",
          }),
        ]);
        return { configured: true, reports, alerts, fetchedAt: Date.now() };
      } catch (error) {
        return { configured: true, reports: [] as any[], alerts: [] as any[], fetchedAt: Date.now(), error: error instanceof Error ? error.message : "Rapports indisponibles" };
      }
    }),
  }),
  sais: t.router({
    zones: publicProcedure.query(() => SAIS_ZONES),
    search: publicProcedure
      .input(z.object({ zone: z.enum(["westAfrica", "abidjan", "pointeNoire", "sanPedro", "gulfOfGuinea"]) }))
      .query(({ ctx, input }) => searchSais(ctx.env, input.zone)),
  }),
  ai: t.router({
    config: protectedProcedure.query(({ ctx }) => ({
      productionModel: "nvidia/nemotron-3.5-lightning-30b-a3b",
      advancedModel: ctx.env.NVIDIA_MODEL_ADVANCED || "nvidia/nemotron-3.5-super-vl-120b-a12b",
      advancedAvailable: Boolean(ctx.env.NVIDIA_MODEL_ADVANCED?.trim()),
      estimatedCost: "Non communiqué par NVIDIA pour ce compte — vérifier le tableau de bord avant activation.",
    })),
    analyze: protectedProcedure
      .input(z.object({ question: z.string().max(800).optional(), model: z.string().optional() }))
      .mutation(() => { throw new TRPCError({ code: "UNAUTHORIZED", message: "Please login (10001)" }); }),
  }),
});

type PagesFunction<E> = (context: { request: Request; env: E }) => Promise<Response>;

export const onRequest: PagesFunction<Env> = (context) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req: context.request,
    router: appRouter,
    createContext: () => ({ env: context.env }),
  });
