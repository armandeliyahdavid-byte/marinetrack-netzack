import { ENV } from "./_core/env";
import { isValidCoordinate, haversineNm } from "./sarFusion";
import { classifyAisShipType, type AisVesselCategory } from "../shared/aisShipType";

const PORT = { latitude: -4.78, longitude: 11.86 };
const PORT_RADIUS_NM = 12;
const MOORING_RADIUS_NM = 1.5;
const ANCHORED_RADIUS_NM = 5;

type LiveAis = { mmsi: string; name?: string; destination?: string; shipType?: number; vesselType?: AisVesselCategory; latitude: number; longitude: number; speedKnots: number; heading?: number; lastSeen: number };
export type LivePortUpdate = LiveAis & { state: "moored" | "anchored" };
export type OffshorePrediction = LiveAis & { predictedLatitude: number; predictedLongitude: number; horizonMinutes: number; confidence: number; mode: "trajectory-estimate" };

const livePositions = new Map<string, LivePortUpdate>();
const globalPositions = new Map<string, LiveAis>();
const recentAisFrames: Array<LiveAis & { receivedAt: number }> = [];
const staticVessels = new Map<string, { name?: string; destination?: string; shipType?: number; vesselType?: AisVesselCategory }>();
const trackHistory = new Map<string, { previous: LiveAis | null; current: LiveAis }>();
let started = false;
let aisConnected = false;
let lastMessageAt: number | null = null;
let lastPositionAt: number | null = null;
let receivedPositionReports = 0;
let receivedStaticData = 0;
let receivedPositionFrames = 0;
let rejectedPositionReports = 0;
const rejectedByReason: Record<string, number> = {};
let rawPositionSampleLogged = false;
// Doit rester strictement identique aux BBOX envoyées à AISstream.
// Les positions valides hors port sont conservées comme offshore.
export const MONITORING_BBOXES = [
  [[14.55, -17.65], [14.90, -17.25]],
  [[4.80, -4.20], [5.60, -3.70]],
  [[4.60, -6.80], [5.00, -6.40]],
  [[-5.50, 11.20], [-4.20, 12.50]],
  [[-6.00, -18.00], [15.00, 13.00]],
] as const;
export const PORT_ZONE_BOUNDS = {
  dakar: { south: 14.55, west: -17.65, north: 14.90, east: -17.25 },
  abidjan: { south: 4.80, west: -4.80, north: 5.80, east: -3.20 },
  "pointe-noire": { south: -5.50, west: 11.20, north: -4.20, east: 12.50 },
  "san-pedro": { south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
} as const;

export type MonitoringZone = keyof typeof PORT_ZONE_BOUNDS | "offshore";

export function classifyMonitoringZone(latitude: number, longitude: number): MonitoringZone {
  const inside = (box: { south: number; west: number; north: number; east: number }) => latitude >= box.south && latitude <= box.north && longitude >= box.west && longitude <= box.east;
  if (inside(PORT_ZONE_BOUNDS.dakar)) return "dakar";
  if (inside(PORT_ZONE_BOUNDS.abidjan)) return "abidjan";
  if (inside(PORT_ZONE_BOUNDS["pointe-noire"])) return "pointe-noire";
  if (inside(PORT_ZONE_BOUNDS["san-pedro"])) return "san-pedro";
  return "offshore";
}

export function isWithinMonitoringBbox(latitude: number, longitude: number) {
  return MONITORING_BBOXES.some(([[south, west], [north, east]]) => latitude >= south && latitude <= north && longitude >= west && longitude <= east);
}

function rejectPosition(reason: string) {
  rejectedPositionReports += 1;
  rejectedByReason[reason] = (rejectedByReason[reason] ?? 0) + 1;
}

export function classifyPortPosition(position: LiveAis): LivePortUpdate | null {
  if (!isValidCoordinate(position.latitude, position.longitude)) return null;
  const distanceNm = haversineNm(PORT, position);
  if (distanceNm > PORT_RADIUS_NM) return null;
  const state = distanceNm <= MOORING_RADIUS_NM && position.speedKnots <= 1 ? "moored" : distanceNm <= ANCHORED_RADIUS_NM && position.speedKnots <= 2 ? "anchored" : null;
  return state ? { ...position, state } : null;
}

export function getLivePortUpdates() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  Array.from(livePositions.entries()).forEach(([mmsi, position]) => { if (position.lastSeen < cutoff) livePositions.delete(mmsi); });
  return Array.from(livePositions.values()).sort((a, b) => b.lastSeen - a.lastSeen);
}

export function getGlobalAisUpdates() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  Array.from(globalPositions.entries()).forEach(([mmsi, position]) => { if (position.lastSeen < cutoff) globalPositions.delete(mmsi); });
  return Array.from(globalPositions.values()).sort((a, b) => b.lastSeen - a.lastSeen);
}

function projectPosition(position: LiveAis, horizonMinutes: number) {
  const distanceNm = Math.max(0, position.speedKnots) * horizonMinutes / 60;
  const heading = Number.isFinite(position.heading) ? (position.heading as number) * Math.PI / 180 : 0;
  const latitude = position.latitude + (distanceNm * Math.cos(heading)) / 60;
  const longitude = position.longitude + (distanceNm * Math.sin(heading)) / (60 * Math.max(0.25, Math.cos(position.latitude * Math.PI / 180)));
  return { latitude, longitude };
}

