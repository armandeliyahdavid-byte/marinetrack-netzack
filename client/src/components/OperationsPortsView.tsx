import { useMemo, useState } from "react";

type Source = "terrestrial" | "satellite" | "demo" | "register" | "unknown";
type LiveVessel = {
  id: string;
  name: string;
  mmsi: string;
  speed: number;
  destination: string;
  status: "underway" | "moored" | "anchored";
  lat: number;
  lon: number;
  isLive?: boolean;
  source?: Source;
  port?: string | null;
  updated?: string;
};
type RegisterRow = {
  name: string;
  mmsi: string;
  state: "moored" | "anchored" | "expected";
  eta?: string;
  source?: Source;
};
type Props = {
  vessels: LiveVessel[];
  pointeNoireRows: RegisterRow[];
  updatedAt?: number;
  onSelectVessel?: (id: string) => void;
  onSelectRegister?: (mmsi: string) => void;
};

type Filter = "all" | "terrestrial" | "satellite";

const statusLabel = (status: LiveVessel["status"] | RegisterRow["state"]) =>
  status === "moored" ? "À quai" : status === "anchored" ? "Au mouillage" : status === "expected" ? "Attendu" : "En route";

const sourceLabel = (source?: Source) => source === "satellite" ? "S-AIS" : source === "terrestrial" ? "T-AIS" : source === "register" ? "Registre" : "Inconnue";

// Affectation exclusive : port du relais prioritaire, BBOX seulement en secours.
// Un même navire ne peut donc pas être compté dans deux ports.
function assignedPort(vessel: LiveVessel): "abidjan" | "pointe-noire" | "san-pedro" | null {
  const tagged = typeof vessel.port === "string" ? vessel.port.toLowerCase() : "";
  if (tagged === "abidjan" || tagged === "pointe-noire" || tagged === "san-pedro") return tagged;
  if (vessel.lat >= 4.8 && vessel.lat <= 5.8 && vessel.lon >= -4.8 && vessel.lon <= -3.2) return "abidjan";
  if (vessel.lat >= -5.5 && vessel.lat <= -4.2 && vessel.lon >= 11.2 && vessel.lon <= 12.5) return "pointe-noire";
  if (vessel.lat >= 4.55 && vessel.lat <= 4.95 && vessel.lon >= -6.85 && vessel.lon <= -6.35) return "san-pedro";
  return null;
}
const isAbidjan = (vessel: LiveVessel) => assignedPort(vessel) === "abidjan";
const isPointeNoire = (vessel: LiveVessel) => assignedPort(vessel) === "pointe-noire";
const isSanPedro = (vessel: LiveVessel) => assignedPort(vessel) === "san-pedro";
function dedupeByMmsi(rows: LiveVessel[]) {
  const seen = new Set<string>();
  return rows.filter((row) => (seen.has(row.mmsi) ? false : (seen.add(row.mmsi), true)));
}

function isReal(source?: Source) {
  return source === "terrestrial" || source === "satellite";
}

