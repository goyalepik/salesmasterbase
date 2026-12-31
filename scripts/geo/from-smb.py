"""Build the Sales Map snapshot straight from the Sales Masterbase export, using the PIN code in each delivery address.

    python3 scripts/geo/from-smb.py "/path/SMB - Nov Dec 26.xlsx" "December 2026"

Same basis as the workbook version (build.py): every line of the month with a payment status, refunds included, incl. GST.
The city is the main town of the PIN code's postal area. Only totals per place are written: no names, phones or addresses.
Writes data/geo-<mon><yy>.local.json (git-ignored). Upload it with scripts/geo/push.ts.
"""
import collections, datetime, json, os, re, sys
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# First digits of the PIN code | city | state | tier | latitude | longitude. The longest match wins. Tier 1 = the 8 metros.
PINS = """
560|Bengaluru|Karnataka|1|12.9716|77.5946
562|Ramanagara|Karnataka|3|12.7159|77.2813
110|Delhi|Delhi|1|28.6139|77.2090
121|Faridabad|Haryana|2|28.4089|77.3178
122|Gurugram|Haryana|2|28.4595|77.0266
125|Sirsa|Haryana|3|29.5349|75.0280
126|Jind|Haryana|3|29.3159|76.3150
131|Sonipat|Haryana|3|28.9931|77.0151
132|Panipat|Haryana|3|29.3909|76.9635
140|Mohali|Punjab|3|30.7046|76.7179
160|Mohali|Punjab|3|30.7046|76.7179
141|Ludhiana|Punjab|2|30.9010|75.8573
145|Pathankot|Punjab|3|32.2643|75.6421
152|Sri Muktsar Sahib|Punjab|3|30.4745|74.5166
171|Shimla|Himachal Pradesh|3|31.1048|77.1734
173|Paonta Sahib|Himachal Pradesh|3|30.4382|77.6240
176|Kangra|Himachal Pradesh|3|32.0998|76.2691
190|Srinagar|Jammu and Kashmir|2|34.0837|74.7973
191|Budgam|Jammu and Kashmir|3|34.0147|74.7184
2013|Noida|Uttar Pradesh|2|28.5355|77.3910
201|Ghaziabad|Uttar Pradesh|2|28.6692|77.4538
202|Aligarh|Uttar Pradesh|2|27.8974|78.0880
203|Khurja|Uttar Pradesh|3|28.2514|77.8539
206|Etawah|Uttar Pradesh|3|26.7855|79.0150
208|Kanpur|Uttar Pradesh|2|26.4499|80.3319
211|Prayagraj|Uttar Pradesh|2|25.4358|81.8463
221|Varanasi|Uttar Pradesh|2|25.3176|82.9739
224|Ayodhya|Uttar Pradesh|3|26.7922|82.1998
226|Lucknow|Uttar Pradesh|2|26.8467|80.9462
245|Hapur|Uttar Pradesh|3|28.7306|77.7759
251|Muzaffarnagar|Uttar Pradesh|3|29.4727|77.7085
261|Sitapur|Uttar Pradesh|3|27.5680|80.6790
263|Rudrapur|Uttarakhand|3|28.9875|79.4141
273|Maharajganj|Uttar Pradesh|3|27.1440|83.5620
274|Deoria|Uttar Pradesh|3|26.5024|83.7791
302|Jaipur|Rajasthan|2|26.9124|75.7873
305|Ajmer|Rajasthan|2|26.4499|74.6399
306|Pali|Rajasthan|3|25.7711|73.3234
313|Udaipur|Rajasthan|3|24.5854|73.7125
324|Kota|Rajasthan|2|25.2138|75.8648
333|Jhunjhunu|Rajasthan|3|28.1289|75.3995
335|Sri Ganganagar|Rajasthan|3|29.9094|73.8800
362|Junagadh|Gujarat|3|21.5222|70.4579
380|Ahmedabad|Gujarat|1|23.0225|72.5714
390|Vadodara|Gujarat|2|22.3072|73.1812
393|Bharuch|Gujarat|3|21.7051|72.9959
394|Surat|Gujarat|2|21.1702|72.8311
395|Surat|Gujarat|2|21.1702|72.8311
396|Daman|Dadra and Nagar Haveli and Daman and Diu|3|20.3974|72.8328
400|Mumbai|Maharashtra|1|19.0760|72.8777
4006|Thane|Maharashtra|2|19.2183|72.9781
4007|Navi Mumbai|Maharashtra|2|19.0330|73.0297
4037|South Goa|Goa|3|15.2993|74.0855
403|North Goa|Goa|3|15.5937|73.8142
4102|Navi Mumbai|Maharashtra|2|19.0330|73.0297
410|Pune|Maharashtra|1|18.5204|73.8567
411|Pune|Maharashtra|1|18.5204|73.8567
412|Pune|Maharashtra|1|18.5204|73.8567
415|Satara|Maharashtra|3|17.6805|74.0183
423|Malegaon|Maharashtra|2|20.5579|74.5287
425|Jalgaon|Maharashtra|3|21.0077|75.5626
440|Nagpur|Maharashtra|2|21.1458|79.0882
451|Khargone|Madhya Pradesh|3|21.8335|75.6150
453|Indore|Madhya Pradesh|2|22.7196|75.8577
464|Vidisha|Madhya Pradesh|3|23.5251|77.8081
492|Raipur|Chhattisgarh|2|21.2514|81.6296
493|Dhamtari|Chhattisgarh|3|20.7074|81.5497
495|Korba|Chhattisgarh|3|22.3595|82.7501
500|Hyderabad|Telangana|1|17.3850|78.4867
503|Nizamabad|Telangana|3|18.6725|78.0941
508|Suryapet|Telangana|3|17.1405|79.6236
515|Dharmavaram|Andhra Pradesh|3|14.4137|77.7212
516|Kadapa|Andhra Pradesh|3|14.4674|78.8241
517|Tirupati|Andhra Pradesh|3|13.6288|79.4192
518|Nandyal|Andhra Pradesh|3|15.4777|78.4836
520|Vijayawada|Andhra Pradesh|2|16.5062|80.6480
524|Nellore|Andhra Pradesh|2|14.4426|79.9865
530|Visakhapatnam|Andhra Pradesh|2|17.6868|83.2185
534|Eluru|Andhra Pradesh|3|16.7107|81.0952
535|Vizianagaram|Andhra Pradesh|3|18.1067|83.3956
563|Kolar|Karnataka|3|13.1357|78.1326
570|Mysuru|Karnataka|2|12.2958|76.6394
572|Tumakuru|Karnataka|3|13.3379|77.1173
575|Mangaluru|Karnataka|2|12.9141|74.8560
577|Shivamogga|Karnataka|3|13.9299|75.5681
580|Dharwad|Karnataka|2|15.4589|75.0078
582|Gadag|Karnataka|3|15.4319|75.6350
584|Raichur|Karnataka|3|16.2120|77.3439
591|Belagavi|Karnataka|2|15.8497|74.4977
600|Chennai|Tamil Nadu|1|13.0827|80.2707
602|Tiruvallur|Tamil Nadu|3|13.1439|79.9089
603|Chengalpattu|Tamil Nadu|3|12.6819|79.9888
605|Puducherry|Puducherry|2|11.9416|79.8083
607|Cuddalore|Tamil Nadu|3|11.7480|79.7714
613|Thanjavur|Tamil Nadu|3|10.7870|79.1378
620|Tiruchirappalli|Tamil Nadu|2|10.7905|78.7047
625|Madurai|Tamil Nadu|2|9.9252|78.1198
636|Salem|Tamil Nadu|2|11.6643|78.1460
638|Erode|Tamil Nadu|2|11.3410|77.7172
6416|Tiruppur|Tamil Nadu|2|11.1085|77.3411
641|Coimbatore|Tamil Nadu|2|11.0168|76.9558
643|Ooty|Tamil Nadu|3|11.4102|76.6950
673|Kozhikode|Kerala|2|11.2588|75.7804
682|Kochi|Kerala|2|9.9312|76.2673
683|Perumbavoor|Kerala|3|10.1071|76.4735
700|Kolkata|West Bengal|1|22.5726|88.3639
711|Howrah|West Bengal|3|22.5958|88.2636
713|Bardhaman|West Bengal|3|23.2324|87.8615
733|Raiganj|West Bengal|3|25.6190|88.1250
734|Siliguri|West Bengal|2|26.7271|88.3953
742|Murshidabad|West Bengal|3|24.1759|88.2802
743|Naihati|West Bengal|3|22.8929|88.4220
744|Port Blair|Andaman and Nicobar Islands|3|11.6234|92.7265
751|Bhubaneswar|Odisha|2|20.2961|85.8245
786|Digboi|Assam|3|27.3930|95.6180
791|Itanagar|Arunachal Pradesh|3|27.0844|93.6053
796|Aizawl|Mizoram|3|23.7271|92.7176
799|Agartala|Tripura|3|23.8315|91.2868
814|Deoghar|Jharkhand|3|24.4852|86.6948
815|Jamtara|Jharkhand|3|23.9629|86.8031
822|Daltonganj|Jharkhand|3|24.0373|84.0691
826|Dhanbad|Jharkhand|2|23.7957|86.4304
834|Ranchi|Jharkhand|2|23.3441|85.3096
845|West Champaran|Bihar|3|26.8028|84.5030
847|Madhubani|Bihar|3|26.3537|86.0719
854|Katihar|Bihar|3|25.5405|87.5719
"""
PLACE = {}
for line in PINS.strip().splitlines():
    p, city, state, tier, lat, lon = line.split("|")
    PLACE[p] = (city, state, f"Tier {tier}", float(lat), float(lon))

