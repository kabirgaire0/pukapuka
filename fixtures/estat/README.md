# Listing pages of e-Stat

One page a month lists the files of Japan's Retail Price Survey. Recorded 2026-12-30 13:50 JST, one second apart:

    curl -sS --fail -A 'official-price-pipeline/0.1' -o <page> 'https://www.e-stat.go.jp/stat-search/files?page=1&layout=datalist&cycle=1&toukei=00200571&tstat=000000680001&tclass1val=0&year=<year>&month=<month>&result_back=1'
    python3 -I fixtures/estat/cut.py <page> fixtures/estat/<file>

| File | `<year>` | `<month>` | What it shows |
|---|---|---|---|
| `2026-11.html` | `20260` | `24101211` | A published month: the city table in four workbooks, a list of towns under the same table name without prices, and the survey's other tables |
| `not-yet.html` | `20260` | `24101212` | 2026-12: the Tokyo-only table is out, the city table is not |
| `nothing-yet.html` | `20270` | `11010301` | 2027-01: nothing is out, and the page says that it found nothing |

`cut.py` keeps the title, the descriptions and the list of results as they arrived, and drops the site's frame.
The workbooks are in `fixtures/xlsx/`.

Source: 「小売物価統計調査」（総務省統計局）, from e-Stat.
