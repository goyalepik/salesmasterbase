/**
 * Reads prices for the Price Difference Analysis page.
 *
 *   npx tsx scripts/prices/run.ts own                  our own product pages (every size and price)
 *   npx tsx scripts/prices/run.ts vijay                Vijay Sales' whole catalogue
 *   npx tsx scripts/prices/run.ts flipkart --minutes 60  one Flipkart keyword page per product, most viewed first
 *   npx tsx scripts/prices/run.ts build                match them and update data/price-gap.local.json
 *
 * The first three can run at the same time; stop any of them and run it again to go on. What they read stays in data/raw/prices
 * (never in git). Only pages a shop's robots.txt leaves open are read, slowly, and a shop that refuses is left alone.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Snapshot } from "../../src/features/prices/domain";
import { bestMatch, searchesFor, words, type Listing, type Own } from "../../src/features/prices/match";
import { mergeScan, type Find } from "../../src/features/prices/merge";
import { flipkartListings, flipkartPage, ownPage, ownsOf, productPages, robotsAllow, vijaySalesListings, vijaySalesQuery, type OwnPage } from "../../src/features/prices/read";

const DIR = join(process.cwd(), "data", "raw", "prices"), SNAPSHOT = join(process.cwd(), "data", "price-gap.local.json");
const OWN_FILE = join(DIR, "own.jsonl"), VS_FILE = join(DIR, "vijay.jsonl"), FK_FILE = join(DIR, "flipkart.jsonl"), VIEWERS = join(DIR, "viewers.json"), BASE = join(DIR, "base.json");
const AGENT = "Mozilla/5.0 (compatible; price-check/1.0)";
const FRESH_MS = 20 * 3600_000;

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
class Refused extends Error {}

const get = (url: string, headers: Record<string, string> = {}) => fetch(url, { headers: { "user-agent": AGENT, "accept-language": "en-IN,en", ...headers }, signal: AbortSignal.timeout(30000) });
const lines = <T,>(file: string): T[] => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as T]; } catch { return []; } }) : []);
const fresh = (at: string) => Date.now() - Date.parse(at) < FRESH_MS;

async function robotsOf(origin: string): Promise<string> {
  const r = await get(`${origin}/robots.txt`);
  if (!r.ok && r.status !== 404) throw new Refused(`robots.txt answered ${r.status}`);
  return r.ok ? r.text() : "";
}
async function shopPage(url: string, robots: string, headers?: Record<string, string>): Promise<string> {
  const { pathname, search } = new URL(url);
  if (!robotsAllow(robots, pathname + search)) throw new Refused("its robots.txt does not allow this page");
  const r = await get(url, headers);
  if ([401, 403, 429, 503, 529].includes(r.status)) throw new Refused(`it answered ${r.status}`);
  if (!r.ok) throw new Error(`answered ${r.status}`);
  const body = await r.text();
  if (body.length < 60000 && /captcha|are you a human|verify you are|unusual traffic/i.test(body)) throw new Refused("it asked for a robot check");
  return body;
}

type OwnLine = { at: string; page: OwnPage | null; url: string };
async function readOwn() {
  const done = new Set(lines<OwnLine>(OWN_FILE).filter((l) => fresh(l.at)).map((l) => l.url));
  const all = productPages(await (await get("https://getepik.in/sitemap.xml")).text());
  if (!all.length) throw new Error("Our sitemap lists no product pages.");
  writeFileSync(join(DIR, "catalogue.json"), JSON.stringify(all.length));
  const seen = viewersOf(), todo = all.filter((u) => !done.has(u)).sort((a, b) => (seen.get(slugOf(b)) ?? 0) - (seen.get(slugOf(a)) ?? 0));
  console.log(`${all.length} product pages, ${todo.length} to read.`);
  let n = 0, bad = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let url = todo.shift(); url; url = todo.shift()) {
      try {
        const r = await get(url);
        if (r.ok) appendFileSync(OWN_FILE, `${JSON.stringify({ at: new Date().toISOString(), url, page: ownPage(await r.text(), url) } satisfies OwnLine)}\n`);
        else bad += 1;
        if (r.status >= 500 || r.status === 429) await sleep(5000);
      } catch { bad += 1; await sleep(2000); }
      if (++n % 250 === 0) console.log(`own: ${n} read, ${bad} failed, ${todo.length} left`);
    }
  }));
  console.log(`own: done, ${n} read, ${bad} failed`);
}

type VsLine = Listing & { at: string };
async function readVijay() {
  const site = "https://www.vijaysales.com", robots = await robotsOf(site);
  const map = await shopPage(`${site}/products-sitemap.xml`, robots);
  const urls = new Map([...map.matchAll(/<loc>([^<]*\/p\/([^/<]+)\/[^<]*)<\/loc>/g)].map((m) => [m[2], m[1].trim()]));
  const skus = [...urls.keys()], out: VsLine[] = [];
  console.log(`vijay: ${skus.length} products in its sitemap`);
  for (let i = 0; i < skus.length; i += 40) {
    const body = await shopPage(`${site}/api/graphql?query=${encodeURIComponent(vijaySalesQuery(skus.slice(i, i + 40)))}`, robots, { store: "vijay_sales" });
    out.push(...vijaySalesListings(JSON.parse(body), (s) => urls.get(s)).map((l) => ({ ...l, at: new Date().toISOString() })));
    if (i % 800 === 0) console.log(`vijay: ${i} asked, ${out.length} priced`);
    await sleep(1000);
  }
  writeFileSync(VS_FILE, out.map((l) => JSON.stringify(l)).join("\n"));
  console.log(`vijay: done, ${out.length} priced`);
}

const viewersOf = (): Map<string, number> => new Map(existsSync(VIEWERS) ? (JSON.parse(readFileSync(VIEWERS, "utf8")) as [string, number][]).map((r) => [r[0], r[1]]) : []);
const slugOf = (url: string) => url.split("?")[0].split("/").pop() ?? "";
/** Everything we sell, one line per size, the most viewed first. */
function ourProducts(): Own[] {
  const seen = viewersOf(), latest = new Map(lines<OwnLine>(OWN_FILE).map((l) => [l.url, l]));
  return [...latest.values()].flatMap((l) => (l.page ? ownsOf(l.page) : [])).sort((a, b) => (seen.get(slugOf(b.url)) ?? 0) - (seen.get(slugOf(a.url)) ?? 0));
}

