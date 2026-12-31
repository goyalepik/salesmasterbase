/**
 * Uploads the newest Sales Map snapshot (data/geo-*.local.json, built by scripts/geo/build.py) to the private
 * Supabase Storage bucket, which is what the live /geo page shows. The numbers never go into git (the repo is public).
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/geo/push.ts
 */

import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { geoFile, newestLocalGeo, uploadGeo } from "../../src/features/geo/storage";
import { readEnv } from "../../src/lib/env";

async function main() {
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (use --env-file=.env.local).");
  const file = await newestLocalGeo();
  if (!file) throw new Error("No data/geo-*.local.json yet. Run scripts/geo/build.py first.");
  const json = await readFile(file, "utf8");
  const parsed = JSON.parse(json) as { month?: string; states?: unknown[]; cities?: unknown[] };
  if (!parsed.month || !Array.isArray(parsed.states) || !Array.isArray(parsed.cities)) throw new Error(`${file} does not look like a Sales Map snapshot.`);
  const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  await uploadGeo(db, json, geoFile(parsed.month));
  console.log(`Uploaded ${parsed.month} as ${geoFile(parsed.month)}: ${parsed.states.length} states, ${parsed.cities.length} cities (${Math.round(json.length / 1024)} KB).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
