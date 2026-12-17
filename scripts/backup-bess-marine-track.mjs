#!/usr/bin/env node
import "dotenv/config";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const supabaseUrl = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_API_KEY ?? "";
const backupRoot = path.resolve(process.env.BACKUP_DIR ?? "./backups");
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const outputDir = path.join(backupRoot, `bess-marine-track-${runId}`);
const pageSize = Math.min(Math.max(Number(process.env.BACKUP_PAGE_SIZE ?? 1000), 100), 5000);
const tables = (process.env.BACKUP_TABLES ?? "navires,ais_positions,maritime_alerts,ai_risk_reports")
  .split(",").map((table) => table.trim()).filter(Boolean);

if (!supabaseUrl || !supabaseKey) {
  console.error("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis.");
  process.exit(2);
}

function safeTableName(table) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(table)) throw new Error(`Nom de table invalide: ${table}`);
  return table;
}

async function fetchPage(table, offset) {
  const url = new URL(`${supabaseUrl}/rest/v1/${safeTableName(table)}`);
  url.searchParams.set("select", "*");
  url.searchParams.set("limit", String(pageSize));
  const response = await fetch(url, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      Range: `${offset}-${offset + pageSize - 1}`,
      Prefer: "count=exact",
    },
  });
  const body = await response.text();
  if (response.status === 404) return { missing: true, rows: [] };
  if (!response.ok) throw new Error(`${table}: HTTP ${response.status} — ${body.replace(/\s+/g, " ").slice(0, 240)}`);
  let rows;
  try { rows = JSON.parse(body); } catch { throw new Error(`${table}: réponse JSON invalide`); }
  if (!Array.isArray(rows)) throw new Error(`${table}: réponse inattendue`);
  return { missing: false, rows };
}

async function exportTable(table) {
  const filePath = path.join(outputDir, `${table}.ndjson.gz`);
  const output = createWriteStream(filePath, { mode: 0o600 });
  const gzip = createGzip({ level: 9 });
  const chunks = [];
  let offset = 0;
  let count = 0;
  let missing = false;

  const source = new Readable({
    async read() {
      try {
        while (true) {
          const page = await fetchPage(table, offset);
          if (page.missing) { missing = true; break; }
          if (page.rows.length === 0) break;
          for (const row of page.rows) {
            this.push(JSON.stringify(row) + "\n");
            count += 1;
          }
          offset += page.rows.length;
          if (page.rows.length < pageSize) break;
        }
        this.push(null);
      } catch (error) {
        this.destroy(error);
      }
    },
  });

  await pipeline(source, gzip, output);
  return { table, file: path.basename(filePath), rows: count, missing, bytes: (await readFile(filePath)).byteLength };
}

async function uploadToS3(files, manifestPath) {
  if (!process.env.S3_BUCKET) return { uploaded: false, reason: "S3_BUCKET absent" };
  const client = new S3Client({
    region: process.env.AWS_REGION ?? "eu-west-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "1",
  });
  const prefix = (process.env.S3_PREFIX ?? "bess-marine-track").replace(/^\/+|\/+$/g, "");
  for (const file of [...files, { file: "manifest.json" }]) {
    const localPath = file.file === "manifest.json" ? manifestPath : path.join(outputDir, file.file);
    const body = await readFile(localPath);
    await client.send(new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: `${prefix}/${path.basename(outputDir)}/${path.basename(localPath)}`,
      Body: body,
      ContentType: file.file.endsWith(".json") ? "application/json" : "application/x-ndjson",
      ContentEncoding: file.file.endsWith(".gz") ? "gzip" : undefined,
      ServerSideEncryption: process.env.S3_SSE ?? "AES256",
    }));
  }
  return { uploaded: true, bucket: process.env.S3_BUCKET, prefix };
}

await mkdir(outputDir, { recursive: true, mode: 0o700 });
const results = [];
for (const table of tables) {
  try {
    const result = await exportTable(table);
    results.push(result);
    console.log(`${table}: ${result.missing ? "absente" : `${result.rows} ligne(s)`}`);
  } catch (error) {
    console.error(`${table}: échec non secret — ${error instanceof Error ? error.message : "erreur inconnue"}`);
    process.exitCode = 1;
  }
}

const manifest = {
  projectRef: new URL(supabaseUrl).hostname.split(".")[0],
  generatedAt: new Date().toISOString(),
  outputDir,
  tables: results,
  format: "NDJSON gzip, une ligne JSON par enregistrement",
  note: "Les tables absentes sont signalées et ignorées; aucune donnée n'est supprimée.",
};
const manifestPath = path.join(outputDir, "manifest.json");
await writeFile(manifestPath, JSON.stringify(manifest, null, 2), { mode: 0o600 });
const storage = await uploadToS3(results.filter((result) => !result.missing), manifestPath);
console.log(`MANIFEST=${manifestPath}`);
console.log(`EXTERNAL_STORAGE=${storage.uploaded ? `S3 ${storage.bucket}/${storage.prefix}` : storage.reason}`);
