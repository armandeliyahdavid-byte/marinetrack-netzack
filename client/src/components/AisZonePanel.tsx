import { useMemo } from "react";

export type AisZonePosition = {
  mmsi: string;
  name?: string;
  lat: number;
  lon: number;
  port: "abidjan" | "pointe-noire" | "san-pedro" | "offshore";
  src: "terrestrial" | "satellite";
  sog: number | null;
  statut: "underway" | "moored" | "anchored";
};

type Props = { positions: AisZonePosition[]; onSelect?: (mmsi: string) => void };
type Port = "abidjan" | "pointe-noire" | "san-pedro";

const bboxes: Record<Port, { south: number; west: number; north: number; east: number }> = {
  abidjan: { south: 4.80, west: -4.80, north: 5.80, east: -3.20 },
  "pointe-noire": { south: -5.5, west: 11.2, north: -4.2, east: 12.5 },
  "san-pedro": { south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
};
const portLabel = (port: Port) => port === "abidjan" ? "Abidjan" : port === "pointe-noire" ? "Pointe-Noire" : "San-Pédro";
const statusLabel = (status: AisZonePosition["statut"]) => status === "moored" ? "À quai" : status === "anchored" ? "Mouillage" : "En route";
const sourceLabel = (source: AisZonePosition["src"]) => source === "satellite" ? "🛰️ Satellite" : "📡 Terrestre";

function inside(port: Port, position: AisZonePosition) {
  // Une seule zone par navire : le port du relais fait foi (même règle que l'en-tête
  // et Opérations ports) ; la BBOX ne sert qu'à classer les positions sans port.
  return position.port === port;
}

export default function AisZonePanel({ positions, onSelect }: Props) {
  const zones = useMemo(() => (Object.keys(bboxes) as Port[]).map((port) => {
    const latestByMmsi = new Map<string, AisZonePosition>();
    positions.filter((position) => inside(port, position)).forEach((position) => latestByMmsi.set(position.mmsi, position));
    return { port, rows: Array.from(latestByMmsi.values()) };
  }), [positions]);

  return <section className="ais-zone-panel" aria-label="Positions AIS par zone"><div className="ais-zone-heading"><div><div className="eyebrow">POSITIONS AIS · CONTRÔLE PAR BBOX</div><h2>Navires par zone portuaire</h2><p>Un navire compté dans une seule zone : port du relais prioritaire, BBOX en secours.</p></div><span className="port-summary-live-dot">AIS · HORODATÉ</span></div><div className="ais-zone-grid">{zones.map(({ port, rows }) => { const terrestrial = rows.filter((row) => row.src === "terrestrial").length; const satellite = rows.filter((row) => row.src === "satellite").length; const underway = rows.filter((row) => row.sog != null && row.sog > 0.5).length; const moored = rows.filter((row) => row.statut === "moored").length; const anchored = rows.filter((row) => row.statut === "anchored").length; return <article className={`ais-zone-card ${port}`} key={port}><div className="ais-zone-card-head"><div><h3>{portLabel(port)}</h3><small>Positions AIS réelles dans la zone</small></div><strong>{rows.length}<small> navire(s)</small></strong></div><div className="ais-zone-stats"><span>En route <b>{underway}</b></span><span>À quai <b>{moored}</b></span><span>Mouillage <b>{anchored}</b></span></div><div className="ais-zone-source-line"><span>📡 {terrestrial}</span><span>🛰️ {satellite}</span></div>{rows.length ? <div className="ais-zone-table"><div className="ais-zone-table-head"><span>NAVIRE / MMSI</span><span>STATUT</span><span>SOURCE</span></div>{rows.map((row) => <button className="ais-zone-row" key={row.mmsi} onClick={() => onSelect?.(row.mmsi)}><span><b>{row.name || `MMSI ${row.mmsi}`}</b><small>{row.mmsi} · {row.lat.toFixed(4)}, {row.lon.toFixed(4)}</small></span><span>{statusLabel(row.statut)}</span><span>{sourceLabel(row.src)}</span></button>)}</div> : <p className="register-empty">Aucun signal AIS dans cette zone</p>}</article>; })}</div></section>;
}
