import type { LucideIcon } from "lucide-react";
import { Anchor, Box, CircleHelp, Fish, Fuel, Package, Sailboat, Shield, Ship, Users, Wrench } from "lucide-react";

export type VesselType =
  | "tanker"
  | "tugboat"
  | "container"
  | "cargo"
  | "passenger"
  | "fishing"
  | "service"
  | "military"
  | "yacht"
  | "other";

export type Vessel = {
  id: string;
  name: string;
  mmsi: string;
  type: VesselType;
  lat: number;
  lon: number;
  x: number;
  y: number;
  speed: number;
  heading: number;
  destination: string;
  flag: string;
  updated: string;
  status: "underway" | "moored" | "anchored";
};

export type TrackingSource = {
  id: "aisstream" | "myshiptracking";
  label: string;
  role: "primary" | "secondary";
  status: "connected" | "best-effort";
  note: string;
  url: string;
};

export const trackingSources: TrackingSource[] = [
  { id: "aisstream", label: "AISstream", role: "primary", status: "connected", note: "Source principale pour les positions AIS.", url: "https://aisstream.io/" },
  { id: "myshiptracking", label: "MyShipTracking", role: "secondary", status: "best-effort", note: "Scraping public sans API officielle ni coordonnées GPS garanties.", url: "https://www.myshiptracking.com/ports/port-of-pointe-noire-in-cg-congo-id-3364" },
];

export const vesselTypes: Array<{
  id: VesselType;
  label: string;
  short: string;
  color: string;
  soft: string;
  icon: LucideIcon;
}> = [
  { id: "tanker", label: "Pétroliers", short: "Pétroliers", color: "#ff8a5b", soft: "rgba(255,138,91,.14)", icon: Fuel },
  { id: "tugboat", label: "Remorqueurs", short: "Remorqueurs", color: "#f5c451", soft: "rgba(245,196,81,.14)", icon: Anchor },
  { id: "container", label: "Porte-conteneurs", short: "Conteneurs", color: "#9b8cff", soft: "rgba(155,140,255,.14)", icon: Box },
  { id: "cargo", label: "Navires de charge", short: "Charge", color: "#55c2ff", soft: "rgba(85,194,255,.14)", icon: Package },
  { id: "passenger", label: "Passagers", short: "Passagers", color: "#64dca4", soft: "rgba(100,220,164,.14)", icon: Users },
  { id: "fishing", label: "Pêche", short: "Pêche", color: "#40d9d0", soft: "rgba(64,217,208,.14)", icon: Fish },
  { id: "service", label: "Services", short: "Services", color: "#c1d1dd", soft: "rgba(193,209,221,.14)", icon: Wrench },
  { id: "military", label: "Militaires", short: "Militaires", color: "#ed6e9a", soft: "rgba(237,110,154,.14)", icon: Shield },
  { id: "yacht", label: "Yachts", short: "Yachts", color: "#d4a6ff", soft: "rgba(212,166,255,.14)", icon: Sailboat },
  { id: "other", label: "Autres", short: "Autres", color: "#9ba9b7", soft: "rgba(155,169,183,.14)", icon: CircleHelp },
];

