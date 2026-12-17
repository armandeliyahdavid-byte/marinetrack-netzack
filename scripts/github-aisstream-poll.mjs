import { writeFileSync } from "node:fs";

const AISSTREAM_URL = "wss://stream.aisstream.io/v0/stream";
const RUN_MS = Number(process.env.AIS_RUN_SECONDS ?? 300) * 1000;
const FLUSH_INTERVAL_MS = 2_000;
const BATCH_SIZE = 100;
const AIS_BBOXES = [
  [[14.55, -17.65], [14.90, -17.25]],
  [[4.80, -4.20], [5.60, -3.70]],
  [[4.60, -6.80], [5.00, -6.40]],
  [[-5.50, 11.20], [-4.20, 12.50]],
  [[-6.00, -18.00], [15.00, 13.00]],
];
const PORT_ZONE_BOUNDS = {
  dakar: { south: 14.55, west: -17.65, north: 14.90, east: -17.25 },
  abidjan: { south: 4.8, west: -4.8, north: 5.8, east: -3.2 },
  "pointe-noire": { south: -5.5, west: 11.2, north: -4.2, east: 12.5 },
  "san-pedro": { south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
};

const env = {
  aisKey: process.env.AISSTREAM_API_KEY ?? "",
  supabaseUrl: process.env.SUPABASE_URL ?? "",
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
};
const missing = [
  !env.aisKey && "AISSTREAM_API_KEY",
  !env.supabaseUrl && "SUPABASE_URL",
  !env.serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
].filter(Boolean);
if (missing.length) throw new Error(`Secrets manquants: ${missing.join(", ")}`);

const queue = [];
const staticByMmsi = new Map();
let received = 0;
let inserted = 0;
let rejected = 0;
let socketOpenedAt = null;
let subscriptionSentAt = null;
const byZone = { dakar: 0, abidjan: 0, "pointe-noire": 0, "san-pedro": 0, offshore: 0 };
const rejectedByReason = {};

const text = (value) => (typeof value === "string" ? value.trim() : "");
const reject = (reason) => {
  rejected += 1;
  rejectedByReason[reason] = (rejectedByReason[reason] ?? 0) + 1;
};
const validPosition = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) &&
  lat !== 0 && lon !== 0 && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
  AIS_BBOXES.some(([[south, west], [north, east]]) => lat >= south && lat <= north && lon >= west && lon <= east);
const firstCoordinate = (...values) => values.map(Number).find((value) => Number.isFinite(value)) ?? Number.NaN;
const inBounds = (lat, lon, box) => lat >= box.south && lat <= box.north && lon >= box.west && lon <= box.east;
const classifyZone = (lat, lon) => {
  if (inBounds(lat, lon, PORT_ZONE_BOUNDS.dakar)) return "dakar";
  if (inBounds(lat, lon, PORT_ZONE_BOUNDS.abidjan)) return "abidjan";
  if (inBounds(lat, lon, PORT_ZONE_BOUNDS["pointe-noire"])) return "pointe-noire";
  if (inBounds(lat, lon, PORT_ZONE_BOUNDS["san-pedro"])) return "san-pedro";
  return "offshore";
};
const supabaseUrl = (resource) => `${env.supabaseUrl.replace(/\/$/, "")}/rest/v1/${resource}`;

