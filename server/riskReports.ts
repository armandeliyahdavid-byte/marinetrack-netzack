import { ENV } from "./_core/env";

export type RiskReport = {
  id: number;
  created_at: string;
  generated_at: string;
  model: string;
  ports: string[];
  sources: string[];
  lookback_minutes: number;
  positions_count: number;
  analysis: string;
  usage: unknown;
  status: "completed" | "failed";
  error_message: string | null;
};

export type RecentRiskAlert = {
  id: number;
  mmsi: string;
  vessel_name: string | null;
  port: string | null;
  severity: "warning" | "high" | "critical";
  alert_type: string;
  message: string;
  lat: number | null;
  lon: number | null;
  detected_at: string;
  acknowledged_at: string | null;
};

async function readSupabase<T>(table: string, params: Record<string, string>) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) return null;
  const url = new URL(`${ENV.supabaseUrl.replace(/\/$/, "")}/rest/v1/${table}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url, {
    headers: {
      apikey: ENV.supabaseServiceRoleKey,
      Authorization: `Bearer ${ENV.supabaseServiceRoleKey}`,
    },
  });
  if (!response.ok) throw new Error(`Supabase ${table} ${response.status}`);
  return response.json() as Promise<T>;
}

export async function getRiskReportsDashboard(limit = 20) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) {
    return { configured: false, reports: [] as RiskReport[], alerts: [], fetchedAt: Date.now() };
  }
  try {
    const safeLimit = String(Math.min(Math.max(limit, 1), 100));
    const [reports, alerts] = await Promise.all([
      readSupabase<RiskReport[]>("ai_risk_reports", {
        select: "id,created_at,generated_at,model,ports,sources,lookback_minutes,positions_count,analysis,usage,status,error_message",
        order: "generated_at.desc",
        limit: safeLimit,
      }),
      readSupabase<RecentRiskAlert[]>("maritime_alerts", {
        select: "id,mmsi,vessel_name,port,severity,alert_type,message,lat,lon,detected_at,acknowledged_at",
        acknowledged_at: "is.null",
        severity: "in.(warning,critical)",
        order: "detected_at.desc",
        limit: safeLimit,
      }),
    ]);
    return { configured: true, reports: reports ?? [], alerts: alerts ?? [], fetchedAt: Date.now() };
  } catch (error) {
    return {
      configured: true,
      reports: [] as RiskReport[],
      alerts: [],
      fetchedAt: Date.now(),
      error: error instanceof Error ? error.message : "Rapports indisponibles",
    };
  }
}
