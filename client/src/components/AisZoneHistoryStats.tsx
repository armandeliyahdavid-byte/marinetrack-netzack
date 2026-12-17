type AisFrame = { mmsi: string; latitude: number; longitude: number; receivedAt: number; speedKnots?: number; name?: string; src?: "terrestrial" | "satellite" };
type Port = "abidjan" | "pointe-noire" | "san-pedro";
const boxes: Record<Port, [number, number, number, number]> = { abidjan: [4.80, -4.80, 5.80, -3.20], "pointe-noire": [-5.5, 11.2, -4.2, 12.5], "san-pedro": [4.55, -6.85, 4.95, -6.35] };
const inside = (port: Port, frame: AisFrame) => { const [south, west, north, east] = boxes[port]; return frame.latitude >= south && frame.latitude <= north && frame.longitude >= west && frame.longitude <= east; };
const label = (port: Port) => port === "abidjan" ? "Abidjan" : port === "pointe-noire" ? "Pointe-Noire" : "San-Pédro";

export default function AisZoneHistoryStats({ frames }: { frames: AisFrame[] }) {
  const cutoff = Date.now() - 15 * 60 * 1000;
  const recent = frames.filter((frame) => frame.receivedAt >= cutoff && Number.isFinite(frame.latitude) && Number.isFinite(frame.longitude));
  const zones = (Object.keys(boxes) as Port[]).map((port) => {
    const zoneFrames = recent.filter((frame) => inside(port, frame));
    const bins = Array.from({ length: 15 }, (_, index) => { const end = Date.now() - index * 60 * 1000; const start = end - 60 * 1000; const bin = zoneFrames.filter((frame) => frame.receivedAt >= start && frame.receivedAt < end); return { minute: end, count: bin.length, vessels: new Set(bin.map((frame) => frame.mmsi)).size }; }).reverse();
    return { port, frames: zoneFrames, bins, unique: new Set(zoneFrames.map((frame) => frame.mmsi)).size, terrestrial: zoneFrames.filter((frame) => frame.src !== "satellite").length, satellite: zoneFrames.filter((frame) => frame.src === "satellite").length };
  });
  return <section className="ais-zone-history" aria-label="Historique AIS des quinze dernières minutes"><div className="ais-zone-history-header"><div><div className="eyebrow">HISTORIQUE AIS · 15 MINUTES</div><h2>Réception par zone portuaire</h2><p>PositionReport reçues à Abidjan, Pointe-Noire et San-Pédro, sans données simulées.</p></div><strong>{recent.length}<small> trame(s)</small></strong></div><div className="ais-zone-history-grid">{zones.map((zone) => <article className="ais-zone-history-card" key={zone.port}><div className="ais-zone-history-card-head"><h3>{label(zone.port)}</h3><span>{zone.unique} navire(s) uniques</span></div><div className="ais-zone-history-metrics"><span>Total <b>{zone.frames.length}</b></span><span>📡 <b>{zone.terrestrial}</b></span><span>🛰️ <b>{zone.satellite}</b></span></div><div className="ais-zone-history-table"><div className="ais-zone-history-row head"><span>MINUTE UTC</span><span>TRAMES</span><span>MMSI UNIQUES</span></div>{zone.bins.map((bin) => <div className="ais-zone-history-row" key={bin.minute}><span>{new Date(bin.minute).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}</span><span className={bin.count ? "has-signal" : "muted"}>{bin.count}</span><span>{bin.vessels}</span></div>)}</div>{!zone.frames.length && <p className="ais-zone-history-empty">Aucun signal AIS dans cette zone sur les 15 dernières minutes.</p>}</article>)}</div></section>;
}
