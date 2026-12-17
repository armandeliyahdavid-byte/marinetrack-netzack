import { persistRiskReport } from "./riskPersistence";

// Projet Supabase d'Armand uniquement : jamais d'URL codée en dur (compte de Madame séparé).
function nvidiaProxyUrl(): string {
  const explicit = process.env.NVIDIA_PROXY_URL?.trim();
  if (explicit) return explicit;
  const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, "");
  return base ? `${base}/functions/v1/nvidia-proxy` : "";
}

export const NVIDIA_PRODUCTION_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
export const NVIDIA_ADVANCED_MODEL = process.env.NVIDIA_MODEL_ADVANCED?.trim() || "nvidia/nemotron-3.5-super-vl-120b-a12b";

export type NvidiaAnalysisResult = {
  ok?: boolean;
  cached?: boolean;
  analysis: string;
  model?: string;
  positionsCount?: number;
  generatedAt?: string;
  usage?: unknown;
  dataLabel?: string;
  maxDataAgeMinutes?: number;
};

type NvidiaProxyPayload = {
  ok?: boolean;
  analysis?: unknown;
  model?: unknown;
  positionsCount?: unknown;
  positions_count?: unknown;
  generatedAt?: unknown;
  generated_at?: unknown;
  usage?: unknown;
  error?: unknown;
  detail?: unknown;
  message?: unknown;
  archive?: { ok?: unknown; error?: unknown };
  cached?: unknown;
  dataLabel?: unknown;
  maxDataAgeMinutes?: unknown;
};

export async function runNvidiaAnalysis(question?: string, model: string = NVIDIA_PRODUCTION_MODEL): Promise<NvidiaAnalysisResult> {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!serviceRoleKey || !nvidiaProxyUrl()) throw new Error("Supabase d Armand non configuré côté serveur (SUPABASE_URL + clé serveur). Analyse IA désactivée, aucun appel vers un autre compte.");

  const userQuestion = question?.trim().slice(0, 800) || "Analyse les risques maritimes actuels, les anomalies de trafic et les congestions visibles.";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);

  try {
    const response = await fetch(nvidiaProxyUrl(), {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        question: userQuestion,
        messages: [{ role: "user", content: userQuestion }],
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as NvidiaProxyPayload;
    if (!response.ok) {
      const detail = typeof payload.detail === "string" ? ` : ${payload.detail}` : "";
      const error = typeof payload.error === "string" ? ` : ${payload.error}` : "";
      const archive = payload.archive && payload.archive.ok === false && typeof payload.archive.error === "string"
        ? ` : archivage ai_risk_reports impossible : ${payload.archive.error}`
        : "";
      throw new Error(`Analyse NVIDIA indisponible (${response.status})${detail || error}${archive}`);
    }

    const analysis = typeof payload.analysis === "string" ? payload.analysis.trim() : "";
    if (!analysis) throw new Error("Réponse NVIDIA invalide : analyse vide.");

    const positionsCount = Number(payload.positionsCount ?? payload.positions_count ?? 0);
    const result = {
      ok: payload.ok !== false,
      cached: payload.cached === true,
      analysis,
      model: typeof payload.model === "string" ? payload.model : model,
      positionsCount: Number.isFinite(positionsCount) ? positionsCount : 0,
      generatedAt: typeof payload.generatedAt === "string" ? payload.generatedAt : typeof payload.generated_at === "string" ? payload.generated_at : undefined,
      usage: payload.usage,
      dataLabel: typeof payload.dataLabel === "string" ? payload.dataLabel : undefined,
      maxDataAgeMinutes: Number.isFinite(Number(payload.maxDataAgeMinutes)) ? Number(payload.maxDataAgeMinutes) : undefined,
    };
    // nvidia-proxy archive déjà le rapport et applique son cache par empreinte.
    return result;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Analyse NVIDIA indisponible : délai dépassé (fonction Supabase ne répond pas).");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
