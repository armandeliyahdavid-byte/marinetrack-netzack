import "dotenv/config";

type Position = { port: string | null; src: string | null; lat: number; lon: number; ts: string };
const PORTS = {
  abidjan: { south: 4.8, west: -4.8, north: 5.8, east: -3.2 },
  "pointe-noire": { south: -5.2, west: 11.4, north: -4.4, east: 12.4 },
} as const;

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variable manquante: ${name}`);
  return value;
}

async function queryPositions(url: string, key: string, since: string) {
  const endpoint = new URL(`${url.replace(/\/$/, "")}/rest/v1/positions`);
  endpoint.searchParams.set("select", "port,src,lat,lon,ts");
  endpoint.searchParams.set("ts", `gte.${since}`);
  endpoint.searchParams.set("order", "ts.desc");
  endpoint.searchParams.set("limit", "5000");
  const response = await fetch(endpoint, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!response.ok) throw new Error(`Supabase positions ${response.status}: ${await response.text()}`);
  return await response.json() as Position[];
}

function inBox(position: Position, box: typeof PORTS[keyof typeof PORTS]) {
  return position.lat >= box.south && position.lat <= box.north && position.lon >= box.west && position.lon <= box.east;
}

async function diagnose() {
  const url = required("SUPABASE_URL");
  const key = required("SUPABASE_SERVICE_ROLE_KEY");
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const rows = await queryPositions(url, key, since);
  const grouped = rows.reduce<Record<string, number>>((acc, row) => { const group = `${row.port || "NULL"}-${row.src || "NULL"}`; acc[group] = (acc[group] ?? 0) + 1; return acc; }, {});
  console.log("=== DIAGNOSTIC AIS ===\n");
  console.log("Positions par port/source (1h):");
  console.table(grouped);
  console.log(`\nPositions sans port tagué: ${rows.filter((row) => !row.port).length}`);
  const coordinates = rows.slice(0, 100);
  if (coordinates.length) {
    console.log("\nCoordonnées (100 dernières):");
    console.log(`  Lat: ${Math.min(...coordinates.map((row) => row.lat)).toFixed(4)} → ${Math.max(...coordinates.map((row) => row.lat)).toFixed(4)}`);
    console.log(`  Lon: ${Math.min(...coordinates.map((row) => row.lon)).toFixed(4)} → ${Math.max(...coordinates.map((row) => row.lon)).toFixed(4)}`);
  }
  console.log("\nPositions dans les BBOX ciblées (1h):");
  for (const [port, box] of Object.entries(PORTS)) {
    const filtered = rows.filter((row) => row.port === port && inBox(row, box));
    console.log(`  ${port}: ${filtered.length} trame(s), ${new Set(filtered.map((row) => row.port)).size} port tagué(s)`);
  }
  console.log("\n=== FIN DIAGNOSTIC ===");
}

diagnose().catch((error) => { console.error(`Diagnostic interrompu: ${error instanceof Error ? error.message : error}`); process.exitCode = 1; });
