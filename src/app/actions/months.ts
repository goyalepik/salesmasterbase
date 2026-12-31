"use server";

import { refresh } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { geoFile, uploadGeo } from "@/features/geo/storage";
import { ismFile, uploadIsm } from "@/features/ism/storage";
import { readEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { readMonthFile, type MonthFile } from "@/lib/month-file";
import type { ActionResult } from "@/lib/ops-ui/action-result";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";

const PAGE = { monitor: "Sales Monitoring", map: "Sales Map" };

/** Saves month files (Sales Monitoring, Sales Map) into the site's private storage. All are checked before any is saved. */
export async function saveMonthsAction(form: FormData): Promise<ActionResult> {
  if (!(await canOpenFounderPages())) return { ok: false, message: "Only founders and admins can add a month." };
  const files = form.getAll("file").filter((f) => f instanceof File);
  if (!files.length || files.length > 6) return { ok: false, message: "Choose the month files." };
  if (files.reduce((t, f) => t + f.size, 0) > 4_000_000) return { ok: false, message: "These files are over 4 MB together. Add them one by one." };
  const ready: { file: MonthFile; json: string }[] = [];
  for (const f of files) {
    const json = await f.text(), file = readMonthFile(json);
    if (typeof file === "string") return { ok: false, message: `${f.name} ${file}. Nothing was saved.` };
    ready.push({ file, json });
  }
  const env = readEnv();
  if (!env.supabaseUrl || !env.serviceRoleKey) return { ok: false, message: "The files are fine, but this copy of the site has no storage. Add them on the live site." };
  const db = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    for (const { file, json } of ready) await (file.kind === "monitor" ? uploadIsm(db, json, ismFile(file.month)) : uploadGeo(db, json, geoFile(file.month)));
  } catch (error) {
    log("error", "month_upload_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { ok: false, message: "Couldn't save. Try again in a minute." };
  }
  refresh();
  return { ok: true, message: `Saved: ${ready.map(({ file }) => `${file.month}, ${PAGE[file.kind]}`).join("; ")}.` };
}
