/**
 * Uploads the price comparison (data/price-gap.local.json) to the private Supabase Storage bucket the live /prices page reads.
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/prices/push.ts
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Snapshot } from "../../src/features/prices/domain";
import { PRICES_LOCAL_FILE, uploadPrices } from "../../src/features/prices/storage";
import { readEnv } from "../../src/lib/env";

async function main() {
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (use --env-file=.env.local).");
  const json = await readFile(join(process.cwd(), "data", PRICES_LOCAL_FILE), "utf8");
  const parsed = JSON.parse(json) as Partial<Snapshot>;
  if (!parsed.readOn || !parsed.products?.length) throw new Error(`${PRICES_LOCAL_FILE} does not look like the price list.`);
  await uploadPrices(createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }), json);
  console.log(`Uploaded ${parsed.products.length} products, prices of ${parsed.readOn}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
