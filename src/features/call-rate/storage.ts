// The public repo never holds this list, because it has shoppers' phone numbers. Localhost reads data/call-rate.local.json; the live site reads the copy in the
// private Supabase Storage bucket "mis", uploaded with scripts/call-rate/push.ts.

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { askPostHog } from "@/features/posthog/load";
import { liveCallsSql, readLiveCalls, sameNames } from "./live";
import { isAnswered, teamPhones, toRequests, type Booking, type Call, type Request, type Snapshot } from "./domain";

const BUCKET = "mis", FILE = "call-rate.json";
export const CALL_RATE_LOCAL_FILE = "call-rate.local.json";

export async function uploadCallRate(db: SupabaseClient, json: string): Promise<void> {
  const { error } = await db.storage.from(BUCKET).upload(FILE, json, { upsert: true, contentType: "application/json", cacheControl: "300" });
  if (error) throw new Error(`Could not upload ${FILE}: ${error.message}`);
}

/** What the page needs: grouped requests, and single calls only where they were answered. */
export type CallRateData = { /** The end of what is shown. */ readAt: string; /** When the Cockpit list was read. */ cockpitAt: string; /** False when PostHog did not answer, so nothing after cockpitAt is shown. */ live: boolean; requests: Request[]; answered: Call[]; bookings: Booking[]; team: ReturnType<typeof teamPhones> };
const FRESH_MS = 15 * 60_000;
let kept: { from: string; at: number; calls: Call[] } | null = null;
/** Every call since the Cockpit list was read, asked again at most every 15 minutes. */
async function since(readAt: string): Promise<{ at: number; calls: Call[] } | null> {
  if (kept?.from === readAt && Date.now() - kept.at < FRESH_MS) return kept;
  try {
    const at = Date.now();
    kept = { from: readAt, at, calls: readLiveCalls(await askPostHog("call_rate", liveCallsSql(Date.parse(readAt))), at) };
    return kept;
  } catch (error) {
    log("error", "call_rate_live_failed", { error: error instanceof Error ? error.message : "unknown" });
    return kept?.from === readAt ? kept : null;
  }
}
async function shape(old: Snapshot): Promise<CallRateData> {
  const now = await since(old.readAt), s = now ? { ...old, calls: [...old.calls, ...sameNames(now.calls, old.calls)] } : old;
  return { readAt: now ? new Date(now.at).toISOString() : old.readAt, cockpitAt: old.readAt, live: Boolean(now), requests: toRequests(s.calls), answered: s.calls.filter(isAnswered), bookings: s.bookings, team: teamPhones(s.calls) };
}

export type LoadedCallRate = { snapshot: CallRateData | null; problem: string | null };

export const loadCallRate = cache(async (): Promise<LoadedCallRate> => {
  try {
    return { snapshot: await shape(JSON.parse(await readFile(join(process.cwd(), "data", CALL_RATE_LOCAL_FILE), "utf8")) as Snapshot), problem: null };
  } catch {
    // Not on this computer: read the stored copy.
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { snapshot: null, problem: "The call list is not on this computer." };
  try {
    const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.storage.from(BUCKET).download(FILE);
    if (error || !data) return { snapshot: null, problem: "The call list has not been uploaded yet." };
    return { snapshot: await shape(JSON.parse(await data.text()) as Snapshot), problem: null };
  } catch (error) {
    log("error", "call_rate_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { snapshot: null, problem: "Could not read the call list from Supabase." };
  }
});
