"""Builds the Market Intel report from the cited research in docs/market-intel/ (not in git).

    python3 scripts/market/build.py

Reads home, kitchen, large, tech, care-retail (categories and the retail model), scores, amazon, ecommerce and
financials when present, numbers every source once, and writes data/market-intel.local.json (git-ignored).
The live site reads the same file from the private Supabase bucket "mis" (scripts/market/push.ts).
"""

import json
import os
import re
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "docs", "market-intel")
OUT = os.path.join(ROOT, "data", "market-intel.local.json")

GROUPS = [("home", "Home care"), ("kitchen", "Kitchen"), ("large", "Large appliances"), ("tech", "Tech"), ("care-retail", "Personal care and smart home")]
RETAIL = {"Retail model"}


def load(name):
    path = os.path.join(SRC, f"{name}.json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


sources, by_url = [], {}


def source_id(s):
    s = s or {}
    url = (s.get("url") or "").strip()
    key = url or f"{s.get('publisher')}|{s.get('title')}"
    if key not in by_url:
        by_url[key] = len(sources) + 1
        sources.append({"id": by_url[key], "title": (s.get("title") or "").strip(), "publisher": (s.get("publisher") or "").strip(), "url": url, "date": (s.get("date") or "").strip()})
    return by_url[key]


def num(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return v
    return None


def facts(items):
    out = []
    for x in items or []:
        value = re.sub(r"\s+", " ", str(x.get("value") or "")).strip()
        if not value:
            continue
        out.append({"metric": x.get("metric") or "other", "value": value, "number": num(x.get("number")), "unit": x.get("unit") or "", "year": str(x.get("year") or ""), "estimate": bool(x.get("estimate")), "src": source_id(x.get("source"))})
    return out


def entry(c, group=None):
    return {"name": c["category"], "group": group, "summary": (c.get("summary") or "").strip(), "brands": c.get("top_brands") or [], "facts": facts(c.get("facts"))}


categories, retail = [], []
for name, group in GROUPS:
    for c in load(name) or []:
        (retail if c["category"] in RETAIL else categories).append(entry(c, None if c["category"] in RETAIL else group))

scores = load("scores") or {}
by_score = {s["category"]: s for s in scores.get("categories", [])}
amazon = load("amazon") or {}
by_amazon = {a["category"]: a for a in amazon.get("categories", [])}
missing_scores = []
for c in categories:
    s = by_score.get(c["name"])
    if s:
        c["score"] = {k: s.get(k) for k in ["size_cr_low", "size_cr_high", "size_year", "cagr_pct", "cagr_range", "penetration_pct", "online_share_pct", "ticket_low", "ticket_high", "store_margin_pct", "concentration", "scores", "reasons", "confidence", "profit_score", "profit_score_100", "tier", "verdict"]}
        if s.get("group"):
            c["group"] = s["group"]
    else:
        missing_scores.append(c["name"])
    a = by_amazon.get(c["name"])
    if a and a.get("items"):
        c["amazon"] = {"list": a.get("amazon_list") or "", "url": a.get("url") or "", "note": a.get("note") or "", "items": a["items"][:20]}

# Amazon and Flipkart listings (raw; the app works out brands, price bands, types and the top 20%).
KEEP = ["rank", "title", "brand", "price", "mrp", "rating", "ratings", "reviews", "bought", "bought_n", "source", "sublist", "asin", "pid", "tags"]
def shelf(market, data, where_key):
    cats = []
    for c in data.get("categories", []):
        items = [{k: i.get(k) for k in KEEP if i.get(k) not in (None, "", [])} for i in c.get("items", []) if i.get("title")]
        if items:
            cats.append({"category": c["category"], "note": c.get("note") or "", "items": items})
    return {"market": market, "readAt": data.get("read_at"), "where": data.get(where_key), "categories": cats}

marketplaces = []
mk_amazon = load("marketplace-amazon")
if mk_amazon and mk_amazon.get("categories"):
    # categories the deep read has not reached yet keep the earlier top-20 best sellers
    done = {c["category"] for c in mk_amazon["categories"]}
    mk_amazon = {**mk_amazon, "categories": mk_amazon["categories"] + [
        {**a, "items": [{**i, "source": "bestsellers"} for i in a.get("items", [])]} for a in amazon.get("categories", []) if a["category"] not in done]}
    marketplaces.append(shelf("amazon", mk_amazon, "delivery_location"))
elif amazon.get("categories"):
    marketplaces.append(shelf("amazon", {"read_at": amazon.get("read_at"), "categories": [{**a, "items": [{**i, "source": "bestsellers"} for i in a.get("items", [])]} for a in amazon["categories"]]}, "delivery_location"))
mk_flipkart = load("marketplace-flipkart")
if mk_flipkart and mk_flipkart.get("categories"):
    marketplaces.append(shelf("flipkart", mk_flipkart, "delivery_pincode"))

report = {
    "edition": "November 2026",
    "builtAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "method": scores.get("method") or "",
    "bigCalls": scores.get("big_calls") or [],
    "amazonReadAt": amazon.get("read_at") or None,
    "categories": categories,
    "retail": retail,
    "online": [entry(c) for c in (load("ecommerce") or [])],
    "companies": [entry(c) for c in (load("financials") or [])],
    "sources": sources,
    "marketplaces": marketplaces,
}

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, separators=(",", ":"))

mk_summary = ", ".join("%s %d cats / %d items" % (m["market"], len(m["categories"]), sum(len(c["items"]) for c in m["categories"])) for m in marketplaces) or "none"
n_facts = sum(len(c["facts"]) for c in categories + retail + report["online"] + report["companies"])
print(f"Wrote {os.path.relpath(OUT, ROOT)}: {len(categories)} categories, {n_facts} facts, {len(sources)} sources, "
      f"{len(by_score)} scored, {sum(1 for c in categories if 'amazon' in c)} with Amazon lists, "
      f"{len(report['online'])} online themes, {len(report['companies'])} companies, "
      f"marketplaces: {mk_summary}.")
if missing_scores and by_score:
    print("Not scored:", ", ".join(missing_scores), file=sys.stderr)
