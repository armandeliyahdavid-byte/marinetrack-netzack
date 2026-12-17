import { useMemo, useState } from "react";
import type { VesselType } from "@/lib/marinetrack";
import { AlertTriangle, ArrowDown, ArrowUp, Download, Search } from "lucide-react";

type DisplayVessel = {
  id: string;
  name: string;
  mmsi: string;
  type: VesselType;
  status: "underway" | "moored" | "anchored";
  speed: number;
  destination: string;
  isLive?: boolean;
  lastSeen?: number;
  source?: "terrestrial" | "satellite" | "demo" | "unknown";
  provider?: string | null;
};

type VesselTypeInfo = { id: VesselType; label: string; color: string };

export type VisibleVesselsTableProps = {
  vessels: DisplayVessel[];
  vesselTypes: VesselTypeInfo[];
  onSelect?: (vesselId: string) => void;
};

type SourceFilter = "all" | "live" | "demo" | "terrestrial" | "satellite";
type SortDirection = "asc" | "desc";
const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

function formatLastSeen(lastSeen?: number) {
  if (!lastSeen) return "—";
  return new Date(lastSeen).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" });
}

function statusLabel(status: DisplayVessel["status"]) {
  return status === "moored" ? "À quai" : status === "anchored" ? "Au mouillage" : "En route";
}

function isAisStale(lastSeen?: number) {
  return Boolean(lastSeen && Date.now() - lastSeen > STALE_AFTER_MS);
}

function provenanceLabel(provider?: string | null) {
  const normalized = provider?.trim().toLowerCase();
  return !normalized || normalized === "unknown" || normalized === "legacy-unclassified"
    ? "PROVENANCE INCONNUE"
    : normalized;
}