CAT = {"Robo Vaccum": "Robot vacuums", "Phones": "Phones", "Air Purifier": "Air purifiers", "Large Appliances": "Large appliances", "Accesories": "Accessories",
       "Rayban": "Ray-Ban Meta", "Extended Warranty": "Extended warranty", "Personal Care": "Personal care", "Coffee Machines": "Coffee machines",
       "Projector": "Projectors", "Home Automation": "Home automation"}


def s(v): return re.sub(r"\s+", " ", str(v)).strip() if v not in (None, "") else ""


def n(v):
    try: return float(str(v).replace(",", ""))
    except ValueError: return None


def place(address, cohort):
    """The last six-digit PIN code in the address. Without one, the team's own city column if it says Bangalore."""
    pins = re.findall(r"(?<!\d)([1-9]\d{2})\s?(\d{3})(?!\d)", address)
    for a, b in reversed(pins):
        for size in (4, 3):
            if (a + b)[:size] in PLACE: return PLACE[(a + b)[:size]]
    if not pins and cohort.lower() in ("bangalore", "bengaluru"): return PLACE["560"]
    if pins: missing["".join(pins[-1])[:3]] += 1
    return None


missing = collections.Counter()


def measures(ls):
    return {"orders": len({l["id"] for l in ls}), "customers": len({l["cx"] for l in ls}), "units": int(sum(l["qty"] for l in ls)),
            "gmv": round(sum(l["gmv"] for l in ls) / 1e5, 5), "nmv": round(sum(l["nmv"] for l in ls) / 1e5, 5)}


