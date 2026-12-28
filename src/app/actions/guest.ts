"use server";

import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { saveSetting } from "@/lib/app-setting";
import { GUEST_SETTING, type GuestSetting } from "@/lib/guest";
import type { ActionResult } from "@/lib/ops-ui/action-result";
import { isAdmin } from "@/lib/ops-ui/actor";

/** Makes a guest code, replaces it, or turns it off. Everyone signed in with the old code is signed out. */
export async function guestCodeAction(form: FormData): Promise<ActionResult> {
  if (!(await isAdmin())) return { ok: false, message: "Only an admin can change the guest code." };
  const off = form.get("change") === "off";
  try {
    await saveSetting(GUEST_SETTING, { version: off ? null : randomBytes(6).toString("hex") } satisfies GuestSetting);
  } catch {
    return { ok: false, message: "Couldn't save. Try again in a minute." };
  }
  refresh();
  return { ok: true, message: off ? "The guest code is off." : "The new guest code is ready." };
}
