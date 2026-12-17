type AisSource = "terrestrial" | "satellite";
type CoverageVessel = { lat: number; lon: number; source?: string; isLive?: boolean };
type Zone = "Abidjan" | "Pointe-Noire" | "Offshore";

const inBox = (lat: number, lon: number, south: number, west: number, north: number, east: number) => lat >= south && lat <= north && lon >= west && lon <= east;
const zoneOf = (vessel: CoverageVessel): Zone => inBox(vessel.lat, vessel.lon, 4.80, -4.80, 5.80, -3.20) ? "Abidjan" : inBox(vessel.lat, vessel.lon, -5.5, 11.2, -4.2, 12.5) ? "Pointe-Noire" : "Offshore";

export default function AisCoverageChart({ vessels }: { vessels: CoverageVessel[] }) {
  const live = vessels.filter((vessel) => vessel.isLive === true && (vessel.source === "terrestrial" || vessel.source === "satellite"));
  const rows = (["Abidjan", "Pointe-Noire", "Offshore"] as Zone[]).map((zone) => ({ zone, terrestrial: live.filter((vessel) => zoneOf(vessel) === zone && vessel.source === "terrestrial").length, satellite: live.filter((vessel) => zoneOf(vessel) === zone && vessel.source === "satellite").length }));
  const max = Math.max(1, ...rows.flatMap((row) => [row.terrestrial, row.satellite]));
  const total = live.length;

  return <section className="ais-coverage-chart" aria-label="Répartition AIS par zone et source"><div className="ais-chart-header"><div><div className="eyebrow">ANALYTIQUE AIS · HORODATÉ</div><h3>Répartition des signaux par zone</h3><p>Navires AIS réels reçus, recalculés à chaque rafraîchissement.</p></div><strong>{total}<small> signaux classés</small></strong></div><div className="ais-chart-legend"><span><i className="chart-dot terrestrial" />Terrestre</span><span><i className="chart-dot satellite" />Satellite réel</span></div><div className="ais-chart-grid">{rows.map((row) => <div className="ais-chart-row" key={row.zone}><b>{row.zone}</b><div className="ais-bars"><div className="ais-bar-line"><span className="ais-bar terrestrial" style={{ width: `${(row.terrestrial / max) * 100}%` }} /><em>{row.terrestrial}</em></div><div className="ais-bar-line"><span className="ais-bar satellite" style={{ width: `${(row.satellite / max) * 100}%` }} /><em>{row.satellite}</em></div></div></div>)}</div><div className="ais-chart-note">La provenance satellite n’est comptée que si le fournisseur la déclare explicitement ; elle n’est jamais déduite de la position.</div></section>;
}
