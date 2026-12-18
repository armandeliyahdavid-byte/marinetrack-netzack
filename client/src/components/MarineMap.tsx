import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type VesselType = "tanker" | "tugboat" | "container" | "cargo" | "passenger" | "fishing" | "service" | "military" | "yacht" | "other";

type Vessel = {
  id: string;
  name: string;
  type: VesselType;
  lat?: number | null;
  lon?: number | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  speed?: number;
  status?: "underway" | "moored" | "anchored";
  heading?: number;
  isLive?: boolean;
  updated?: string;
};

type SarDetection = {
  id: string;
  latitude: number;
  longitude: number;
  timestamp: number;
  confidence: number;
  source: "sentinel-1" | "demo";
  status?: "matched" | "ghost-candidate" | "uncertain";
  nearestMmsi?: string;
};

type OffshorePrediction = {
  mmsi: string;
  name?: string;
  latitude: number;
  longitude: number;
  predictedLatitude: number;
  predictedLongitude: number;
  speedKnots: number;
  confidence: number;
  horizonMinutes: number;
};

type Port = { id: string; name: string; country: string; lat: number; lon: number };

type MarineMapProps = {
  vessels: Vessel[];
  selectedId: string;
  showLabels: boolean;
  focusPort: Port | null;
  mapCommand?: { action: "zoomIn" | "zoomOut" | "overview"; nonce: number } | null;
  onPortFocus?: (portId: string) => void;
  selectedHistory: Array<[number, number]>;
  secureZoneEnabled: boolean;
  secureZoneRadius: number;
  mapStyle: "streets" | "satellite";
  globalView?: boolean;
  marineWeather: { waveHeight: number; waveDirection: number } | null;
  sarDetections: SarDetection[];
  selectedSarId: string | null;
  onSarSelect: (id: string) => void;
  onSelect: (id: string) => void;
  offshorePredictions: OffshorePrediction[];
};

const typeColors: Record<VesselType, string> = {
  tanker: "#ff8a5b",
  tugboat: "#f5c451",
  container: "#9b8cff",
  cargo: "#55c2ff",
  passenger: "#64dca4",
  fishing: "#40d9d0",
  service: "#c1d1dd",
  military: "#ed6e9a",
  yacht: "#d4a6ff",
  other: "#9ba9b7",
};


function toValidLatLng(lat: unknown, lon: unknown): L.LatLngTuple | null {
  const numericLat = typeof lat === "number" ? lat : Number(lat);
  const numericLon = typeof lon === "number" ? lon : Number(lon);
  if (!Number.isFinite(numericLat) || !Number.isFinite(numericLon) || numericLat === 0 || numericLon === 0) return null;
  if (numericLat < -90 || numericLat > 90 || numericLon < -180 || numericLon > 180) return null;
  return [numericLat, numericLon];
}

function vesselCoords(vessel: Vessel): L.LatLngTuple | null {
  return toValidLatLng(vessel.lat, vessel.lon) ?? toValidLatLng(vessel.latitude, vessel.longitude);
}

function haversineNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radiusNm = 3440.065;
  const toRadians = (value: number) => value * Math.PI / 180;
  const aLat = toRadians(lat1), bLat = toRadians(lat2);
  const dLat = toRadians(lat2 - lat1), dLon = toRadians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat) * Math.cos(bLat) * Math.sin(dLon / 2) ** 2;
  return 2 * radiusNm * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
}
function vesselPort(lat: number, lon: number): "abidjan" | "pointe-noire" | "san-pedro" | null {
  if (lat >= 4.8 && lat <= 5.8 && lon >= -4.8 && lon <= -3.2) return "abidjan";
  if (lat >= -5.5 && lat <= -4.2 && lon >= 11.2 && lon <= 12.5) return "pointe-noire";
  if (lat >= 4.55 && lat <= 4.95 && lon >= -6.85 && lon <= -6.35) return "san-pedro";
  return null;
}
const dockCenters: Record<"abidjan" | "pointe-noire" | "san-pedro", L.LatLngTuple> = {
  abidjan: [5.3167, -4.0333],
  "pointe-noire": [-4.78, 11.86],
  "san-pedro": [4.7483699, -6.6357778],
};
function dockDisplayCoords(vessel: Vessel, coords: L.LatLngTuple, index: number): L.LatLngTuple {
  if (vessel.status !== "moored") return coords;
  const port = vesselPort(coords[0], coords[1]);
  if (!port) return coords;
  const center = dockCenters[port];
  const column = index % 3;
  const row = Math.floor(index / 3);
  return [center[0] + (row - 0.5) * 0.012, center[1] + (column - 1) * 0.014];
}