def split(ls, key):
    """Groups by key, biggest NMV first."""
    g = collections.defaultdict(list)
    for l in ls: g[key(l)].append(l)
    return sorted(g.items(), key=lambda x: -sum(l["nmv"] for l in x[1]))


def main():
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    path, label = sys.argv[1], sys.argv[2]
    mon = datetime.datetime.strptime(label, "%B %Y")
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    raw = list(wb["Sales Tracker"].iter_rows(values_only=True))
    head = [s(h) for h in raw[1]]
    ls = []
    for i, r in enumerate(raw[2:]):
        r = dict(zip(head, r))
        if s(r["Month"]) != mon.strftime("%B-%y") or not s(r["Payment Status"]): continue
        ls.append({"id": s(r["Shopify Order ID"]) or f"{r['Invoice Date']}|{s(r['Phone Number'])}", "cx": re.sub(r"\D", "", re.sub(r"\.0$", "", s(r["Phone Number"])))[-10:] or f"row{i}", "qty": n(r["SKU Qty"]) or 1,
                   "gmv": n(r["Undiscounted GMV (Epik's)"]) or 0, "nmv": n(r["Link Price"]) or 0, "cat": CAT.get(s(r["Category"]), s(r["Category"]) or "Others"),
                   "brand": s(r["Brand"]).title() if s(r["Brand"]).islower() else s(r["Brand"]) or "Not set", "source": s(r["Sale Source"]).title() or "Not set", "cxType": s(r["CX Type"]) or "New",
                   "place": place(s(r["Delivery Address"]), s(r["Delivery City Cohort"]))})
    if missing: raise SystemExit(f"Add these PIN codes to PINS: {dict(missing)}")
    if not ls: raise SystemExit(f"No rows for {label}")

    blr = lambda l: l["place"] is not None and l["place"][0] == "Bengaluru"
    zone = {"blr": blr, "out": lambda l: l["place"] is not None and not blr(l), "none": lambda l: l["place"] is None}
    mapped = [l for l in ls if l["place"]]
    zones = lambda key: [{"name": k, **{z: measures([l for l in g if f(l)]) for z, f in zone.items()}, "total": measures(g)} for k, g in split(ls, key)]
    cities = [{"name": k[0], "state": k[1], "tier": k[2], **measures(g), "lat": k[3], "lon": k[4]} for k, g in split(mapped, lambda l: l["place"])]
    states = [{"name": k, **measures(g), "cities": len({l["place"][0] for l in g}), "tierNmv": [measures([l for l in g if l["place"][2] == f"Tier {t}"])["nmv"] for t in (1, 2, 3)]} for k, g in split(mapped, lambda l: l["place"][1])]
    top = [c["name"] for c in cities[:15]]

    def matrix(key, cols, value):
        def row(name, g): return {"city": name, "values": [value([l for l in g if key(l) == c]) for c in cols]}
        return {"columns": cols, "rows": [row(c, [l for l in mapped if l["place"][0] == c]) for c in top]
                + [row("All other cities", [l for l in mapped if l["place"][0] not in top]), row("No address", [l for l in ls if not l["place"]])]}

    nmv, orders = lambda g: measures(g)["nmv"], lambda g: measures(g)["orders"]
    cats, brands = [k for k, _ in split(ls, lambda l: l["cat"])], [k for k, _ in split(ls, lambda l: l["brand"]) if k != "Not set"][:12]
    total = measures(ls)
    none = [l for l in ls if not l["place"]]
    snap = {
        "month": label, "source": os.path.basename(path) + " (city from the PIN code)", "builtAt": datetime.datetime.now().isoformat(timespec="seconds"),
        "totals": {**total, "discount": round(total["gmv"] - total["nmv"], 5)},
        "zones": [{"name": name, **measures([l for l in ls if zone[z](l)])} for name, z in (("Bengaluru (BLR)", "blr"), ("Outstation", "out"), ("No address", "none"))],
        "tiers": [{"name": f"Tier {t}" + (" (metros)" if t == 1 else ""), **measures([l for l in mapped if l["place"][2] == f"Tier {t}"])} for t in (1, 2, 3)],
        "noAddress": measures(none) if none else None, "states": states, "cities": cities,
        "categories": zones(lambda l: l["cat"]), "brands": zones(lambda l: l["brand"]), "sources": zones(lambda l: l["source"]), "segments": zones(lambda l: l["cxType"]),
        "cityCategoryNmv": matrix(lambda l: l["cat"], cats, nmv), "cityCategoryOrders": matrix(lambda l: l["cat"], cats, orders), "cityBrandNmv": matrix(lambda l: l["brand"], brands, nmv),
    }
    for what in ("states", "cities"):
        got = sum(x["nmv"] for x in snap[what]) + measures(none)["nmv"]
        if abs(got - total["nmv"]) > 0.01: raise SystemExit(f"{what} NMV {got} does not tie to {total['nmv']}")
    out = os.path.join(ROOT, "data", f"geo-{mon.strftime('%b%y').lower()}.local.json")
    with open(out, "w", encoding="utf8") as f: json.dump(snap, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {out}: {len(ls)} lines, {total}, {len(states)} states, {len(cities)} cities, no address {len(none)}")
    print("Bengaluru GMV", snap["zones"][0]["gmv"], "top", [(c["name"], c["nmv"]) for c in cities[:6]])


main()
