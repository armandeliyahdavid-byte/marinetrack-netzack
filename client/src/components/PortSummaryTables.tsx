import { useMemo, useState } from "react";

type Source = "terrestrial" | "satellite" | "demo" | "register" | "unknown";
type PortVessel = { id: string; name: string; mmsi: string; speed: number; destination: string; status: string; lat: number; lon: number; isLive?: boolean; source?: Source };
type RegisterRow = { name: string; mmsi: string; state: "moored" | "anchored" | "expected"; eta?: string; source?: Source };
type Props = { vessels: PortVessel[]; pointeNoireRows: RegisterRow[]; onSelectVessel?: (id: string) => void; onSelectRegister?: (mmsi: string) => void };
type SourceFilter = "all" | Source;

const statusLabel = (status: string) => status === "moored" ? "À quai" : status === "anchored" ? "Au mouillage" : "En route";
const registerLabel = (state: RegisterRow["state"]) => state === "moored" ? "À quai" : state === "anchored" ? "Au mouillage" : "Attendu";
const sourceLabel = (source?: Source) => source === "satellite" ? "Satellite" : source === "terrestrial" ? "Terrestre" : source === "register" ? "Registre" : "Inconnue";

export default function PortSummaryTables({ vessels, pointeNoireRows, onSelectVessel, onSelectRegister }: Props) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const matchesSource = (source?: Source) => sourceFilter === "all" || source === sourceFilter;
  const abidjan = useMemo(() => vessels.filter((vessel) => matchesSource(vessel.source) && (vessel.destination.toLowerCase().includes("abidjan") || (Math.abs(vessel.lat - 5.30) < 0.45 && Math.abs(vessel.lon + 4.02) < 0.45))), [vessels, sourceFilter]);
  const pointe = useMemo(() => pointeNoireRows.filter((row) => row.source && matchesSource(row.source)), [pointeNoireRows, sourceFilter]);
  const counts = (rows: RegisterRow[], state: RegisterRow["state"]) => rows.filter((row) => row.state === state).length;
  const sourceCount = (source: Source) => vessels.filter((vessel) => vessel.source === source).length + pointeNoireRows.filter((row) => row.source === source).length;

  return (
    <section className="port-summary-section" aria-label="Récapitulatif AIS réel par port">
      <div className="port-summary-heading"><div><div className="eyebrow">AIS RÉEL · COMPARATIF PAR ZONE</div><h2>Abidjan / Pointe-Noire</h2><p>Uniquement les positions AIS reçues ; les données de démonstration et ETA non observées sont masquées.</p></div><span className="port-summary-live-dot">AIS · HORODATÉ</span></div>
      <div className="port-source-filters" role="group" aria-label="Filtrer la provenance AIS"><button className={sourceFilter === "all" ? "active" : ""} onClick={() => setSourceFilter("all")}>Toutes</button><button className={sourceFilter === "terrestrial" ? "active terrestrial" : "terrestrial"} onClick={() => setSourceFilter("terrestrial")}>📡 Terrestre</button><button className={sourceFilter === "satellite" ? "active satellite" : "satellite"} onClick={() => setSourceFilter("satellite")}>🛰️ Satellite</button><span className="port-source-stats">Terrestre {sourceCount("terrestrial")} · Satellite {sourceCount("satellite")} · Inconnue {sourceCount("unknown")}</span></div>
      <div className="port-summary-grid">
        <article className="port-summary-card abidjan-summary"><div className="port-summary-card-head"><div><h3>Abidjan</h3><small>Positions AIS réelles dans la zone</small></div><strong>{abidjan.length}<small> navire(s)</small></strong></div><div className="port-stat-line"><span>En route <b>{abidjan.filter((vessel) => vessel.status === "underway").length}</b></span><span>À quai <b>{abidjan.filter((vessel) => vessel.status === "moored").length}</b></span><span>Mouillage <b>{abidjan.filter((vessel) => vessel.status === "anchored").length}</b></span></div><div className="port-table"><div className="port-table-head"><span>NAVIRE / MMSI</span><span>STATUT</span><span>SOURCE</span></div>{abidjan.map((vessel) => <button className="port-table-row" key={vessel.id} onClick={() => onSelectVessel?.(vessel.id)}><span><b>{vessel.name}</b><small>MMSI {vessel.mmsi} · {vessel.speed.toFixed(1)} kn</small></span><span>{statusLabel(vessel.status)}</span><span>{sourceLabel(vessel.source)}</span></button>)}{!abidjan.length && <div className="register-empty">Aucun signal AIS {sourceFilter === "all" ? "" : sourceFilter} à Abidjan</div>}</div></article>
        <article className="port-summary-card pointe-summary"><div className="port-summary-card-head"><div><h3>Pointe-Noire</h3><small>Positions AIS réelles dans la zone</small></div><strong>{pointe.length}<small> navire(s)</small></strong></div><div className="port-stat-line"><span>À quai <b>{counts(pointe, "moored")}</b></span><span>Au mouillage <b>{counts(pointe, "anchored")}</b></span><span>Attendus observés <b>{counts(pointe, "expected")}</b></span></div><div className="port-table"><div className="port-table-head"><span>NAVIRE / MMSI</span><span>STATUT</span><span>SOURCE</span></div>{pointe.map((vessel) => <button className="port-table-row" key={vessel.mmsi} onClick={() => onSelectRegister?.(vessel.mmsi)}><span><b>{vessel.name}</b><small>MMSI {vessel.mmsi}{vessel.eta ? ` · ETA ${vessel.eta}` : ""}</small></span><span>{registerLabel(vessel.state)}</span><span>{sourceLabel(vessel.source)}</span></button>)}{!pointe.length && <div className="register-empty">Aucun signal AIS {sourceFilter === "all" ? "" : sourceFilter} à Pointe-Noire</div>}</div></article>
      </div>
    </section>
  );
}
