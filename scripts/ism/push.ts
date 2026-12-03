/**
 * Uploads the Intelligent Sales Monitoring snapshot (data/ism-nov26.local.json) to the private Supabase Storage bucket,
 * which is what the live /monitor page shows. The numbers never go into git (the repo is public).
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/ism/push.ts
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { ISM_LOCAL_FILE, uploadIsm } from "../../src/features/ism/storage";
import { readEnv } from "../../src/lib/env";

async function main() {
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (use --env-file=.env.local).");
  const json = await readFile(join(process.cwd(), "data", ISM_LOCAL_FILE), "utf8");
  const parsed = JSON.parse(json) as { month?: string; lines?: unknown[] };
  if (!parsed.month || !Array.isArray(parsed.lines)) throw new Error(`${ISM_LOCAL_FILE} does not look like a snapshot.`);
  const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  await uploadIsm(db, json);
  console.log(`Uploaded ${parsed.month}: ${parsed.lines.length} lines (${Math.round(json.length / 1024)} KB).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
