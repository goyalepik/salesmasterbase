"use server";

import { readPeriod } from "@/features/posthog/domain";
import type { Drill, Look } from "@/features/posthog/drill";
import { loadDrill } from "@/features/posthog/load";
import { canOpenFounderPages } from "@/lib/ops-ui/actor";

/** The detail behind one number on PostHog Analysis. Read only. Founders and admins, like the page. */
export async function openPostHogDetail(look: Look, days: number): Promise<{ drill: Drill | null; problem: string | null }> {
  if (!(await canOpenFounderPages())) return { drill: null, problem: "Only founders and admins can open this." };
  return loadDrill(look, readPeriod(String(days)));
}
