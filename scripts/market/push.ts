/**
 * Uploads the Market Intel report (data/market-intel.local.json, built by scripts/market/build.py) to the private
 * Supabase Storage bucket, which is what the live /market page shows. The research never goes into git (the repo is public).
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/market/push.ts
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { MARKET_LOCAL_FILE, uploadMarket } from "../../src/features/market/storage";
import { readEnv } from "../../src/lib/env";

async function main() {
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (use --env-file=.env.local).");
  const json = await readFile(join(process.cwd(), "data", MARKET_LOCAL_FILE), "utf8");
  const parsed = JSON.parse(json) as { edition?: string; categories?: unknown[]; sources?: unknown[] };
  if (!parsed.edition || !Array.isArray(parsed.categories)) throw new Error(`${MARKET_LOCAL_FILE} does not look like the report.`);
  const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  await uploadMarket(db, json);
  console.log(`Uploaded the ${parsed.edition} edition: ${parsed.categories.length} categories, ${parsed.sources?.length ?? 0} sources (${Math.round(json.length / 1024)} KB).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
