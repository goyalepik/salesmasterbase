// The public repo never holds the sales numbers. Localhost reads every data/geo-*.local.json (one per month); the live site
// reads the copies in the private Supabase Storage bucket "mis", uploaded with scripts/geo/push.ts.

import "server-only";

import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { MONTHS, fileKey, newestFirst } from "@/lib/months";
import type { GeoSnapshot } from "./domain";

export const GEO_BUCKET = "mis";
/** November was uploaded as geo-latest.json, before there was a second month. */
const FIRST_MONTH = "November 2026";
export const geoFile = (month: string) => (month === FIRST_MONTH ? "geo-latest.json" : `geo-${fileKey(month)}.json`);

export async function uploadGeo(db: SupabaseClient, json: string, file: string): Promise<void> {
  const { error: missing } = await db.storage.getBucket(GEO_BUCKET);
  if (missing) {
    const { error } = await db.storage.createBucket(GEO_BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(`Could not create the "${GEO_BUCKET}" bucket: ${error.message}`);
  }
  const { error } = await db.storage.from(GEO_BUCKET).upload(file, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${file}: ${error.message}`);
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

async function localGeos(): Promise<GeoSnapshot[]> {
  const dir = join(process.cwd(), "data");
  try {
    const files = (await readdir(dir)).filter((f) => /^geo-.*\.local\.json$/.test(f));
    return await Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, f), "utf8")) as GeoSnapshot));
  } catch {
    return [];
  }
}

export type LoadedGeo = { snaps: GeoSnapshot[]; problem: string | null };

/** Every month there is, newest first. */
export const loadGeo = cache(async (): Promise<LoadedGeo> => {
  const local = await localGeos();
  if (local.length) return { snaps: newestFirst(local), problem: null };
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snaps: [], problem: "This site has no Supabase keys, so it cannot fetch the sales map." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const snaps = await Promise.all(MONTHS.map(async (month) => { const { data } = await db.storage.from(GEO_BUCKET).download(geoFile(month)); return data ? (JSON.parse(await data.text()) as GeoSnapshot) : null; }));
    const found = snaps.filter((x) => x !== null);
    return { snaps: newestFirst(found), problem: found.length ? null : "The sales map has not been uploaded yet." };
  } catch (error) {
    log("error", "geo_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snaps: [], problem: "Could not read the sales map from Supabase." };
  }
});
