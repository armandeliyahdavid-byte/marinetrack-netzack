type ProvenancePosition = { src?: string };

export default function AisProvenanceCard({ positions }: { positions: ProvenancePosition[] }) {
  const terrestrial = positions.filter((position) => position.src === "terrestrial").length;
  const satellite = positions.filter((position) => position.src === "satellite").length;
  const unknown = positions.length - terrestrial - satellite;
  const total = positions.length;
  const percentage = (value: number) => total ? Math.round(value * 100 / total) : 0;

  return (
    <section className="ais-provenance-card" aria-label="Provenance AIS">
      <div className="ais-provenance-heading"><div><div className="eyebrow">PROVENANCE AIS</div><h3>Terrestre vs satellite</h3><p>Positions AIS horodatées actuellement suivies (cache relais, pas du temps réel).</p></div><strong>{total} <small>classée(s)</small></strong></div>
      <div className="ais-provenance-row terrestrial"><span>📡 Terrestre</span><b>{terrestrial} <small>({percentage(terrestrial)}%)</small></b><i><em style={{ width: `${percentage(terrestrial)}%` }} /></i></div>
      <div className="ais-provenance-row satellite"><span>🛰️ Satellite</span><b>{satellite} <small>({percentage(satellite)}%)</small></b><i><em style={{ width: `${percentage(satellite)}%` }} /></i></div>
      <div className="ais-provenance-footer"><span>Sources inconnues : <b>{unknown}</b></span><span>Total positions : <b>{total}</b></span></div>
    </section>
  );
}
