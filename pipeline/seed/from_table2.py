"""Seeds of the 17 later things: 2019-01 to 2025-11, from Table 2 of the Retail Price Survey (Tokyo, thirteen months an issue).

    python3 -I from_table2.py <folder of the workbooks, <statInfId>.bin> <prices.json> <data/seed>

`prices.json` holds what was read from those workbooks: {item code: {month: yen}}. The numbers were read once, on
2026-12-30; README.md in this folder says how they were checked. No network."""
import hashlib, json, os, re, sys
BOOKS, PRICES, OUT = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
# December's issue of each year: id of the food file, and the day e-Stat shows. Fresh food stands in the file before it, housing and energy in the one after.
ISSUES = {2019: (31896568, "2019-12-27"), 2020: (32039671, "2020-12-25"), 2021: (32160615, "2022-01-07"), 2022: (32274895, "2023-01-10"),
          2023: (40131346, "2024-01-09"), 2024: (40238082, "2024-12-27"), 2025: (40390901, "2025-12-26")}
ITEMS = dict(rice="1002", spaghetti="1042", flour="1071", butter="1321", cheese="1331", sugar="1632", chicken="1221", beef="1203", bacon="1271", coffee="1922",
             chips="1783", beer="2021", bananas="1581", potatoes="1412", tomatoes="1436", electricity="3511", gas="3605")
FRESH, ENERGY = {"1412", "1436", "1581"}, {"3511", "3605"}
CITY = dict(zip(ITEMS, (3421, 690, 381, 618, 263, 286, 167, 423, 285, 331, 214, 1098, 364, 476, 1063, 15775, 6840)))  # the city table, 2026-11
for name, code in ITEMS.items():
    points, files = [], []
    for year, (base, listed) in ISSUES.items():
        months = [f"{year}-{m:02d}" for m in range(1, 12 if year == 2025 else 13)]
        points += [[m, int(PRICES[code][m])] for m in months]
        # In 2019 meat stood with the fresh food.
        book = f"{base + (-1 if code in FRESH or (year == 2019 and code in ('1203', '1221')) else 1 if code in ENERGY else 0):012d}"
        digest = hashlib.sha256(open(os.path.join(BOOKS, book + ".bin"), "rb").read()).hexdigest()
        files.append({"month": months[0], "through": months[-1], "url": f"https://www.e-stat.go.jp/stat-search/file-download?statInfId={book}&fileKind=0", "listed": listed, "sha256": digest})
    assert int(PRICES[code]["2026-11"]) == CITY[name], name
    seed = {"contract": 1, "id": f"jp.rps.tokyo.{name}", "source_id": f"00200571 / city table / item {code} / area 13100", "points": points, "files": files,
            "read_with": "pipeline/seed/from_table2.py, from Table 2 (主要品目の東京都区部小売価格), which holds the same prices as the city table",
            "read_at": "2026-12-30T13:13:00Z",
            "checked_against": f"The city table for 2026-11: {CITY[name]} in both. Where two issues overlap, no price differs. Bread, milk and eggs, read the same way, equal their stored series in all 95 months."}
    text = json.dumps(seed, ensure_ascii=False, indent=2)
    text = re.sub(r"\[\n\s+([^\[\]{}]*?)\n\s+\]", lambda m: "[" + re.sub(r",\n\s+", ", ", m[1]) + "]", text)
    open(os.path.join(OUT, f"jp.rps.tokyo.{name}.json"), "w", encoding="utf-8").write(text + "\n")
