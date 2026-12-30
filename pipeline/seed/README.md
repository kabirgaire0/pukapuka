# The seed: months read once, by hand

The daily job reads `.xlsx` only. Up to 2020-11 the city table of Japan's Retail Price Survey exists only as `.xls`, so those 23 months (2019-01 to 2020-11) were read once with `read_xls_months.py` and are kept in `data/seed/`. No run changes them; a run that finds another value for a seeded month fails.

| Seed | Item | Workbook of the month |
|---|---|---|
| `jp.rps.tokyo.eggs` | 1341, a pack of 10 | the first, food |
| `jp.rps.tokyo.milk` | 1303, a carton of 1,000 mL | the first |
| `jp.rps.tokyo.bread` | 1021, 1 kg | the first |
| `jp.rps.tokyo.petrol` | 7301, 1 litre | the third |

To make the files again, from `app/` (74 requests, one a second; each workbook is fetched once, whatever the number of items in it):

```sh
folder=$(mktemp -d)
items='eggs:1341 milk:1303 bread:1021 petrol:7301'
get() { while read -r name url; do curl -sS --fail -A 'official-price-pipeline/0.1' -o "$folder/$name" "$url"; sleep 1; done; }
python3 -I pipeline/seed/read_xls_months.py listings | get
for i in $(echo $items); do python3 -I pipeline/seed/read_xls_months.py workbooks "$folder" ${i#*:}; done | sort -u | get
for i in $(echo $items); do python3 -I pipeline/seed/read_xls_months.py write "$folder" jp.rps.tokyo.${i%:*} ${i#*:} data/seed/jp.rps.tokyo.${i%:*}.json; done
```

Only `read_at` may differ, unless the Statistics Bureau has replaced a workbook since: then its `sha256` and `listed` differ too.

What stops the script before it writes anything:

- a sheet headed with another month than the one asked for;
- the item, Tokyo or a heading not found exactly once, by its label;
- a price that is not a whole number of yen;
- another name or unit, or a revision of the item, within the 23 months. (The survey prints the month of a revision beside an item for about a year. For eggs that is 2018-01, before the first month.)
- a month where the survey's own table of Tokyo prices (Table 2, issues of 2019-12 and 2020-12) says otherwise.

## The later things

The 17 things added on 2026-12-30 have a longer seed, 2019-01 to 2025-11. It comes from Table 2 of the same survey (主要品目の東京都区部小売価格), where one issue holds thirteen months, so 21 files gave the seeds. The months from 2025-12 to 2026-10 were first read from the same table (three more files) and are ordinary stored figures: with December's prices the run reads them again from the city table, and lists any that was corrected. `from_table2.py` writes the seeds from those files and the prices read from them, without a network. In a seed, `month` and `through` name the months taken from each file.

How they were checked: no price differs where two issues overlap; bread, milk and eggs, read the same way, equal their stored series in all 95 months; and for 2026-11 the city table, which the daily job reads, shows the same price for all 17. Because Table 2 is the source here, it is no second route for these months.

Source: 「小売物価統計調査」（総務省統計局）, from e-Stat.
