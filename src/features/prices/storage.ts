// The public repo never holds this comparison. Localhost reads data/price-gap.local.json; the live site reads the copy in the
// private Supabase Storage bucket "mis", uploaded with scripts/prices/push.ts.

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import type { Snapshot } from "./domain";

const BUCKET = "mis", FILE = "price-gap.json";
export const PRICES_LOCAL_FILE = "price-gap.local.json";

export async function uploadPrices(db: SupabaseClient, json: string): Promise<void> {
  const { error } = await db.storage.from(BUCKET).upload(FILE, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${FILE}: ${error.message}`);
}

export type LoadedPrices = { snapshot: Snapshot | null; problem: string | null };

export const loadPrices = cache(async (): Promise<LoadedPrices> => {
  try {
    return { snapshot: JSON.parse(await readFile(join(process.cwd(), "data", PRICES_LOCAL_FILE), "utf8")) as Snapshot, problem: null };
  } catch {
    // Not on this computer: read the stored copy.
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snapshot: null, problem: "The price list is not on this computer." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.storage.from(BUCKET).download(FILE);
    if (error || !data) return { snapshot: null, problem: "The price list has not been uploaded yet." };
    return { snapshot: JSON.parse(await data.text()) as Snapshot, problem: null };
  } catch (error) {
    log("error", "prices_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snapshot: null, problem: "Could not read the price list from Supabase." };
  }
});
