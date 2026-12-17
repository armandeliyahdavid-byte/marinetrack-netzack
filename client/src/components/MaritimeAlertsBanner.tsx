import { AlertTriangle, MapPin, RefreshCw, X } from "lucide-react";

export type MaritimeAlert = {
  id: number;
  mmsi: string;
  vessel_name?: string | null;
  port?: string | null;
  severity: "warning" | "critical";
  alert_type: string;
  message: string;
  lat?: number | null;
  lon?: number | null;
  sog?: number | null;
  cog?: number | null;
  detected_at: string;
};

type Props = {
  alerts: MaritimeAlert[];
  isLoading?: boolean;
  onRefresh?: () => void;
  onDismiss?: (id: number) => void;
  onSelect?: (alert: MaritimeAlert) => void;
};

function portLabel(port?: string | null) {
  if (port === "abidjan") return "Abidjan";
  if (port === "pointe-noire") return "Pointe-Noire";
  return "Golfe de Guinée";
}

export default function MaritimeAlertsBanner({ alerts, isLoading = false, onRefresh, onDismiss, onSelect }: Props) {
  const visible = alerts.filter((alert) => alert.severity === "critical").slice(0, 5);
  if (!visible.length && !isLoading) return null;

  return (
    <section className="maritime-alerts-banner" aria-live="assertive" aria-label="Alertes maritimes critiques">
      <div className="maritime-alerts-heading">
        <div className="maritime-alerts-title"><AlertTriangle size={17} /><strong>{visible.length} alerte{visible.length > 1 ? "s" : ""} critique{visible.length > 1 ? "s" : ""}</strong></div>
        {onRefresh && <button className="maritime-alerts-refresh" onClick={onRefresh} disabled={isLoading} aria-label="Actualiser les alertes"><RefreshCw size={14} className={isLoading ? "spin" : ""} /></button>}
      </div>
      {isLoading && <div className="maritime-alerts-loading">Actualisation des alertes…</div>}
      {visible.map((alert) => (
        <article className="maritime-alert-item" key={alert.id}>
          <button className="maritime-alert-content" onClick={() => onSelect?.(alert)}>
            <span className="maritime-alert-main"><b>{portLabel(alert.port)} · MMSI {alert.mmsi}</b><span>{alert.vessel_name || "Navire sans nom"} · {alert.alert_type}</span><small>{alert.message}</small></span>
            <span className="maritime-alert-meta"><time dateTime={alert.detected_at}>{new Date(alert.detected_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</time>{Number.isFinite(alert.lat) && Number.isFinite(alert.lon) && <span><MapPin size={11} /> {Number(alert.lat).toFixed(3)}, {Number(alert.lon).toFixed(3)}</span>}</span>
          </button>
          {onDismiss && <button className="maritime-alert-dismiss" onClick={() => onDismiss(alert.id)} aria-label={`Masquer l'alerte ${alert.id}`}><X size={13} /></button>}
        </article>
      ))}
    </section>
  );
}
