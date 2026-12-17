import { ENV } from "./_core/env";

type AishubRefreshResult = {
  success: boolean;
  provider?: string;
  total_vessels?: number;
  ports?: Array<{ port: string; unlocode: string; vessels: number }>;
  timestamp?: string;
  error?: string;
};

export async function refreshAishubVessels(): Promise<AishubRefreshResult> {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) {
    throw new Error("Supabase n'est pas configuré côté serveur.");
  }

  const endpoint = `${ENV.supabaseUrl.replace(/\/$/, "")}/functions/v1/fetch-all-ports-vessels`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ENV.supabaseServiceRoleKey}`,
      apikey: ENV.supabaseServiceRoleKey,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  const payload = await response.json().catch(() => ({})) as AishubRefreshResult;
  if (!response.ok || payload.success === false) {
    throw new Error(payload.error || `AISHub HTTP ${response.status}`);
  }
  return payload;
}
