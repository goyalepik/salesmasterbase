"""Builds the Intelligent Sales Monitoring snapshot of one month from the SMB Excel export.

    python3 scripts/ism/build-snapshot.py "/path/SMB - Nov Dec 26.xlsx" "December 2026"

Writes data/ism-<mon><yy>.local.json (never in git: the repo is public). No customer names, phones or addresses.
A clean month = its rows in the Month column, without cancelled, refunded or not-confirmed orders.
Rows finance has not filled yet use the team's own Link Price (= NMV incl. GST) and undiscounted GMV: on every row finance has filled, they are the same.
"""
import json, sys, datetime, re, collections, hashlib
import openpyxl

SRC = sys.argv[1]
MONTH = datetime.datetime.strptime(sys.argv[2] if len(sys.argv) > 2 else "November 2026", "%B %Y")
KEY = MONTH.strftime("%b%y").lower()
wb = openpyxl.load_workbook(SRC, read_only=True, data_only=True)

def n(v):
    if isinstance(v, (int, float)): return float(v)
    try: return float(str(v).replace(",", ""))
    except Exception: return None

def s(v): return re.sub(r"\s+", " ", str(v)).strip() if v not in (None, "") else ""

st = list(wb["Sales Tracker"].iter_rows(values_only=True))
H = [s(h) if isinstance(h, str) else h for h in st[1]]
raw = [dict(zip(H, r)) for r in st[2:] if any(r[:3])]

CAT = {"Robo Vaccum": "Robot vacuums", "Phones": "Phones", "Kitchen": "Kitchen", "Air Purifier": "Air purifiers", "Others": "Others",
       "Large Appliances": "Large appliances", "Accesories": "Accessories", "Rayban": "Ray-Ban Meta", "Extended Warranty": "Extended warranty",
       "Personal Care": "Personal care", "Coffee Machines": "Coffee machines", "Projector": "Projectors", "Home Automation": "Home automation"}
HUB = {"kormangla": "Koramangala", "HQ": "HQ", "HSR HQ": "HSR", "Hebbal": "Hebbal", "Kengeri": "Kengeri", "Mahadevpura": "Mahadevpura", "Marathalli": "Marathahalli", "Kormangala": "Koramangala", "Koramangala": "Koramangala"}
PARTNERS = {"abc", "curioso store", "jain electronics", "makeup biography", "clove", "vyumi", "mega it", "ramesh electronics", "travel gear", "jn enterprises", "channel 9", "xiaomi",
            "pragathi electronics", "helios", "prestige", "cult store", "om mahalakshmi collection", "emori", "bosch brand store", "optic kraft", "the time planet", "winston delhi", "philips arena"}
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
          "CONFIRMED": "Confirmed", "EPIK_RTS_OUT": "On the way", "EPIK_RTS": "At hub", "BRAND_INTRANSIT": "On the way"}
DROP_LOG = {"CX_CANCELLED", "EPIK_CANCELLED", "NOT CONFIRMED"}

