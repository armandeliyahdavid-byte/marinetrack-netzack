// Historique AIS v2 : signaux réels du relais BESS/Wingo.
// Les navires viennent de Home (countableRealVessels), champ lastSeen = heure
// du dernier signal AIS (ts du relais). Ne pas brancher sur ais.history
// (flux direct AISstream, vide sans clé) : c'était la cause des zéros live.
type AisFrame = {
  mmsi: string;
  latitude: number;
  longitude: number;
  receivedAt?: number | string;
  lastSeen?: number;
  speedKnots?: number;
  name?: string;
  src?: "terrestrial" | "satellite";
  port?: string | null;
};
type Port = "abidjan" | "pointe-noire" | "san-pedro";
const boxes: Record<Port, [number, number, number, number]> = {
  abidjan: [4.8, -4.8, 5.8, -3.2],
  "pointe-noire": [-5.5, 11.2, -4.2, 12.5],
  "san-pedro": [4.55, -6.85, 4.95, -6.35],
};
const inside = (port: Port, frame: AisFrame) => {
  const [south, west, north, east] = boxes[port];
  return frame.latitude >= south && frame.latitude <= north && frame.longitude >= west && frame.longitude <= east;
};
// Zone déclarée par le relais d'abord (cohérente avec les badges ports),
// repli sur la boîte géographique si le port est absent.
const zoneOf = (frame: AisFrame): Port | null => {
  const declared = String(frame.port ?? "").toLowerCase();
  if (declared.includes("abidjan")) return "abidjan";
  if (declared.includes("pointe")) return "pointe-noire";
  if (declared.includes("san")) return "san-pedro";
  return (Object.keys(boxes) as Port[]).find((port) => inside(port, frame)) ?? null;
};
const tsOf = (frame: AisFrame): number => {
  const raw = frame.receivedAt ?? frame.lastSeen;
  const ms = typeof raw === "string" ? Date.parse(raw) : Number(raw);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
};
const label = (port: Port) => (port === "abidjan" ? "Abidjan" : port === "pointe-noire" ? "Pointe-Noire" : "San-Pédro");
const ageLabel = (ms: number) => {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `il y a ${h} h ${String(m).padStart(2, "0")}` : `il y a ${h} h`;
};
const buckets = [
  { label: "Dernière heure", maxAgeH: 1 },
  { label: "1 à 3 h", maxAgeH: 3 },
  { label: "3 à 6 h", maxAgeH: 6 },
  { label: "6 à 12 h", maxAgeH: 12 },
  { label: "12 à 24 h", maxAgeH: 24 },
  { label: "Plus de 24 h", maxAgeH: Infinity },
];

export default function AisZoneHistoryStats({ frames }: { frames: AisFrame[] }) {
  const now = Date.now();
  // Un navire = un dernier signal : dédoublonnage par MMSI, le plus récent gagne.
  const byMmsi = new Map<string, { frame: AisFrame; ts: number; zone: Port | null }>();
  for (const frame of frames) {
    const ts = tsOf(frame);
    if (!ts || !Number.isFinite(frame.latitude) || !Number.isFinite(frame.longitude)) continue;
    const previous = byMmsi.get(frame.mmsi);
    if (!previous || ts > previous.ts) byMmsi.set(frame.mmsi, { frame, ts, zone: zoneOf(frame) });
  }
  const valid = Array.from(byMmsi.values());
  const zones = (Object.keys(boxes) as Port[]).map((port) => {
    const zoneFrames = valid.filter((entry) => entry.zone === port);
    const last = zoneFrames.length ? Math.max(...zoneFrames.map((entry) => entry.ts)) : null;
    const rows = buckets.map((bucket, index) => {
      const minAgeH = index === 0 ? 0 : buckets[index - 1].maxAgeH;
      const inBucket = zoneFrames.filter((entry) => {
        const ageH = (now - entry.ts) / 3600000;
        return ageH >= minAgeH && ageH < bucket.maxAgeH;
      });
      return { label: bucket.label, count: inBucket.length, vessels: new Set(inBucket.map((entry) => entry.frame.mmsi)).size };
    });
    return {
      port,
      frames: zoneFrames,
      rows,
      last,
      unique: zoneFrames.length,
      terrestrial: zoneFrames.filter((entry) => entry.frame.src !== "satellite").length,
      satellite: zoneFrames.filter((entry) => entry.frame.src === "satellite").length,
    };
  });
  const offshoreCount = valid.filter((entry) => entry.zone === null).length;
  const totalUnique = valid.length;
  return (
    <section className="ais-zone-history" aria-label="Historique des signaux AIS du relais par zone portuaire">
      <div className="ais-zone-history-header">
        <div>
          <div className="eyebrow">HISTORIQUE AIS · SIGNAUX DU RELAIS</div>
          <h2>Derniers signaux par zone portuaire</h2>
          <p>Heures réelles des signaux AIS du cache relais BESS/Wingo, relu périodiquement : ce n'est pas un flux direct minute par minute, et aucun signal n'est simulé.</p>
        </div>
        <strong>
          {totalUnique}
          <small> navire(s)</small>
        </strong>
      </div>
      <div className="ais-zone-history-grid">
        {zones.map((zone) => (
          <article className="ais-zone-history-card" key={zone.port}>
            <div className="ais-zone-history-card-head">
              <h3>{label(zone.port)}</h3>
              <span>{zone.unique} navire(s) uniques</span>
            </div>
            <div className="ais-zone-history-metrics">
              <span>
                Total <b>{zone.frames.length}</b>
              </span>
              <span>
                📡 <b>{zone.terrestrial}</b>
              </span>
              <span>
                🛰️ <b>{zone.satellite}</b>
              </span>
            </div>
            {zone.last ? (
              <p className="ais-zone-history-empty">
                Dernier signal : {new Date(zone.last).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC ({ageLabel(now - zone.last)}).
              </p>
            ) : (
              <p className="ais-zone-history-empty">Aucun navire du relais dans cette zone pour le moment.</p>
            )}
            <div className="ais-zone-history-table">
              <div className="ais-zone-history-row head">
                <span>ÂGE DU SIGNAL</span>
                <span>SIGNAUX</span>
                <span>MMSI UNIQUES</span>
              </div>
              {zone.rows.map((row) => (
                <div className="ais-zone-history-row" key={row.label}>
                  <span>{row.label}</span>
                  <span className={row.count ? "has-signal" : "muted"}>{row.count}</span>
                  <span>{row.vessels}</span>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
      {offshoreCount > 0 && <p className="ais-zone-history-empty">Dont {offshoreCount} navire(s) hors des trois zones portuaires (offshore) : total {totalUnique} = zones + offshore.</p>}
      {!valid.length && <p className="ais-zone-history-empty">Horodatages des signaux indisponibles dans le relais pour le moment.</p>}
    </section>
  );
}