function csvCell(value: unknown) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export default function VisibleVesselsTable({ vessels, vesselTypes, onSelect }: VisibleVesselsTableProps) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [search, setSearch] = useState("");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const filteredVessels = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    const filtered = vessels.filter((vessel) => {
      const matchesSource = sourceFilter === "all" || (sourceFilter === "live" ? vessel.isLive : sourceFilter === "demo" ? !vessel.isLive : vessel.isLive && vessel.source === sourceFilter);
      const matchesSearch = !normalized || vessel.name.toLowerCase().includes(normalized) || vessel.mmsi.includes(normalized);
      return matchesSource && matchesSearch;
    });
    return [...filtered].sort((a, b) => {
      const aTime = a.isLive && a.lastSeen ? a.lastSeen : 0;
      const bTime = b.isLive && b.lastSeen ? b.lastSeen : 0;
      return sortDirection === "asc" ? aTime - bTime : bTime - aTime;
    });
  }, [search, sourceFilter, sortDirection, vessels]);
  const realCount = vessels.filter((vessel) => vessel.isLive).length;
  const staleCount = vessels.filter((vessel) => vessel.isLive && isAisStale(vessel.lastSeen)).length;
  const freshCount = vessels.filter((vessel) => vessel.isLive && Boolean(vessel.lastSeen) && !isAisStale(vessel.lastSeen)).length;

  function toggleTimestampSort() {
    setSortDirection((direction) => direction === "desc" ? "asc" : "desc");
  }

  function exportCsv() {
    const header = ["Navire", "MMSI", "Type", "Statut", "Vitesse (kn)", "Source", "Destination", "Derniere reception AIS"];
    const rows = filteredVessels.map((vessel) => {
      const type = vesselTypes.find((item) => item.id === vessel.type);
      return [vessel.name, vessel.mmsi, type?.label ?? "Autres", statusLabel(vessel.status), vessel.speed.toFixed(1), vessel.isLive ? provenanceLabel(vessel.provider) : "DEMO", vessel.destination, vessel.isLive ? formatLastSeen(vessel.lastSeen) : "—"];
    });
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `afritrack-navires-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section id="visible-vessels-panel" className="visible-vessels-panel">
      <div className="visible-vessels-header">
        <div>
          <div className="eyebrow">CONTACTS CARTOGRAPHIQUES</div>
          <h2>Navires visibles</h2>
          <p>{filteredVessels.length} navire(s) dans le filtre sélectionné</p>
        </div>
        <div className="visible-vessels-header-actions">
          <label className="visible-vessels-search"><Search size={13} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom ou MMSI…" aria-label="Rechercher un navire par nom ou MMSI" /></label>
          <div className="visible-vessels-counters" aria-label="Fraîcheur des signaux AIS">
            <span className="vessel-counter fresh"><b>{freshCount}</b><small>AIS FRAIS</small></span>
            <span className="vessel-counter stale"><b>{staleCount}</b><small>AIS PÉRIMÉS</small></span>
            <span className="vessel-counter demo"><b>{vessels.length - realCount}</b><small>DÉMO</small></span>
          </div>
          <div className="visible-data-filter" role="group" aria-label="Filtrer la source des données">
            <button className={sourceFilter === "all" ? "active" : ""} onClick={() => setSourceFilter("all")}>Toutes</button>
            <button className={sourceFilter === "live" ? "active live" : "live"} onClick={() => setSourceFilter("live")}>Données réelles</button>
            <button className={sourceFilter === "terrestrial" ? "active terrestrial" : "terrestrial"} onClick={() => setSourceFilter("terrestrial")}>Terrestre</button>
            <button className={sourceFilter === "satellite" ? "active satellite" : "satellite"} onClick={() => setSourceFilter("satellite")}>Satellite</button>
            <button className={sourceFilter === "demo" ? "active demo" : "demo"} onClick={() => setSourceFilter("demo")}>Démonstration</button>
          </div>
          <button className="csv-export-button" onClick={exportCsv} title="Exporter les lignes filtrées en CSV"><Download size={13} /> CSV</button>
          <span className="visible-vessels-count">{filteredVessels.length}</span>
        </div>
      </div>
      <div className="visible-vessels-table" role="table" aria-label="Navires visibles sur la carte">
        <div className="visible-vessels-columns" role="row">
          <span>NAVIRE / MMSI</span><span>TYPE</span><span>STATUT</span><span>VITESSE</span><span>SOURCE / DESTINATION</span>
          <button className="table-sort-button" onClick={toggleTimestampSort} title="Trier par dernière réception AIS">DERNIÈRE RÉCEPTION AIS {sortDirection === "desc" ? <ArrowDown size={11} /> : <ArrowUp size={11} />}</button>
        </div>
        {filteredVessels.map((vessel) => {
          const type = vesselTypes.find((item) => item.id === vessel.type) ?? vesselTypes[vesselTypes.length - 1];
          const stale = isAisStale(vessel.lastSeen);
          return (
            <button className={`visible-vessel-row ${vessel.status} ${vessel.isLive ? "live" : "demo"}`} key={vessel.id} onClick={() => onSelect?.(vessel.id)} role="row">
              <span className="visible-vessel-name"><i style={{ backgroundColor: type?.color }} /><strong>{vessel.name}</strong><small>MMSI {vessel.mmsi}</small></span>
              <span className="visible-vessel-type" style={{ color: type?.color }}>{type?.label ?? "Autres"}</span>
              <span className="visible-vessel-status"><i />{statusLabel(vessel.status)}</span>
              <span className="visible-vessel-speed">{vessel.speed.toFixed(1)} kn</span>
              <span className="visible-vessel-destination"><em className={`visible-vessel-source ${vessel.isLive ? "real" : "demo"}`}>{vessel.isLive ? provenanceLabel(vessel.provider) : "DÉMO"}</em>{vessel.destination}</span>
              <span className={`visible-vessel-last-seen ${stale ? "stale" : ""}`}>{vessel.isLive ? <>{stale && <b className="ais-stale-badge"><AlertTriangle size={10} /> Position ancienne</b>}<span>{formatLastSeen(vessel.lastSeen)}</span></> : "—"}</span>
            </button>
          );
        })}
        {!filteredVessels.length && <div className="register-empty">Aucune donnée pour ce filtre</div>}
      </div>
    </section>
  );
}
