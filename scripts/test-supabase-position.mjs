#!/usr/bin/env node

/**
 * Test contrôlé de l’API Supabase pour public.positions.
 *
 * Variables requises :
 *   SUPABASE_URL=https://<project-ref>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=<clé service_role, uniquement côté serveur>
 *
 * Options :
 *   CLEANUP=false  conserve la ligne de test après vérification
 *   TEST_MMSI=999000001  impose un MMSI de test valide à 9 chiffres
 *
 * Le script n’affiche jamais les clés ou les en-têtes d’authentification.
 */

const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const cleanup = (process.env.CLEANUP || "true").toLowerCase() !== "false";

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Configuration manquante : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis.",
  );
  process.exit(2);
}

let parsedUrl;
try {
  parsedUrl = new URL(supabaseUrl);
} catch {
  console.error("SUPABASE_URL n’est pas une URL valide.");
  process.exit(2);
}

if (parsedUrl.protocol !== "https:") {
  console.error("SUPABASE_URL doit utiliser HTTPS.");
  process.exit(2);
}

const restUrl = `${supabaseUrl}/rest/v1/positions`;
const headers = {
  apikey: serviceRoleKey,
  Authorization: `Bearer ${serviceRoleKey}`,
  "Content-Type": "application/json",
};

function makeTestMmsi() {
  const suffix = String(Date.now() % 1000000).padStart(6, "0");
  return `999${suffix}`;
}

const mmsi = process.env.TEST_MMSI || makeTestMmsi();
if (!/^\d{9}$/.test(mmsi)) {
  console.error("TEST_MMSI doit contenir exactement 9 chiffres.");
  process.exit(2);
}

const timestamp = new Date().toISOString();
const testRow = {
  mmsi,
  // Position de test dans la zone d’Abidjan ; elle n’est pas présentée comme réelle.
  lat: 5.27,
  lon: -4.01,
  sog: 8.4,
  cog: 245,
  src: "demo",
  provider: "supabase-api-test",
  port: "abidjan",
  ts: timestamp,
};

async function readError(response) {
  const body = await response.text();
  return body.replace(/\s+/g, " ").slice(0, 300);
}

async function request(path = "", options = {}) {
  const response = await fetch(`${restUrl}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });
  if (!response.ok) {
    const detail = await readError(response);
    throw new Error(`HTTP ${response.status}${detail ? ` — ${detail}` : ""}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

let insertedId = null;
let succeeded = false;

try {
  console.log(`Supabase : ${parsedUrl.hostname}`);
  console.log(`Test positions : insertion du MMSI ${mmsi}`);

  const inserted = await request("?select=id,mmsi,lat,lon,sog,cog,src,provider,port,ts", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(testRow),
  });

  const row = Array.isArray(inserted) ? inserted[0] : inserted;
  insertedId = row?.id ?? null;
  if (!row || row.mmsi !== mmsi || row.provider !== testRow.provider) {
    throw new Error("La réponse d’insertion ne contient pas la ligne attendue.");
  }
  console.log(`Insertion OK : id=${insertedId ?? "non retourné"}`);

  const query = new URLSearchParams({
    select: "id,mmsi,lat,lon,sog,cog,src,provider,port,ts",
    mmsi: `eq.${mmsi}`,
    provider: `eq.${testRow.provider}`,
    ts: `eq.${timestamp}`,
    limit: "1",
  });
  const verified = await request(`?${query.toString()}`, { method: "GET" });
  if (!Array.isArray(verified) || verified.length !== 1) {
    throw new Error(`Lecture de vérification inattendue : ${Array.isArray(verified) ? verified.length : "réponse non-tableau"} ligne(s).`);
  }
  console.log("Lecture de vérification OK : public.positions répond correctement.");
  succeeded = true;
} catch (error) {
  console.error(`Échec du test Supabase : ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  if (cleanup) {
    try {
      const query = new URLSearchParams({
        mmsi: `eq.${mmsi}`,
        provider: `eq.${testRow.provider}`,
        ts: `eq.${timestamp}`,
      });
      await request(`?${query.toString()}`, { method: "DELETE" });
      console.log("Nettoyage OK : ligne de test supprimée.");
    } catch (error) {
      console.error(`Nettoyage impossible : ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  } else {
    console.log("CLEANUP=false : la ligne de test est conservée volontairement.");
  }
}

if (succeeded && process.exitCode !== 1) {
  console.log("Test Supabase terminé avec succès.");
}
