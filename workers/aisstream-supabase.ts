import "dotenv/config";
import { classifyAisShipType, type AisVesselCategory } from "../shared/aisShipType";

const AISSTREAM_URL = "wss://stream.aisstream.io/v0/stream";
const PROVIDER = "aisstream";
const BATCH_SIZE = 100;
const FLUSH_INTERVAL_MS = 2_000;
const RECONNECT_DELAY_MS = 5_000;
const MAX_QUEUE_SIZE = 5_000;
const RAW_LOG_ENABLED = process.env.AIS_RAW_LOG === "1";
const RAW_LOG_PORTS = new Set((process.env.AIS_LOG_PORTS ?? "abidjan,pointe-noire").split(",").map((port) => port.trim()).filter(Boolean));
export const AISSTREAM_BBOX: [[number, number], [number, number]] = [[-6.0, -20.0], [20.0, 13.0]];

type PortName = "abidjan" | "pointe-noire" | "offshore";
const PORTS_BBOX = {
  abidjan: { south: 4.80, west: -4.80, north: 5.80, east: -3.20 },
  "pointe-noire": { south: -5.5, west: 11.2, north: -4.2, east: 12.5 },
} as const;
type PositionRow = {
  mmsi: string;
  ship_name: string | null;
  latitude: number;
  longitude: number;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  nav_status: number | null;
  ship_type: number | null;
  vessel_type: AisVesselCategory;
  ts: string;
  received_at: string;
};
type StaticData = { name?: string; destination?: string; shipType?: number; vesselType?: AisVesselCategory };

type Env = {
  aisKey: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  bbox: [[number, number], [number, number]];
};

const env: Env = {
  aisKey: process.env.AISSTREAM_API_KEY ?? "",
  supabaseUrl: process.env.SUPABASE_URL ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  // Zone d’intérêt opérationnelle : Abidjan, Pointe-Noire et corridor offshore
  // du Golfe de Guinée. Les positions hors des deux BBOX portuaires sont
  // conservées avec port="offshore".
  bbox: AISSTREAM_BBOX,
};

function assertConfiguration() {
  const missing = [
    !env.aisKey && "AISSTREAM_API_KEY",
    !env.supabaseUrl && "SUPABASE_URL",
    !env.supabaseServiceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
  ].filter(Boolean);
  if (missing.length) throw new Error(`Configuration manquante: ${missing.join(", ")}`);
}

function isValidPosition(lat: number, lon: number) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0 && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function firstCoordinate(...values: unknown[]) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number !== 0) return number;
  }
  return 0;
}

