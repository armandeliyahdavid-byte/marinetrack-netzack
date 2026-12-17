import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
const NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_DATA_AGE_MS = 60 * 60 * 1000;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders });

type AisRow = {
  mmsi: string;
  latitude: number;
  longitude: number;
  sog: number | null;
  cog: number | null;
  ship_name: string | null;
  nav_status: string | null;
  port: string | null;
  src: string | null;
  provider: string | null;
  is_demo: boolean | null;
  received_at: string | null;
  created_at: string | null;
};

export function cleanAnalysis(value: string) {
  const text = value.replace(/\r\n?/g, "\n").trim();
  const firstHeading = text.search(/(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*{1,2}\s*)?1\.\s*(?:Synthèse des mouvements récents|Synthèse)\b/i);
  const fromFirstHeading = firstHeading >= 0 ? text.slice(firstHeading).trim() : text;
  const conclusionStart = fromFirstHeading.search(/(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*{1,2}\s*)?4\.\s*Conclusion courte\b/i);
  return conclusionStart < 0 ? fromFirstHeading : fromFirstHeading.slice(conclusionStart === 0 ? 0 : 1).trim();
}

async function persistReport(supabase: SupabaseClient, fields: { model?: string; status: "completed" | "failed"; fingerprint?: string; ports?: string[]; sources?: string[]; positionsCount?: number; analysis?: string; usage?: unknown; errorMessage?: string }) {
  const { error } = await supabase.from("ai_risk_reports").insert({
    model: fields.model ?? MODEL,
    ports: fields.ports?.length ? fields.ports : ["abidjan", "pointe-noire", "san-pedro", "offshore"],
    sources: fields.sources?.length ? fields.sources : ["unknown"],
    lookback_minutes: 60,
    positions_count: Math.max(0, Number(fields.positionsCount ?? 0) || 0),
    analysis: fields.analysis?.trim() || "Analyse NVIDIA indisponible.",
    usage: fields.usage ?? null,
    status: fields.status,
    error_message: fields.errorMessage ?? null,
    input_fingerprint: fields.fingerprint ?? null,
    cache_expires_at: fields.status === "completed" ? new Date(Date.now() + CACHE_TTL_MS).toISOString() : null,
  });
  if (error) {
    console.error("ai_risk_reports persistence error:", error.message);
    return { ok: false as const, error: error.message };
  }
  return { ok: true as const };
}

