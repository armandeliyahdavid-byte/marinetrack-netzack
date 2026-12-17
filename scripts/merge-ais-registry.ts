import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const REGISTER_FILE = process.env.REGISTER_FILE ?? "supabase/port-register.json";
const LOOKBACK_HOURS = Number(process.env.AIS_LOOKBACK_HOURS ?? 48);
const DRY_RUN = process.env.DRY_RUN === "1";

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis côté serveur.");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type RegisterRow = {
  mmsi: string;
  vessel_name: string;
  state: "moored" | "anchored" | "expected";
  eta?: string;
};

type AisRow = {
  mmsi: string;
  ship_name: string | null;
  latitude: number;
  longitude: number;
  sog: number | null;
  cog: number | null;
  vessel_type: string | null;
  received_at: string;
  port: "abidjan" | "pointe-noire" | "san-pedro" | "offshore" | null;
  provider: string | null;
  is_demo: boolean | null;
};

function assertMmsi(mmsi: string) {
  return /^\d{9}$/.test(mmsi);
}

async function loadRegister(): Promise<RegisterRow[]> {
  const raw = JSON.parse(await readFile(REGISTER_FILE, "utf8")) as unknown;
  if (!Array.isArray(raw)) throw new Error(`${REGISTER_FILE} doit contenir un tableau JSON.`);
  return raw.filter((row): row is RegisterRow => {
    const item = row as Partial<RegisterRow>;
    return typeof item.mmsi === "string" && assertMmsi(item.mmsi) &&
      typeof item.vessel_name === "string" &&
      (item.state === "moored" || item.state === "anchored" || item.state === "expected");
  });
}

async function loadLatestAis(mmsiList: string[]) {
  if (!mmsiList.length) return new Map<string, AisRow>();
  const since = new Date(Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000).toISOString();
  const buildQuery = (columns: string) => supabase
    .from("ais_positions")
    .select(columns)
    .in("mmsi", mmsiList)
    .eq("is_demo", false)
    .in("provider", ["aisstream", "vesselapi", "kpler", "aishub", "openwaters"])
    .gte("received_at", since)
    .order("received_at", { ascending: false })
    .limit(5000);
  let { data, error } = await buildQuery("mmsi,ship_name,latitude,longitude,sog,cog,vessel_type,received_at,port,provider,is_demo");
  if (error?.code === "42703") {
    const fallback = await buildQuery("mmsi,ship_name,latitude,longitude,sog,cog,received_at,provider,is_demo");
    data = fallback.data as unknown as typeof data;
    error = fallback.error;
  }
  if (error) throw new Error(`Lecture ais_positions échouée: ${error.message}`);
  const latest = new Map<string, AisRow>();
  for (const row of (data ?? []) as unknown as AisRow[]) {
    if (!latest.has(row.mmsi)) latest.set(row.mmsi, row);
  }
  return latest;
}

async function main() {
  const register = await loadRegister();
  const latestAis = await loadLatestAis(register.map((row) => row.mmsi));
  const merged = register.map((expected) => {
    const ais = latestAis.get(expected.mmsi);
    return {
      mmsi: expected.mmsi,
      vessel_name: ais?.ship_name?.trim() || expected.vessel_name,
      state: expected.state,
      ...(expected.eta ? { eta: expected.eta } : {}),
      source: "register",
      ais_confirmed: Boolean(ais),
      last_ais_at: ais?.received_at ?? null,
      last_ais_lat: ais?.latitude ?? null,
      last_ais_lon: ais?.longitude ?? null,
      last_ais_sog: ais?.sog ?? null,
      last_ais_cog: ais?.cog ?? null,
      last_ais_port: ais?.port ?? null,
      last_ais_vessel_type: ais?.vessel_type ?? null,
      updated_at: new Date().toISOString(),
    };
  });

  console.table(merged.map((row) => ({
    mmsi: row.mmsi,
    name: row.vessel_name,
    ais: row.ais_confirmed ? "confirmé" : "attendu",
    type: row.last_ais_vessel_type ?? "inconnu",
    port: row.last_ais_port ?? "inconnu",
    lastAis: row.last_ais_at ?? "aucune position",
  })));

  if (DRY_RUN) {
    console.log(`DRY_RUN=1 : ${merged.length} ligne(s) préparée(s), aucune écriture Supabase.`);
    return;
  }

  const { error } = await supabase.from("vessel_registry").upsert(merged, { onConflict: "mmsi" });
  if (error) throw new Error(`Écriture vessel_registry échouée: ${error.message}`);
  console.log(`Fusion terminée : ${merged.length} ligne(s), ${merged.filter((row) => row.ais_confirmed).length} confirmée(s) par AIS.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
