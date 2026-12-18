import { useEffect, useMemo, useState } from "react";
import MarineMap from "@/components/MarineMap";
import VisibleVesselsTable from "@/components/VisibleVesselsTable";
import AisProvenanceCard from "@/components/AisProvenanceCard";
import AisCoverageChart from "@/components/AisCoverageChart";
import AisZonePanel, { type AisZonePosition } from "@/components/AisZonePanel";
import AisZoneHistoryStats from "@/components/AisZoneHistoryStats";
import MaritimeAlertsBanner from "@/components/MaritimeAlertsBanner";
import OperationsPortsView from "@/components/OperationsPortsView";
import RiskReportsDashboard from "@/components/RiskReportsDashboard";
import AisVesselSummaryTable from "@/components/AisVesselSummaryTable";
import { AisFilters } from "@/components/AisFilters";
import BessLogo from "@/components/BessLogo";
import { pointeNoireRegister, trackingSources } from "@/lib/marinetrack";
import { statusFromSpeed } from "@shared/aisStatus";
import { isCountableVessel } from "@shared/vesselIdentity";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  Anchor,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Box,
  CircleHelp,
  Crosshair,
  Database,
  Download,
  Eye,
  Fish,
  Fuel,
  Gauge,
  Globe2,
  History,
  Layers3,
  MapPin,
  Menu,
  Navigation,
  Package,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Sailboat,
  Search,
  Settings,
  Ship,
  Shield,
  Signal,
  Sparkles,
  Users,
  Wind,
  Waves,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

type VesselType =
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

type Vessel = {
  id: string;
  name: string;
  mmsi: string;
  type: VesselType;
  lat: number;
  lon: number;
  latitude?: number | string | null;
  longitude?: number | string | null;
  x: number;
  y: number;
  speed: number;
  heading: number;
  destination: string;
  flag: string;
  updated: string;
  lastSeen?: number;
  status: "underway" | "moored" | "anchored";
  isLive?: boolean;
  source?: "terrestrial" | "satellite" | "demo" | "unknown";
  port?: string | null;
  provider?: string | null;
  vesselType?: string | null;
};

type AisSortKey = "name" | "destination" | "position" | "speed" | "receivedAt";

