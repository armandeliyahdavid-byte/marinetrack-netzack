import { ENV } from "./_core/env";

export type SarDetection = {
  id: string;
  latitude: number;
  longitude: number;
  timestamp: number;
  confidence: number;
  source: "sentinel-1" | "demo";
  status?: "matched" | "ghost-candidate" | "uncertain";
  nearestMmsi?: string;
};

export type AisPosition = {
  mmsi: string;
  latitude: number;
  longitude: number;
  timestamp: number;
  speedKnots?: number;
  name?: string;
};

export type SarMatch = SarDetection & {
  status: "matched" | "ghost-candidate" | "uncertain";
  nearestMmsi?: string;
  distanceNm?: number;
  timeDeltaMinutes?: number;
};

const EARTH_RADIUS_NM = 3440.065;

export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  const lat = Number(latitude);
  const lon = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0 && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

export function haversineNm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function fuseSarWithAis(sar: SarDetection[], ais: AisPosition[], radiusNm = 2, maxTimeDeltaMinutes = 60): SarMatch[] {
  return sar.filter((item) => isValidCoordinate(item.latitude, item.longitude)).map((detection) => {
    const candidates = ais.filter((position) => isValidCoordinate(position.latitude, position.longitude)).map((position) => ({
      position,
      distanceNm: haversineNm(detection, position),
      timeDeltaMinutes: Math.abs(detection.timestamp - position.timestamp) / 60000,
    })).filter((candidate) => candidate.distanceNm <= radiusNm && candidate.timeDeltaMinutes <= maxTimeDeltaMinutes).sort((a, b) => a.distanceNm - b.distanceNm);
    const nearest = candidates[0];
    if (!nearest) return { ...detection, status: "ghost-candidate" as const };
    return {
      ...detection,
      status: nearest.distanceNm <= radiusNm && nearest.timeDeltaMinutes <= maxTimeDeltaMinutes ? "matched" as const : "uncertain" as const,
      nearestMmsi: nearest.position.mmsi,
      distanceNm: Number(nearest.distanceNm.toFixed(2)),
      timeDeltaMinutes: Number(nearest.timeDeltaMinutes.toFixed(1)),
    };
  });
}

export function loadSarDetections(): SarDetection[] {
  const raw = process.env.SAR_DETECTIONS_JSON;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SarDetection => {
      if (!item || typeof item !== "object") return false;
      const value = item as Record<string, unknown>;
      return typeof value.id === "string" && isValidCoordinate(value.latitude, value.longitude) && Number.isFinite(Number(value.timestamp)) && Number.isFinite(Number(value.confidence));
    });
  } catch {
    return [];
  }
}

export function aisstreamStatus() {
  return { configured: Boolean(ENV.aisstreamApiKey), source: "AISstream", serverOnly: true as const };
}
