"use server";

import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { CALLS_MCP_SETTING, type CallsMcpSetting } from "@/features/call-rate/mcp";
import { readSetting, saveSetting } from "@/lib/app-setting";
import type { ActionResult } from "@/lib/ops-ui/action-result";
import { isAdmin } from "@/lib/ops-ui/actor";

const DONE: Record<string, string> = { new: "The new link is ready.", off: "The link is off.", show: "Full phone numbers are on.", hide: "Only the last 4 digits are shared now." };

/** Makes, replaces or turns off the call rate link for Claude, or changes how phone numbers show. */
export async function callsMcpAction(form: FormData): Promise<ActionResult> {
  if (!(await isAdmin())) return { ok: false, message: "Only an admin can change this link." };
  const change = String(form.get("change") ?? "");
  if (!DONE[change]) return { ok: false, message: "Nothing to change." };
  try {
    const old = await readSetting<CallsMcpSetting>(CALLS_MCP_SETTING);
    await saveSetting(CALLS_MCP_SETTING, {
      version: change === "new" ? randomBytes(6).toString("hex") : change === "off" ? null : old?.version ?? null,
      phones: change === "show" ? true : change === "hide" ? false : old?.phones ?? false,
    } satisfies CallsMcpSetting);
  } catch {
    return { ok: false, message: "Couldn't save. Try again in a minute." };
  }
  refresh();
  return { ok: true, message: DONE[change] };
}
