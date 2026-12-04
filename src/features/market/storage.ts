// The public repo never holds the research. Localhost reads data/market-intel.local.json; the live site reads the copy in the
// private Supabase Storage bucket "mis", uploaded with scripts/market/push.ts.

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import type { Report } from "./domain";

export const MARKET_BUCKET = "mis";
export const MARKET_FILE = "market-intel.json";
export const MARKET_LOCAL_FILE = "market-intel.local.json";

export async function uploadMarket(db: SupabaseClient, json: string): Promise<void> {
  const { error: missing } = await db.storage.getBucket(MARKET_BUCKET);
  if (missing) {
    const { error } = await db.storage.createBucket(MARKET_BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(`Could not create the "${MARKET_BUCKET}" bucket: ${error.message}`);
  }
  const { error } = await db.storage.from(MARKET_BUCKET).upload(MARKET_FILE, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${MARKET_FILE}: ${error.message}`);
}

export type LoadedMarket = { report: Report | null; problem: string | null };

/** The copy on this computer when there is one, otherwise the one in Supabase Storage (what the live site shows). */
export const loadMarket = cache(async (): Promise<LoadedMarket> => {
  try {
    return { report: JSON.parse(await readFile(join(process.cwd(), "data", MARKET_LOCAL_FILE), "utf8")) as Report, problem: null };
  } catch {
    // Not on this computer: read the stored copy.
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { report: null, problem: "This site has no Supabase keys, so it cannot fetch the research." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.storage.from(MARKET_BUCKET).download(MARKET_FILE);
    if (error || !data) return { report: null, problem: "The research has not been uploaded yet." };
    return { report: JSON.parse(await data.text()) as Report, problem: null };
  } catch (error) {
    log("error", "market_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { report: null, problem: "Could not read the research from Supabase." };
  }
});
