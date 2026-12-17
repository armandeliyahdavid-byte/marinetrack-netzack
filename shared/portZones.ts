export type VesselZone = "abidjan" | "pointe-noire" | "san-pedro" | "offshore";

export const MONITORING_BBOX = {
  south: -6,
  west: -20,
  north: 20,
  east: 13,
} as const;

export const PORT_ZONE_BOUNDS = {
  abidjan: { south: 4.8, west: -4.8, north: 5.8, east: -3.2 },
  "pointe-noire": { south: -5.5, west: 11.2, north: -4.2, east: 12.5 },
  "san-pedro": { south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
} as const;

export const SURVEILLED_PORTS = [
  { id: "abidjan", name: "Abidjan", latitude: 5.3167, longitude: -4.0333 },
  { id: "pointe-noire", name: "Pointe-Noire", latitude: -4.78, longitude: 11.86 },
  { id: "san-pedro", name: "San-Pédro", latitude: 4.7483699, longitude: -6.6357778 },
] as const;

function inBounds(latitude: number, longitude: number, bounds: { south: number; west: number; north: number; east: number }) {
  return latitude >= bounds.south && latitude <= bounds.north && longitude >= bounds.west && longitude <= bounds.east;
}

export function isWithinMonitoringBbox(latitude: number, longitude: number) {
  return inBounds(latitude, longitude, MONITORING_BBOX);
}

export function classifyPortZone(latitude: number, longitude: number): VesselZone {
  if (inBounds(latitude, longitude, PORT_ZONE_BOUNDS.abidjan)) return "abidjan";
  if (inBounds(latitude, longitude, PORT_ZONE_BOUNDS["pointe-noire"])) return "pointe-noire";
  if (inBounds(latitude, longitude, PORT_ZONE_BOUNDS["san-pedro"])) return "san-pedro";
  return "offshore";
}