async function insert(rows) {
  if (!rows.length) return;
  const response = await fetch(supabaseUrl("ais_positions"), {
    method: "POST",
    headers: {
      apikey: env.serviceKey,
      Authorization: `Bearer ${env.serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!response.ok) throw new Error(`Supabase ais_positions ${response.status}: ${await response.text()}`);
}

async function flush() {
  if (!queue.length) return;
  const rows = queue.splice(0, BATCH_SIZE);
  try {
    await insert(rows);
    inserted += rows.length;
    console.log(JSON.stringify({ event: "supabase_insert_success", positions: rows.length, inserted }));
  } catch (error) {
    queue.unshift(...rows);
    console.error(JSON.stringify({ event: "supabase_insert_error", error: String(error) }));
  }
}

function eventTimestamp(meta, report) {
  const candidate = text(meta.time_utc ?? report.time_utc);
  const parsed = candidate ? Date.parse(candidate) : Number.NaN;
  const now = Date.now();
  if (!Number.isFinite(parsed) || parsed < Date.parse("2020-01-01T00:00:00Z") || parsed > now + 60 * 60_000) return null;
  return new Date(parsed).toISOString();
}

async function handle(data) {
  if (data.MessageType === "ShipStaticData") {
    const staticData = data.Message?.ShipStaticData ?? {};
    const meta = data.MetaData ?? {};
    const mmsi = String(meta.MMSI ?? staticData.UserID ?? "");
    if (/^\d{9}$/.test(mmsi)) {
      staticByMmsi.set(mmsi, {
        name: text(staticData.Name ?? meta.ShipName) || undefined,
        destination: text(staticData.Destination) || undefined,
      });
    }
    return;
  }
  if (data.MessageType !== "PositionReport") return;
  const report = data.Message?.PositionReport ?? {};
  const meta = data.MetaData ?? {};
  const mmsi = String(meta.MMSI ?? report.UserID ?? "");
  const lat = firstCoordinate(report.Latitude, meta.latitude, meta.Latitude);
  const lon = firstCoordinate(report.Longitude, meta.longitude, meta.Longitude);
  if (!/^\d{9}$/.test(mmsi)) return reject("mmsi_invalide");
  if (!validPosition(lat, lon)) return reject("coordonnees_invalides_ou_hors_bbox");
  const ts = eventTimestamp(meta, report);
  if (!ts) return reject("timestamp_absent_ou_invalide");

  const sogValue = Number(report.Sog);
  const cogValue = Number(report.Cog);
  const headingValue = Number(report.TrueHeading);
  const navValue = Number(report.NavigationalStatus);
  const sog = Number.isFinite(sogValue) && sogValue >= 0 && sogValue <= 102.3 ? sogValue : null;
  const cog = Number.isFinite(cogValue) && cogValue >= 0 && cogValue <= 360 ? cogValue : null;
  const heading = Number.isFinite(headingValue) && headingValue >= 0 && headingValue <= 360 ? headingValue : null;
  const navStatus = Number.isFinite(navValue) && navValue >= 0 && navValue <= 15 ? navValue : null;
  const zone = classifyZone(lat, lon);
  const receivedAt = new Date().toISOString();
  const staticInfo = staticByMmsi.get(mmsi);
  queue.push({
    mmsi,
    ship_name: staticInfo?.name ?? (text(meta.ShipName) || null),
    latitude: lat,
    longitude: lon,
    sog,
    cog,
    heading,
    nav_status: navStatus,
    ts,
    received_at: receivedAt,
    provider: "aisstream",
    is_demo: false,
    src: "terrestrial",
  });
  received += 1;
  byZone[zone] += 1;
  if (queue.length >= BATCH_SIZE) await flush();
}

function decode(raw) {
  if (typeof raw === "string") return JSON.parse(raw);
  if (raw instanceof ArrayBuffer) return JSON.parse(new TextDecoder().decode(raw));
  return JSON.parse(String(raw));
}

function writeSummary() {
  const summary = {
    event: "finished",
    runSeconds: RUN_MS / 1000,
    received,
    inserted,
    rejected,
    byZone,
    rejectedByReason,
    generatedAt: new Date().toISOString(),
  };
  writeFileSync("aisstream-summary.json", `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary));
}

const socket = new WebSocket(AISSTREAM_URL);
const timer = setInterval(() => void flush(), FLUSH_INTERVAL_MS);
let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  try { socket.close(); } catch {}
  await flush();
  writeSummary();
  process.exit(code);
};
socket.addEventListener("open", () => {
  socketOpenedAt = Date.now();
  socket.send(JSON.stringify({ APIKey: env.aisKey, BoundingBoxes: AIS_BBOXES, FilterMessageTypes: ["PositionReport", "ShipStaticData"] }));
  subscriptionSentAt = Date.now();
  const subscriptionDelayMs = subscriptionSentAt - socketOpenedAt;
  console.log(JSON.stringify({ event: "ais_connected", bboxes: AIS_BBOXES, runSeconds: RUN_MS / 1000, subscriptionDelayMs }));
  if (subscriptionDelayMs > 1000) {
    console.error(JSON.stringify({ event: "ais_subscription_delay_exceeded", subscriptionDelayMs, limitMs: 1000 }));
    void stop(1);
  }
});
socket.addEventListener("message", (event) => {
  try { void handle(decode(event.data)); }
  catch (error) { reject("trame_invalide"); console.error(JSON.stringify({ event: "ais_frame_error", error: String(error) })); }
});
socket.addEventListener("error", () => console.error(JSON.stringify({ event: "ais_socket_error" })));
socket.addEventListener("close", (event) => console.log(JSON.stringify({ event: "ais_closed", code: event.code, reason: event.reason || "non fourni" })));
setTimeout(() => void stop(0), RUN_MS);
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));
