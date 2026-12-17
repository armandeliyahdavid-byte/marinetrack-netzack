import { ENV } from "./_core/env";

const TABLE_POSITIONS = "ais_positions";
const TABLE_ALERTS = "maritime_alerts";
const TABLE_REPORTS = "ai_risk_reports";

export type PersistableAnalysis = {
  model?: string;
  positionsCount?: number;
  analysis?: string;
  usage?: unknown;
};

type AisRow = {
  mmsi: string;
  ship_name?: string | null;
  latitude: number;
  longitude: number;
  sog?: number | null;
  cog?: number | null;
  ts: string;
  received_at: string;
  provider?: string | null;
  is_demo?: boolean | null;
};

const DEMO_MMSIS = new Set(["636123456", "636123457", "636123458", "636123459"]);
const DEMO_DATA_ENABLED = process.env.DEMO_DATA === "true";

function inferPort(row: Pick<AisRow, "latitude" | "longitude">) {
  if (row.latitude >= 4.8 && row.latitude <= 5.8 && row.longitude >= -4.8 && row.longitude <= -3.2) return "abidjan";
  if (row.latitude >= -5.5 && row.latitude <= -4.2 && row.longitude >= 11.2 && row.longitude <= 12.5) return "pointe-noire";
  if (row.latitude >= 4.55 && row.latitude <= 4.95 && row.longitude >= -6.85 && row.longitude <= -6.35) return "san-pedro";
  return "offshore";
}

const CERTIFIED_LIVE_PROVIDERS = ["aisstream", "vesselapi", "kpler", "aishub", "openwaters"];

function restUrl(table: string, params?: Record<string, string>) {
  const url = new URL(`${ENV.supabaseUrl.replace(/\/$/, "")}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
  return url;
}

function restHeaders(prefer?: string) {
  return {
    apikey: ENV.supabaseServiceRoleKey,
    Authorization: `Bearer ${ENV.supabaseServiceRoleKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseFetch(table: string, params?: Record<string, string>) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) return [] as AisRow[];
  const response = await fetch(restUrl(table, params), { headers: restHeaders() });
  if (!response.ok) throw new Error(`Supabase ${table} ${response.status}`);
  return response.json() as Promise<AisRow[]>;
}

async function insertRows(table: string, rows: unknown[]) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey || rows.length === 0) return;
  const response = await fetch(restUrl(table), {
    method: "POST",
    headers: restHeaders("return=minimal,resolution=ignore-duplicates"),
    body: JSON.stringify(rows),
  });
  if (!response.ok && response.status !== 409) throw new Error(`Supabase insert ${table} ${response.status}`);
}

export async function seedDemoAisPositionsIfNeeded() {
  if (!DEMO_DATA_ENABLED) return { seeded: false, reason: "demo_data_desactive" };
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) return { seeded: false, reason: "supabase_non_configure" };
  const recent = await supabaseFetch(TABLE_POSITIONS, {
    select: "mmsi,received_at",
    received_at: `gte.${new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()}`,
    limit: "200",
  });
  const hasRecentReal = recent.some((row) => !DEMO_MMSIS.has(row.mmsi));
  if (hasRecentReal || recent.some((row) => DEMO_MMSIS.has(row.mmsi))) return { seeded: false, reason: hasRecentReal ? "donnees_reelles_recentes" : "demo_deja_present" };

  const now = Date.now();
  const demo = [
    { mmsi: "636123456", vessel_name: "MV VRIDI ANCHOR", latitude: 5.255, longitude: -4.020, sog: 0.8, cog: 92, port: "abidjan", scenario: "drift_at_anchor" },
    { mmsi: "636123457", vessel_name: "COTE D IVOIRE EXPRESS", latitude: 5.270, longitude: -4.055, sog: 15.4, cog: 248, port: "abidjan", scenario: "excessive_speed" },
    { mmsi: "636123458", vessel_name: "GULF OF GUINEA STAR", latitude: 5.115, longitude: -4.315, sog: 9.2, cog: 180, port: "offshore", scenario: "signal_lost" },
    { mmsi: "636123459", vessel_name: "POINTE NOIRE SUPPLY", latitude: -4.780, longitude: 11.865, sog: 0.2, cog: 0, port: "pointe-noire", scenario: "moored_reference" },
  ];
  await insertRows(TABLE_POSITIONS, demo.map((vessel, index) => {
    const receivedAt = new Date(now - (vessel.scenario === "signal_lost" ? 70 : index) * 60 * 1000).toISOString();
    return { mmsi: vessel.mmsi, ship_name: vessel.vessel_name, latitude: vessel.latitude, longitude: vessel.longitude, sog: vessel.sog, cog: vessel.cog, heading: vessel.cog, nav_status: 1, ts: receivedAt, received_at: receivedAt, created_at: receivedAt, provider: "demo-seed", is_demo: true };
  }));
  return { seeded: true, reason: "aucune_donnee_reelle_recente" };
}

