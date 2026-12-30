"use server";

import { refresh } from "next/cache";
import { CALL_ROSTER_SETTING } from "@/features/call-rate/storage";
import { readRoster } from "@/features/call-rate/roster-file";
import { saveSetting } from "@/lib/app-setting";
import type { ActionResult } from "@/lib/ops-ui/action-result";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";

/** Replaces the CDE roster behind the hourly report with an uploaded workbook. */
export async function saveRosterAction(form: FormData): Promise<ActionResult> {
  if (!(await canOpenFounderPages())) return { ok: false, message: "Only founders and admins can change the roster." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".xlsx")) return { ok: false, message: "Choose the roster as an .xlsx file." };
  if (file.size > 4_000_000) return { ok: false, message: "This file is over 4 MB." };
  let roster;
  try {
    roster = await readRoster(await file.arrayBuffer(), file.name, new Date());
  } catch (error) {
    return { ok: false, message: error instanceof Error && error.message.startsWith("This file") ? error.message : "Could not read this file. Download the roster again as .xlsx." };
  }
  try {
    await saveSetting(CALL_ROSTER_SETTING, roster);
  } catch {
    return { ok: false, message: "Couldn't save. Try again in a minute." };
  }
  refresh();
  const days = Object.keys(roster.log).length;
  return { ok: true, message: `Roster saved: ${roster.cdes.length} CDEs${days ? ` and ${days} days of logins` : ". It has no login log, so usual shifts are used"}.` };
}
