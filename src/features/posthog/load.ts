import "server-only";

import { log } from "@/lib/log";
import { fullDays, readDaily, readOutcomes, readProducts, readSearches, readSplits, readSteps, type Analysis, type Period } from "./domain";
import { readDrill, whereFor, type Drill, type Look } from "./drill";
import * as q from "./queries";
import { readWhy, type Answers, type Why } from "./why";
import * as w from "./why-queries";

// Reads PostHog with a personal API key that stays on the server. Read-only: the only call is /query.
// There is no sample data: without a working key the page says what is missing.

export type Loaded = { analysis: Analysis | null; readAt: number | null; problem: string | null };

const KEEP_MS = 15 * 60_000;
const kept = new Map<string, { analysis: Analysis; readAt: number }>();
const reading = new Map<string, Promise<Analysis>>();

class PostHogProblem extends Error {}

const setting = (...names: string[]) => names.map((n) => process.env[n]?.trim()).find(Boolean) ?? null;
type Access = { key: string; project: string; host: string };

async function ask({ key, project, host }: Access, name: string, query: q.Query): Promise<unknown> {
  const send = () => fetch(`${host}/api/projects/${encodeURIComponent(project)}/query/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: `epik_${name}`, query }),
    cache: "no-store",
    signal: AbortSignal.timeout(50_000),
  });
  // One more try when the connection itself drops.
  const response = await send().catch(send);
  if (response.status === 401) throw new PostHogProblem("PostHog did not accept the key. Make a new personal API key and replace it.");
  if (response.status === 403) throw new PostHogProblem("The PostHog key needs the “Query: Read” permission for this project.");
  if (response.status === 429) throw new PostHogProblem("PostHog is busy. Try again in a minute.");
  if (!response.ok) {
    log("error", "posthog_query_failed", { name, status: response.status, detail: (await response.text()).slice(0, 300) });
    throw new PostHogProblem(`PostHog could not answer (${name}, ${response.status}).`);
  }
  const body = (await response.json()) as { results?: unknown };
  if (!Array.isArray(body.results)) throw new PostHogProblem(`PostHog sent no answer (${name}).`);
  return body.results;
}

/** Three at a time: PostHog allows only a few queries at once. */
async function askAll<N extends string>(access: Access, questions: Record<N, q.Query>): Promise<Record<N, unknown>> {
  const answers = {} as Record<N, unknown>, queue = Object.keys(questions) as N[];
  await Promise.all([0, 1, 2].map(async () => { for (let n = queue.shift(); n; n = queue.shift()) answers[n] = await ask(access, n, questions[n]); }));
  return answers;
}

async function read(access: Access, days: Period, now: Date): Promise<Analysis> {
  const d = fullDays(days, now);
  const questions = {
    main: q.mainFunnel(d), before: q.mainFunnel(fullDays(days, now, 1)), source: q.sourceFunnel(d), device: q.deviceFunnel(d), checkout: q.checkoutFunnel(d), calls: q.callFunnel(d),
    login: q.loginFunnel(d), callers: q.callerFunnel(d), daily: q.dailyTrend(d), products: q.productSql(d), searches: q.searchSql(d), outcomes: q.outcomeSql(d),
  };
  const answers = await askAll(access, questions);

  const link = (n: keyof typeof questions) => q.posthogLink(access.host, access.project, questions[n]);
  const three = ["Visited", "Added to cart", "Bought"];
  return {
    main: readSteps(answers.main, three), before: readSteps(answers.before, three), sources: readSplits(answers.source), devices: readSplits(answers.device),
    checkout: readSteps(answers.checkout, ["Tapped Buy now", "Opened checkout", "Pressed pay", "Paid"]), calls: readSteps(answers.calls, ["Tapped call", "It rang", "Answered"]),
    login: readSteps(answers.login, ["Asked to log in", "It rang"]), callers: readSteps(answers.callers, ["Had a call", "Bought"]),
    daily: readDaily(answers.daily), products: readProducts(answers.products), searches: readSearches(answers.searches), outcomes: readOutcomes(answers.outcomes),
    links: { main: link("main"), source: link("source"), device: link("device"), checkout: link("checkout"), calls: link("calls"), login: link("login"), callers: link("callers"), daily: link("daily"), products: link("products"), searches: link("searches"), outcomes: link("outcomes") },
  };
}

function connect(): Access | string {
  const key = setting("POSTHOG_PERSONAL_API_KEY", "POSTHOG_API_KEY"), project = setting("POSTHOG_PROJECT_ID");
  if (!key || !project) return "PostHog is not connected here. Add POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID to the settings.";
  if (key.startsWith("phc_")) return "This is PostHog's website key (phc_), which can only send data. Reading needs a personal API key (phx_).";
  return { key, project, host: (setting("POSTHOG_HOST") ?? "https://us.posthog.com").replace(/\/$/, "") };
}

export async function loadAnalysis(days: Period): Promise<Loaded> {
  const access = connect();
  if (typeof access === "string") return { analysis: null, readAt: null, problem: access };

  const now = new Date(), slot = `${days}:${fullDays(days, now).to}`;
  const have = kept.get(slot);
  if (have && Date.now() - have.readAt < KEEP_MS) return { ...have, problem: null };
  try {
    const job = reading.get(slot) ?? read(access, days, now).finally(() => reading.delete(slot));
    reading.set(slot, job);
    const fresh = { analysis: await job, readAt: Date.now() };
    kept.set(slot, fresh);
    return { ...fresh, problem: null };
  } catch (error) {
    const problem = error instanceof PostHogProblem ? error.message : "PostHog did not answer in time. Refresh in a minute.";
    if (!(error instanceof PostHogProblem)) log("error", "posthog_load_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { analysis: have?.analysis ?? null, readAt: have?.readAt ?? null, problem };
  }
}

/** One question from another page. Throws when PostHog is not connected or does not answer. */
export async function askPostHog(name: string, query: q.Query): Promise<unknown> {
  const access = connect();
  if (typeof access === "string") throw new PostHogProblem(access);
  return ask(access, name, query);
}

const details = new Map<string, { drill: Drill; at: number }>();
/** The detail behind one number, asked when it is tapped and kept as long as the page's own numbers. */
export async function loadDrill(look: Look, days: Period): Promise<{ drill: Drill | null; problem: string | null }> {
  const access = connect();
  if (typeof access === "string") return { drill: null, problem: access };
  const { analysis, problem } = await loadAnalysis(days);
  if (!analysis) return { drill: null, problem };
  const d = fullDays(days, new Date()), found = whereFor(look, analysis, d);
  if (!found) return { drill: null, problem: "There is no detail for this one." };
  const slot = JSON.stringify([d, look]), have = details.get(slot);
  if (have && Date.now() - have.at < KEEP_MS) return { drill: have.drill, problem: null };
  try {
    const question = q.drillSql(found.days, found.where);
    const [parts, opened] = await Promise.all([ask(access, "drill", question), ask(access, "opened", q.openedSql(found.days, found.where))]);
    const drill = readDrill(parts, opened, look, q.posthogLink(access.host, access.project, question));
    if (details.size >= 200) details.delete(details.keys().next().value!);
    details.set(slot, { drill, at: Date.now() });
    return { drill, problem: null };
  } catch (error) {
    if (!(error instanceof PostHogProblem)) log("error", "posthog_drill_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { drill: null, problem: error instanceof PostHogProblem ? error.message : "PostHog did not answer in time. Try again in a minute." };
  }
}

const reasons = new Map<string, { why: Why; readAt: number }>(), thinking = new Map<string, Promise<Why>>();
/** Why people leave: its own read, so the other tabs do not wait for it. */
export async function loadWhy(days: Period): Promise<{ why: Why | null; readAt: number | null; problem: string | null }> {
  const access = connect();
  if (typeof access === "string") return { why: null, readAt: null, problem: access };
  const d = fullDays(days, new Date()), slot = `${days}:${d.to}`, have = reasons.get(slot);
  if (have && Date.now() - have.readAt < KEEP_MS) return { ...have, problem: null };
  const questions: Record<keyof Answers, q.Query> = {
    furthest: w.furthestSql(d), numberBox: w.numberBoxSql(d), address: w.addressSql(d), change: w.checkoutChangeSql(), payment: w.paymentSql(d), landing: w.landingSql(d), homeAds: w.homeAdsSql(d), idle: w.idleSql(d),
    pace: w.paceSql(d), talk: w.talkSql(d), noCall: w.noCallSql(d), speed: w.speedSql(d), surprise: w.surpriseSql(d), soldOut: w.soldOutSql(d), price: w.priceSql(d),
  };
  try {
    const job = thinking.get(slot) ?? askAll(access, questions).then((answers) => readWhy(answers, Object.fromEntries(Object.entries(questions).map(([n, x]) => [n, q.posthogLink(access.host, access.project, x)])) as Record<keyof Answers, string>)).finally(() => thinking.delete(slot));
    thinking.set(slot, job);
    const fresh = { why: await job, readAt: Date.now() };
    reasons.set(slot, fresh);
    return { ...fresh, problem: null };
  } catch (error) {
    if (!(error instanceof PostHogProblem)) log("error", "posthog_why_failed", { error: error instanceof Error ? error.message : "unknown" });
    return { why: have?.why ?? null, readAt: have?.readAt ?? null, problem: error instanceof PostHogProblem ? error.message : "PostHog did not answer in time. Refresh in a minute." };
  }
}
