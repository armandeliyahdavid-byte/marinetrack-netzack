import { ENV } from "./_core/env";

export type MaritimeAlert = {
  id: number;
  mmsi: string;
  vessel_name: string | null;
  port: string | null;
  severity: "warning" | "critical";
  alert_type: string;
  message: string;
  lat: number | null;
  lon: number | null;
  sog: number | null;
  cog: number | null;
  detected_at: string;
};

export async function getRecentMaritimeAlerts(limit = 20) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) return { configured: false, alerts: [] as MaritimeAlert[], fetchedAt: Date.now() };
  const url = new URL(`${ENV.supabaseUrl.replace(/\/$/, "")}/rest/v1/maritime_alerts`);
  url.searchParams.set("select", "id,mmsi,vessel_name,port,severity,alert_type,message,lat,lon,sog,cog,detected_at");
  url.searchParams.set("severity", "eq.critical");
  url.searchParams.set("order", "detected_at.desc");
  url.searchParams.set("limit", String(Math.min(Math.max(limit, 1), 100)));
  try {
    const response = await fetch(url, { headers: { apikey: ENV.supabaseServiceRoleKey, Authorization: `Bearer ${ENV.supabaseServiceRoleKey}` } });
    if (!response.ok) throw new Error(`Supabase maritime_alerts ${response.status}`);
    return { configured: true, alerts: await response.json() as MaritimeAlert[], fetchedAt: Date.now() };
  } catch (error) {
    return { configured: true, alerts: [] as MaritimeAlert[], fetchedAt: Date.now(), error: error instanceof Error ? error.message : "Alertes indisponibles" };
  }
}

export async function acknowledgeMaritimeAlert(id: number) {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) throw new Error("Supabase n’est pas configuré côté serveur.");
  const url = new URL(`${ENV.supabaseUrl.replace(/\/$/, "")}/rest/v1/maritime_alerts`);
  url.searchParams.set("id", `eq.${id}`);
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      apikey: ENV.supabaseServiceRoleKey,
      Authorization: `Bearer ${ENV.supabaseServiceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({ acknowledged_at: new Date().toISOString() }),
  });
  if (!response.ok) throw new Error(`Acquittement alerte impossible (${response.status})`);
  return { success: true, id } as const;
}