type FkLine = { at: string; search: string; items: Listing[] };
async function readFlipkart() {
  const site = "https://www.flipkart.com", robots = await robotsOf(site), end = Date.now() + Number(arg("minutes") ?? 30) * 60_000;
  const done = new Set(lines<FkLine>(FK_FILE).filter((l) => fresh(l.at)).map((l) => l.search)), asked = new Set<string>();
  let n = 0, found = 0, failed = 0;
  const ask = async (search: string): Promise<Listing[]> => {
    const started = Date.now(), items = flipkartListings(await shopPage(site + flipkartPage(search), robots));
    appendFileSync(FK_FILE, `${JSON.stringify({ at: new Date().toISOString(), search, items } satisfies FkLine)}\n`);
    n += 1;
    await sleep(Math.max(0, 2000 - (Date.now() - started)));
    return items;
  };
  // Our pages are still being read while this runs, so the list is taken again when it ends.
  for (let idle = 0; Date.now() < end && idle < 3;) {
    const todo = ourProducts().filter((o) => !asked.has(searchesFor(o).join())).slice(0, 40);
    if (!todo.length) { idle += 1; await sleep(15000); continue; }
    idle = 0;
    for (const own of todo) {
      const searches = searchesFor(own);
      asked.add(searches.join());
      if (Date.now() > end) break;
      try {
        for (const s of searches) {
          if (done.has(s)) continue;
          done.add(s);
          const m = bestMatch(own, await ask(s));
          if (m && m.level !== "check") { found += 1; break; }
        }
        failed = 0;
      } catch (error) {
        if (error instanceof Refused) { console.log(`flipkart: ${error.message}. Stopping.`); return; }
        if (++failed >= 5) { console.log("flipkart: five errors in a row. Stopping."); return; }
      }
    }
    console.log(`flipkart: ${n} pages, ${asked.size} products, ${found} matched`);
  }
  console.log(`flipkart: done, ${n} pages`);
}

function build() {
  const owns = ourProducts(), seen = viewersOf(), day = today();
  if (!existsSync(BASE)) writeFileSync(BASE, readFileSync(SNAPSHOT));
  const base = JSON.parse(readFileSync(BASE, "utf8")) as Snapshot;
  const shops: { store: "Flipkart" | "Vijay Sales"; items: Listing[] }[] = [
    { store: "Vijay Sales", items: lines<VsLine>(VS_FILE) },
    { store: "Flipkart", items: [...new Map(lines<FkLine>(FK_FILE).flatMap((l) => l.items.map((i) => [i.url + i.title, i]))).values()] },
  ];
  const finds: Find[] = [];
  for (const { store, items } of shops) {
    // Only listings that name the brand's first word can match: far fewer to compare.
    const index = new Map<string, Listing[]>();
    for (const item of items) for (const w of new Set(words(`${item.title} ${slugOf(item.url)}`))) { const list = index.get(w); if (list) list.push(item); else index.set(w, [item]); }
    for (const own of owns) {
      const near = new Set((ALIAS[own.brand.toLowerCase()] ?? [words(own.brand)[0] ?? ""]).flatMap((w) => index.get(w) ?? []));
      const match = bestMatch(own, [...near]);
      if (match) finds.push({ own, store, match });
    }
    console.log(`${store}: ${items.length} listings, ${finds.filter((f) => f.store === store && f.match.level !== "check").length} matched, ${finds.filter((f) => f.store === store && f.match.level === "check").length} to check`);
  }
  const catalogue = existsSync(join(DIR, "catalogue.json")) ? (JSON.parse(readFileSync(join(DIR, "catalogue.json"), "utf8")) as number) : owns.length;
  const next = mergeScan(base, owns, finds, (url) => seen.get(slugOf(url)) ?? 0, day, catalogue);
  writeFileSync(`${SNAPSHOT}.tmp`, JSON.stringify(next));
  renameSync(`${SNAPSHOT}.tmp`, SNAPSHOT);
  console.log(`${next.products.length} products compared (was ${base.products.length}), ${next.review?.length ?? 0} to check by eye.`);
}
const ALIAS: Record<string, string[]> = { xiaomi: ["xiaomi", "mi", "redmi", "mijia"], "a o smith": ["ao", "a", "aosmith"], aquaguard: ["aquaguard", "eureka"], "eureka forbes": ["aquaguard", "eureka"] };

const STEPS: Record<string, () => Promise<void> | void> = { own: readOwn, vijay: readVijay, flipkart: readFlipkart, build };
const step = STEPS[process.argv[2] ?? ""];
mkdirSync(DIR, { recursive: true });
if (!step) { console.error(`Say what to read: ${Object.keys(STEPS).join(", ")}.`); process.exit(1); }
Promise.resolve(step()).catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
