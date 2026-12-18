import { AlertTriangle, Check, Download, FileText, RefreshCw, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { trpc } from "@/lib/trpc";

type Props = { onSelectAlert?: (mmsi: string) => void; realVesselCount?: number };

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—";
}

function exportLatestReport(report: { generated_at: string; model: string; positions_count: number; analysis: string }) {
  const popup = window.open("", "_blank", "noopener,noreferrer,width=900,height=760");
  if (!popup) return;
  const escaped = report.analysis.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  popup.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport Bess Radar Marine</title><style>body{font:14px Arial,sans-serif;color:#10232b;max-width:820px;margin:36px auto;line-height:1.55}h1{color:#0b5861;border-bottom:2px solid #d4af37;padding-bottom:10px}h2{color:#0b5861}small{color:#65757a}.report{white-space:pre-wrap;border:1px solid #d7e1e2;border-radius:8px;padding:18px;background:#f7fbfb}@media print{button{display:none}}</style></head><body><h1>Bess Radar Marine — Rapport quotidien</h1><small>Généré le ${formatDate(report.generated_at)} · Modèle ${report.model} · ${report.positions_count} position(s) analysée(s)</small><h2>Analyse des risques maritimes</h2><div class="report">${escaped}</div><p><small>Document généré depuis AfriTrack Maritime.</small></p><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></body></html>`);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => popup.print(), 250);
}

export default function RiskReportsDashboard({ onSelectAlert, realVesselCount = 0 }: Props) {
  const query = trpc.riskReports.dashboard.useQuery(undefined, { refetchInterval: 60_000 });
  const latest = query.data?.reports?.[0];
  const [selectedReport, setSelectedReport] = useState<typeof latest>(undefined);
  const acknowledge = trpc.maritimeAlerts.acknowledge.useMutation({ onSuccess: () => void query.refetch() });
  const activeAlerts = [...(query.data?.alerts ?? [])].sort((a, b) => {
    const rank = { critical: 3, high: 2, warning: 1 } as Record<string, number>;
    return (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0) || new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime();
  });

  return (
    <section className="risk-reports-dashboard" aria-live="polite">
      <div className="risk-reports-header">
        <div><div className="eyebrow">SUIVI QUOTIDIEN</div><h2>Rapports de risques & alertes</h2><p>Historique archivé depuis Supabase et alertes actives du Golfe de Guinée.</p>{realVesselCount > 0 ? <span className="demo-data-badge">AIS RÉEL · relais BESS/Wingo · {realVesselCount} navire(s) · positions horodatées</span> : <span className="demo-data-badge">AIS · en attente de positions réelles du relais</span>}</div>
        <div className="risk-reports-actions">
          <button className="toolbar-button" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw size={14} className={query.isFetching ? "spin" : ""} /> Actualiser</button>
          <button className="toolbar-button primary" onClick={() => latest && exportLatestReport(latest)} disabled={!latest}><Download size={14} /> Exporter PDF</button>
        </div>
      </div>
      {query.data?.error && <div className="risk-reports-error"><AlertTriangle size={14} /> {query.data.error}</div>}
      {!query.data?.configured && <div className="risk-reports-empty">Supabase n’est pas configuré côté serveur.</div>}
      <div className="risk-reports-grid">
        <div className="risk-reports-card">
          <div className="risk-card-title"><FileText size={15} /><strong>Derniers rapports</strong><span>{query.data?.reports.length ?? 0}</span></div>
          <div className="risk-report-list">{query.data?.reports.map((report) => <button className={`risk-report-row ${report.id === latest?.id ? "selected" : ""}`} key={report.id} onClick={() => setSelectedReport(report)}><span><b>{formatDate(report.generated_at)}</b><small>{report.positions_count} positions · {report.model}</small></span><em>Lire</em></button>)}{!query.data?.reports.length && <p className="risk-reports-empty">Aucun rapport archivé. Exécutez la migration puis le script quotidien.</p>}</div>
        </div>
        <div className="risk-reports-card">
          <div className="risk-card-title"><ShieldAlert size={15} /><strong>Alertes actives</strong><span>{activeAlerts.length}</span></div>
          <div className="risk-alert-list">{activeAlerts.map((alert) => <div className={`risk-alert-row ${alert.severity}`} key={alert.id}><button className="risk-alert-main-button" onClick={() => onSelectAlert?.(alert.mmsi)}><span className="risk-alert-severity">{alert.severity.toUpperCase()}</span><span><b>{alert.vessel_name || `MMSI ${alert.mmsi}`}</b><small>{alert.port || "Offshore"} · {formatDate(alert.detected_at)}</small></span><p>{alert.message}</p></button><button className="risk-alert-ack" onClick={() => acknowledge.mutate({ id: alert.id })} disabled={acknowledge.isPending} title="Marquer comme traitée"><Check size={14} /> Traiter</button></div>)}{!activeAlerts.length && <p className="risk-reports-empty">Aucune alerte active.</p>}</div>
        </div>
      </div>
      {selectedReport && <div className="risk-report-modal-backdrop" role="presentation" onClick={() => setSelectedReport(undefined)}><div className="risk-report-modal" role="dialog" aria-modal="true" aria-label="Détail du rapport IA" onClick={(event) => event.stopPropagation()}><div className="risk-report-modal-header"><div><div className="eyebrow">RAPPORT IA ARCHIVÉ</div><h3>{formatDate(selectedReport.generated_at)}</h3><small>{selectedReport.model} · {selectedReport.positions_count} position(s) · {selectedReport.status}</small></div><button className="icon-button" onClick={() => setSelectedReport(undefined)} aria-label="Fermer"><X size={16} /></button></div><div className="risk-report-modal-meta"><span>Ports : {selectedReport.ports.join(", ") || "—"}</span><span>Sources : {selectedReport.sources.join(", ") || "—"}</span></div><pre>{selectedReport.analysis}</pre><button className="toolbar-button primary" onClick={() => exportLatestReport(selectedReport)}><Download size={14} /> Exporter PDF</button></div></div>}
    </section>
  );
}
