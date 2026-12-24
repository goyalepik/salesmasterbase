"use server";

import { CHOICES_KEY, choiceKey, type Choices, type Store } from "@/features/prices/domain";
import { loadPrices } from "@/features/prices/storage";
import { readSetting, saveSetting } from "@/lib/app-setting";
import { log } from "@/lib/log";
import { actorName, canOpenFounderPages } from "@/lib/ops-ui/actor";

/** Saves "same product" or "not the same" for one listing; null takes the answer back. Founders and admins, like the page. */
export async function savePriceMatch(id: string, store: Store, url: string, same: boolean | null): Promise<{ choices: Choices | null; problem: string | null }> {
  if (!(await canOpenFounderPages())) return { choices: null, problem: "Only founders and admins can change this." };
  const { snapshot } = await loadPrices(), key = choiceKey(id, store, url);
  const known = snapshot?.products.some((p) => p.id === id && p.offers.some((o) => choiceKey(id, o.store, o.url) === key)) || snapshot?.review?.some((r) => choiceKey(r.id, r.store, r.theirUrl) === key);
  if (!known) return { choices: null, problem: "This listing is no longer in the price list. Refresh the page." };
  try {
    const choices = { ...((await readSetting<Choices>(CHOICES_KEY)) ?? {}) };
    if (same === null) delete choices[key]; else choices[key] = { same, by: await actorName(), at: new Date().toISOString() };
    await saveSetting(CHOICES_KEY, choices);
    return { choices, problem: null };
  } catch (error) {
    log("error", "price_match_save_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { choices: null, problem: "Could not save that. Try again." };
  }
}
