"""Turn the monthly geo analysis workbook into the Geo heatmap snapshot.

Reads only the summary sheets ("Geo Analysis ..." and "Heat map data").
The "City mapping (lines)" sheet holds customer names and phones and is never read.

Usage (from any folder):
  python3 scripts/geo/build.py <workbook.xlsx> [month label, e.g. "November 2026"]
Writes data/geo-<mon><yy>.local.json (git-ignored). Upload it with scripts/geo/push.ts.
"""
import json, os, re, sys
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# The sheet's "Others" category is almost all PlayStation 5, so it shows as Gaming.
CATEGORY_NAMES = {"Others": "Gaming"}


def num(v):
    return round(float(v), 5) if isinstance(v, (int, float)) else 0


def rows_after(ws, header_row, stop_words=("Total",)):
    """Data rows under a header row, until a blank first cell or a Total row."""
    head = [ws.cell(header_row, c).value for c in range(2, ws.max_column + 1)]
    out = []
    r = header_row + 1
    while r <= ws.max_row:
        first = ws.cell(r, 2).value
        if first is None or str(first).strip() == "" or str(first) in stop_words:
            break
        out.append([ws.cell(r, c).value for c in range(2, 2 + len(head))])
        r += 1
    return head, out


def find_row(ws, prefix, col=2):
    for r in range(1, ws.max_row + 1):
        v = ws.cell(r, col).value
        if isinstance(v, str) and v.strip().startswith(prefix):
            return r
    raise SystemExit(f"Could not find the table starting '{prefix}'")


def measures(cells):
    o, c, u, g, n = (num(x) for x in cells[:5])
    return {"orders": int(o), "customers": int(c), "units": int(u), "gmv": g, "nmv": n}


def zone_table(ws, title, rename=False):
    """Tables 5, 6, 9, 10: one name column, then BLR / Outstation / No address blocks of 5."""
    top = find_row(ws, title)
    _, data = rows_after(ws, top + 2)
    out = []
    for row in data:
        name = CATEGORY_NAMES.get(str(row[0]).strip(), str(row[0]).strip()) if rename else str(row[0]).strip()
        blr = measures(row[1:6])
        out_ = measures(row[6:11])
        noaddr = measures(row[11:16]) if len(row) >= 16 else measures([0] * 5)
        total = {k: round(blr[k] + out_[k] + noaddr[k], 5) for k in blr}
        out.append({"name": name, "blr": blr, "out": out_, "none": noaddr, "total": total})
    return out


def matrix(ws, title, rename=False):
    top = find_row(ws, title)
    head, data = rows_after(ws, top + 1)
    cols = [str(h).strip() for h in head[1:] if h is not None and str(h).strip() not in ("Total", "Ties?")]
    if rename:
        cols = [CATEGORY_NAMES.get(c, c) for c in cols]
    rows = []
    for row in data:
        rows.append({"city": str(row[0]).strip(), "values": [num(v) for v in row[1:1 + len(cols)]]})
    return {"columns": cols, "rows": rows}


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    path = sys.argv[1]
    wb = openpyxl.load_workbook(path, data_only=True, read_only=False)
    geo_name = next(n for n in wb.sheetnames if n.startswith("Geo Analysis"))
    ws = wb[geo_name]
    heat = wb["Heat map data"]

    label = sys.argv[2] if len(sys.argv) > 2 else geo_name.replace("Geo Analysis", "").strip()

    tot_row = find_row(ws, "0. Control totals") + 2
    totals = measures([ws.cell(tot_row, c).value for c in range(3, 8)])
    totals["discount"] = num(ws.cell(tot_row, 8).value)

    def simple(title):
        top = find_row(ws, title)
        _, data = rows_after(ws, top + 1)
        return [{"name": str(r[0]).strip(), **measures(r[1:6])} for r in data]

    zones = simple("1. Bengaluru vs Outstation")
    tiers = [t for t in simple("2. City tier") if t["orders"] > 0 and t["name"] != "No address"]

    # States: section 3 for the numbers, heat map table A for city count and tier split.
    states = simple("3. State")
    hA = find_row(heat, "A. State level") + 1
    _, a_rows = rows_after(heat, hA)
    extra = {str(r[0]).strip(): r for r in a_rows}
    for s in states:
        r = extra.get(s["name"])
        s["cities"] = int(r[8]) if r else 0
        s["tierNmv"] = [num(r[9]), num(r[10]), num(r[11])] if r else [0, 0, 0]
    states = [s for s in states if s["name"] not in ("No address", "Not mapped") and s["orders"] > 0]

    # Cities: section 4 for the numbers and tier, heat map table B for latitude / longitude.
    top = find_row(ws, "4. City")
    _, c_rows = rows_after(ws, top + 1)
    hB = find_row(heat, "B. City level") + 1
    _, b_rows = rows_after(heat, hB)
    where = {(str(r[0]).strip(), str(r[1]).strip()): (num(r[4]), num(r[5])) for r in b_rows}
    cities, no_addr = [], None
    for r in c_rows:
        name = str(r[0]).strip()
        if name == "No address":
            no_addr = measures(r[3:8])
            continue
        state = str(r[1] or "").strip()
        lat, lon = where.get((name, state), (0, 0))
        cities.append({"name": name, "state": state, "tier": str(r[2] or "").strip(), **measures(r[3:8]), "lat": lat, "lon": lon})
    if no_addr is None:
        no_addr = next((z for z in zones if z["name"] == "No address"), None)

    snap = {
        "month": label,
        "source": os.path.basename(path),
        "builtAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "totals": totals,
        "zones": zones,
        "tiers": tiers,
        "noAddress": {k: no_addr[k] for k in ("orders", "customers", "units", "gmv", "nmv")} if no_addr else None,
        "states": states,
        "cities": cities,
        "categories": zone_table(ws, "5. Category", rename=True),
        "brands": zone_table(ws, "6. Brand"),
        "sources": zone_table(ws, "9. Sale source"),
        "segments": zone_table(ws, "10. Customer segment"),
        "cityCategoryNmv": matrix(ws, "7. City × category – NMV", rename=True),
        "cityCategoryOrders": matrix(ws, "7. City × category – orders", rename=True),
        "cityBrandNmv": matrix(ws, "8. City × brand (top 12 brands) – NMV"),
    }

    # Checks: every table ties to the control totals.
    def close(a, b):
        return abs(a - b) < 0.05
    st = sum(s["nmv"] for s in states) + (snap["noAddress"]["nmv"] if snap["noAddress"] else 0)
    ct = sum(c["nmv"] for c in cities) + (snap["noAddress"]["nmv"] if snap["noAddress"] else 0)
    for label_, v in (("states", st), ("cities", ct), ("categories", sum(c["total"]["nmv"] for c in snap["categories"]))):
        if not close(v, totals["nmv"]):
            raise SystemExit(f"{label_} NMV {v:.2f} L does not tie to the total {totals['nmv']:.2f} L")
    missing = [c["name"] for c in cities if not c["lat"]]
    if missing:
        print("No latitude / longitude for:", ", ".join(missing))

    mon = re.sub(r"[^a-z0-9]", "", label.lower())[:3] or "geo"
    yy = (re.findall(r"\d+", label) or ["00"])[-1][-2:]
    out = os.path.join(ROOT, "data", f"geo-{mon}{yy}.local.json")
    with open(out, "w") as f:
        json.dump(snap, f, ensure_ascii=False, indent=1)
    print(f"Wrote {out}: {len(states)} states, {len(cities)} cities, NMV {totals['nmv']:.2f} L, {totals['orders']} orders")


if __name__ == "__main__":
    main()