const OVERVIEW_BOUNDS: L.LatLngBoundsExpression = [[6.4, -5.8], [-6.2, 13.4]];
const PORT_BOUNDS: Record<string, L.LatLngBoundsExpression> = {
  abidjan: [[4.82, -4.5], [5.5, -3.7]],
  "pointe-noire": [[-5.3, 11.3], [-4.3, 12.1]],
  "san-pedro": [[4.5, -6.9], [5.0, -6.35]],
};

export default function MarineMap({ vessels, selectedId, showLabels, focusPort, mapCommand = null, onPortFocus, selectedHistory, secureZoneEnabled, secureZoneRadius, mapStyle, globalView = false, marineWeather, sarDetections, selectedSarId, onSarSelect, onSelect, offshorePredictions }: MarineMapProps) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const portLayerRef = useRef<L.LayerGroup | null>(null);
  const traceLayerRef = useRef<L.LayerGroup | null>(null);
  const securityLayerRef = useRef<L.LayerGroup | null>(null);
  const streetsLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const weatherLayerRef = useRef<L.LayerGroup | null>(null);
  const sarLayerRef = useRef<L.LayerGroup | null>(null);
  const predictionLayerRef = useRef<L.LayerGroup | null>(null);
  const sarSeenRef = useRef(new Map<string, number>());
  const [zoom, setZoom] = useState(globalView ? 2 : 5);

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current) return;
    const map = L.map(mapElementRef.current, {
      center: globalView ? [20, 0] : [0.2, 3.9],
      zoom: globalView ? 2 : 5,
      zoomSnap: 0.25,
      minZoom: globalView ? 2 : 2.5,
      maxZoom: globalView ? 18 : 19,
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
    });

    const streetsLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      className: "marine-streets-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    const satelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.esri.com/">Esri</a> &mdash; Source satellite mondiale',
      },
    );
    streetsLayerRef.current = streetsLayer;
    satelliteLayerRef.current = satelliteLayer;
    streetsLayer.addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    portLayerRef.current = L.layerGroup().addTo(map);
    traceLayerRef.current = L.layerGroup().addTo(map);
    securityLayerRef.current = L.layerGroup().addTo(map);
    weatherLayerRef.current = L.layerGroup().addTo(map);
    sarLayerRef.current = L.layerGroup().addTo(map);
    predictionLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    if (!globalView) {
      // Vue initiale : les deux ports (Abidjan + Pointe-Noire) dans le cadre.
      map.fitBounds(OVERVIEW_BOUNDS, { padding: [24, 24] });
      requestAnimationFrame(() => { map.invalidateSize(); map.fitBounds(OVERVIEW_BOUNDS, { padding: [24, 24] }); setZoom(map.getZoom()); });
    }
    setZoom(map.getZoom());
    map.on("zoomend", () => setZoom(map.getZoom()));

    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(mapElementRef.current);
    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [globalView]);

  useEffect(() => {
    const map = mapRef.current;
    const streets = streetsLayerRef.current;
    const satellite = satelliteLayerRef.current;
    if (!map || !streets || !satellite) return;
    if (mapStyle === "satellite") {
      if (map.hasLayer(streets)) map.removeLayer(streets);
      satellite.addTo(map);
    } else {
      if (satellite && map.hasLayer(satellite)) map.removeLayer(satellite);
      if (!map.hasLayer(streets)) streets.addTo(map);
    }
  }, [mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || globalView) return;
    try {
      if (!focusPort) {
        // Vue d'ensemble : Abidjan et Pointe-Noire visibles ensemble.
        map.flyToBounds(OVERVIEW_BOUNDS, { padding: [24, 24], duration: 0.8 });
        return;
      }
      const bounds = PORT_BOUNDS[focusPort.id];
      if (bounds) {
        // Cadrage sur la zone du port : les navires remplissent l'écran.
        map.flyToBounds(bounds, { padding: [28, 28], duration: 0.8 });
        return;
      }
      const focus = toValidLatLng(focusPort.lat, focusPort.lon);
      if (!focus) return;
      map.flyTo(L.latLng(focus[0], focus[1]), 9, { duration: 0.8 });
    } catch (error) {
      console.warn("Recentrage carte ignoré", { focusPort, error });
    }
  }, [focusPort, globalView]);

  // Boutons zoom / recentrer de l'interface (Home) : commandes explicites.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapCommand || mapCommand.nonce === 0) return;
    if (mapCommand.action === "zoomIn") map.zoomIn(1);
    else if (mapCommand.action === "zoomOut") map.zoomOut(1);
    else map.flyToBounds(OVERVIEW_BOUNDS, { padding: [24, 24], duration: 0.8 });
  }, [mapCommand]);

  useEffect(() => {
    const layer = markerLayerRef.current;
    if (!layer) return;
    const markerLayer = layer;
    layer.clearLayers();
    const validVessels = vessels.map((vessel) => ({ vessel, coords: vesselCoords(vessel) })).filter((item): item is { vessel: Vessel; coords: L.LatLngTuple } => item.coords !== null);
    if (validVessels.length === 0) return;
    const mooredByPort = new Map<string, number>();
    validVessels.forEach(({ vessel, coords }) => {
      if (vessel.status === "moored") {
        const port = vesselPort(coords[0], coords[1]);
        if (port) {
          const index = mooredByPort.get(port) ?? 0;
          mooredByPort.set(port, index + 1);
          const displayCoords = dockDisplayCoords(vessel, coords, index);
          renderVessel(vessel, coords, displayCoords);
          return;
        }
      }
      renderVessel(vessel, coords, coords);
    });
    function renderVessel(vessel: Vessel, trueCoords: L.LatLngTuple, coords: L.LatLngTuple) {
      const isAnchored = vessel.status === "anchored";
      const color = isAnchored ? "#f5c451" : typeColors[vessel.type];
      const selected = vessel.id === selectedId;
      // Anti-superposition : noms seulement au zoom rapproché, ou pour le navire sélectionné.
      const label = showLabels && (selected || zoom >= 10) ? `<span class="leaflet-vessel-label">${escapeHtml(vessel.name)}${isAnchored ? " · MOUILLAGE" : ""}</span>` : "";
      const marker = L.marker(coords, {
        icon: L.divIcon({
          className: "leaflet-vessel-host",
          iconSize: selected ? [44, 44] : [36, 36],
          iconAnchor: selected ? [22, 22] : [18, 18],
          html: `<span class="leaflet-vessel ${selected ? "selected" : ""} ${isAnchored ? "anchored" : ""} ${vessel.isLive ? "ais-global" : "demo-vessel"} vessel-type-${vessel.type}" style="--marker-color:${color};--vessel-heading:${Number.isFinite(vessel.heading) ? vessel.heading : 0}deg"><span class="leaflet-vessel-core"></span><span class="leaflet-vessel-ring"></span>${label}</span>`,
        }),
        title: vessel.name,
        keyboard: true,
        zIndexOffset: selected ? 1000 : 500,
      });
      marker.bindTooltip(`<strong>${vessel.name}</strong><br/>${vessel.isLive ? `AIS réel${vessel.updated ? ` · ${escapeHtml(vessel.updated)}` : " · position horodatée"}` : "Données démo"}${vessel.status === "moored" ? " · À quai · regroupement visuel" : isAnchored ? " · Au mouillage" : ""}<br/>Vitesse : ${Number(vessel.speed ?? 0).toFixed(1)} kn<br/>Cap : ${Number.isFinite(Number(vessel.heading)) ? Math.round(Number(vessel.heading)) : "—"}°<br/><small>Position AIS : ${trueCoords[0].toFixed(4)}, ${trueCoords[1].toFixed(4)}</small>`, { direction: "top", offset: [0, -12], className: "leaflet-port-tooltip" });
      marker.on("click", () => onSelect(vessel.id));
      marker.addTo(markerLayer);
    }
    // Au zoom large, les navires d'un port sont empilés au même point :
    // un badge compteur bien visible par port, clic = zoom sur le port.
    if (zoom < 9) {
      const counts = new Map<string, number>();
      validVessels.forEach(({ coords }) => {
        const port = vesselPort(coords[0], coords[1]);
        if (port) counts.set(port, (counts.get(port) ?? 0) + 1);
      });
      counts.forEach((count, port) => {
        const center = dockCenters[port as keyof typeof dockCenters];
        const label = port === "abidjan" ? "Abidjan" : port === "pointe-noire" ? "Pointe-Noire" : "San-Pédro";
        // Largeur auto selon chiffres + nom : jamais de clipping (76 lu « 6 » avant).
        const badgeWidth = Math.ceil(46 + String(count).length * 10 + label.length * 7.2);
        const badge = L.marker(center, {
          icon: L.divIcon({
            className: "leaflet-port-count-host",
            iconSize: [badgeWidth, 34],
            iconAnchor: [badgeWidth / 2, 17],
            html: `<span class="leaflet-port-count" style="width:${badgeWidth}px"><strong>${count}</strong><span>${label}</span></span>`,
          }),
          title: `${label} : ${count} navires — cliquer pour zoomer`,
          keyboard: true,
          zIndexOffset: 2000,
        });
        badge.on("click", () => onPortFocus?.(port));
        badge.addTo(markerLayer);
      });
    }
  }, [onPortFocus, onSelect, selectedId, showLabels, vessels, zoom]);

  useEffect(() => {
    const layer = predictionLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    offshorePredictions.forEach((prediction) => {
      const from = toValidLatLng(prediction.latitude, prediction.longitude);
      const to = toValidLatLng(prediction.predictedLatitude, prediction.predictedLongitude);
      if (!from || !to) return;
      L.polyline([from, to], { color: "#f4c96b", weight: 2, opacity: .78, dashArray: "6 7", className: "offshore-prediction-line" }).bindTooltip(`Trajectoire estimée · ${prediction.name ?? prediction.mmsi}<br/>Horizon : ${prediction.horizonMinutes} min<br/>Confiance : ${Math.round(prediction.confidence * 100)}%`, { sticky: true, className: "leaflet-port-tooltip" }).addTo(layer);
      L.circleMarker(to, { radius: 6, color: "#f4c96b", weight: 2, dashArray: "3 3", fillColor: "#f4c96b", fillOpacity: .18, className: "offshore-prediction-point" }).addTo(layer);
    });
  }, [offshorePredictions]);

  useEffect(() => {
    const layer = traceLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const validHistory = selectedHistory.map(([lat, lon]) => toValidLatLng(lat, lon)).filter((coords): coords is L.LatLngTuple => coords !== null);
    if (validHistory.length < 2) return;
    L.polyline(validHistory, { color: "#22d3ee", weight: 10, opacity: .18, lineCap: "round", className: "neon-trace-halo" }).addTo(layer);
    const traceColors = ["#38bdf8", "#22c55e", "#facc15", "#ef4444"];
    validHistory.slice(1).forEach((coords, index) => L.polyline([validHistory[index], coords], { color: traceColors[index % traceColors.length], weight: 3, opacity: .95, dashArray: "8 6", lineCap: "round", className: "neon-trace-core" }).addTo(layer));
    L.circleMarker(validHistory[0], { radius: 4, color: "#67e8f9", weight: 2, fillColor: "#0b2026", fillOpacity: 1 }).addTo(layer);
  }, [selectedHistory, selectedId]);

  useEffect(() => {
    const layer = securityLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!secureZoneEnabled || !Number.isFinite(secureZoneRadius) || secureZoneRadius <= 0) return;
    L.circle([5.3167, -4.0333], { radius: secureZoneRadius * 1000, color: "#f5c451", weight: 2, dashArray: "8 8", fillColor: "#f5c451", fillOpacity: .08 }).bindTooltip(`Zone sécurisée Abidjan · ${secureZoneRadius} km`, { sticky: true, className: "leaflet-port-tooltip" }).addTo(layer);
  }, [secureZoneEnabled, secureZoneRadius]);

  useEffect(() => {
    const layer = weatherLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!marineWeather || !Number.isFinite(marineWeather.waveHeight) || !Number.isFinite(marineWeather.waveDirection)) return;
    const intensity = Math.min(0.42, Math.max(0.08, 0.08 + marineWeather.waveHeight * 0.12));
    L.circle([5.3167, -4.0333], { radius: 55000, color: "#55c2ff", weight: 1, dashArray: "3 7", fillColor: "#55c2ff", fillOpacity: intensity }).bindTooltip(`Houle ${marineWeather.waveHeight.toFixed(1)} m · direction ${Math.round(marineWeather.waveDirection)}°`, { sticky: true, className: "leaflet-port-tooltip" }).addTo(layer);
  }, [marineWeather]);

  useEffect(() => {
    const layer = sarLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const now = Date.now();
    const seen = sarSeenRef.current;
    sarDetections.forEach((detection) => {
      const coords = toValidLatLng(detection.latitude, detection.longitude);
      if (!coords) return;
      const status = detection.status === "matched" ? "corrélé AIS" : detection.status === "uncertain" ? "incertain" : "candidat SAR non corrélé";
      const previousTimestamp = seen.get(detection.id);
      const isNew = previousTimestamp === undefined || previousTimestamp !== detection.timestamp;
      seen.set(detection.id, detection.timestamp);
      const ageMinutes = Math.max(0, Math.floor((now - detection.timestamp) / 60000));
      const distanceNm = haversineNm(focusPort?.lat ?? 5.3167, focusPort?.lon ?? -4.0333, detection.latitude, detection.longitude);
      L.circleMarker(coords, {
        radius: detection.id === selectedSarId ? 11 : 8,
        color: detection.status === "matched" ? "#64dca4" : "#ff6f91",
        weight: detection.id === selectedSarId ? 3 : 2,
        fillColor: detection.status === "matched" ? "#64dca4" : "#ff6f91",
        fillOpacity: .22,
        className: `sar-contact ${isNew ? "sar-new" : ""}`,
      }).bindTooltip(`<strong>SAR · ${status}</strong><br/>Distance : ${distanceNm.toFixed(2)} NM<br/>Âge : ${ageMinutes < 1 ? "moins d’une minute" : `${ageMinutes} min`}<br/>Confiance : ${Math.round(detection.confidence * 100)}%`, { sticky: true, className: "leaflet-port-tooltip sar-tooltip" }).on("click", () => onSarSelect(detection.id)).addTo(layer);
    });
    Array.from(seen.keys()).forEach((id) => { if (!sarDetections.some((detection) => detection.id === id)) seen.delete(id); });
  }, [focusPort, onSarSelect, sarDetections, selectedSarId]);

  useEffect(() => {
    const layer = portLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const ports: Port[] = [
      { id: "dakar", name: "Dakar", country: "Sénégal", lat: 14.7167, lon: -17.4677 },
      { id: "abidjan", name: "Abidjan", country: "Côte d’Ivoire", lat: 5.3167, lon: -4.0333 },
      { id: "lagos", name: "Lagos", country: "Nigeria", lat: 6.45, lon: 3.4 },
      { id: "douala", name: "Douala", country: "Cameroun", lat: 4.05, lon: 9.7 },
      { id: "pointe-noire", name: "Pointe-Noire", country: "Congo", lat: -4.78, lon: 11.86 },
      { id: "san-pedro", name: "San-Pédro", country: "Côte d’Ivoire", lat: 4.7483699, lon: -6.6357778 },
    ];
    const monitoredPorts = ports.filter((port) => port.id === "abidjan" || port.id === "pointe-noire" || port.id === "san-pedro");
    const namesByPort = new Map<string, string[]>();
    vessels.forEach((vessel) => {
      const coords = vesselCoords(vessel);
      if (!coords || vessel.isLive === false) return;
      const port = vesselPort(coords[0], coords[1]);
      if (!port) return;
      const names = namesByPort.get(port) ?? [];
      const name = vessel.name.trim() || `MMSI ${vessel.id.replace(/^ais-/, "")}`;
      if (!names.includes(name)) names.push(name);
      namesByPort.set(port, names);
    });
    ports.forEach((port) => {
      L.circle([port.lat, port.lon], { radius: 18000, color: "#00d8d2", weight: 3, opacity: .9, fillColor: "#00b8bd", fillOpacity: .12, dashArray: "7 6", className: "port-zone-circle" }).bindTooltip(`${port.name} · zone portuaire`, { direction: "top", offset: [0, -8], className: "leaflet-port-tooltip" }).addTo(layer);
      const presentNames = namesByPort.get(port.id) ?? [];
      const isMonitored = monitoredPorts.some((monitoredPort) => monitoredPort.id === port.id);
      const namesLabel = presentNames.length
        ? presentNames.slice(0, 8).map(escapeHtml).join("<br/>") + (presentNames.length > 8 ? `<br/><em>+${presentNames.length - 8} autre(s)</em>` : "")
        : "Aucun navire AIS réel dans la zone";
      const portMarker = L.circleMarker([port.lat, port.lon], { radius: isMonitored ? 5 : 4, color: "#07151a", weight: 2, fillColor: isMonitored ? "#f5c451" : "#7dd3c7", fillOpacity: .96, className: "port-dock-marker" });
      portMarker.bindTooltip(`<strong>${escapeHtml(port.name)} · quai</strong><br/><span class="quay-vessel-list">${isMonitored ? namesLabel : "Zone portuaire"}</span>`, { direction: "top", offset: [0, -7], className: "leaflet-port-tooltip quay-tooltip", sticky: true }).addTo(layer);
    });
    const portBboxes: Array<{ name: string; bounds: L.LatLngBoundsExpression }> = [
      { name: "Abidjan · BBOX AIS", bounds: [[4.80, -4.80], [5.80, -3.20]] },
      { name: "Pointe-Noire · BBOX AIS/Kpler", bounds: [[-5.5, 11.2], [-4.2, 12.5]] },
    ];
    portBboxes.forEach(({ name, bounds }) => L.rectangle(bounds, { color: "#ffb703", weight: 3, opacity: .9, fillColor: "#ffb703", fillOpacity: .035, dashArray: "10 7", className: "port-zone-bbox" }).bindTooltip(name, { sticky: true, className: "leaflet-port-tooltip" }).addTo(layer));
  }, [vessels]);

  return <div ref={mapElementRef} className="leaflet-root" aria-label="Carte Leaflet de suivi maritime en Afrique de l'Ouest" />;
}