export const vessels: Vessel[] = [
  { id: "t1", name: "ATLANTIC DAWN", mmsi: "636019842", type: "tanker", lat: 5.28, lon: -4.02, x: 42, y: 51, speed: 12.4, heading: 278, destination: "Lagos, NG", flag: "LR", updated: "il y a 18 s", status: "underway" },
  { id: "t2", name: "GULF TRADER", mmsi: "636021507", type: "tanker", lat: 4.78, lon: -5.18, x: 35, y: 62, speed: 10.1, heading: 96, destination: "Takoradi, GH", flag: "LR", updated: "il y a 31 s", status: "underway" },
  { id: "r1", name: "ABIDJAN ASSIST", mmsi: "227881420", type: "tugboat", lat: 5.30, lon: -4.01, x: 43, y: 49, speed: 3.2, heading: 188, destination: "Abidjan, CI", flag: "FR", updated: "il y a 8 s", status: "underway" },
  { id: "c1", name: "MSC KUMASI", mmsi: "636024112", type: "container", lat: 5.92, lon: -0.72, x: 62, y: 43, speed: 16.8, heading: 154, destination: "Tema, GH", flag: "LR", updated: "il y a 44 s", status: "underway" },
  { id: "c2", name: "MAERSK KORHOGO", mmsi: "220461000", type: "container", lat: 6.14, lon: 1.24, x: 74, y: 36, speed: 13.7, heading: 204, destination: "Lome, TG", flag: "DK", updated: "il y a 1 min", status: "underway" },
  { id: "g1", name: "WESTERN BREEZE", mmsi: "636018705", type: "cargo", lat: 6.34, lon: -10.8, x: 14, y: 29, speed: 11.2, heading: 121, destination: "Monrovia, LR", flag: "LR", updated: "il y a 26 s", status: "underway" },
  { id: "p1", name: "LAGOS EXPRESS", mmsi: "657022100", type: "passenger", lat: 6.45, lon: 3.39, x: 84, y: 33, speed: 21.5, heading: 42, destination: "Lagos, NG", flag: "NG", updated: "il y a 12 s", status: "underway" },
  { id: "f1", name: "KORAL FISHER", mmsi: "636014230", type: "fishing", lat: 5.02, lon: -9.46, x: 22, y: 69, speed: 5.9, heading: 246, destination: "Zone de pêche", flag: "LR", updated: "il y a 54 s", status: "underway" },
  { id: "s1", name: "PORT SUPPORT 07", mmsi: "227390800", type: "service", lat: 5.27, lon: -3.99, x: 44, y: 53, speed: 0.4, heading: 90, destination: "Abidjan, CI", flag: "CI", updated: "il y a 11 s", status: "moored" },
  { id: "m1", name: "NNS THUNDER", mmsi: "657401200", type: "military", lat: 6.12, lon: 1.33, x: 76, y: 43, speed: 8.6, heading: 312, destination: "Patrouille", flag: "NG", updated: "il y a 39 s", status: "underway" },
  { id: "y1", name: "BLUE HORIZON", mmsi: "228391100", type: "yacht", lat: 5.74, lon: -0.22, x: 66, y: 50, speed: 7.1, heading: 18, destination: "Tema, GH", flag: "MT", updated: "il y a 1 min", status: "underway" },
  { id: "o1", name: "OCEAN LINK", mmsi: "636092130", type: "other", lat: 4.91, lon: 6.26, x: 93, y: 73, speed: 9.8, heading: 267, destination: "Bonny, NG", flag: "LR", updated: "il y a 22 s", status: "underway" },
];

export function filterVessels(activeTypes: VesselType[], query: string): Vessel[] {
  const normalized = query.trim().toLowerCase();
  return vessels.filter((vessel) => {
    const matchesType = activeTypes.includes(vessel.type);
    const matchesQuery = !normalized || vessel.name.toLowerCase().includes(normalized) || vessel.mmsi.includes(normalized);
    return matchesType && matchesQuery;
  });
}

export function formatCoord(value: number, positive: string, negative: string): string {
  return `${Math.abs(value).toFixed(2)}° ${value >= 0 ? positive : negative}`;
}

void Ship;

export type PortRegisterVessel = {
  name: string;
  mmsi: string;
  state: "moored" | "anchored" | "expected";
  eta?: string;
  source: "register";
};

export function isRegisterEtaActive(eta?: string, now = Date.now()): boolean {
  if (!eta) return true;
  const parsed = new Date(eta.replace(" ", "T") + ":00").getTime();
  return !Number.isFinite(parsed) || parsed >= now;
}

const pointeNoireRegisterAll: PortRegisterVessel[] = [
  { name: "Cma Cgm Belem", mmsi: "256909000", state: "moored", source: "register" },
  { name: "Iskandar", mmsi: "314001086", state: "moored", source: "register" },
  { name: "Greentec", mmsi: "477107100", state: "moored", source: "register" },
  { name: "Volgo Balt 242", mmsi: "677044800", state: "expected", source: "register" },
];

export const pointeNoireRegister: PortRegisterVessel[] = pointeNoireRegisterAll.filter((vessel) => isRegisterEtaActive(vessel.eta));
