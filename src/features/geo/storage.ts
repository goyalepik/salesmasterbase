// The public repo never holds the sales numbers. Localhost reads data/geo-latest.local.json (or the newest
// data/geo-*.local.json); the live site reads the copy in the private Supabase Storage bucket "mis", uploaded with
// scripts/geo/push.ts.

import "server-only";

import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import type { GeoSnapshot } from "./domain";

export const GEO_BUCKET = "mis";
export const GEO_FILE = "geo-latest.json";

export async function uploadGeo(db: SupabaseClient, json: string): Promise<void> {
  const { error: missing } = await db.storage.getBucket(GEO_BUCKET);
  if (missing) {
    const { error } = await db.storage.createBucket(GEO_BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(`Could not create the "${GEO_BUCKET}" bucket: ${error.message}`);
  }
  const { error } = await db.storage.from(GEO_BUCKET).upload(GEO_FILE, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${GEO_FILE}: ${error.message}`);
}

/** The newest data/geo-*.local.json on this computer, if any. */
export async function newestLocalGeo(): Promise<string | null> {
  const dir = join(process.cwd(), "data");
  try {
    const files = (await readdir(dir)).filter((f) => /^geo-.*\.local\.json$/.test(f));
    if (!files.length) return null;
    const dated = await Promise.all(files.map(async (f) => ({ f, t: (await stat(join(dir, f))).mtimeMs })));
    dated.sort((a, b) => b.t - a.t);
    return join(dir, dated[0].f);
  } catch {
    return null;
  }
}

export type LoadedGeo = { snap: GeoSnapshot | null; problem: string | null };

export const loadGeo = cache(async (): Promise<LoadedGeo> => {
  const local = await newestLocalGeo();
  if (local) {
    try {
      return { snap: JSON.parse(await readFile(local, "utf8")) as GeoSnapshot, problem: null };
    } catch {
      // Fall through to the stored copy.
    }
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snap: null, problem: "This site has no Supabase keys, so it cannot fetch the sales map." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.storage.from(GEO_BUCKET).download(GEO_FILE);
    if (error || !data) return { snap: null, problem: "The sales map has not been uploaded yet." };
    return { snap: JSON.parse(await data.text()) as GeoSnapshot, problem: null };
  } catch (error) {
    log("error", "geo_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snap: null, problem: "Could not read the sales map from Supabase." };
  }
});
