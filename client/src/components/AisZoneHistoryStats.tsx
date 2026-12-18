type AisFrame = { mmsi: string; latitude: number; longitude: number; receivedAt: number; speedKnots?: number; name?: string; src?: "terrestrial" | "satellite" };
type Port = "abidjan" | "pointe-noire" | "san-pedro";
const boxes: Record<Port, [number, number, number, number]> = { abidjan: [4.80, -4.80, 5.80, -3.20], "pointe-noire": [-5.5, 11.2, -4.2, 12.5], "san-pedro": [4.55, -6.85, 4.95, -6.35] };
const inside = (port: Port, frame: AisFrame) => { const [south, west, north, east] = boxes[port]; return frame.latitude >= south && frame.latitude <= north && frame.longitude >= west && frame.longitude <= east; };
const label = (port: Port) => port === "abidjan" ? "Abidjan" : port === "pointe-noire" ? "Pointe-Noire" : "San-Pédro";
const ageLabel = (ms: number) => { const min = Math.max(0, Math.round(ms / 60000)); if (min < 60) return `il y a ${min} min`; const h = Math.floor(min / 60); const m = min % 60; return m ? `il y a ${h} h ${String(m).padStart(2, "0")}` : `il y a ${h} h`; };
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
  const valid = frames.filter((frame) => Number.isFinite(frame.receivedAt) && frame.receivedAt > 0 && Number.isFinite(frame.latitude) && Number.isFinite(frame.longitude));
  const zones = (Object.keys(boxes) as Port[]).map((port) => {
    const zoneFrames = valid.filter((frame) => inside(port, frame));
    const last = zoneFrames.length ? Math.max(...zoneFrames.map((frame) => frame.receivedAt)) : null;
    const rows = buckets.map((bucket, index) => {
      const minAgeH = index === 0 ? 0 : buckets[index - 1].maxAgeH;
      const inBucket = zoneFrames.filter((frame) => { const ageH = (now - frame.receivedAt) / 3600000; return ageH >= minAgeH && ageH < bucket.maxAgeH; });
      return { label: bucket.label, count: inBucket.length, vessels: new Set(inBucket.map((frame) => frame.mmsi)).size };
    });
    return { port, frames: zoneFrames, rows, last, unique: new Set(zoneFrames.map((frame) => frame.mmsi)).size, terrestrial: zoneFrames.filter((frame) => frame.src !== "satellite").length, satellite: zoneFrames.filter((frame) => frame.src === "satellite").length };
  });
  const totalUnique = new Set(valid.map((frame) => frame.mmsi)).size;
  return <section className="ais-zone-history" aria-label="Historique des signaux AIS du relais par zone portuaire"><div className="ais-zone-history-header"><div><div className="eyebrow">HISTORIQUE AIS · SIGNAUX DU RELAIS</div><h2>Derniers signaux par zone portuaire</h2><p>Heures réelles des signaux AIS du cache relais BESS/Wingo, relu périodiquement : ce n'est pas un flux direct minute par minute, et aucun signal n'est simulé.</p></div><strong>{totalUnique}<small> navire(s)</small></strong></div><div className="ais-zone-history-grid">{zones.map((zone) => <article className="ais-zone-history-card" key={zone.port}><div className="ais-zone-history-card-head"><h3>{label(zone.port)}</h3><span>{zone.unique} navire(s) uniques</span></div><div className="ais-zone-history-metrics"><span>Total <b>{zone.frames.length}</b></span><span>📡 <b>{zone.terrestrial}</b></span><span>🛰️ <b>{zone.satellite}</b></span></div>{zone.last ? <p className="ais-zone-history-empty">Dernier signal : {new Date(zone.last).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC ({ageLabel(now - zone.last)}).</p> : <p className="ais-zone-history-empty">Aucun navire du relais dans cette zone pour le moment.</p>}<div className="ais-zone-history-table"><div className="ais-zone-history-row head"><span>ÂGE DU SIGNAL</span><span>SIGNAUX</span><span>MMSI UNIQUES</span></div>{zone.rows.map((row) => <div className="ais-zone-history-row" key={row.label}><span>{row.label}</span><span className={row.count ? "has-signal" : "muted"}>{row.count}</span><span>{row.vessels}</span></div>)}</div></article>)}</div>{!valid.length && <p className="ais-zone-history-empty">Horodatages des signaux indisponibles dans le relais pour le moment.</p>}</section>;
}