G, NI, NE, C, NMV_, GM = "GMV(RSP) Value Pre Disc", "NMV Value (Inc GST)", "NMV Value (Excl GST)", "COGS Excl GST", "Net Margin Value", "Gross Margin Value Pre Disc"
lines, dropped, not_filled = [], collections.Counter(), 0
for r in raw:
    if r.get("Month") != MONTH.strftime("%B-%y"): continue
    log = s(r.get("Logistic Status"))
    if log in DROP_LOG: dropped[log] += 1; continue
    if s(r.get("Payment Status")) == "Refunded": dropped["Refunded"] += 1; continue
    d = r.get("Invoice Date")
    if not isinstance(d, datetime.datetime): dropped["No date"] += 1; continue
    dd = r.get("Delivery date")
    link, list_price = n(r.get("Link Price")) or 0, n(r.get("Undiscounted GMV (Epik's)")) or 0
    gmv, nmv = n(r.get(G)), n(r.get(NI))
    if nmv is None: gmv, nmv = max(list_price, link), link; not_filled += 1
    ex = n(r.get(NE)); ex = nmv / 1.18 if ex is None else ex  # every row finance has filled is at 18% GST
    cogs = n(r.get(C))
    poc = s(r.get("POC"))
    lines.append({
        "id": s(r.get("Shopify Order ID")),
        "cx": hashlib.sha1(re.sub(r"\D", "", re.sub(r"\.0$", "", s(r.get("Phone Number"))))[-10:].encode()).hexdigest()[:10],
        "day": d.strftime("%Y-%m-%d"),
        "cat": CAT.get(s(r.get("Category")), s(r.get("Category")) or "Others"),
        "brand": s(r.get("Brand")).title() if s(r.get("Brand")).islower() else s(r.get("Brand")),
        "product": re.sub(r"^1 × ", "", s(r.get("Product Name")))[:90],
        "hub": HUB.get(s(r.get("HUB")), s(r.get("HUB")) or "Unknown"),
        "poc": "Website" if poc.lower() == "shopify direct" else poc.title() if poc.islower() else poc,
        "channel": channel(r.get("Sale Source")),
        "source": s(r.get("Sale Source")),
        "new": s(r.get("CX Type")) != "Repeat",
        "followUp": s(r.get("Sale Type")) == "Follow up",
        "gmv": gmv or 0, "nmv": nmv, "nmvEx": ex,
        "disc": (gmv or 0) - nmv,
        "cogs": cogs, "nm": n(r.get(NMV_)) if cogs is not None else None,
        "paid": n(r.get("Amount Paid")) or 0, "due": n(r.get("Balance Pending")) or 0,
        "pay": s(r.get("Payment Mode (Cash / Bank / EMI)")),
        "status": STATUS.get(log, "Confirmed"),
        "tat": (n(r.get("Delivery TAT")) if n(r.get("Delivery TAT")) is not None else (dd - d).days) if isinstance(dd, datetime.datetime) else None,
        "city": s(r.get("Delivery City Cohort")),
        "qty": n(r.get("SKU Qty")) or 1,
        "order": n(r.get("Unique Order at Invoice Level")) or 1,  # finance counts every line as an order
    })

# Finance's closed P&L (tab "Nov NM", Blended row), demos and CDE targets. Each month needs its own: none is borrowed from another month.
fin, cde, used = {}, [], ["Sales Tracker"]
pnl = f"{MONTH.strftime('%b')} NM"
if pnl in wb.sheetnames:
    used.append(pnl)
    nm = [r for r in wb[pnl].iter_rows(values_only=True) if any(c not in (None, "") for c in r)]
    bi = next(i for i, r in enumerate(nm) if r[0] == "Blended")
    hdr = [s(h) for h in nm[bi - 1]]; blend = dict(zip(hdr, nm[bi]))
    fin = {k: blend.get(k) for k in hdr if k}
cd = list(wb["CDE LEVEL"].iter_rows(values_only=True))
if isinstance(cd[0][5], datetime.datetime) and cd[0][5].strftime("%b%d") == MONTH.strftime("%b%y"):  # "Nov-26" typed in Excel is stored as 26 November
    used.append("CDE LEVEL")
    for r in cd[2:]:
        if r[1] and s(r[1]) != "TOTAL" and isinstance(r[4], (int, float)):
            cde.append({"name": s(r[1]), "hub": HUB.get(s(r[2]), s(r[2]).title()), "target": r[4], "revenue": n(r[5]) or 0, "count": n(r[6]) or 0})

out = {
    "month": MONTH.strftime("%B %Y"), "key": MONTH.strftime("%Y-%m"), "source": f"{re.split(r'[\\/]', SRC)[-1]} ({', '.join(used)})",
    "builtAt": datetime.datetime.now().isoformat(timespec="minutes"),
    "notFilled": not_filled,
    "rule": f"{MONTH.strftime('%B-%y')} rows only. Left out: cancelled, not confirmed and refunded orders.",
    "dropped": dict(dropped),
    "finance": {k: (round(v, 6) if isinstance(v, float) else v) for k, v in fin.items() if isinstance(v, (int, float))},
    "cdeTargets": cde,
    "lines": lines,
}
json.dump(out, open(f"data/ism-{KEY}.local.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
T = lambda k: round(sum((l[k] or 0) for l in lines))
print(KEY, len(lines), "lines", "not filled by finance", not_filled, dict(dropped))
print("GMV", T("gmv"), "NMV", T("nmv"), "NMVex", T("nmvEx"), "COGS", T("cogs"), "NM", T("nm"), "orders", T("order"), "no cogs", sum(1 for l in lines if l["cogs"] is None))
print("finance keys", list(out["finance"])[:60]); print("cde", len(cde), cde[:2])