export default function OperationsPortsView({ vessels, pointeNoireRows, updatedAt, onSelectVessel, onSelectRegister }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const matches = (source?: Source) => filter === "all" || source === filter;
  const abidjan = useMemo(() => dedupeByMmsi(vessels.filter((vessel) => vessel.isLive !== false && isReal(vessel.source) && matches(vessel.source) && isAbidjan(vessel))), [vessels, filter]);
  const sanPedro = useMemo(() => dedupeByMmsi(vessels.filter((vessel) => vessel.isLive !== false && isReal(vessel.source) && matches(vessel.source) && isSanPedro(vessel))), [vessels, filter]);
  const pointeNoire = useMemo(() => dedupeByMmsi(vessels.filter((vessel) => vessel.isLive !== false && isReal(vessel.source) && matches(vessel.source) && isPointeNoire(vessel))), [vessels, filter]);
  const countStatus = (rows: LiveVessel[], status: LiveVessel["status"]) => rows.filter((vessel) => vessel.status === status).length;
  const countRegister = (state: LiveVessel["status"]) => pointeNoire.filter((row) => row.status === state).length;
  const formattedUpdate = updatedAt ? new Date(updatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "en attente";

  return (
    <section className="operations-ports" aria-label="Opérations ports Abidjan et Pointe-Noire">
      <header className="operations-ports-header">
        <div><div className="eyebrow">CENTRE OPÉRATIONS · AIS RÉEL</div><h2>Opérations ports</h2><p>Navires effectivement observés dans les zones portuaires ciblées.</p></div>
        <div className="operations-ports-updated"><span className="live-pulse" /> Dernière lecture <strong>{formattedUpdate}</strong></div>
      </header>
      <div className="operations-ports-filters" role="group" aria-label="Filtre de source">
        <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Toutes</button>
        <button className={filter === "terrestrial" ? "active terrestrial" : "terrestrial"} onClick={() => setFilter("terrestrial")}>📡 T-AIS</button>
        <button className={filter === "satellite" ? "active satellite" : "satellite"} onClick={() => setFilter("satellite")}>🛰️ S-AIS</button>
        <span>{abidjan.length + pointeNoire.length} contact(s) AIS horodatés</span>
      </div>
      <div className="operations-ports-grid">
        <article className="operations-port-card abidjan">
          <div className="operations-port-title"><div><span className="port-kicker">ZONE PORTUAIRE</span><h3>Abidjan</h3><small>Côte d’Ivoire · positions AIS reçues</small></div><strong>{abidjan.length}<small> navires</small></strong></div>
          <div className="operations-port-stats"><span>En route <b>{countStatus(abidjan, "underway")}</b></span><span>À quai <b>{countStatus(abidjan, "moored")}</b></span><span>Mouillage <b>{countStatus(abidjan, "anchored")}</b></span></div>
          <div className="operations-vessel-table"><div className="operations-vessel-head"><span>NAVIRE / MMSI</span><span>STATUT</span><span>SOURCE</span></div>{abidjan.map((vessel) => <button className="operations-vessel-row" key={vessel.id} onClick={() => onSelectVessel?.(vessel.id)}><span><b>{vessel.name}</b><small>{vessel.mmsi} · {vessel.speed.toFixed(1)} kn</small></span><span>{statusLabel(vessel.status)}</span><span>{sourceLabel(vessel.source)}</span></button>)}{!abidjan.length && <div className="operations-empty">Aucun contact AIS réel à Abidjan.</div>}</div>
        </article>
        <article className="operations-port-card pointe-noire">
          <div className="operations-port-title"><div><span className="port-kicker">ZONE PORTUAIRE</span><h3>Pointe-Noire</h3><small>Congo · positions AIS reçues</small></div><strong>{pointeNoire.length}<small> navires</small></strong></div>
          <div className="operations-port-stats"><span>À quai <b>{countRegister("moored")}</b></span><span>Mouillage <b>{countRegister("anchored")}</b></span><span>Observés <b>{pointeNoire.length}</b></span></div>
          <div className="operations-vessel-table"><div className="operations-vessel-head"><span>NAVIRE / MMSI</span><span>STATUT</span><span>SOURCE</span></div>{pointeNoire.map((row) => <button className="operations-vessel-row" key={row.id} onClick={() => onSelectVessel?.(row.id)}><span><b>{row.name}</b><small>{row.mmsi} · {row.speed.toFixed(1)} kn</small></span><span>{statusLabel(row.status)}</span><span>{sourceLabel(row.source)}</span></button>)}{!pointeNoire.length && <div className="operations-empty">Aucun contact AIS réel à Pointe-Noire.</div>}</div>
        </article>
        <article className="operations-port-card san-pedro">
          <div className="operations-port-title"><div><span className="port-kicker">ZONE PORTUAIRE</span><h3>San-Pédro</h3><small>Côte d’Ivoire · positions AIS reçues</small></div><strong>{sanPedro.length}<small> navires</small></strong></div>
          <div className="operations-port-stats"><span>En route <b>{countStatus(sanPedro, "underway")}</b></span><span>À quai <b>{countStatus(sanPedro, "moored")}</b></span><span>Mouillage <b>{countStatus(sanPedro, "anchored")}</b></span></div>
          <div className="operations-vessel-table"><div className="operations-vessel-head"><span>NAVIRE / MMSI</span><span>STATUT</span><span>SOURCE</span></div>{sanPedro.map((vessel) => <button className="operations-vessel-row" key={vessel.id} onClick={() => onSelectVessel?.(vessel.id)}><span><b>{vessel.name}</b><small>{vessel.mmsi} · {vessel.speed.toFixed(1)} kn</small></span><span>{statusLabel(vessel.status)}</span><span>{sourceLabel(vessel.source)}</span></button>)}{!sanPedro.length && <div className="operations-empty">Aucun contact AIS réel à San-Pédro.</div>}</div>
        </article>
      </div>
    </section>
  );
}