async function makeFingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readCachedReport(supabase: SupabaseClient, inputFingerprint: string) {
  const { data, error } = await supabase.from("ai_risk_reports")
    .select("analysis,model,positions_count,usage,generated_at")
    .eq("input_fingerprint", inputFingerprint)
    .eq("status", "completed")
    .gt("cache_expires_at", new Date().toISOString())
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.warn("AI cache read skipped:", error.message);
    return null;
  }
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const nvidiaKey = (Deno.env.get("NVIDIA_NIM_API_KEY") ?? Deno.env.get("NVIDIA_API_KEY") ?? "").trim();
  if (!supabaseUrl || !serviceKey || !nvidiaKey) return json({ error: "Secrets serveur manquants." }, 503);

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const fail = async (message: string, status: number, detail?: string) => {
    const archive = await persistReport(supabase, { status: "failed", errorMessage: detail ? `${message} : ${detail}` : message });
    return json({ ok: false, error: message, ...(detail ? { detail } : {}), archive, model: MODEL }, status);
  };

  try {
    const body = await req.json().catch(() => ({}));
    const advancedModel = (Deno.env.get("NVIDIA_MODEL_ADVANCED") ?? "").trim();
    const requestedModel = typeof body.model === "string" && body.model.trim() ? body.model.trim() : MODEL;
    const model = requestedModel === MODEL ? MODEL : (advancedModel && requestedModel === advancedModel ? advancedModel : "");
    if (!model) return await fail("Modèle avancé désactivé ou non autorisé. Configurez NVIDIA_MODEL_ADVANCED côté serveur avant toute utilisation manuelle.", 403);
    const question = typeof body.question === "string" && body.question.trim() ? body.question.trim().slice(0, 800) : "Analyse les risques maritimes actuels, les anomalies de trafic et les congestions visibles.";
    const freshnessCutoff = new Date(Date.now() - MAX_DATA_AGE_MS).toISOString();
    const { data, error } = await supabase.from("ais_positions").select("mmsi,latitude,longitude,sog,cog,ship_name,nav_status,port,src,provider,is_demo,received_at,created_at").eq("is_demo", false).in("provider", ["aisstream", "vesselapi", "kpler", "aishub", "openwaters"]).gte("received_at", freshnessCutoff).order("received_at", { ascending: false }).limit(10);
    if (error) return await fail(`Lecture ais_positions impossible : ${error.message}`, 502);

    const aisRows = (data ?? []) as AisRow[];
    if (aisRows.length < 5) return await fail(`Analyse bloquée : ${aisRows.length} position(s) AIS réelle(s) de moins de 60 minutes ; 5 sont nécessaires.`, 409);
    const rows = aisRows.map((p) => ({ mmsi: p.mmsi, name: p.ship_name ?? null, lat: Number(p.latitude), lon: Number(p.longitude), sog: p.sog ?? null, cog: p.cog ?? null, status: p.nav_status ?? null, port: p.port ?? null, provider: p.provider ?? p.src ?? "unknown", ts: p.received_at ?? p.created_at ?? null }));
    const ports = Array.from(new Set(aisRows.map((row) => row.port).filter((value): value is string => Boolean(value))));
    const sources = Array.from(new Set(aisRows.map((row) => row.provider || row.src || "unknown")));
    const inputFingerprint = await makeFingerprint({ model, question, rows });
    const cached = await readCachedReport(supabase, inputFingerprint);
    if (cached) return json({ ok: true, nvidiaOk: true, cached: true, analysis: cached.analysis, model: cached.model ?? model, positionsCount: cached.positions_count ?? rows.length, generatedAt: cached.generated_at ?? new Date().toISOString(), usage: cached.usage ?? null, dataLabel: "Données historiques AIS horodatées", maxDataAgeMinutes: 60, archive: { ok: true, cached: true } });
    const system = [
      "Tu es un assistant maritime expert pour BESS Marine Track.",
      "Réponds uniquement en français avec exactement ces 4 rubriques : 1. Synthèse des mouvements récents, 2. Risques potentiels, 3. Recommandations concrètes pour BESS Marine, 4. Conclusion courte.",
      "Ne montre jamais ton raisonnement interne et n’ajoute aucun texte avant la rubrique 1 ni après la conclusion.",
      "Sépare explicitement les observations factuelles (MMSI, heure, position, vitesse et fournisseur présents dans les données) des hypothèses. Toute hypothèse doit être présentée comme incertaine et ne doit jamais être formulée comme un fait.",
      "Les positions sont récentes mais restent des données historiques horodatées au moment de la réception, pas une garantie de position instantanée ni une prédiction.",
      `Positions AIS récentes : ${JSON.stringify(rows.slice(0, 10))}`,
      `Nombre total de positions reçues : ${rows.length}`,
    ].join("\n");
    const upstream = await fetch(NIM_URL, { method: "POST", headers: { Authorization: `Bearer ${nvidiaKey}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: question }], temperature: 0.1, max_tokens: 1200, stream: false, chat_template_kwargs: { enable_thinking: false } }) });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return await fail(`NVIDIA NIM a répondu ${upstream.status}`, 502, String(result?.detail ?? result?.message ?? "Erreur amont").slice(0, 300));
    const rawAnalysis = result?.choices?.[0]?.message?.content;
    if (typeof rawAnalysis !== "string" || !rawAnalysis.trim()) return await fail("Réponse NVIDIA vide.", 502);
    const analysis = cleanAnalysis(rawAnalysis);
    const archive = await persistReport(supabase, { model, status: "completed", fingerprint: inputFingerprint, ports, sources, positionsCount: rows.length, analysis, usage: result.usage ?? null });
    if (!archive.ok) {
      return json({ ok: false, nvidiaOk: true, analysis, model, positionsCount: rows.length, generatedAt: new Date().toISOString(), usage: result.usage ?? null, dataLabel: "Données historiques AIS horodatées", maxDataAgeMinutes: 60, archive }, 502);
    }
    return json({ ok: true, nvidiaOk: true, cached: false, analysis, model, positionsCount: rows.length, generatedAt: new Date().toISOString(), usage: result.usage ?? null, dataLabel: "Données historiques AIS horodatées", maxDataAgeMinutes: 60, archive });
  } catch (error) {
    return await fail(error instanceof Error ? error.message : "Erreur interne nvidia-proxy", 500);
  }
});