function cooldownKey(type: string, mmsi: string, now = Date.now()) {
  return `demo:${type}:${mmsi}:${new Date(now).toISOString().slice(0, 10)}`;
}

export function detectAisAlerts(rows: AisRow[], now = Date.now()) {
  const latest = new Map<string, AisRow>();
  for (const row of rows) if (!latest.has(row.mmsi)) latest.set(row.mmsi, row);
  const detections: Array<Record<string, unknown>> = [];
  for (const row of Array.from(latest.values())) {
    const port = inferPort(row);
    const name = row.ship_name ?? `MMSI ${row.mmsi}`;
    const ageMinutes = (now - new Date(row.received_at).getTime()) / 60000;
    if (row.sog != null && row.sog >= 0.3 && row.sog <= 1.2 && port !== "offshore") {
      detections.push({ mmsi: row.mmsi, vessel_name: name, port, severity: "warning", alert_type: "drift_at_anchor", message: `${name} dérive au mouillage à ${row.sog.toFixed(1)} kn.`, lat: row.latitude, lon: row.longitude, sog: row.sog, cog: row.cog, cooldown_key: cooldownKey("drift_at_anchor", row.mmsi, now) });
    }
    const inVridi = port === "abidjan" && row.latitude >= 5.15 && row.latitude <= 5.35 && row.longitude >= -4.20 && row.longitude <= -3.90;
    if (inVridi && row.sog != null && row.sog > 12) {
      detections.push({ mmsi: row.mmsi, vessel_name: name, port: "abidjan", severity: "critical", alert_type: "excessive_speed", message: `${name} dépasse 12 kn dans le chenal de Vridi (${row.sog.toFixed(1)} kn).`, lat: row.latitude, lon: row.longitude, sog: row.sog, cog: row.cog, cooldown_key: cooldownKey("excessive_speed", row.mmsi, now) });
    }
    // Les alertes opérationnelles sont limitées aux deux zones portuaires
    // surveillées ; une position offshore ne déclenche jamais d’alerte
    // critique ou de perte de signal par défaut.
    if (port !== "offshore" && ageMinutes > 45) {
      detections.push({ mmsi: row.mmsi, vessel_name: name, port, severity: "high", alert_type: "signal_lost", message: `${name} n’a pas émis de position depuis ${Math.round(ageMinutes)} minutes.`, lat: row.latitude, lon: row.longitude, sog: row.sog, cog: row.cog, cooldown_key: cooldownKey("signal_lost", row.mmsi, now) });
    }
  }
  return { latestCount: latest.size, detections };
}

export async function scanAisForAlerts() {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) return { scanned: 0, created: 0, error: "supabase_non_configure" };
  const rows = await supabaseFetch(TABLE_POSITIONS, {
    select: "mmsi,ship_name,latitude,longitude,sog,cog,ts,received_at,provider,is_demo",
    is_demo: "eq.false",
    provider: `in.(${CERTIFIED_LIVE_PROVIDERS.join(",")})`,
    order: "received_at.desc",
    limit: "500",
  });
  const detected = detectAisAlerts(rows);
  await insertRows(TABLE_ALERTS, detected.detections.map((detection) => ({ ...detection, detected_at: new Date().toISOString() })));
  return { scanned: detected.latestCount, created: detected.detections.length };
}

export async function prepareDemoRiskData() {
  const seed = await seedDemoAisPositionsIfNeeded();
  const scan = await scanAisForAlerts();
  return { seed, scan };
}

export async function persistRiskReport(result: PersistableAnalysis, status: "completed" | "failed", errorMessage?: string) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) return;
  const rows = await supabaseFetch(TABLE_POSITIONS, {
    select: "mmsi,latitude,longitude,provider,is_demo",
    is_demo: "eq.false",
    provider: `in.(${CERTIFIED_LIVE_PROVIDERS.join(",")})`,
    order: "received_at.desc",
    limit: "500",
  });
  const ports = Array.from(new Set(rows.map((row) => inferPort(row))));
  const sources = Array.from(new Set(rows.map((row) => row.provider).filter((provider): provider is string => Boolean(provider))));
  await insertRows(TABLE_REPORTS, [{
    model: result.model ?? "nvidia/nemotron-3.5-lightning-30b-a3b",
    ports: ports.length ? ports : ["abidjan", "pointe-noire", "offshore"],
    sources: sources.length ? sources : ["demo"],
    lookback_minutes: 60,
    positions_count: Math.max(0, Number(result.positionsCount ?? rows.length) || 0),
    analysis: result.analysis?.trim() || "Analyse NVIDIA indisponible.",
    usage: result.usage ?? null,
    status,
    error_message: errorMessage ?? null,
  }]);
}
