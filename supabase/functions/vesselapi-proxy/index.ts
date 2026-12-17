import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

const zones = {
  abidjan: { south: 4.80, west: -4.80, north: 5.80, east: -3.20 },
  pointeNoire: { south: -5.50, west: 11.20, north: -4.20, east: 12.50 },
} as const;

type ZoneId = keyof typeof zones;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function validZone(value: unknown): value is ZoneId {
  return value === "abidjan" || value === "pointeNoire";
}

serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const apiKey = Deno.env.get("VESSELAPI_API_KEY")?.trim();
  const endpoint = Deno.env.get("VESSELAPI_ENDPOINT")?.trim();
  if (!apiKey || !endpoint) return json({ error: "Secrets VesselAPI manquants côté serveur." }, 503);

  try {
    const body = await request.json() as { zone?: unknown };
    if (!validZone(body.zone)) return json({ error: "zone doit être abidjan ou pointeNoire" }, 400);
    const box = zones[body.zone];
    const url = new URL(endpoint);
    url.searchParams.set("filter.latBottom", String(box.south));
    url.searchParams.set("filter.latTop", String(box.north));
    url.searchParams.set("filter.lonLeft", String(box.west));
    url.searchParams.set("filter.lonRight", String(box.east));

    const upstream = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    });
    const text = await upstream.text();
    if (!upstream.ok) return json({ error: `VesselAPI HTTP ${upstream.status}` }, 502);

    // Ne renvoyer que la réponse métier ; jamais la clé ni les en-têtes amont.
    return json({ zone: body.zone, fetchedAt: new Date().toISOString(), data: JSON.parse(text) });
  } catch (error) {
    console.error(JSON.stringify({ event: "vesselapi_proxy_error", message: error instanceof Error ? error.message : String(error) }));
    return json({ error: "Fournisseur VesselAPI inaccessible ou réponse JSON invalide." }, 502);
  }
});