export function getOffshorePredictions(horizonMinutes = 30) {
  const now = Date.now();
  const predictions: OffshorePrediction[] = [];
  trackHistory.forEach(({ current }) => {
    const ageMinutes = (now - current.lastSeen) / 60000;
    if (ageMinutes < 10 || ageMinutes > 120 || current.speedKnots < 0.5 || !Number.isFinite(current.heading)) return;
    const projected = projectPosition(current, horizonMinutes);
    if (!isValidCoordinate(projected.latitude, projected.longitude)) return;
    predictions.push({ ...current, predictedLatitude: projected.latitude, predictedLongitude: projected.longitude, horizonMinutes, confidence: Math.max(0.2, Math.min(0.9, 0.9 - ageMinutes / 180)), mode: "trajectory-estimate" });
  });
  return predictions.sort((a, b) => b.confidence - a.confidence);
}

export function getRecentAisFrames(limit = 500) {
  return recentAisFrames.slice(0, Math.max(1, Math.min(500, limit)));
}

export function ingestAisPosition(position: LiveAis) {
  const previous = trackHistory.get(position.mmsi)?.current ?? null;
  trackHistory.set(position.mmsi, { previous, current: position });
  if (isValidCoordinate(position.latitude, position.longitude)) globalPositions.set(position.mmsi, position);
  const classified = classifyPortPosition(position);
  if (classified) livePositions.set(classified.mmsi, classified);
  else livePositions.delete(position.mmsi);
}

export function getAisStreamStatus() {
  return { configured: Boolean(ENV.aisstreamApiKey), connected: aisConnected, lastMessageAt, lastPositionAt, receivedPositionReports, receivedPositionFrames, rejectedPositionReports, rejectedByReason, receivedStaticData, source: "AISstream" as const, serverOnly: true as const };
}

export function startAisPortTracker() {
  if (started || !ENV.aisstreamApiKey || typeof WebSocket === "undefined") return;
  started = true;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleReconnect = (connect: () => void) => {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => { reconnectTimer = null; connect(); }, 5000);
  };
  const connect = () => {
    const socket = new WebSocket("wss://stream.aisstream.io/v0/stream");
    socket.addEventListener("open", () => {
      reconnectTimer = null;
      aisConnected = true;
      socket.send(JSON.stringify({
        APIKey: ENV.aisstreamApiKey,
        BoundingBoxes: MONITORING_BBOXES,
        FilterMessageTypes: ["PositionReport", "ShipStaticData"],
      }));
    });
    socket.addEventListener("message", async (event) => {
      try {
        lastMessageAt = Date.now();
        const raw = event.data as unknown;
        const payload = typeof raw === "string"
          ? raw
          : raw instanceof ArrayBuffer
            ? new TextDecoder().decode(raw)
            : raw && typeof (raw as { text?: unknown }).text === "function"
              ? await (raw as { text: () => Promise<string> }).text()
              : String(raw);
        const data = JSON.parse(payload) as Record<string, any>;
        if (data.MessageType === "ShipStaticData") {
          const staticData = data.Message?.ShipStaticData ?? {};
          const meta = data.MetaData ?? {};
          const mmsi = String(meta.MMSI ?? staticData.UserID ?? "");
          if (mmsi) {
            receivedStaticData += 1;
            const shipType = Number(staticData.Type ?? staticData.ShipType);
            staticVessels.set(mmsi, { name: String(staticData.Name ?? meta.ShipName ?? "").trim() || undefined, destination: String(staticData.Destination ?? "").trim() || undefined, shipType: Number.isFinite(shipType) ? shipType : undefined, vesselType: classifyAisShipType(shipType) });
          }
          return;
        }
        if (data.MessageType !== "PositionReport") return;
        receivedPositionFrames += 1;
        if (!rawPositionSampleLogged) {
          rawPositionSampleLogged = true;
          console.log(JSON.stringify({ event: "ais_raw_position_sample", message: data }));
        }
        const report = data.Message?.PositionReport ?? {};
        const meta = data.MetaData ?? {};
        const latitude = Number(report.Latitude ?? meta.latitude ?? meta.Latitude);
        const longitude = Number(report.Longitude ?? meta.longitude ?? meta.Longitude);
        const mmsi = String(meta.MMSI ?? report.UserID ?? "");
        if (!mmsi) { rejectPosition("mmsi_absent"); return; }
        if (!isValidCoordinate(latitude, longitude)) { rejectPosition(latitude === 0 || longitude === 0 ? "coordonnees_nulles" : "coordonnees_invalides"); return; }
        if (!isWithinMonitoringBbox(latitude, longitude)) { rejectPosition("hors_zone_golfe_guinee"); return; }
        receivedPositionReports += 1;
        lastPositionAt = Date.now();
        const staticData = staticVessels.get(mmsi);
        const course = Number(report.Cog);
        const shipType = staticData?.shipType ?? Number(meta.ShipType ?? report.ShipType);
        const position = { mmsi, name: String(meta.ShipName ?? staticData?.name ?? "").trim() || undefined, destination: staticData?.destination, shipType: Number.isFinite(shipType) ? shipType : undefined, vesselType: staticData?.vesselType ?? classifyAisShipType(shipType), latitude, longitude, speedKnots: Number(report.Sog ?? 0), heading: Number.isFinite(course) && course >= 0 && course <= 360 ? course : undefined, lastSeen: lastPositionAt };
        recentAisFrames.unshift({ ...position, receivedAt: lastPositionAt });
        if (recentAisFrames.length > 500) recentAisFrames.length = 500;
        ingestAisPosition(position);
      } catch {
        // Ignore malformed upstream frames; keep the stream alive.
      }
    });
    socket.addEventListener("close", () => { aisConnected = false; scheduleReconnect(connect); });
    socket.addEventListener("error", () => { aisConnected = false; scheduleReconnect(connect); });
  };
  connect();
}
