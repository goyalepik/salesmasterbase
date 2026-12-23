// The public repo never holds this list, because it has shoppers' phone numbers. Localhost reads data/call-rate.local.json; the live site reads the copy in the
// private Supabase Storage bucket "mis", uploaded with scripts/call-rate/push.ts.

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { isAnswered, teamPhones, toRequests, type Booking, type Call, type Request, type Snapshot } from "./domain";

const BUCKET = "mis", FILE = "call-rate.json";
export const CALL_RATE_LOCAL_FILE = "call-rate.local.json";

export async function uploadCallRate(db: SupabaseClient, json: string): Promise<void> {
  const { error } = await db.storage.from(BUCKET).upload(FILE, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${FILE}: ${error.message}`);
}

/** What the page needs: grouped requests, and single calls only where they were answered. */
export type CallRateData = { readAt: string; requests: Request[]; answered: Call[]; bookings: Booking[]; team: ReturnType<typeof teamPhones> };
const shape = (s: Snapshot): CallRateData => ({ readAt: s.readAt, requests: toRequests(s.calls), answered: s.calls.filter(isAnswered), bookings: s.bookings, team: teamPhones(s.calls) });

export type LoadedCallRate = { snapshot: CallRateData | null; problem: string | null };

export const loadCallRate = cache(async (): Promise<LoadedCallRate> => {
  try {
    return { snapshot: shape(JSON.parse(await readFile(join(process.cwd(), "data", CALL_RATE_LOCAL_FILE), "utf8")) as Snapshot), problem: null };
  } catch {
    // Not on this computer: read the stored copy.
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snapshot: null, problem: "The call list is not on this computer." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.storage.from(BUCKET).download(FILE);
    if (error || !data) return { snapshot: null, problem: "The call list has not been uploaded yet." };
    return { snapshot: shape(JSON.parse(await data.text()) as Snapshot), problem: null };
  } catch (error) {
    log("error", "call_rate_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snapshot: null, problem: "Could not read the call list from Supabase." };
  }
});