const vesselTypes: Array<{
  id: VesselType;
  label: string;
  short: string;
  color: string;
  soft: string;
  icon: typeof Ship;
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

const vessels: Vessel[] = [];

const EMPTY_VESSEL: Vessel = {
  id: "empty-live", name: "Aucune position live réelle", mmsi: "—", type: "other",
  lat: 0, lon: 0, x: 0, y: 0, speed: 0, heading: 0, destination: "Destination N/D",
  flag: "—", updated: "Aucune donnée AIS reçue", status: "moored", isLive: false, source: "unknown",
};

const ports = [
  { id: "dakar", name: "Dakar", country: "Sénégal", lat: 14.7167, lon: -17.4677 },
  { id: "abidjan", name: "Abidjan", country: "Côte d’Ivoire", lat: 5.3167, lon: -4.0333 },
  { id: "lagos", name: "Lagos", country: "Nigeria", lat: 6.45, lon: 3.4 },
  { id: "douala", name: "Douala", country: "Cameroun", lat: 4.05, lon: 9.7 },
  { id: "pointe-noire", name: "Pointe-Noire", country: "Congo", lat: -4.78, lon: 11.86 },
  { id: "san-pedro", name: "San-Pédro", country: "Côte d’Ivoire", lat: 4.7483699, lon: -6.6357778 },
];

const myshipCapturedAt = "18/09/2026 à 21:10:00";

const destinationCoordinates: Record<string, [number, number]> = {
  "Lagos, NG": [6.45, 3.4],
  "Takoradi, GH": [4.9, -1.75],
  "Tema, GH": [5.67, 0.0],
  "Lome, TG": [6.13, 1.22],
  "Monrovia, LR": [6.31, -10.8],
  "Abidjan, CI": [5.3167, -4.0333],
  "Bonny, NG": [4.43, 7.17],
};

const formatCoord = (value: number, positive: string, negative: string) => `${Math.abs(value).toFixed(2)}° ${value >= 0 ? positive : negative}`;
const formatActivityDuration = (durationMs: number) => {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "<1 min";
  const minutes = Math.floor(durationMs / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours} h${remainingMinutes ? ` ${remainingMinutes} min` : ""}`;
};
const aisVesselType = (shipType?: number, vesselType?: string | null): VesselType => {
  if (vesselType && ["tanker", "cargo", "container", "passenger", "fishing", "service", "tugboat", "military", "yacht", "other"].includes(vesselType)) return vesselType as VesselType;
  if (shipType == null || !Number.isFinite(shipType)) return "other";
  if (shipType >= 80 && shipType <= 89) return "tanker";
  if (shipType >= 70 && shipType <= 79) return "cargo";
  if (shipType >= 60 && shipType <= 69) return "passenger";
  if (shipType >= 30 && shipType <= 39) return shipType === 37 ? "yacht" : "fishing";
  if (shipType >= 50 && shipType <= 59) return "service";
  if (shipType >= 40 && shipType <= 49) return "service";
  if (shipType >= 20 && shipType <= 29) return "tugboat";
  return "other";
};
const safeCoordinate = (primary: unknown, fallback: unknown, defaultValue: number) => {
  const primaryNumber = Number(primary);
  if (Number.isFinite(primaryNumber) && primaryNumber !== 0) return primaryNumber;
  const fallbackNumber = Number(fallback);
  return Number.isFinite(fallbackNumber) && fallbackNumber !== 0 ? fallbackNumber : defaultValue;
};

const exactPositionKey = (lat: number, lon: number) => `${lat}|${lon}`;

const toLocalKm = (lat: number, lon: number) => ({ x: lon * 111 * Math.cos(5.3167 * Math.PI / 180), y: lat * 111 });
const nauticalMiles = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 3440.065 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
const cpaMinutes = (a: Vessel, b: Vessel) => {
  const pa = toLocalKm(a.lat, a.lon);
  const pb = toLocalKm(b.lat, b.lon);
  const radians = Math.PI / 180;
  const va = { x: a.speed * 1.852 * Math.sin(a.heading * radians), y: a.speed * 1.852 * Math.cos(a.heading * radians) };
  const vb = { x: b.speed * 1.852 * Math.sin(b.heading * radians), y: b.speed * 1.852 * Math.cos(b.heading * radians) };
  const rx = pb.x - pa.x, ry = pb.y - pa.y, vx = vb.x - va.x, vy = vb.y - va.y;
  const relativeSpeedSquared = vx * vx + vy * vy;
  const seconds = relativeSpeedSquared ? Math.max(0, Math.min(1800, -((rx * vx + ry * vy) / relativeSpeedSquared) * 3600)) : 0;
  const distanceKm = Math.hypot(rx + vx * seconds / 3600, ry + vy * seconds / 3600);
  return { minutes: seconds / 60, distanceNm: distanceKm / 1.852 };
};

function TypeIcon({ type, size = 16 }: { type: VesselType; size?: number }) {
  const config = vesselTypes.find((item) => item.id === type) ?? vesselTypes[vesselTypes.length - 1];
  const Icon = config.icon;
  return <Icon size={size} strokeWidth={1.8} />;
}

const aiSectionConfig = [
  { key: "Synthèse", icon: Sparkles, className: "summary" },
  { key: "Anomalies", icon: AlertTriangle, className: "anomalies" },
  { key: "Congestion", icon: Gauge, className: "congestion" },
  { key: "Actions recommandées", icon: Shield, className: "actions" },
] as const;

function splitAiAnalysis(text: string) {
  const sections = new Map<string, string>();
  let current = "";
  for (const line of text.split(/\r?\n/)) {
    const heading = line.replace(/^#+\s*/, "").replace(/:$/, "").trim().toLowerCase();
    const match = aiSectionConfig.find((section) => section.key.toLowerCase() === heading || (section.key === "Actions recommandées" && heading.startsWith("actions recommand")));
    if (match) {
      current = match.key;
      sections.set(current, "");
      continue;
    }
    if (current) sections.set(current, `${sections.get(current) ?? ""}${line}\n`);
  }
  return aiSectionConfig.map((section) => ({ ...section, body: sections.get(section.key)?.trim() ?? "" })).filter((section) => section.body);
}

export default function Home() {
  const [activeTypes, setActiveTypes] = useState<VesselType[]>(vesselTypes.map((item) => item.id));
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("t1");
  const [tracking, setTracking] = useState(false);
  const [visibleDataFilter, setVisibleDataFilter] = useState<"all" | "live" | "demo">("all");
  const [timeCursor, setTimeCursor] = useState(100);
  const [timePlaying, setTimePlaying] = useState(false);
  const [timeSpeed, setTimeSpeed] = useState<1 | 2 | 5>(1);
  const [mobileFilters, setMobileFilters] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [focusPort, setFocusPort] = useState<(typeof ports)[number] | null>(null);
  const [mapCommand, setMapCommand] = useState<{ action: "zoomIn" | "zoomOut" | "overview"; nonce: number } | null>(null);
  const sendMapCommand = (action: "zoomIn" | "zoomOut" | "overview") => setMapCommand((prev) => ({ action, nonce: (prev?.nonce ?? 0) + 1 }));
  const [secureZoneEnabled, setSecureZoneEnabled] = useState(true);
  const [secureZoneRadius, setSecureZoneRadius] = useState(25);
  const [mapStyle, setMapStyle] = useState<"streets" | "satellite">("streets");
  const [mapLayerMode, setMapLayerMode] = useState<"standard" | "satellite" | "ais">("standard");
  const [worldMapView, setWorldMapView] = useState(false);
  const [mapSourceFilter, setMapSourceFilter] = useState<"all" | "terrestrial" | "satellite">("all");
  const [portFilter, setPortFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [marineWeather, setMarineWeather] = useState<{ waveHeight: number; waveDirection: number; currentVelocity: number; seaTemperature: number; airTemperature: number; windSpeed: number; humidity: number } | null>(null);
  const [sarFilter, setSarFilter] = useState<"all" | "matched" | "ghost">("all");
  const [selectedSarId, setSelectedSarId] = useState<string | null>(null);
  const [searchingLayer, setSearchingLayer] = useState<"terrestrial" | "satellite" | null>(null);
  const [searchStatus, setSearchStatus] = useState("");
  const [registerFilter, setRegisterFilter] = useState<"all" | "moored" | "anchored" | "expected">("all");
  const [registerSourceFilter, setRegisterSourceFilter] = useState<"all" | "ais" | "register">("all");
  const [registerQuery, setRegisterQuery] = useState("");
  const [registerSort, setRegisterSort] = useState<"etaAsc" | "etaDesc">("etaAsc");
  const [myshipModalOpen, setMyshipModalOpen] = useState(false);
  const [myshipConfigOpen, setMyshipConfigOpen] = useState(false);
  const [myshipApiKeyInput, setMyshipApiKeyInput] = useState("");
  const [myshipConfigMessage, setMyshipConfigMessage] = useState("");
  const [showAisHistory, setShowAisHistory] = useState(false);
  const [aisHistoryQuery, setAisHistoryQuery] = useState("");
  const [aisDestinationFilter, setAisDestinationFilter] = useState("all");
  const [aisPage, setAisPage] = useState(1);
  const [aisPageSize, setAisPageSize] = useState<25 | 50 | 100>(25);
  const [aisSortKey, setAisSortKey] = useState<AisSortKey>("receivedAt");
  const [aisSortDirection, setAisSortDirection] = useState<"asc" | "desc">("desc");
  const [myshipStatus, setMyshipStatus] = useState<"idle" | "loading" | "connected" | "error">("idle");
  const [myshipRefreshKey, setMyshipRefreshKey] = useState(0);
  const [aishubMessage, setAishubMessage] = useState("");
  const [saisConfigOpen, setSaisConfigOpen] = useState(false);
  const [saisProviderInput, setSaisProviderInput] = useState("Kpler");
  const [saisApiUrlInput, setSaisApiUrlInput] = useState("https://api.kpler.com/v2/maritime/ais-latest");
  const [saisApiKeyInput, setSaisApiKeyInput] = useState("");
  const [saisConfigMessage, setSaisConfigMessage] = useState("");
  const [saisZone, setSaisZone] = useState<"westAfrica" | "abidjan" | "pointeNoire" | "sanPedro" | "gulfOfGuinea">("westAfrica");
  const [aiAnalysis, setAiAnalysis] = useState<{ analysis: string; generatedAt?: string; positionsCount?: number; cached?: boolean; model?: string; dataLabel?: string; maxDataAgeMinutes?: number } | null>(null);
  const [aiAnalysisError, setAiAnalysisError] = useState("");
  const [advancedAiRequested, setAdvancedAiRequested] = useState(false);
  const { data: sarData, refetch: refetchSar } = trpc.sar.latest.useQuery(undefined, { refetchInterval: 60_000 });
  const { data: aisStatus } = trpc.sar.status.useQuery(undefined, { refetchInterval: 15_000 });
  const { data: aiConfig } = trpc.ai.config.useQuery(undefined, { retry: false });
  const { data: livePortData, refetch: refetchLivePort } = trpc.portRegister.live.useQuery(undefined, { refetchInterval: 15_000 });
  // MyShipTracking reste hors du flux opérationnel : aucun polling ni fusion
  // dans le dashboard. Le test de couverture est déclenché séparément et
  // explicitement côté serveur, à la demande de l’opérateur.
  const myshipLiveData: {
    vessels: any[];
    configured: boolean;
    updatedAt: number | null;
    error: string;
  } = {
    vessels: [],
    configured: false,
    updatedAt: null as number | null,
    error: "Source désactivée dans le flux opérationnel",
  };
  const refetchMyshipLive = async () => undefined;
  const { data: myshipConfigStatus } = trpc.settings.myshipStatus.useQuery(undefined, { retry: false, enabled: myshipConfigOpen });
  const { data: saisConfigStatus } = trpc.settings.saisStatus.useQuery(undefined, { retry: false, enabled: saisConfigOpen });
  const { data: saisSearchData, refetch: refetchSais } = trpc.sais.search.useQuery({ zone: saisZone }, { enabled: false });
  const setMyshipApiKey = trpc.settings.setMyshipApiKey.useMutation({ onSuccess: (result) => { setMyshipConfigMessage(result.message); if (result.valid) { setMyshipApiKeyInput(""); refetchMyshipLive(); } }, onError: (error) => setMyshipConfigMessage(error.message) });
  const setSaisConfig = trpc.settings.setSaisConfig.useMutation({ onSuccess: (result) => { setSaisConfigMessage(result.message); if (result.valid) { setSaisApiKeyInput(""); } }, onError: (error) => setSaisConfigMessage(error.message) });
  const aiAnalysisMutation = trpc.ai.analyze.useMutation({ onSuccess: (result) => { setAiAnalysis(result); setAiAnalysisError(""); }, onError: (error) => { setAiAnalysisError(error.message); } });
  const aishubRefreshMutation = trpc.aishub.refresh.useMutation({
    onSuccess: async (result) => {
      await Promise.all([refetchSupabasePositions(), refetchGlobalAis(), refetchLivePort()]);
      setAishubMessage(`${result.total_vessels ?? 0} navire(s) AISHub récupéré(s)`);
    },
    onError: (error) => setAishubMessage(`AISHub : ${error.message}`),
  });
  const { data: globalAisData, refetch: refetchGlobalAis } = trpc.ais.global.useQuery(undefined, { refetchInterval: 15_000 });
  const { data: offshoreData } = trpc.ais.offshore.useQuery(undefined, { refetchInterval: 15_000 });
  const { data: supabasePositionData, refetch: refetchSupabasePositions } = trpc.supabase.positions.useQuery(undefined, { refetchInterval: 60_000 });
  const { data: aisVesselSummary } = trpc.supabase.vesselsSummary.useQuery(undefined, { refetchInterval: 60_000 });
  const { data: aisHistoryData } = trpc.ais.history.useQuery(undefined, { refetchInterval: 15_000 });
  const { data: maritimeAlertsData, refetch: refetchMaritimeAlerts } = trpc.maritimeAlerts.recent.useQuery(undefined, { refetchInterval: 15_000 });
  const runTerrestrialSearch = async () => {
    setSearchingLayer("terrestrial"); setSearchStatus("Recherche AIS terrestre…");
    await Promise.all([refetchGlobalAis(), refetchLivePort()]);
    setSearchStatus("AIS terrestre actualisé"); setSearchingLayer(null);
  };
  const runSatelliteSearch = async () => {
    setSearchingLayer("satellite"); setSearchStatus("Recherche radar satellite…");
    const [, saisResult] = await Promise.all([refetchSar(), refetchSais()]);
    setSearchStatus(saisResult.data?.message ?? "Résultats radar satellite actualisés"); setSearchingLayer(null);
  };
  const runAishubRefresh = () => {
    setAishubMessage("Récupération AISHub en cours…");
    aishubRefreshMutation.mutate();
  };
  const runAiAnalysis = () => {
    setAiAnalysisError("");
    aiAnalysisMutation.mutate({ question: "Analyse les dernières positions AIS pour détecter les anomalies de trafic, les congestions et les risques opérationnels à Abidjan et Pointe-Noire. Donne des actions concrètes, sépare les observations des hypothèses et signale les données insuffisantes.", model: advancedAiRequested ? aiConfig?.advancedModel : aiConfig?.productionModel });
  };
  const aisSource = trackingSources.find((source) => source.id === "aisstream")!;
  const secondarySource = trackingSources.find((source) => source.id === "myshiptracking")!;
  const sarDetections = useMemo(() => (sarData?.detections ?? []).filter((detection) => sarFilter === "all" || (sarFilter === "matched" ? detection.status === "matched" : detection.status !== "matched")), [sarData, sarFilter]);
  const selectedSar = (sarData?.detections ?? []).find((detection) => detection.id === selectedSarId) ?? null;
  const isEtaOverdue = (eta?: string) => Boolean(eta && new Date(eta.replace(" ", "T") + ":00").getTime() < Date.now());
  const registerRows = useMemo(() => {
    const normalized = registerQuery.trim().toLowerCase();
    return pointeNoireRegister.filter((vessel) => (registerFilter === "all" || vessel.state === registerFilter) && (registerSourceFilter === "all" || registerSourceFilter === "register") && (!normalized || vessel.name.toLowerCase().includes(normalized) || vessel.mmsi.includes(normalized))).sort((a, b) => {
      if (a.state !== "expected" || b.state !== "expected") return 0;
      const aTime = a.eta ? new Date(a.eta.replace(" ", "T") + ":00").getTime() : Number.POSITIVE_INFINITY;
      const bTime = b.eta ? new Date(b.eta.replace(" ", "T") + ":00").getTime() : Number.POSITIVE_INFINITY;
      return registerSort === "etaAsc" ? aTime - bTime : bTime - aTime;
    });
  }, [registerFilter, registerQuery, registerSort, registerSourceFilter]);
  const liveRegisterRows = useMemo(() => {
    const liveByMmsi = new Map((livePortData?.vessels ?? []).map((vessel) => [vessel.mmsi, vessel]));
    const myshipByMmsi = new Map((myshipLiveData?.vessels ?? []).filter((vessel) => vessel.zone === "pointe-noire" && vessel.state !== "underway").map((vessel) => [vessel.mmsi, vessel]));
    const merged = pointeNoireRegister.map((vessel) => {
      const live = liveByMmsi.get(vessel.mmsi) ?? myshipByMmsi.get(vessel.mmsi);
      return live ? { ...vessel, name: live.name || vessel.name, state: live.state === "underway" ? "expected" as const : live.state, source: "terrestrial" as const } : vessel;
    });
    const known = new Set(merged.map((vessel) => vessel.mmsi));
    (livePortData?.vessels ?? []).forEach((vessel) => { if (!known.has(vessel.mmsi)) merged.push({ name: vessel.name || `MMSI ${vessel.mmsi}`, mmsi: vessel.mmsi, state: vessel.state, source: "terrestrial" as const }); });
    (myshipLiveData?.vessels ?? []).filter((vessel) => vessel.zone === "pointe-noire" && vessel.state !== "underway").forEach((vessel) => { if (!known.has(vessel.mmsi)) merged.push({ name: vessel.name || `MMSI ${vessel.mmsi}`, mmsi: vessel.mmsi, state: vessel.state === "underway" ? "expected" as const : vessel.state, source: "terrestrial" as const }); });
    return merged;
  }, [livePortData, myshipLiveData]);
  const registerColumns = ["moored", "anchored", "expected"] as const;
  const selectRegisterVessel = (mmsi: string) => {
    const liveVessel = [...liveGlobalVessels, ...vessels].find((vessel) => vessel.mmsi === mmsi);
    setSelectedSarId(null);
    if (liveVessel) setSelectedId(liveVessel.id);
    else setFocusPort({ ...ports[4] });
  };

  const filteredVessels = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return vessels.filter((vessel) => {
      const matchesType = activeTypes.includes(vessel.type);
      const matchesQuery = !normalized || vessel.name.toLowerCase().includes(normalized) || vessel.mmsi.includes(normalized);
      return matchesType && matchesQuery;
    });
  }, [activeTypes, query]);

  const liveGlobalVessels = useMemo(() => {
    const supabaseVessels = supabasePositionData?.positions ?? [];
    const streamVessels = supabasePositionData?.configured && supabaseVessels.length
      ? supabaseVessels.map((vessel) => ({
      mmsi: vessel.mmsi, name: vessel.name, latitude: vessel.lat, longitude: vessel.lon,
        speedKnots: vessel.sog, heading: vessel.cog, destination: vessel.destination, shipType: vessel.shipType,
        vesselType: vessel.vesselType,
        lastSeen: new Date(vessel.ts).getTime(), source: vessel.src, port: vessel.port, provider: vessel.provider,
      }))
      : (globalAisData?.vessels ?? []).map((vessel) => ({ ...vessel, shipType: vessel.shipType, source: "terrestrial" as const }));
    const myshipVessels = (myshipLiveData?.vessels ?? []).map((vessel) => ({ ...vessel, shipType: undefined, source: "terrestrial" as const, port: vessel.zone, provider: "myshiptracking" }));
    const satelliteVessels = (saisSearchData?.vessels ?? []).map((vessel) => ({ ...vessel, shipType: undefined, source: "satellite" as const, port: saisZone, provider: "s-ais" }));
    const sourceVessels = [...streamVessels, ...myshipVessels, ...satelliteVessels];
    return sourceVessels.map((vessel) => ({
      id: `ais-${vessel.mmsi}`,
      name: vessel.name || `MMSI ${vessel.mmsi}`,
      mmsi: vessel.mmsi,
        type: aisVesselType(vessel.shipType ?? undefined, "vesselType" in vessel ? vessel.vesselType : null),
      lat: Number(vessel.latitude),
      lon: Number(vessel.longitude),
      latitude: Number(vessel.latitude),
      longitude: Number(vessel.longitude),
      x: 0,
      y: 0,
      speed: Number(vessel.speedKnots) || 0,
      heading: Number(vessel.heading) || 0,
      destination: vessel.destination || "Destination N/D",
      flag: "—",
      updated: (() => { const ageMin = Math.max(0, Math.round((Date.now() - vessel.lastSeen) / 60000)); return ageMin < 60 ? `AIS · il y a ${ageMin} min` : `AIS · il y a ${Math.floor(ageMin / 60)} h ${String(ageMin % 60).padStart(2, "0")}`; })(),
      lastSeen: vessel.lastSeen,
      status: statusFromSpeed(Number(vessel.speedKnots)),
      isLive: true,
        source: vessel.source, port: "port" in vessel ? vessel.port ?? null : null, provider: "provider" in vessel ? vessel.provider ?? null : null,
    }));
  }, [globalAisData, livePortData, myshipLiveData, saisSearchData, supabasePositionData]);
  const mapVessels = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const seen = new Set<string>();
    const filteredLive = liveGlobalVessels.filter((vessel) => activeTypes.includes(vessel.type) && (!normalized || vessel.name.toLowerCase().includes(normalized) || vessel.mmsi.includes(normalized)));
    return [...filteredLive, ...filteredVessels].filter((vessel) => {
      if (seen.has(vessel.mmsi)) return false;
      seen.add(vessel.mmsi);
      const vesselPort = ("port" in vessel && typeof vessel.port === "string" ? vessel.port : "offshore").toLowerCase();
      const vesselProvider = ("provider" in vessel && typeof vessel.provider === "string" ? vessel.provider : vessel.isLive ? "unknown" : "demo").toLowerCase();
      return (portFilter === "all" || vesselPort === portFilter) && (providerFilter === "all" || vesselProvider === providerFilter);
    });
  }, [activeTypes, filteredVessels, liveGlobalVessels, portFilter, providerFilter, query]);
  const realVessels = useMemo(() => mapVessels.filter((vessel) => vessel.isLive === true), [mapVessels]);
  const countableRealVessels = useMemo(() => realVessels.filter((vessel) => isCountableVessel({ mmsi: vessel.mmsi, name: vessel.name })), [realVessels]);
  const countableAisFrames = useMemo(() => (aisHistoryData?.frames ?? []).filter((frame) => isCountableVessel({ mmsi: frame.mmsi, name: frame.name })), [aisHistoryData]);
  const uniqueCountableMmsi = useMemo(() => {
    const fromFrames = new Set(countableAisFrames.map((frame) => frame.mmsi));
    return fromFrames.size || new Set(countableRealVessels.map((vessel) => vessel.mmsi)).size;
  }, [countableAisFrames, countableRealVessels]);
  const aisActivityDuration = useMemo(() => {
    const timestamps = countableAisFrames.map((frame) => Number(frame.receivedAt)).filter(Number.isFinite);
    return timestamps.length < 2 ? "<1 min" : formatActivityDuration(Math.max(...timestamps) - Math.min(...timestamps));
  }, [countableAisFrames]);
  const portOptions = useMemo(() => Array.from(new Set(liveGlobalVessels.map((vessel) => vessel.port).filter((port): port is string => Boolean(port)))).sort(), [liveGlobalVessels]);
  const providerOptions = useMemo(() => Array.from(new Set(liveGlobalVessels.map((vessel) => vessel.provider).filter((provider): provider is string => Boolean(provider)))).sort(), [liveGlobalVessels]);
  const mapRealVessels = useMemo(() => realVessels.filter((vessel) => mapSourceFilter === "all" || vessel.source === mapSourceFilter), [realVessels, mapSourceFilter]);
  const concentrationAlerts = useMemo(() => {
    const groups = new Map<string, Vessel[]>();
    mapRealVessels.forEach((vessel) => {
      if (!Number.isFinite(vessel.lat) || !Number.isFinite(vessel.lon)) return;
      const key = exactPositionKey(vessel.lat, vessel.lon);
      groups.set(key, [...(groups.get(key) ?? []), vessel]);
    });
    return Array.from(groups.entries())
      .filter(([, group]) => group.length > 1)
      .map(([position, group]) => ({ position, vessels: group }));
  }, [mapRealVessels]);
  const zonePositions = useMemo(() => realVessels.flatMap((vessel): AisZonePosition[] => {
    const source = vessel.source === "satellite" ? "satellite" : vessel.source === "terrestrial" ? "terrestrial" : null;
    if (!source || !Number.isFinite(vessel.lat) || !Number.isFinite(vessel.lon)) return [];
    const tagged = "port" in vessel && typeof vessel.port === "string" ? vessel.port.toLowerCase() : "";
    const port = tagged === "abidjan" || tagged === "pointe-noire" || tagged === "san-pedro" ? tagged : vessel.lat >= 4.80 && vessel.lat <= 5.80 && vessel.lon >= -4.80 && vessel.lon <= -3.20 ? "abidjan" : vessel.lat >= -5.5 && vessel.lat <= -4.2 && vessel.lon >= 11.2 && vessel.lon <= 12.5 ? "pointe-noire" : vessel.lat >= 4.55 && vessel.lat <= 4.95 && vessel.lon >= -6.85 && vessel.lon <= -6.35 ? "san-pedro" : "offshore";
    return [{ mmsi: vessel.mmsi, name: vessel.name, lat: vessel.lat, lon: vessel.lon, port, src: source, sog: vessel.speed, statut: vessel.status }];
  }), [realVessels]);
  const visibleVessels = useMemo(() => {
    if (visibleDataFilter === "live") return mapVessels.filter((vessel) => vessel.isLive);
    if (visibleDataFilter === "demo") return mapVessels.filter((vessel) => !vessel.isLive);
    return mapVessels;
  }, [mapVessels, visibleDataFilter]);

  const selected = liveGlobalVessels.find((vessel) => vessel.id === selectedId) ?? realVessels.find((vessel) => vessel.id === selectedId) ?? realVessels[0] ?? EMPTY_VESSEL;
  const selectedPosition = useMemo(() => {
    const rows = (supabasePositionData?.positions ?? []).filter((position) => position.mmsi === selected.mmsi);
    return rows.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())[0] ?? null;
  }, [selected.mmsi, supabasePositionData]);
  const selectedType = vesselTypes.find((item) => item.id === selected.type) ?? vesselTypes[0];
  const secureZoneVessels = useMemo(() => realVessels.filter((vessel) => {
    if (!secureZoneEnabled || !Number.isFinite(vessel.lat) || !Number.isFinite(vessel.lon)) return false;
    const distance = Math.hypot((vessel.lat - 5.3167) * 111, (vessel.lon + 4.0333) * 111 * Math.cos(5.3167 * Math.PI / 180));
    return distance <= secureZoneRadius;
  }), [secureZoneEnabled, secureZoneRadius]);
  const safeSelectedLat = safeCoordinate(selected.lat, selected.latitude, 5.3167);
  const safeSelectedLon = safeCoordinate(selected.lon, selected.longitude, -4.0333);
  const eta = useMemo(() => {
    const destination = destinationCoordinates[selected.destination];
    if (!destination || selected.speed <= 0) return null;
    const distanceNm = nauticalMiles(safeSelectedLat, safeSelectedLon, destination[0], destination[1]);
    const hours = distanceNm / selected.speed;
    return { distanceNm, hours, label: hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m` };
  }, [selected]);
  const collisionRisks = useMemo(() => realVessels.filter((vessel) => vessel.id !== selected.id).map((vessel) => ({ vessel, cpa: cpaMinutes(selected, vessel) })).filter(({ cpa }) => cpa.distanceNm <= 15 && cpa.minutes <= 30).sort((a, b) => a.cpa.distanceNm - b.cpa.distanceNm), [realVessels, selected]);
  const selectedHistory = useMemo(() => [
    [safeSelectedLat - 0.32, safeSelectedLon - 0.62],
    [safeSelectedLat - 0.18, safeSelectedLon - 0.38],
    [safeSelectedLat - 0.09, safeSelectedLon - 0.18],
    [safeSelectedLat, safeSelectedLon],
  ] as Array<[number, number]>, [safeSelectedLat, safeSelectedLon]);
  const replayHistory = useMemo(() => selectedHistory.slice(0, Math.max(2, Math.ceil(selectedHistory.length * timeCursor / 100))), [selectedHistory, timeCursor]);

  useEffect(() => {
    if (!timePlaying) return;
    const timer = window.setInterval(() => setTimeCursor((value) => value >= 100 ? 0 : Math.min(100, value + timeSpeed * 5)), 500);
    return () => window.clearInterval(timer);
  }, [timePlaying, timeSpeed]);

  useEffect(() => {
    let cancelled = false;
    const marineRequest = fetch("https://marine-api.open-meteo.com/v1/marine?latitude=5.3167&longitude=-4.0333&current=wave_height,wave_direction,ocean_current_velocity,sea_surface_temperature&cell_selection=sea").then((response) => response.ok ? response.json() : Promise.reject(new Error("marine")));
    const weatherRequest = fetch("https://api.open-meteo.com/v1/forecast?latitude=5.3167&longitude=-4.0333&current=temperature_2m,wind_speed_10m,relative_humidity_2m&forecast_days=1").then((response) => response.ok ? response.json() : Promise.reject(new Error("weather")));
    Promise.all([marineRequest, weatherRequest])
      .then(([marine, weather]: [{ current?: { wave_height?: number; wave_direction?: number; ocean_current_velocity?: number; sea_surface_temperature?: number } }, { current?: { temperature_2m?: number; wind_speed_10m?: number; relative_humidity_2m?: number } }]) => {
        if (cancelled || !marine.current || !weather.current) return;
        setMarineWeather({ waveHeight: marine.current.wave_height ?? 0, waveDirection: marine.current.wave_direction ?? 0, currentVelocity: marine.current.ocean_current_velocity ?? 0, seaTemperature: marine.current.sea_surface_temperature ?? 0, airTemperature: weather.current.temperature_2m ?? 0, windSpeed: weather.current.wind_speed_10m ?? 0, humidity: weather.current.relative_humidity_2m ?? 0 });
      })
      .catch(() => { if (!cancelled) setMarineWeather(null); });
    return () => { cancelled = true; };
  }, []);

  const toggleType = (type: VesselType) => {
    setActiveTypes((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type]);
  };

  const toggleAll = () => setActiveTypes(activeTypes.length === vesselTypes.length ? [] : vesselTypes.map((item) => item.id));

  const exportRegisterCsv = () => {
    const normalized = registerQuery.trim().toLowerCase();
    const rows = liveRegisterRows.filter((vessel) => (registerFilter === "all" || vessel.state === registerFilter) && (!normalized || vessel.name.toLowerCase().includes(normalized) || vessel.mmsi.includes(normalized)));
    const escapeCsv = (value: unknown) => { const text = String(value ?? ""); return /[\",\n]/.test(text) ? "\"" + text.replaceAll("\"", "\"\"") + "\"" : text; };
    const lines = [
      ["Nom", "MMSI", "Statut", "ETA", "Source", "Exporté le"],
      ...rows.map((vessel) => [vessel.name, vessel.mmsi, vessel.state === "moored" ? "À quai" : vessel.state === "anchored" ? "Au mouillage" : "Attendu", vessel.eta ?? "", livePortData?.vessels.some((live) => live.mmsi === vessel.mmsi) ? "AISstream" : "Registre", new Date().toISOString()]),
    ].map((line) => line.map(escapeCsv).join(","));
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `afritrack-pointe-noire-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const aisLastFrame = aisStatus?.lastPositionAt
    ? `${new Date(aisStatus.lastPositionAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })} UTC`
    : "Aucune trame";
  const formatAisTimestamp = (value: number | string | null | undefined) => value ? `${new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })} UTC` : "Aucune donnée";
  const aisPositionSilent = !aisStatus?.lastPositionAt || Date.now() - aisStatus.lastPositionAt > 10 * 60 * 1000;
  const relayMeta = supabasePositionData?.relay;
  const aisConnectionLabel = relayMeta?.available
    ? `RELAIS BESS · WINGO ${relayMeta.count} NAVIRES`
    : !aisStatus?.configured
      ? "AIS NON CONFIGURÉ"
      : aisStatus.connected
        ? "AIS ACTIF"
        : "AIS CONFIGURÉ · EN ATTENTE";
  const aisNullCoordinateRejects = (aisStatus?.rejectedByReason?.coordonnees_nulles ?? 0) + (aisStatus?.rejectedByReason?.coordonnees_invalides ?? 0);
  const aisProcessedFrames = aisStatus?.receivedPositionFrames ?? 0;
  const aisNullCoordinateRate = aisProcessedFrames ? aisNullCoordinateRejects / aisProcessedFrames : 0;
  const aisNullCoordinateAlert = aisProcessedFrames >= 10 && aisNullCoordinateRate >= 0.2;
  const aisRejectReasons = Object.entries(aisStatus?.rejectedByReason ?? {}).map(([reason, count]) => {
    const label = reason === "hors_zone_cote_ivoire" || reason === "hors_zone_golfe_guinee"
      ? "hors zone Golfe de Guinée"
      : reason === "coordonnees_nulles"
        ? "coordonnées nulles"
        : reason === "coordonnees_invalides"
          ? "coordonnées invalides"
          : reason === "mmsi_absent"
            ? "MMSI absent"
            : reason;
    return `${label}: ${count}`;
  }).join(" · ");
  const kplerStats = useMemo(() => {
    const latestByMmsi = new Map<string, { port: string; ts: string }>();
    (supabasePositionData?.positions ?? []).filter((position) => position.provider.toLowerCase() === "kpler").forEach((position) => {
      const previous = latestByMmsi.get(position.mmsi);
      if (!previous || new Date(position.ts).getTime() > new Date(previous.ts).getTime()) latestByMmsi.set(position.mmsi, { port: position.port, ts: position.ts });
    });
    const latest = Array.from(latestByMmsi.values());
    const lastAt = latest.reduce((value, position) => Math.max(value, new Date(position.ts).getTime()), 0);
    const abidjanLastAt = latest.filter((position) => position.port === "abidjan").reduce((value, position) => Math.max(value, new Date(position.ts).getTime()), 0);
    const pointeNoireLastAt = latest.filter((position) => position.port === "pointe-noire").reduce((value, position) => Math.max(value, new Date(position.ts).getTime()), 0);
    return { total: latest.length, abidjan: latest.filter((position) => position.port === "abidjan").length, pointeNoire: latest.filter((position) => position.port === "pointe-noire").length, lastAt, abidjanLastAt, pointeNoireLastAt, connected: lastAt > 0 && Date.now() - lastAt < 5 * 60 * 1000 };
  }, [supabasePositionData]);
  const filteredAisFrames = useMemo(() => {
    const normalized = aisHistoryQuery.trim().toLowerCase();
    return (aisHistoryData?.frames ?? []).filter((frame) => {
      const destination = frame.destination?.trim() || "Destination N/D";
      const matchesDestination = aisDestinationFilter === "all" || destination === aisDestinationFilter;
      const matchesQuery = !normalized || (frame.name ?? "").toLowerCase().includes(normalized) || frame.mmsi.includes(normalized);
      return matchesDestination && matchesQuery;
    });
  }, [aisHistoryData, aisDestinationFilter, aisHistoryQuery]);
  const sortedAisFrames = useMemo(() => [...filteredAisFrames].sort((a, b) => {
    const aValue = aisSortKey === "name" ? (a.name || `MMSI ${a.mmsi}`) : aisSortKey === "destination" ? (a.destination || "Destination N/D") : aisSortKey === "position" ? `${a.latitude},${a.longitude}` : aisSortKey === "speed" ? Number(a.speedKnots) : a.receivedAt;
    const bValue = aisSortKey === "name" ? (b.name || `MMSI ${b.mmsi}`) : aisSortKey === "destination" ? (b.destination || "Destination N/D") : aisSortKey === "position" ? `${b.latitude},${b.longitude}` : aisSortKey === "speed" ? Number(b.speedKnots) : b.receivedAt;
    const comparison = typeof aValue === "number" && typeof bValue === "number" ? aValue - bValue : String(aValue).localeCompare(String(bValue), "fr", { numeric: true });
    return aisSortDirection === "asc" ? comparison : -comparison;
  }), [aisSortDirection, aisSortKey, filteredAisFrames]);
  const aisTotalPages = Math.max(1, Math.ceil(sortedAisFrames.length / aisPageSize));
  const paginatedAisFrames = sortedAisFrames.slice((aisPage - 1) * aisPageSize, aisPage * aisPageSize);
  useEffect(() => { setAisPage(1); }, [aisDestinationFilter, aisHistoryQuery]);
  useEffect(() => { if (aisPage > aisTotalPages) setAisPage(aisTotalPages); }, [aisPage, aisTotalPages]);
  const toggleAisSort = (key: AisSortKey) => {
    if (aisSortKey === key) setAisSortDirection((direction) => direction === "asc" ? "desc" : "asc");
    else { setAisSortKey(key); setAisSortDirection(key === "receivedAt" ? "desc" : "asc"); }
  };
  const aisSortIndicator = (key: AisSortKey) => aisSortKey === key ? (aisSortDirection === "asc" ? "↑" : "↓") : "↕";
  const selectAisFrame = (mmsi: string) => {
    setSelectedSarId(null);
    setSelectedId(`ais-${mmsi}`);
    setShowAisHistory(false);
  };
  const aisDestinations = useMemo(() => Array.from(new Set((aisHistoryData?.frames ?? []).map((frame) => frame.destination?.trim() || "Destination N/D"))).sort((a, b) => a.localeCompare(b, "fr")), [aisHistoryData]);
  const exportAisHistoryCsv = () => {
    const escapeCsv = (value: unknown) => { const text = String(value ?? ""); return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
    const lines = [
      ["Nom AIS", "MMSI", "Destination", "Latitude", "Longitude", "Vitesse (kn)", "Reçu le (UTC)"],
      ...filteredAisFrames.map((frame) => [frame.name || `MMSI ${frame.mmsi}`, frame.mmsi, frame.destination || "Destination N/D", frame.latitude.toFixed(5), frame.longitude.toFixed(5), Number(frame.speedKnots).toFixed(1), new Date(frame.receivedAt).toISOString()]),
    ].map((line) => line.map(escapeCsv).join(","));
    const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `afritrack-ais-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="marine-app">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark bess-brand-mark"><BessLogo size={42} /></div>
          <div>
            <div className="brand-name bess-brand-title">BESS RADAR <span>MARINE</span></div>
            <div className="brand-subtitle">GOLFE DE GUINÉE · ABIDJAN · SAN-PÉDRO · POINTE-NOIRE</div>
          </div>
        </div>
        <div className="topbar-layers" aria-label="Couches cartographiques"><span className="topbar-layer-caption">COUCHES</span><button className={mapStyle === "streets" && !worldMapView ? "active" : ""} onClick={() => { setMapStyle("streets"); setWorldMapView(false); }}><Globe2 size={11} /> Carte</button><button className={worldMapView ? "active world-layer-button" : ""} onClick={() => setWorldMapView((value) => !value)}><Globe2 size={11} /> Monde</button><button className={activeTypes.length ? "active" : ""} onClick={() => setActiveTypes(vesselTypes.map((type) => type.id))}><Radio size={11} /> AIS</button><button className={sarFilter !== "all" || sarDetections.length ? "radar-active" : ""} onClick={() => setSarFilter(sarFilter === "all" ? "ghost" : "all")}><Signal size={11} /> Radar</button></div>
        <div className="topbar-control-strip"><div className="workspace-toolbar">
  <button className="toolbar-button mobile-only" onClick={() => setMobileFilters(true)}><Menu size={18} /> Filtres</button>
            <div className="view-title"><span className="live-pulse" /> <span>{realVessels.length}</span> navires AIS réels <span className="toolbar-separator">/</span> <span className="dim-text">positions horodatées{relayMeta?.zones ? ` · cache relais ${(() => { const m = Math.max(...Object.values(relayMeta.zones).map((z) => z.cacheAgeMin ?? 0)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; })()}` : ""}</span><span className="toolbar-type-summary">{vesselTypes.slice(0, 4).map((type) => <span key={type.id} style={{ color: type.color }}>{realVessels.filter((vessel) => vessel.type === type.id).length} {type.short}</span>)}</span><span className={`kpler-summary ${relayMeta?.available ? "connected" : "waiting alert"}`}><span className="status-dot" /> RELAIS BESS {relayMeta?.available ? "WINGO" : "HORS LIGNE"}<b>Abidjan {realVessels.filter((v) => v.port === "abidjan").length}</b><b>Pointe-Noire {realVessels.filter((v) => v.port === "pointe-noire").length}</b><b>Crédits {relayMeta?.creditsRemaining ?? "—"}</b></span></div>
            <div className="toolbar-actions"><label className="zone-select-label">ZONE <select value={saisZone} onChange={(event) => setSaisZone(event.target.value as typeof saisZone)} aria-label="Zone de recherche S-AIS"><option value="westAfrica">Afrique de l’Ouest</option><option value="abidjan">Abidjan</option><option value="pointeNoire">Pointe-Noire</option><option value="sanPedro">San-Pédro</option><option value="gulfOfGuinea">Golfe de Guinée offshore</option></select></label><button className={`toolbar-button search-layer terrestrial ${searchingLayer === "terrestrial" ? "searching" : ""}`} onClick={runTerrestrialSearch} disabled={Boolean(searchingLayer)} title="Rafraîchir la recherche AIS terrestre"><Radio size={14} /> {searchingLayer === "terrestrial" ? "Recherche…" : "Chercher AIS"}</button><button className={`toolbar-button search-layer satellite ${searchingLayer === "satellite" ? "searching" : ""}`} onClick={runSatelliteSearch} disabled={Boolean(searchingLayer)} title="Lancer la recherche radar satellite"><Signal size={14} /> {searchingLayer === "satellite" ? "Recherche…" : "Chercher satellite"}</button><button className="toolbar-button aishub-refresh-button" onClick={runAishubRefresh} disabled={aishubRefreshMutation.isPending} title="Récupérer les navires AISHub"><RefreshCw size={14} className={aishubRefreshMutation.isPending ? "spin" : ""} /> {aishubRefreshMutation.isPending ? "AISHub…" : "Actualiser navires"}</button><button className="toolbar-button ai-analysis-button" onClick={runAiAnalysis} disabled={aiAnalysisMutation.isPending} title="Analyser les risques avec NVIDIA NIM"><Sparkles size={14} /> {aiAnalysisMutation.isPending ? "Analyse…" : "Analyse IA"}</button><button className="toolbar-button scroll-to-vessels" onClick={() => document.getElementById("visible-vessels-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })} title="Afficher la liste complète des navires"><Ship size={15} /> Liste des navires</button><button className="toolbar-button" onClick={() => setMapStyle((value) => value === "streets" ? "satellite" : "streets")}><Layers3 size={16} /> {mapStyle === "streets" ? "Satellite" : "Rues"}</button><button className="toolbar-button" onClick={() => setShowLabels((value) => !value)}><Eye size={16} /> {showLabels ? "Masquer noms" : "Afficher noms"}</button><button className="toolbar-button primary" onClick={() => setTracking((value) => !value)}>{tracking ? <Pause size={15} /> : <Play size={15} />} {tracking ? "Pause" : "Reprendre"}</button></div>
          </div></div>
        <div className="topbar-status">
          <div className="traceability-badge" title="Les sources Réel, Démo et Provenance inconnue restent séparées dans l’interface"><Shield size={12} /> <span>PROVENANCE CONTRÔLÉE</span></div><div className={`status-chip ${aisStatus?.connected ? "ais-connected" : "ais-pending"}`}><span className="status-dot" /> {aisConnectionLabel}</div><div className={`status-chip kpler-status ${relayMeta?.available ? "ais-connected" : "kpler-alert"}`} title={relayMeta?.updated ? `Relais lu : ${new Date(relayMeta.updated).toLocaleString("fr-FR")} · Supabase ${supabasePositionData?.supabaseConfigured ? "configuré (historique)" : "optionnel, non configuré"}` : "Relais BESS indisponible"}><span className="status-dot" /> WINGO {relayMeta?.available ? `${relayMeta.count} NAVIRES` : "INDISPONIBLE"}</div>
          <div className="ais-frame-counters" title={aisRejectReasons || "Aucun motif de rejet"}><strong>{aisStatus?.receivedPositionFrames ?? 0}</strong> reçues · <strong>{aisStatus?.rejectedPositionReports ?? 0}</strong> rejetées{aisRejectReasons && <small>{aisRejectReasons}</small>}</div>{aisPositionSilent && !relayMeta?.available && <div className="ais-silence-alert" role="alert"><AlertTriangle size={13} /> Aucun PositionReport depuis 10 min</div>}{aisNullCoordinateAlert && <div className="ais-quality-alert" role="alert" title="Seuil d’alerte : au moins 10 trames et 20 % de coordonnées nulles ou invalides"><AlertTriangle size={12} /> Coordonnées nulles/invalides : {Math.round(aisNullCoordinateRate * 100)} %</div>}
          <button className="icon-button desktop-only" onClick={() => setShowAisHistory(true)} aria-label="Ouvrir l’historique AIS" title="Historique des dernières trames AIS"><History size={18} /></button>
          <button className="icon-button desktop-only" onClick={() => { setMyshipConfigMessage(""); setMyshipConfigOpen(true); }} aria-label="Configurer MyShipTracking" title="Configurer la clé API MyShipTracking"><Settings size={18} /></button>
          <button className="icon-button desktop-only" aria-label="Notifications"><Bell size={18} /><span className="notification-dot" /></button>
          <button className="avatar">MT</button>
        </div>
      </header>

      <div className="app-body">
        <aside className={`filter-sidebar ${mobileFilters ? "mobile-open" : ""}`}>
          <div className="sidebar-header">
            <div><div className="eyebrow">CENTRE DE CONTRÔLE</div><h1>Suivi maritime</h1></div>
            <button className="icon-button mobile-only" onClick={() => setMobileFilters(false)} aria-label="Fermer les filtres"><X size={18} /></button>
          </div>

          <div className="search-box">
            <Search size={17} />
            <input list="vessel-search-options" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou MMSI" aria-label="Rechercher un navire" /><datalist id="vessel-search-options">{realVessels.map((vessel) => <option key={vessel.mmsi} value={vessel.name}>{vessel.mmsi}</option>)}</datalist>
            <kbd>⌘ K</kbd>
          </div>

          <div className="ais-dynamic-filters" aria-label="Filtres AIS dynamiques">
            <div className="filter-heading"><span>FILTRER LES NAVIRES</span><button onClick={() => { setPortFilter("all"); setProviderFilter("all"); }}>Réinitialiser</button></div>
            <label><span>Port / zone</span><select value={portFilter} onChange={(event) => setPortFilter(event.target.value)}><option value="all">Tous les ports et offshore</option>{portOptions.map((port) => <option key={port} value={port}>{port === "pointeNoire" ? "Pointe-Noire" : port}</option>)}</select></label>
            <label><span>Fournisseur</span><select value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)}><option value="all">Tous les fournisseurs</option>{providerOptions.map((provider) => <option key={provider} value={provider}>{provider}</option>)}</select></label>
            {(portFilter !== "all" || providerFilter !== "all") && <small>{realVessels.length} navire(s) correspondent aux filtres</small>}
          </div>

          <div className="scope-card">
            <div className="scope-icon"><Globe2 size={17} /></div>
            <div><div className="scope-title">Afrique de l'Ouest</div><div className="scope-meta">-18° à 15° N · -18° à 13° E</div></div>
            <ChevronSmall />
          </div>

          <div className="filter-heading"><span>PORTS SURVEILLÉS</span></div>
          <div className="port-list">
            <button className={`port-row ${!focusPort ? "active" : ""}`} onClick={() => { setFocusPort(null); sendMapCommand("overview"); }}><span className="port-pin"><MapPin size={12} /></span><span><strong>Abidjan + Pointe-Noire</strong><small>Vue d'ensemble, deux ports</small></span><ChevronSmall /></button>
            {ports.map((port) => <button className={`port-row ${focusPort?.id === port.id ? "active" : ""}`} key={port.id} onClick={() => setFocusPort({ ...port })}><span className="port-pin"><MapPin size={12} /></span><span><strong>{port.name}</strong><small>{port.country}</small></span><ChevronSmall /></button>)}
          </div>

          <div className="filter-heading"><span>TYPE DE NAVIRE</span><button onClick={toggleAll}>{activeTypes.length === vesselTypes.length ? "Tout retirer" : "Tout afficher"}</button></div>
          <div className="type-list">
            {vesselTypes.map((type) => {
              const count = realVessels.filter((vessel) => vessel.type === type.id).length;
              const active = activeTypes.includes(type.id);
              return <button className={`type-row ${active ? "active" : "muted"}`} key={type.id} onClick={() => toggleType(type.id)}>
                <span className="type-check" style={{ borderColor: active ? type.color : undefined, background: active ? type.color : undefined }}>{active ? "✓" : ""}</span>
                <span className="type-icon" style={{ color: type.color, background: type.soft }}><type.icon size={15} /></span>
                <span className="type-label">{type.label}</span><span className="type-count">{count}</span>
              </button>;
            })}
          </div>

          <div className="sar-filter-panel">
            <div className="filter-heading"><span>DÉTECTIONS SAR</span><span className="sar-filter-count">{sarData?.detections.length ?? 0}</span></div>
            <div className="sar-filter-buttons">
              <button className={sarFilter === "all" ? "active" : ""} onClick={() => setSarFilter("all")}>Toutes</button>
              <button className={sarFilter === "matched" ? "active matched" : "matched"} onClick={() => setSarFilter("matched")}>Identifiés</button>
              <button className={sarFilter === "ghost" ? "active ghost" : "ghost"} onClick={() => setSarFilter("ghost")}>Fantômes</button>
            </div>
          </div>

          <div className="sidebar-divider" />
          <div className="filter-heading"><span>OPTIONS DE CARTE</span></div>
          <button className="option-row" onClick={() => setShowLabels((value) => !value)}><span className={`toggle ${showLabels ? "on" : ""}`}><span /></span><span>Afficher les noms</span></button>
          <button className="option-row" onClick={() => setTracking((value) => !value)}><span className={`toggle ${tracking ? "on" : ""}`}><span /></span><span>Suivi automatique</span></button>
          <button className="option-row" onClick={() => setSecureZoneEnabled((value) => !value)}><span className={`toggle ${secureZoneEnabled ? "on" : ""}`}><span /></span><span>Zone sécurisée Abidjan</span></button>
          <label className="zone-radius-control"><span>Rayon {secureZoneRadius} km</span><input type="range" min="5" max="75" step="5" value={secureZoneRadius} onChange={(event) => setSecureZoneRadius(Number(event.target.value))} /></label>
          {secureZoneEnabled && <div className={`zone-alert ${secureZoneVessels.length ? "warning" : "clear"}`}><Shield size={13} /><span>{secureZoneVessels.length ? `${secureZoneVessels.length} navire(s) dans la zone` : "Zone sécurisée libre"}</span></div>}
          <div className="source-stack"><div className="source-row primary"><span className={`source-status ${aisStatus?.configured ? "connected" : "offline"}`} /><span><strong>{aisSource.label}</strong><small>{aisStatus?.configured ? "Connexion serveur configurée" : "Clé serveur indisponible"}</small></span><em className="source-live-label">{livePortData?.vessels.length ? "REÇU" : "EN ATTENTE"}</em></div><button className="source-row secondary source-button" onClick={() => { setMyshipStatus("loading"); setMyshipModalOpen(true); }}><span className={`source-status ${myshipStatus === "connected" ? "connected" : myshipStatus === "error" ? "offline" : "pending"}`} /><span><strong>{secondarySource.label}</strong><small>{myshipStatus === "connected" ? "Page chargée dans AfriTrack" : "Scraping public · vue intégrée"}</small></span><em className="source-live-label">{myshipStatus === "connected" ? "OK" : "OUVRIR"}</em></button><button className="source-row secondary source-button sais-source-button" onClick={() => setSaisConfigOpen(true)}><span className={`source-status ${saisConfigStatus?.configured ? "connected" : "offline"}`} /><span><strong>S-AIS satellite</strong><small>{saisConfigStatus?.configured ? saisConfigStatus.provider : "Fournisseur non configuré"}</small></span><em className="source-live-label">CONFIGURER</em></button><p className="source-note">{secondarySource.note}</p></div>
          <div className="sidebar-foot"><div className="secure-line"><Database size={14} /> <span>Flux protégé côté serveur</span></div><div>MarineTrack v0.1 · Prototype</div></div>
        </aside>

        <main className="workspace">
          <MaritimeAlertsBanner alerts={maritimeAlertsData?.alerts ?? []} isLoading={!maritimeAlertsData} onRefresh={() => { void refetchMaritimeAlerts(); }} />
          <section className="map-panel">
            {worldMapView && <div className="world-map-embed"><div className="world-map-embed-bar"><span><Globe2 size={14} /> BESS MARINE · CONTROL TOWER · SIMULATION ISOLÉE</span><button onClick={() => setWorldMapView(false)}>Retour à la carte opérationnelle</button></div><iframe title="BESS MARINE Control Tower — carte mondiale animée" src="/bess-marine-control-tower.html" /></div>}
            <div className="map-layer-switch" role="tablist" aria-label="Couches cartographiques opérationnelles"><span className="map-layer-caption">COUCHES</span><button type="button" role="tab" aria-selected={mapLayerMode === "standard"} className={mapLayerMode === "standard" ? "active" : ""} onClick={() => { setMapLayerMode("standard"); setMapStyle("streets"); setMapSourceFilter("all"); }}>Standard</button><button type="button" role="tab" aria-selected={mapLayerMode === "satellite"} className={mapLayerMode === "satellite" ? "active satellite" : "satellite"} onClick={() => { setMapLayerMode("satellite"); setMapStyle("satellite"); setMapSourceFilter("all"); }}>Satellite</button><button type="button" role="tab" aria-selected={mapLayerMode === "ais"} className={mapLayerMode === "ais" ? "active ais-live" : "ais-live"} onClick={() => { setMapLayerMode("ais"); setMapStyle("streets"); setMapSourceFilter("terrestrial"); }}>AIS réel <small>horodaté</small></button></div>
            <div className="map-source-filter"><span>PROVENANCE CARTE</span><AisFilters value={mapSourceFilter} onSourceChange={setMapSourceFilter} /><em>{mapRealVessels.length} affiché(s)</em><small className="offshore-continuity-badge">{offshoreData?.predictions.length ?? 0} trajectoire(s) offshore</small>{searchStatus && <small className="search-layer-status">{searchStatus}</small>}{aishubMessage && <small className={`aishub-refresh-status ${aishubRefreshMutation.isError ? "error" : ""}`}>{aishubMessage}</small>}</div>
            {concentrationAlerts.length > 0 && <div className="ais-concentration-alert" role="alert"><AlertTriangle size={14} /><span><strong>Concentration AIS à vérifier :</strong> {concentrationAlerts.map((alert) => `${alert.vessels.length} MMSI en ${alert.position}`).join(" · ")}</span></div>}
            <MarineMap vessels={mapRealVessels} selectedId={selected.id} showLabels={showLabels} focusPort={focusPort} mapCommand={mapCommand} onPortFocus={(portId) => { const port = ports.find((item) => item.id === portId); if (port) setFocusPort({ ...port }); }} selectedHistory={replayHistory} secureZoneEnabled={secureZoneEnabled} secureZoneRadius={secureZoneRadius} mapStyle={mapStyle} marineWeather={marineWeather} sarDetections={sarDetections} selectedSarId={selectedSarId} onSarSelect={setSelectedSarId} onSelect={setSelectedId} offshorePredictions={offshoreData?.predictions ?? []} />
            <div className="tactical-time-player"><div className="tactical-time-header"><span><History size={12} /> TRACÉ HISTORIQUE</span><b>{selected.name}</b></div><div className="tactical-time-controls"><button onClick={() => setTimePlaying((value) => !value)} aria-label={timePlaying ? "Mettre en pause la relecture" : "Lire la relecture"}>{timePlaying ? <Pause size={13} /> : <Play size={13} />}</button><input type="range" min="0" max="100" value={timeCursor} onChange={(event) => { setTimePlaying(false); setTimeCursor(Number(event.target.value)); }} aria-label="Position temporelle du tracé" /><span>{timeCursor}%</span></div><div className="tactical-time-footer"><span>Historique · {replayHistory.length} points</span><select value={timeSpeed} onChange={(event) => setTimeSpeed(Number(event.target.value) as 1 | 2 | 5)} aria-label="Vitesse de relecture"><option value={1}>1×</option><option value={2}>2×</option><option value={5}>5×</option></select></div></div><div className="radar-sweep-card"><div className="radar-sweep-title"><span><Signal size={13} /> RADAR SWEEP</span><b><span className="radar-live-dot" /> {sarDetections.length ? "DÉTECTIONS" : "EN ATTENTE"}</b></div><div className="radar-scope"><span className="radar-crosshair horizontal" /><span className="radar-crosshair vertical" /><span className="radar-ring ring-one" /><span className="radar-ring ring-two" /><span className="radar-ring ring-three" /><span className="radar-sweep-line" />{sarDetections.slice(0, 8).map((detection, index) => <i key={detection.id} className={`radar-blip ${detection.status === "matched" ? "matched" : "ghost"}`} style={{ transform: `rotate(${index * 47 + 18}deg) translateY(-${22 + (index % 3) * 12}px)` }} />)}</div><div className="radar-sweep-foot"><span>{sarDetections.filter((detection) => detection.status === "matched").length} identifiés</span><span>{sarDetections.filter((detection) => detection.status !== "matched").length} fantômes</span></div></div>
            <div className="map-grid" />
            <div className="map-vignette" />
            <div className="map-coastline coastline-main" />
            <div className="map-coastline coastline-gulf" />
            <div className="map-label map-label-dakar">DAKAR</div><div className="map-label map-label-monrovia">MONROVIA</div><div className="map-label map-label-abidjan">ABIDJAN</div><div className="map-label map-label-lagos">LAGOS</div><div className="map-label map-label-takoradi">TAKORADI</div>
            <div className="map-coordinates coord-top">15° N</div><div className="map-coordinates coord-bottom">0°</div><div className="map-coordinates coord-left">18° W</div><div className="map-coordinates coord-right">13° E</div>

            <div className="map-controls"><button type="button" aria-label="Zoom avant" title="Zoom avant" onClick={() => sendMapCommand("zoomIn")}><ZoomIn size={17} /></button><button type="button" aria-label="Zoom arrière" title="Zoom arrière" onClick={() => sendMapCommand("zoomOut")}><ZoomOut size={17} /></button><div className="control-divider" /><button type="button" aria-label="Recentrer sur les deux ports" title="Recentrer : Abidjan + Pointe-Noire" onClick={() => { setFocusPort(null); sendMapCommand("overview"); }}><Crosshair size={17} /></button></div>
            <div className="map-legend"><div><span className="legend-line" /> 100 km</div><div><span className="legend-point ais-global-legend" /> AIS réel horodaté</div><div><span className="legend-point demo-legend" /> Données démo</div><div><span className="legend-point radar-dot" /> SAR / radar</div></div>
            <div className="map-weather-strip"><span>ABIDJAN · CONDITIONS</span><strong>{marineWeather ? `${Math.round(marineWeather.airTemperature)}°C` : "—"}</strong><em>{marineWeather ? `Vent ${Math.round(marineWeather.windSpeed)} km/h · Houle ${marineWeather.waveHeight.toFixed(1)} m · Hum. ${Math.round(marineWeather.humidity)}%` : "Données météo indisponibles"}</em></div>
            <div className="map-overlay-note"><Signal size={14} /><span>{sarDetections.length ? `${sarDetections.length} détection(s) radar · ${sarFilter === "ghost" ? "candidats fantômes" : "zone active"}` : (marineWeather ? `Houle ${marineWeather.waveHeight.toFixed(1)} m · Abidjan` : "Radar en attente de données")}</span></div>
          </section>

          <button className="floating-scroll-top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Revenir en haut">↑ Haut</button><div className="bottom-stats">
            <div className="stat-card"><div className="stat-icon orange"><Ship size={18} /></div><div><div className="stat-label">Total AIS réel</div><div className="stat-value">{countableRealVessels.length}<small> navires</small></div><div className="stat-subtext">Équipements fixes exclus</div></div><ArrowUpRight size={15} className="stat-arrow" /></div>
            <div className="stat-card"><div className="stat-icon green"><Activity size={18} /></div><div><div className="stat-label">En navigation AIS</div><div className="stat-value">{countableRealVessels.filter((vessel) => vessel.status === "underway").length}<small> navires</small></div></div><ArrowUpRight size={15} className="stat-arrow" /></div>
            <div className="stat-card"><div className="stat-icon cyan"><Users size={18} /></div><div><div className="stat-label">MMSI uniques</div><div className="stat-value">{uniqueCountableMmsi}<small> navires</small></div><div className="stat-subtext">Stations fixes exclues</div></div><ArrowUpRight size={15} className="stat-arrow" /></div>
            <div className="stat-card"><div className="stat-icon gold"><History size={18} /></div><div><div className="stat-label">Durée d’activité</div><div className="stat-value">{aisActivityDuration}</div><div className="stat-subtext">Fenêtre AIS reçue</div></div><ArrowUpRight size={15} className="stat-arrow" /></div>
            <div className="stat-card"><div className="stat-icon purple"><Navigation size={18} /></div><div><div className="stat-label">Ports couverts</div><div className="stat-value">8<small> zones</small></div></div><ArrowUpRight size={15} className="stat-arrow" /></div>
            <div className="stat-card"><div className="stat-icon blue"><Gauge size={18} /></div><div><div className="stat-label">Vitesse moyenne</div><div className="stat-value">10.1<small> kn</small></div></div><ArrowUpRight size={15} className="stat-arrow" /></div>
          </div>
          <section className="ai-analysis-panel" aria-live="polite">
            <div className="ai-analysis-header"><div><div className="eyebrow">NVIDIA NIM</div><h2>Analyse des risques maritimes</h2><p>Analyse ponctuelle des positions AIS réelles reçues depuis moins de 60 minutes. Les résultats sont des données historiques horodatées, pas une position instantanée.</p></div><button className="ai-analysis-run" onClick={runAiAnalysis} disabled={aiAnalysisMutation.isPending || (advancedAiRequested && !aiConfig?.advancedAvailable)}><Sparkles size={15} /> {aiAnalysisMutation.isPending ? "Analyse en cours…" : advancedAiRequested ? "Lancer l’analyse avancée" : "Lancer l’analyse"}</button></div>
            <div className="ai-analysis-guardrails"><span className="ai-history-badge">Données historiques AIS horodatées</span><span>Minimum requis : 5 positions réelles de moins de 60 min</span><span>Observations séparées des hypothèses</span></div>
            <label className="ai-advanced-option"><input type="checkbox" checked={advancedAiRequested} onChange={(event) => setAdvancedAiRequested(event.target.checked)} disabled={!aiConfig?.advancedAvailable || aiAnalysisMutation.isPending} /><span><strong>Analyse avancée (image/document)</strong><small>{aiConfig?.advancedAvailable ? `Modèle ${aiConfig.advancedModel}` : "Désactivée par défaut · NVIDIA_MODEL_ADVANCED non configurée"}</small></span></label>
            <div className="ai-analysis-cost-note">Coût estimé avant clic : <strong>{advancedAiRequested ? (aiConfig?.estimatedCost ?? "non communiqué") : "production Lightning · selon votre compte NVIDIA"}</strong>. Aucun appel n’est automatique.</div>
            {aiAnalysisError && <div className="ai-analysis-error"><AlertTriangle size={14} /> {aiAnalysisError}</div>}
            {aiAnalysis && <div className="ai-analysis-result"><div className="ai-analysis-meta">{aiAnalysis.positionsCount ?? 0} position(s) analysée(s) · {aiAnalysis.generatedAt ? new Date(aiAnalysis.generatedAt).toLocaleString("fr-FR") : "à l’instant"} · <strong>{aiAnalysis.cached ? "Analyse en cache · aucun nouvel appel NVIDIA" : "Nouvel appel NVIDIA"}</strong> · {aiAnalysis.model ?? "modèle production"}</div><div className="ai-history-badge">{aiAnalysis.dataLabel ?? "Données historiques AIS horodatées"}</div>{splitAiAnalysis(aiAnalysis.analysis).length ? <div className="ai-analysis-sections">{splitAiAnalysis(aiAnalysis.analysis).map((section) => { const Icon = section.icon; return <article className={`ai-analysis-section ${section.className}`} key={section.key}><div className="ai-analysis-section-title"><Icon size={14} /><strong>{section.key}</strong></div><p>{section.body}</p></article>; })}</div> : <div className="ai-analysis-text">{aiAnalysis.analysis}</div>}</div>}
            {!aiAnalysis && !aiAnalysisError && <div className="ai-analysis-empty">Lancez une analyse pour obtenir une synthèse des anomalies, congestions et risques opérationnels.</div>}
          </section>
          <RiskReportsDashboard onSelectAlert={(mmsi) => selectAisFrame(mmsi)} realVesselCount={countableRealVessels.length} />
          <AisProvenanceCard positions={supabasePositionData?.positions?.length ? supabasePositionData.positions : (globalAisData?.vessels ?? []).map(() => ({ src: "terrestrial" }))} />
          <AisCoverageChart vessels={realVessels} />
          <AisZonePanel positions={zonePositions} onSelect={(mmsi) => selectRegisterVessel(mmsi)} />
          <section className="source-results-grid" aria-label="Résultats AIS séparés"><div className="source-results-list terrestrial-results"><div className="source-results-header"><div><span className="eyebrow">SOURCE TERRESTRE</span><h2>Navires AIS</h2></div><strong>{realVessels.filter((vessel) => vessel.source === "terrestrial").length}</strong></div>{realVessels.filter((vessel) => vessel.source === "terrestrial").slice(0, 20).map((vessel) => <button className="source-result-row" key={vessel.id} onClick={() => setSelectedId(vessel.id)}><span><b>{vessel.name}</b><small>MMSI {vessel.mmsi} · {vessel.destination}</small></span><em>{vessel.speed.toFixed(1)} kn</em></button>)}{!realVessels.some((vessel) => vessel.source === "terrestrial") && <p className="source-results-empty">Aucun signal terrestre pour cette zone.</p>}</div><div className="source-results-list satellite-results"><div className="source-results-header"><div><span className="eyebrow">SOURCE SATELLITE</span><h2>S-AIS / Radar</h2></div><strong>{realVessels.filter((vessel) => vessel.source === "satellite").length}</strong></div>{realVessels.filter((vessel) => vessel.source === "satellite").slice(0, 20).map((vessel) => <button className="source-result-row" key={vessel.id} onClick={() => setSelectedId(vessel.id)}><span><b>{vessel.name}</b><small>MMSI {vessel.mmsi} · {vessel.destination}</small></span><em>{vessel.speed.toFixed(1)} kn</em></button>)}{!realVessels.some((vessel) => vessel.source === "satellite") && <p className="source-results-empty">Configurez un fournisseur S-AIS puis lancez une recherche.</p>}</div></section>
          <AisZoneHistoryStats frames={aisHistoryData?.frames ?? []} />
          <AisVesselSummaryTable vessels={aisVesselSummary?.vessels ?? []} />
          <VisibleVesselsTable vessels={realVessels} vesselTypes={vesselTypes} onSelect={(vesselId) => { setSelectedSarId(null); setSelectedId(vesselId); }} />
          <OperationsPortsView vessels={realVessels} pointeNoireRows={liveRegisterRows} updatedAt={globalAisData?.updatedAt} onSelectVessel={(vesselId) => { setSelectedSarId(null); setSelectedId(vesselId); }} onSelectRegister={selectRegisterVessel} />
          <section className="port-register"><div className="register-header"><div><div className="eyebrow">REGISTRE PORTUAIRE COMPLÉMENTAIRE</div><h2>Pointe-Noire · Registre prévisionnel</h2><p>Les lignes « Registre » sont prévisionnelles et ne constituent pas une détection AIS. Les ETA dépassées sont masquées. Dernière capture AIS : <strong>{myshipLiveData?.updatedAt ? new Date(myshipLiveData.updatedAt).toLocaleString("fr-FR") : myshipCapturedAt}</strong> · {myshipLiveData?.configured && !myshipLiveData.error ? "API terrestre synchronisée automatiquement" : "source publique · clé API serveur requise ou indisponible"}</p></div><button className="register-link register-source-button" onClick={() => { setMyshipStatus("loading"); setMyshipModalOpen(true); }}>Ouvrir la source dans AfriTrack ↗</button></div><div className="register-toolbar"><div className="register-tabs"><button className={registerFilter === "all" ? "active" : ""} onClick={() => setRegisterFilter("all")}>Tous <b>{liveRegisterRows.length}</b></button><button className={registerFilter === "moored" ? "active moored" : "moored"} onClick={() => setRegisterFilter("moored")}>À quai <b>{liveRegisterRows.filter((vessel) => vessel.state === "moored").length}</b></button><button className={registerFilter === "anchored" ? "active anchored" : "anchored"} onClick={() => setRegisterFilter("anchored")}>Au mouillage <b>{liveRegisterRows.filter((vessel) => vessel.state === "anchored").length}</b></button><button className={registerFilter === "expected" ? "active expected" : "expected"} onClick={() => setRegisterFilter("expected")}>Attendus <b>{liveRegisterRows.filter((vessel) => vessel.state === "expected").length}</b></button></div><div className="register-source-filter" role="group" aria-label="Filtrer la source du registre"><span>SOURCE</span><button className={registerSourceFilter === "all" ? "active" : ""} onClick={() => setRegisterSourceFilter("all")}>Toutes</button><button className={registerSourceFilter === "ais" ? "active ais" : "ais"} onClick={() => setRegisterSourceFilter("ais")}>AIS</button><button className={registerSourceFilter === "register" ? "active register" : "register"} onClick={() => setRegisterSourceFilter("register")}>Registre</button></div><div className="register-actions"><button className="csv-export-button" onClick={exportRegisterCsv} title="Exporter les lignes actuellement filtrées au format CSV"><Download size={13} /> CSV</button><label className="register-sort">Trier ETA <select value={registerSort} onChange={(event) => setRegisterSort(event.target.value as "etaAsc" | "etaDesc")}><option value="etaAsc">Plus proche</option><option value="etaDesc">Plus lointaine</option></select></label><div className="register-search"><Search size={14} /><input value={registerQuery} onChange={(event) => setRegisterQuery(event.target.value)} placeholder="Rechercher navire ou MMSI…" aria-label="Rechercher un navire ou MMSI dans toutes les colonnes" />{registerQuery && <button className="register-search-clear" onClick={() => setRegisterQuery("")} aria-label="Effacer la recherche"><X size={12} /></button>}</div></div><span className="register-match-count">{liveRegisterRows.filter((vessel) => (registerSourceFilter === "all" || (registerSourceFilter === "ais" ? vessel.source !== "register" : vessel.source === "register")) && (!registerQuery.trim() || vessel.name.toLowerCase().includes(registerQuery.trim().toLowerCase()) || vessel.mmsi.includes(registerQuery.trim()))).length} résultat(s)</span></div><div className="register-columns">{registerColumns.map((column) => { const rows = liveRegisterRows.filter((vessel) => (registerFilter === "all" || registerFilter === column) && vessel.state === column && (registerSourceFilter === "all" || (registerSourceFilter === "ais" ? vessel.source !== "register" : vessel.source === "register")) && (!registerQuery.trim() || vessel.name.toLowerCase().includes(registerQuery.trim().toLowerCase()) || vessel.mmsi.includes(registerQuery.trim()))).sort((a, b) => { if (column !== "expected") return 0; const aTime = a.eta ? new Date(a.eta.replace(" ", "T") + ":00").getTime() : Number.POSITIVE_INFINITY; const bTime = b.eta ? new Date(b.eta.replace(" ", "T") + ":00").getTime() : Number.POSITIVE_INFINITY; return registerSort === "etaAsc" ? aTime - bTime : bTime - aTime; }); const title = column === "moored" ? "À QUAI" : column === "anchored" ? "AU MOUILLAGE" : "ATTENDUS"; return <div className="register-column" key={column}><div className="register-column-title"><span>{title}</span><b>{rows.length}</b></div>{rows.map((vessel) => { const live = vessels.find((item) => item.mmsi === vessel.mmsi) || livePortData?.vessels.find((item) => item.mmsi === vessel.mmsi); const overdue = column === "expected" && isEtaOverdue(vessel.eta); return <button className={`register-row ${overdue ? "overdue" : ""}`} key={vessel.mmsi} onClick={() => selectRegisterVessel(vessel.mmsi)}><span className={`register-state ${vessel.state}`} /><span className="register-vessel-main"><strong>{vessel.name}</strong><small>MMSI {vessel.mmsi}</small></span><span className="register-status">{overdue ? "ETA dépassée" : column === "moored" ? "À quai" : column === "anchored" ? "Au mouillage" : vessel.eta ? vessel.eta : "ETA N/D"}</span><span className={`register-source-badge ${live ? "ais" : "register"}`}>{live ? "AIS" : "Registre"}</span></button>; })}{!rows.length && <div className="register-empty">Aucun navire</div>}</div>; })}</div></section>
        </main>

        <aside className="detail-sidebar">
          {selectedSar && <div className="sar-detail-card"><div className="detail-header"><div><div className="eyebrow">DÉTECTION SAR SÉLECTIONNÉE</div><h2>{selectedSar.status === "matched" ? "Navire identifié" : "Navire fantôme candidat"}</h2></div><button className="icon-button" onClick={() => setSelectedSarId(null)} aria-label="Fermer les détails SAR"><X size={16} /></button></div><div className="sar-confidence"><span>CONFIANCE</span><strong>{Math.round(selectedSar.confidence * 100)}%</strong></div><div className="sar-coordinate-grid"><div><span>LATITUDE</span><strong>{formatCoord(selectedSar.latitude, "N", "S")}</strong></div><div><span>LONGITUDE</span><strong>{formatCoord(selectedSar.longitude, "E", "W")}</strong></div></div><div className="sar-meta-line"><span>Source</span><strong>{selectedSar.source === "sentinel-1" ? "Sentinel-1 SAR" : "SAR démo"}</strong></div>{selectedSar.nearestMmsi && <div className="sar-meta-line"><span>MMSI corrélé</span><strong>{selectedSar.nearestMmsi}</strong></div>}</div>}
          <div className="detail-header"><div><div className="eyebrow">NAVIRE SÉLECTIONNÉ</div><h2>{selectedPosition?.vessel_name || selected.name}</h2></div><button className="icon-button"><MoreDots /></button></div>
          <div className="selected-vessel-card" style={{ "--vessel-accent": selectedType.color } as React.CSSProperties}><div className="selected-icon" style={{ color: selectedType.color, background: selectedType.soft }}><TypeIcon type={selected.type} size={27} /></div><div><div className="selected-type">{selectedType.label}</div><div className="selected-mmsi">MMSI {selected.mmsi}</div></div><div className="selected-status"><span className={`status-bullet ${selected.status}`} />{selected.status === "underway" ? "En route" : selected.status === "moored" ? "À quai" : "Au mouillage"}</div></div>
          <div className="detail-section"><div className="detail-section-title">POSITION ACTUELLE <span>· {selected.updated}</span></div><div className="coord-card"><div className="coord-main"><MapPin size={15} /><span>{formatCoord(safeSelectedLat, "N", "S")}</span><span className="coord-divider">/</span><span>{formatCoord(safeSelectedLon, "E", "W")}</span></div><div className="coord-meta"><span>Zone côtière Afrique de l'Ouest</span><span className="accuracy"><span /> haute précision</span></div></div></div>
          <div className="ais-position-detail" aria-label="Détails de la position AIS"><div className="detail-section-title">AIS_POSITIONS <span>· enregistrement réel</span></div><div className="ais-position-grid"><div><span>NOM</span><strong>{selectedPosition?.vessel_name || selected.name}</strong></div><div><span>LONGUEUR</span><strong>{selectedPosition?.length != null ? `${Number(selectedPosition.length).toFixed(1)} m` : "N/D"}</strong></div><div><span>LATITUDE</span><strong>{selectedPosition?.lat ?? safeSelectedLat}</strong></div><div><span>LONGITUDE</span><strong>{selectedPosition?.lon ?? safeSelectedLon}</strong></div><div><span>VITESSE SOG</span><strong>{selectedPosition?.sog != null ? `${Number(selectedPosition.sog).toFixed(1)} kn` : `${selected.speed.toFixed(1)} kn`}</strong></div><div><span>CAP COG</span><strong>{selectedPosition?.cog != null ? `${Math.round(Number(selectedPosition.cog))}°` : `${Math.round(selected.heading)}°`}</strong></div></div><div className="ais-position-meta"><span>Port : <b>{selectedPosition?.port || selected.port || "offshore"}</b></span><span>Fournisseur : <b>{selectedPosition?.provider || selected.provider || selected.source || "inconnu"}</b></span><span>Reçu : <b>{selectedPosition?.ts ? new Date(selectedPosition.ts).toLocaleString("fr-FR") : selected.updated}</b></span></div></div>
          <div className="detail-grid"><div><span className="detail-label">VITESSE</span><strong>{selected.speed.toFixed(1)} <small>kn</small></strong></div><div><span className="detail-label">CAP</span><strong>{selected.heading}° <small><Navigation size={13} /></small></strong></div><div><span className="detail-label">PAVILLON</span><strong>{selected.flag}</strong></div><div><span className="detail-label">{selected.isLive ? "DESTINATION AIS" : "DESTINATION"}</span><strong className="destination">{selected.destination}</strong></div></div>
          <div className="route-card"><div className="route-card-top"><div><div className="detail-label">PRÉDICTION ETA</div><strong>{selected.destination} <ArrowUpRight size={13} /></strong></div><span className="route-time">{eta?.label ?? "N/D"}</span></div><div className="route-line"><span className="route-origin" /><span className="route-progress" style={{ width: eta ? "56%" : "18%" }} /><span className="route-destination" /></div><div className="route-foot"><span>{eta ? `${Math.round(eta.distanceNm)} NM à ${selected.speed.toFixed(1)} kn` : "Vitesse insuffisante"}</span><span>{eta ? "Calculée maintenant" : "ETA indisponible"}</span></div></div>
          <div className={`risk-card ${collisionRisks.length ? "risk" : "safe"}`}><div className="risk-card-title"><AlertTriangle size={15} /><span>{collisionRisks.length ? "ALERTE DE CONVERGENCE" : "SURVEILLANCE CPA"}</span><strong>{collisionRisks.length}</strong></div>{collisionRisks.length ? <div className="risk-list">{collisionRisks.slice(0, 2).map(({ vessel, cpa }) => <button className="risk-row" key={vessel.id} onClick={() => setSelectedId(vessel.id)}><span>{vessel.name}</span><small>CPA {cpa.distanceNm.toFixed(1)} NM · {Math.round(cpa.minutes)} min</small></button>)}</div> : <div className="risk-clear">Aucune convergence critique détectée dans les 30 prochaines minutes.</div>}</div>
          <div className="weather-card"><div className="weather-card-title"><Wind size={15} /><span>MÉTÉO MARINE · ABIDJAN</span><span className="weather-source">Open‑Meteo</span></div><div className="weather-grid"><div><small>HOULE</small><strong>{marineWeather ? `${marineWeather.waveHeight.toFixed(1)} m` : "—"}</strong></div><div><small>DIRECTION</small><strong>{marineWeather ? `${Math.round(marineWeather.waveDirection)}°` : "—"}</strong></div><div><small>COURANT</small><strong>{marineWeather ? `${marineWeather.currentVelocity.toFixed(1)} km/h` : "—"}</strong></div><div><small>TEMP. MER</small><strong>{marineWeather ? `${marineWeather.seaTemperature.toFixed(1)}°` : "—"}</strong></div></div></div>
          <div className="detail-actions"><button className="detail-action primary-action"><Eye size={15} /> Voir la trace</button><button className="detail-action"><Bell size={15} /> Créer une alerte</button></div>
          <div className="nearby-section"><div className="detail-section-title">NAVIRES AIS À PROXIMITÉ <span>· 5 km</span></div><div className="nearby-list">{realVessels.filter((vessel) => vessel.id !== selected.id).slice(0, 3).map((vessel) => { const config = vesselTypes.find((item) => item.id === vessel.type)!; return <button key={vessel.id} className="nearby-row" onClick={() => setSelectedId(vessel.id)}><span className="nearby-icon" style={{ color: config.color, background: config.soft }}><TypeIcon type={vessel.type} size={14} /></span><span><strong>{vessel.name}</strong><small>{config.short} · {vessel.speed.toFixed(1)} kn</small></span><ChevronSmall /></button>; })}</div></div>
          <div className="detail-foot"><div><span className="footer-signal"><span /><span /><span /><span /></span> Connexion stable</div><span>UTC · 18:42:06</span></div>
        </aside>
          {showAisHistory && <aside className="ais-history-panel" aria-label="Historique des dernières trames AIS"><div className="ais-history-header"><div><div className="eyebrow">FLUX AIS GLOBAL</div><h2>Dernières trames</h2><p>{filteredAisFrames.length} / {aisHistoryData?.frames.length ?? 0} trame(s)</p></div><button className="icon-button" onClick={() => setShowAisHistory(false)} aria-label="Fermer l’historique AIS"><X size={16} /></button></div><div className="ais-history-status"><span className={`source-status ${aisStatus?.connected ? "connected" : "offline"}`} />{aisStatus?.connected ? "Connexion active" : "Connexion interrompue"}<strong>{aisLastFrame}</strong></div><div className="ais-static-count"><Database size={13} /><span>Données statiques reçues</span><strong>{aisStatus?.receivedStaticData ?? 0}</strong></div><div className="ais-history-controls"><div className="ais-history-search"><Search size={14} /><input value={aisHistoryQuery} onChange={(event) => setAisHistoryQuery(event.target.value)} placeholder="Rechercher navire ou MMSI…" aria-label="Rechercher dans l’historique AIS" />{aisHistoryQuery && <button onClick={() => setAisHistoryQuery("")} aria-label="Effacer la recherche"><X size={12} /></button>}</div><select className="ais-destination-filter" value={aisDestinationFilter} onChange={(event) => setAisDestinationFilter(event.target.value)} aria-label="Filtrer par destination"><option value="all">Toutes les destinations</option>{aisDestinations.map((destination) => <option key={destination} value={destination}>{destination}</option>)}</select><button className="ais-filter-reset" onClick={() => { setAisHistoryQuery(""); setAisDestinationFilter("all"); }} disabled={!aisHistoryQuery && aisDestinationFilter === "all"} title="Effacer la recherche et la destination"><X size={12} /> Réinitialiser</button><button className="csv-export-button ais-history-export" onClick={exportAisHistoryCsv} disabled={!filteredAisFrames.length} title="Télécharger l’historique AIS filtré au format CSV"><Download size={13} /> CSV</button></div><div className="ais-history-table"><div className="ais-history-columns-head"><button onClick={() => toggleAisSort("name")}>NAVIRE / MMSI {aisSortIndicator("name")}</button><button onClick={() => toggleAisSort("destination")}>DESTINATION {aisSortIndicator("destination")}</button><button onClick={() => toggleAisSort("position")}>POSITION {aisSortIndicator("position")}</button><button onClick={() => toggleAisSort("speed")}>VITESSE {aisSortIndicator("speed")}</button><button onClick={() => toggleAisSort("receivedAt")}>UTC {aisSortIndicator("receivedAt")}</button></div><div className="ais-history-list">{paginatedAisFrames.map((frame) => <button className="ais-history-row" key={`${frame.mmsi}-${frame.receivedAt}`} onClick={() => selectAisFrame(frame.mmsi)}><span className="ais-history-dot" /><span className="ais-history-main"><strong>{frame.name || `MMSI ${frame.mmsi}`}</strong><small>{frame.mmsi}</small></span><span className="ais-history-destination">{frame.destination || "Destination N/D"}</span><span className="ais-history-position">{frame.latitude.toFixed(4)}, {frame.longitude.toFixed(4)}</span><span className="ais-history-speed">{Number(frame.speedKnots).toFixed(1)} kn</span><span className="ais-history-time">{new Date(frame.receivedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })}</span></button>)}{!filteredAisFrames.length && <div className="ais-history-empty">{aisHistoryQuery || aisDestinationFilter !== "all" ? "Aucune trame ne correspond aux filtres actifs." : "Aucune PositionReport reçue pour le moment."}</div>}</div>{aisTotalPages > 1 && <div className="ais-history-pagination"><label className="ais-page-size"><span>Afficher</span><select value={aisPageSize} onChange={(event) => { setAisPageSize(Number(event.target.value) as 25 | 50 | 100); setAisPage(1); }} aria-label="Nombre de navires par page"><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select><span>navires</span></label><button onClick={() => setAisPage((page) => Math.max(1, page - 1))} disabled={aisPage === 1}>Précédent</button><span>Page {aisPage} / {aisTotalPages}</span><button onClick={() => setAisPage((page) => Math.min(aisTotalPages, page + 1))} disabled={aisPage === aisTotalPages}>Suivant</button></div>}</div></aside>}
        {saisConfigOpen && <div className="source-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setSaisConfigOpen(false); }}><section className="myship-config-panel sais-config-panel" role="dialog" aria-modal="true" aria-labelledby="sais-config-title"><div className="source-modal-header"><div><div className="eyebrow">CONFIGURATION SERVEUR</div><h2 id="sais-config-title">Fournisseur S-AIS réel</h2></div><button className="icon-button" onClick={() => setSaisConfigOpen(false)} aria-label="Fermer la configuration S-AIS"><X size={16} /></button></div><p className="myship-config-warning">La clé reste côté serveur. L’endpoint doit accepter une requête GET avec Authorization Bearer et retourner une liste JSON de navires ou positions.</p><div className="myship-config-status"><span className={`source-status ${saisConfigStatus?.configured ? "connected" : "offline"}`} />{saisConfigStatus?.configured ? `Configuré · ${saisConfigStatus.provider}` : "Aucun fournisseur configuré"}</div><div className="sais-config-last-reception" role="status"><span>Dernière réception du signal</span><strong>{formatAisTimestamp(aisStatus?.lastMessageAt)}</strong></div><form onSubmit={(event) => { event.preventDefault(); setSaisConfigMessage(""); setSaisConfig.mutate({ provider: saisProviderInput, apiUrl: saisApiUrlInput, apiKey: saisApiKeyInput }); }}><label className="myship-config-label" htmlFor="sais-provider">Nom du fournisseur</label><input id="sais-provider" className="myship-config-input" value={saisProviderInput} onChange={(event) => setSaisProviderInput(event.target.value)} placeholder="Ex. Spire Maritime" required /><label className="myship-config-label" htmlFor="sais-api-url">Endpoint API positions</label><input id="sais-api-url" className="myship-config-input" type="url" value={saisApiUrlInput} onChange={(event) => setSaisApiUrlInput(event.target.value)} placeholder="https://provider.example/vessels" required /><label className="myship-config-label" htmlFor="sais-api-key">Clé API S-AIS</label><input id="sais-api-key" className="myship-config-input" type="password" value={saisApiKeyInput} onChange={(event) => setSaisApiKeyInput(event.target.value)} autoComplete="new-password" placeholder="Coller la clé secrète" required /><div className="myship-config-actions"><button type="button" className="toolbar-button" onClick={() => setSaisConfigOpen(false)}>Annuler</button><button type="submit" className="toolbar-button primary" disabled={setSaisConfig.isPending}>{setSaisConfig.isPending ? "Enregistrement…" : "Enregistrer côté serveur"}</button></div></form>{saisConfigMessage && <p className="myship-config-message">{saisConfigMessage}</p>}<small className="myship-config-note">La configuration est conservée en mémoire serveur et doit être re-saisie après redémarrage.</small></section></div>}
        {myshipConfigOpen && <div className="source-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setMyshipConfigOpen(false); }}><section className="myship-config-panel" role="dialog" aria-modal="true" aria-labelledby="myship-config-title"><div className="source-modal-header"><div><div className="eyebrow">CONFIGURATION SERVEUR</div><h2 id="myship-config-title">Clé API MyShipTracking</h2></div><button className="icon-button" onClick={() => setMyshipConfigOpen(false)} aria-label="Fermer la configuration"><X size={16} /></button></div><p className="myship-config-warning">La clé est envoyée au backend protégé, validée par l’endpoint gratuit MyShipTracking, puis conservée uniquement en mémoire serveur. Elle n’est jamais renvoyée au navigateur.</p><div className="myship-config-status"><span className={`source-status ${myshipConfigStatus?.configured ? "connected" : "offline"}`} />{myshipConfigStatus?.configured ? "Clé serveur configurée" : "Aucune clé configurée"}</div><form onSubmit={(event) => { event.preventDefault(); setMyshipConfigMessage(""); setMyshipApiKey.mutate({ apiKey: myshipApiKeyInput }); }}><label className="myship-config-label" htmlFor="myship-api-key">Nouvelle clé API</label><input id="myship-api-key" className="myship-config-input" type="password" value={myshipApiKeyInput} onChange={(event) => setMyshipApiKeyInput(event.target.value)} autoComplete="new-password" placeholder="Coller la clé MyShipTracking" required /><div className="myship-config-actions"><button type="button" className="toolbar-button" onClick={() => setMyshipConfigOpen(false)}>Annuler</button><button type="submit" className="toolbar-button primary" disabled={setMyshipApiKey.isPending || !myshipApiKeyInput.trim()}>{setMyshipApiKey.isPending ? "Validation…" : "Valider et appliquer"}</button></div></form>{myshipConfigMessage && <p className="myship-config-message">{myshipConfigMessage}</p>}<small className="myship-config-note">Accès réservé aux utilisateurs connectés. La configuration runtime est réinitialisée lors d’un redémarrage du serveur.</small></section></div>}
        {myshipModalOpen && <div className="source-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setMyshipModalOpen(false); }}><section className="source-modal" role="dialog" aria-modal="true" aria-labelledby="myship-modal-title"><div className="source-modal-header"><div><div className="eyebrow">SOURCE SECONDAIRE · MYSHIPTRACKING</div><h2 id="myship-modal-title">Registre Pointe-Noire</h2><span className="source-capture-time">Dernière capture : {myshipCapturedAt}</span></div><div className="source-modal-actions"><button className="modal-refresh-button" onClick={() => { setMyshipStatus("loading"); setMyshipRefreshKey((value) => value + 1); }}><RefreshCw size={14} /> Actualiser</button><button className="icon-button" onClick={() => setMyshipModalOpen(false)} aria-label="Fermer MyShipTracking"><X size={16} /></button></div></div><div className="source-modal-status"><span className={"source-status " + (myshipStatus === "connected" ? "connected" : myshipStatus === "error" ? "offline" : "pending")} />{myshipStatus === "connected" ? "Connexion chargée · données visibles ci-dessous" : myshipStatus === "error" ? "Source indisponible" : "Chargement automatique…"}<span className="modal-status-time">{myshipStatus === "connected" ? "Capturé à " + myshipCapturedAt : ""}</span></div><div className="modal-vessel-sync"><span>Sélectionner un navire pour le retrouver sur la carte AIS :</span>{liveRegisterRows.filter((vessel) => vessel.state !== "expected").slice(0, 8).map((vessel) => <button key={vessel.mmsi} onClick={() => { selectRegisterVessel(vessel.mmsi); setMyshipModalOpen(false); }}><strong>{vessel.name}</strong><small>{vessel.mmsi}</small></button>)}</div><iframe key={myshipRefreshKey} title="Registre public MyShipTracking Pointe-Noire" src={secondarySource.url} onLoad={() => setMyshipStatus("connected")} onError={() => setMyshipStatus("error")} /></section></div>}
      </div>
    </div>
  );
}

function ChevronSmall() { return <span className="chevron-small">›</span>; }
function MoreDots() { return <span className="more-dots"><i /><i /><i /></span>; }
