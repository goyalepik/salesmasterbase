// The public repo never holds these numbers. Localhost reads data/ism-<month>.local.json; the live site reads the copies in the
// private Supabase Storage bucket "mis", uploaded with scripts/ism/push.ts.

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { MONTHS, fileKey, newestFirst } from "@/lib/months";
import type { Snapshot } from "./domain";

export const ISM_BUCKET = "mis";
export const ismFile = (month: string) => `ism-${fileKey(month)}.json`;
export const ismLocalFile = (month: string) => `ism-${fileKey(month)}.local.json`;

export async function uploadIsm(db: SupabaseClient, json: string, file: string): Promise<void> {
  const { error: missing } = await db.storage.getBucket(ISM_BUCKET);
  if (missing) {
    const { error } = await db.storage.createBucket(ISM_BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(`Could not create the "${ISM_BUCKET}" bucket: ${error.message}`);
  }
  const { error } = await db.storage.from(ISM_BUCKET).upload(file, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${file}: ${error.message}`);
}

export type LoadedIsm = { snaps: Snapshot[]; problem: string | null };

/** Every month there is, newest first: the copies on this computer when there are any, otherwise the ones in Supabase Storage (what the live site shows). */
export const loadIsm = cache(async (): Promise<LoadedIsm> => {
  const local = await Promise.all(MONTHS.map(async (m) => { try { return JSON.parse(await readFile(join(process.cwd(), "data", ismLocalFile(m)), "utf8")) as Snapshot; } catch { return null; } }));
  const here = local.filter((x) => x !== null);
  if (here.length) return { snaps: newestFirst(here), problem: null };
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snaps: [], problem: "This site has no Supabase keys, so it cannot fetch the numbers." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const stored = await Promise.all(MONTHS.map(async (m) => { const { data } = await db.storage.from(ISM_BUCKET).download(ismFile(m)); return data ? (JSON.parse(await data.text()) as Snapshot) : null; }));
    const found = stored.filter((x) => x !== null);
    return { snaps: newestFirst(found), problem: found.length ? null : "The numbers have not been uploaded yet." };
  } catch (error) {
    log("error", "ism_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snaps: [], problem: "Could not read the numbers from Supabase." };
  }
});
