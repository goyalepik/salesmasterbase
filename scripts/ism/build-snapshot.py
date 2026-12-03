"""Builds the Intelligent Sales Monitoring snapshot from the SMB Excel export.

    python3 scripts/ism/build-snapshot.py "/path/SMB - Nov Dec 26.xlsx"

Writes data/ism-nov26.local.json (never in git: the repo is public). No customer names, phones or addresses.
Clean November = Month "November-26", without cancelled, refunded or not-confirmed orders.
"""
import json, sys, datetime, re, collections, hashlib
import openpyxl

SRC = sys.argv[1]
wb = openpyxl.load_workbook(SRC, read_only=True, data_only=True)

def n(v):
    if isinstance(v, (int, float)): return float(v)
    try: return float(str(v).replace(",", ""))
    except Exception: return None

def s(v): return re.sub(r"\s+", " ", str(v)).strip() if v not in (None, "") else ""

st = list(wb["Sales Tracker"].iter_rows(values_only=True))
H = [s(h) if isinstance(h, str) else h for h in st[1]]
raw = [dict(zip(H, r)) for r in st[2:] if r[0]]

CAT = {"Robo Vaccum": "Robot vacuums", "Phones": "Phones", "Kitchen": "Kitchen", "Air Purifier": "Air purifiers", "Others": "Others",
       "Large Appliances": "Large appliances", "Accesories": "Accessories", "Rayban": "Ray-Ban Meta", "Extended Warranty": "Extended warranty",
       "Personal Care": "Personal care", "Coffee Machines": "Coffee machines", "Projector": "Projectors", "Home Automation": "Home automation"}
HUB = {"kormangla": "Koramangala", "HQ": "HQ", "HSR HQ": "HSR", "Hebbal": "Hebbal", "Kengeri": "Kengeri", "Mahadevpura": "Mahadevpura", "Marathalli": "Marathahalli", "Kormangala": "Koramangala", "Koramangala": "Koramangala"}
PARTNERS = {"abc", "curioso store", "jain electronics", "makeup biography", "clove", "vyumi", "mega it"}
def channel(v):
    k = s(v).lower()
    if k == "demo": return "Home demo"
    if k == "virtual demo": return "Virtual demo"
    if k == "direct order": return "Website"
    if k == "enquiry": return "Enquiry"
    if k == "refferal": return "Referral"
    if k == "walkin cx": return "Walk-in"
    if k in PARTNERS: return "Partner stores"
    return "Other"
STATUS = {"EPIK_DELIVERED": "Delivered", "BRAND_DEL_CX": "Delivered", "EPIK_INTRANSIT_CX": "On the way", "EPIK_HUB": "At hub",
          "CONFIRMED": "Confirmed", "EPIK_RTS_OUT": "On the way", "EPIK_RTS": "At hub"}
DROP_LOG = {"CX_CANCELLED", "EPIK_CANCELLED", "NOT CONFIRMED"}

G, NI, NE, C, NMV_, GM = "GMV(RSP) Value Pre Disc", "NMV Value (Inc GST)", "NMV Value (Excl GST)", "COGS Excl GST", "Net Margin Value", "Gross Margin Value Pre Disc"
lines, dropped = [], collections.Counter()
for r in raw:
    if r.get("Month") != "November-26": continue
    log = s(r.get("Logistic Status"))
    if log in DROP_LOG: dropped[log] += 1; continue
    if s(r.get("Payment Status")) == "Refunded": dropped["Refunded"] += 1; continue
    d = r.get("Invoice Date")
    if not isinstance(d, datetime.datetime): dropped["No date"] += 1; continue
    dd = r.get("Delivery date")
    cogs = n(r.get(C))
    poc = s(r.get("POC"))
    lines.append({
        "id": s(r.get("Shopify Order ID")),
        "cx": hashlib.sha1(re.sub(r"\D", "", s(r.get("Phone Number"))).encode()).hexdigest()[:10],
        "day": d.strftime("%Y-%m-%d"),
        "cat": CAT.get(s(r.get("Category")), s(r.get("Category")) or "Others"),
        "brand": s(r.get("Brand")).title() if s(r.get("Brand")).islower() else s(r.get("Brand")),
        "product": s(r.get("Product Name"))[:90],
        "hub": HUB.get(s(r.get("HUB")), s(r.get("HUB")) or "Unknown"),
        "poc": "Website" if poc.lower() == "shopify direct" else poc.title() if poc.islower() else poc,
        "channel": channel(r.get("Sale Source")),
        "source": s(r.get("Sale Source")),
        "new": s(r.get("CX Type")) != "Repeat",
        "followUp": s(r.get("Sale Type")) == "Follow up",
        "gmv": n(r.get(G)) or 0, "nmv": n(r.get(NI)) or 0, "nmvEx": n(r.get(NE)) or 0,
        "disc": n(r.get("Discount")) or 0,
        "cogs": cogs, "nm": n(r.get(NMV_)) if cogs is not None else None,
        "paid": n(r.get("Amount Paid")) or 0, "due": n(r.get("Balance Pending")) or 0,
        "pay": s(r.get("Payment Mode (Cash / Bank / EMI)")),
        "status": STATUS.get(log, "Confirmed"),
        "tat": n(r.get("Delivery TAT")) if isinstance(dd, datetime.datetime) else None,
        "city": s(r.get("Delivery City Cohort")),
        "qty": n(r.get("SKU Qty")) or 1,
        "order": n(r.get("Unique Order at Invoice Level")) or 0,
    })

# Finance's closed November P&L (tab "Nov NM", Blended row) and demos.
nm = [r for r in wb["Nov NM"].iter_rows(values_only=True) if any(c not in (None, "") for c in r)]
bi = next(i for i, r in enumerate(nm) if r[0] == "Blended")
hdr = [s(h) for h in nm[bi - 1]]; blend = dict(zip(hdr, nm[bi]))
fin = {k: blend.get(k) for k in hdr if k}
cde = []
cd = list(wb["CDE LEVEL"].iter_rows(values_only=True))
for r in cd[2:]:
    if r[1] and isinstance(r[4], (int, float)):
        cde.append({"name": s(r[1]), "hub": HUB.get(s(r[2]), s(r[2]).title()), "target": r[4], "revenue": n(r[5]) or 0, "count": n(r[6]) or 0})

out = {
    "month": "November 2026", "source": "SMB - Nov Dec 26.xlsx (Sales Tracker, Nov NM, CDE LEVEL)",
    "builtAt": datetime.datetime.now().isoformat(timespec="minutes"),
    "rule": "November-26 rows only. Left out: cancelled, not confirmed and refunded orders.",
    "dropped": dict(dropped),
    "finance": {k: (round(v, 6) if isinstance(v, float) else v) for k, v in fin.items() if isinstance(v, (int, float))},
    "cdeTargets": cde,
    "lines": lines,
}
json.dump(out, open("data/ism-nov26.local.json", "w"), ensure_ascii=False, separators=(",", ":"))
T = lambda k: round(sum((l[k] or 0) for l in lines))
print(len(lines), "lines", dict(dropped))
print("GMV", T("gmv"), "NMV", T("nmv"), "NMVex", T("nmvEx"), "COGS", T("cogs"), "NM", T("nm"), "orders", T("order"), "no cogs", sum(1 for l in lines if l["cogs"] is None))
print("finance keys", list(out["finance"])[:60]); print("cde", len(cde), cde[:2])
