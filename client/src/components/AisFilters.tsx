export type AisSourceFilter = "all" | "terrestrial" | "satellite";

export function AisFilters({
  value = "all",
  onSourceChange,
}: {
  value?: AisSourceFilter;
  onSourceChange: (src: AisSourceFilter) => void;
}) {
  return (
    <div className="ais-source-filters" role="group" aria-label="Filtrer les navires AIS affichés sur la carte">
      <button className={value === "all" ? "active" : ""} onClick={() => onSourceChange("all")} type="button">
        Toutes
      </button>
      <button className={value === "terrestrial" ? "active terrestrial" : "terrestrial"} onClick={() => onSourceChange("terrestrial")} type="button">
        📡 Terrestre
      </button>
      <button className={value === "satellite" ? "active satellite" : "satellite"} onClick={() => onSourceChange("satellite")} type="button">
        🛰️ Satellite
      </button>
    </div>
  );
}