function distanceNm(aLat: number, aLon: number, bLat: number, bLon: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 3440.065 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function inferPort(lat: number, lon: number): "abidjan" | "pointe-noire" | null {
  for (const [port, bbox] of Object.entries(PORTS_BBOX)) {
    if (lat >= bbox.south && lat <= bbox.north && lon >= bbox.west && lon <= bbox.east) {
      return port as "abidjan" | "pointe-noire";
    }
  }
  return null;
}

function classifyPort(lat: number, lon: number): PortName {
  return inferPort(lat, lon) ?? "offshore";
}

const staticByMmsi = new Map<string, StaticData>();
const positionsQueue: PositionRow[] = [];
const slowSinceByMmsi = new Map<string, number>();
const alertCooldownByKey = new Map<string, number>();
let flushInProgress = false;
let received = 0;
let inserted = 0;
let lastSuccessfulSupabaseWriteAt: string | null = null;
let lastSupabaseWriteError: string | null = null;
const receivedByPort: Record<PortName, number> = { abidjan: 0, "pointe-noire": 0, offshore: 0 };
let rawPositionSampleLogged = false;

function apiUrl(resource: string) {
  return `${env.supabaseUrl.replace(/\/$/, "")}/rest/v1/${resource}`;
}

async function supabaseInsert(resource: string, rows: unknown[]) {
  if (!rows.length) return;
  const response = await fetch(apiUrl(resource), {
    method: "POST",
    headers: {
      apikey: env.supabaseServiceRoleKey,
      Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!response.ok) throw new Error(`Supabase ${resource} ${response.status}: ${await response.text()}`);
}

async function evaluateCriticalAlert(input: { mmsi: string; name?: string | null; port: PortName; lat: number; lon: number; sog: number | null; cog: number | null }) {
  if (input.port === "offshore" || input.sog == null || input.sog > 0.5) {
    slowSinceByMmsi.delete(input.mmsi);
    return;
  }
  const now = Date.now();
  const slowSince = slowSinceByMmsi.get(input.mmsi) ?? now;
  slowSinceByMmsi.set(input.mmsi, slowSince);
  if (now - slowSince < 20 * 60_000) return;
  const cooldownKey = `${input.mmsi}:stopped:${Math.floor(now / (30 * 60_000))}`;
  if ((alertCooldownByKey.get(input.mmsi) ?? 0) > now) return;
  alertCooldownByKey.set(input.mmsi, now + 30 * 60_000);
  try {
    await supabaseInsert("maritime_alerts", [{
      mmsi: input.mmsi,
      vessel_name: input.name ?? null,
      port: input.port,
      severity: "critical",
      alert_type: "stopped_vessel",
      message: "Navire à vitesse très faible (≤ 0,5 kn) depuis au moins 20 minutes ; vérification recommandée.",
      lat: input.lat,
      lon: input.lon,
      sog: input.sog,
      cog: input.cog,
      detected_at: new Date(now).toISOString(),
      cooldown_key: cooldownKey,
    }]);
    console.log(JSON.stringify({ event: "critical_alert_inserted", mmsi: input.mmsi, port: input.port }));
  } catch (error) {
    console.error("Erreur d’insertion alerte maritime:", error instanceof Error ? error.message : error);
  }
}

async function flush() {
  if (flushInProgress || !positionsQueue.length) return;
  flushInProgress = true;
  const positions = positionsQueue.splice(0, BATCH_SIZE);
  try {
    await supabaseInsert("ais_positions", positions);
    inserted += positions.length;
    lastSuccessfulSupabaseWriteAt = new Date().toISOString();
    lastSupabaseWriteError = null;
    console.log(JSON.stringify({ event: "supabase_insert_success", resource: "ais_positions", positions: positions.length, totalInserted: inserted, writtenAt: lastSuccessfulSupabaseWriteAt }));
  } catch (error) {
    positionsQueue.unshift(...positions);
    lastSupabaseWriteError = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ event: "supabase_insert_error", resource: "ais_positions", positions: positions.length, error: lastSupabaseWriteError, failedAt: new Date().toISOString() }));
    flushInProgress = false;
    return;
  } finally {
    flushInProgress = false;
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function eventTimestamp(meta: Record<string, any>, report: Record<string, any>) {
  const candidate = text(meta.time_utc ?? report.time_utc);
  const parsed = candidate ? Date.parse(candidate) : Number.NaN;
  const now = Date.now();
  if (!Number.isFinite(parsed)) return { timestamp: null, reason: "timestamp_absent_ou_invalide" };
  if (parsed < Date.parse("2020-01-01T00:00:00Z")) return { timestamp: null, reason: "timestamp_avant_2020" };
  if (parsed > now + 60 * 60_000) return { timestamp: null, reason: "timestamp_dans_le_futur" };
  return { timestamp: new Date(parsed).toISOString(), reason: null };
}

function ingestPosition(data: Record<string, any>) {
  if (!rawPositionSampleLogged) {
    rawPositionSampleLogged = true;
    console.log(JSON.stringify({ event: "ais_raw_position_sample", message: data }));
  }
  const report = data.Message?.PositionReport ?? {};
  const meta = data.MetaData ?? {};
  const mmsi = String(meta.MMSI ?? report.UserID ?? "");
  // AISstream peut conserver Latitude/Longitude à 0 dans MetaData ; les coordonnées
  // opérationnelles du message PositionReport sont prioritaires lorsqu’elles existent.
  const lat = firstCoordinate(report.Latitude, meta.latitude, meta.Latitude);
  const lon = firstCoordinate(report.Longitude, meta.longitude, meta.Longitude);
  if (!/^\d{9}$/.test(mmsi)) {
    console.warn(JSON.stringify({ event: "ais_position_rejected", reason: "mmsi_invalide", mmsi }));
    return;
  }
  if (!isValidPosition(lat, lon)) {
    console.warn(JSON.stringify({ event: "ais_position_rejected", reason: "coordonnees_invalides", mmsi, lat, lon, reportFields: Object.keys(report), metadataFields: Object.keys(meta) }));
    return;
  }
  const sog = Number(report.Sog);
  const speed = Number.isFinite(sog) && sog >= 0 && sog <= 102.3 ? sog : null;
  const headingValue = Number(report.TrueHeading);
  const heading = Number.isFinite(headingValue) && headingValue >= 0 && headingValue <= 360 ? headingValue : null;
  const course = Number(report.Cog);
  const cog = Number.isFinite(course) && course >= 0 && course <= 360 ? course : null;
  const navStatusValue = Number(report.NavigationalStatus);
  const navStatus = Number.isFinite(navStatusValue) && navStatusValue >= 0 && navStatusValue <= 15 ? navStatusValue : null;
  const eventTime = eventTimestamp(meta, report);
  if (!eventTime.timestamp) {
    console.warn(JSON.stringify({ event: "ais_position_rejected", reason: eventTime.reason, mmsi, receivedAt: new Date().toISOString() }));
    return;
  }
  const receivedAt = new Date().toISOString();
  const now = eventTime.timestamp;
  const port = classifyPort(lat, lon);
  receivedByPort[port] += 1;
  if (RAW_LOG_ENABLED && RAW_LOG_PORTS.has(port)) {
    console.log(JSON.stringify({ event: "ais_raw_position", port, receivedAt: new Date().toISOString(), payload: data }));
  }
  const staticData = staticByMmsi.get(mmsi);
  const vesselName = staticData?.name ?? (text(meta.ShipName) || null);
  const shipTypeValue = staticData?.shipType ?? Number(meta.ShipType ?? report.ShipType);
  const vesselType = staticData?.vesselType ?? classifyAisShipType(shipTypeValue);
  // Production expose actuellement uniquement ces colonnes dans ais_positions.
  // La classification port/offshore reste calculée et journalisée ici ; elle
  // sera persistée automatiquement dès que la migration de colonnes sera appliquée.
  const baseRow = { mmsi, ship_name: vesselName, latitude: lat, longitude: lon, sog: speed, cog, heading, nav_status: navStatus, ts: now, received_at: receivedAt, created_at: receivedAt, src: "terrestrial" as const, provider: PROVIDER, is_demo: false, port };
  const row = process.env.AISSTORE_SHIPTYPE_COLUMNS === "1"
    ? { ...baseRow, ship_type: Number.isInteger(shipTypeValue) ? shipTypeValue : null, vessel_type: vesselType }
    : baseRow;
  positionsQueue.push(row);
  void evaluateCriticalAlert({ mmsi, name: vesselName, port, lat, lon, sog: speed, cog });
  received += 1;
  if (positionsQueue.length >= MAX_QUEUE_SIZE) positionsQueue.splice(0, positionsQueue.length - MAX_QUEUE_SIZE);
  if (positionsQueue.length >= BATCH_SIZE) void flush();
}

function ingestStatic(data: Record<string, any>) {
  const staticData = data.Message?.ShipStaticData ?? {};
  const meta = data.MetaData ?? {};
  const mmsi = String(meta.MMSI ?? staticData.UserID ?? "");
  if (!/^\d{9}$/.test(mmsi)) return;
  const shipTypeValue = Number(staticData.Type ?? staticData.ShipType ?? meta.ShipType);
  staticByMmsi.set(mmsi, { name: text(staticData.Name ?? meta.ShipName) || undefined, destination: text(staticData.Destination) || undefined, shipType: Number.isInteger(shipTypeValue) ? shipTypeValue : undefined, vesselType: classifyAisShipType(shipTypeValue) });
}

async function decodeMessage(raw: unknown): Promise<Record<string, any>> {
  if (typeof raw === "string") return JSON.parse(raw);
  if (raw instanceof ArrayBuffer) return JSON.parse(new TextDecoder().decode(raw));
  if (raw && typeof (raw as { arrayBuffer?: unknown }).arrayBuffer === "function") {
    const buffer = await (raw as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer();
    return JSON.parse(new TextDecoder().decode(buffer));
  }
  return JSON.parse(String(raw));
}

async function connect() {
  console.log(JSON.stringify({ event: "ais_connecting", bbox: env.bbox, provider: PROVIDER }));
  const socket = new WebSocket(AISSTREAM_URL);
  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ APIKey: env.aisKey, BoundingBoxes: [env.bbox], FilterMessageTypes: ["PositionReport", "ShipStaticData"] }));
    console.log(JSON.stringify({ event: "ais_connected" }));
  });
  socket.addEventListener("message", (event) => {
    void (async () => {
    try {
      const data = await decodeMessage(event.data);
      if (data.MessageType === "ShipStaticData") ingestStatic(data);
      if (data.MessageType === "PositionReport") ingestPosition(data);
    } catch (error) {
      console.error("Trame AIS ignorée:", error instanceof Error ? error.message : error);
    }
    })();
  });
  socket.addEventListener("error", () => console.error("Erreur WebSocket AISstream"));
  socket.addEventListener("close", (event) => {
    console.warn(JSON.stringify({ event: "ais_closed", code: event.code, reason: event.reason || "non fourni", reconnectInSeconds: RECONNECT_DELAY_MS / 1000 }));
    setTimeout(() => void connect(), RECONNECT_DELAY_MS);
  });
}

async function main() {
  assertConfiguration();
  console.log(JSON.stringify({ event: "worker_start", provider: PROVIDER, supabase: env.supabaseUrl.replace(/(https?:\/\/)[^/]+/, "$1…") }));
  setInterval(() => void flush(), FLUSH_INTERVAL_MS);
  setInterval(() => console.log(JSON.stringify({ event: "worker_stats", received, queued: positionsQueue.length, cachedStatic: staticByMmsi.size, receivedByPort, lastSuccessfulSupabaseWriteAt, lastSupabaseWriteError })), 60_000);
  await connect();
}

process.on("SIGINT", async () => { await flush(); process.exit(0); });
process.on("SIGTERM", async () => { await flush(); process.exit(0); });

void main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
