/**
 * Uploads the call list (data/call-rate.local.json) to the private Supabase Storage bucket the live /call-rate page reads.
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/call-rate/push.ts
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Snapshot } from "../../src/features/call-rate/domain";
import { CALL_RATE_LOCAL_FILE, uploadCallRate } from "../../src/features/call-rate/storage";
import { readEnv } from "../../src/lib/env";

async function main() {
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (use --env-file=.env.local).");
  const json = await readFile(join(process.cwd(), "data", CALL_RATE_LOCAL_FILE), "utf8");
  const parsed = JSON.parse(json) as Partial<Snapshot>;
  if (!parsed.readAt || !parsed.calls?.length || !parsed.bookings) throw new Error(`${CALL_RATE_LOCAL_FILE} does not look like the call list.`);
  await uploadCallRate(createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }), json);
  console.log(`Uploaded ${parsed.calls.length} calls, read ${parsed.readAt}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
