// The public repo never holds these numbers. Localhost reads data/ism-nov26.local.json; the live site reads the copy in the
// private Supabase Storage bucket "mis", uploaded with scripts/ism/push.ts.

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import type { Snapshot } from "./domain";

export const ISM_BUCKET = "mis";
export const ISM_FILE = "ism-nov26.json";
export const ISM_LOCAL_FILE = "ism-nov26.local.json";

export async function uploadIsm(db: SupabaseClient, json: string): Promise<void> {
  const { error: missing } = await db.storage.getBucket(ISM_BUCKET);
  if (missing) {
    const { error } = await db.storage.createBucket(ISM_BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(`Could not create the "${ISM_BUCKET}" bucket: ${error.message}`);
  }
  const { error } = await db.storage.from(ISM_BUCKET).upload(ISM_FILE, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${ISM_FILE}: ${error.message}`);
}

export type LoadedIsm = { snap: Snapshot | null; problem: string | null };

/** The copy on this computer when there is one, otherwise the one in Supabase Storage (what the live site shows). */
export const loadIsm = cache(async (): Promise<LoadedIsm> => {
  try {
    return { snap: JSON.parse(await readFile(join(process.cwd(), "data", ISM_LOCAL_FILE), "utf8")) as Snapshot, problem: null };
  } catch {
    // Not on this computer: read the stored copy.
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snap: null, problem: "This site has no Supabase keys, so it cannot fetch the numbers." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.storage.from(ISM_BUCKET).download(ISM_FILE);
    if (error || !data) return { snap: null, problem: "The November numbers have not been uploaded yet." };
    return { snap: JSON.parse(await data.text()) as Snapshot, problem: null };
  } catch (error) {
    log("error", "ism_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snap: null, problem: "Could not read the numbers from Supabase." };
  }
});
