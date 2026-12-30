# Workbooks for the `.xlsx` reader's tests

`make.py` writes every file here, with Python's standard library alone. Run from `app/`, it gives the same bytes each time:

    python3 -I fixtures/xlsx/make.py                                       (all but the real ones)
    python3 -I fixtures/xlsx/make.py 000040545258.xlsx 000040545260.xlsx 000032045262.xlsx   (those as well)

The tests are in `tests/unit/xlsx.test.ts`. The exact change behind each file is one line in `make.py`.

## Real, cut down

The city table of the Retail Price Survey (Statistics Bureau of Japan, from e-Stat), downloaded 2026-12-30, the first two at 10:48 JST and the third at 13:53:

    curl -sS -A 'official-price-pipeline/0.1' -o <id>.xlsx 'https://www.e-stat.go.jp/stat-search/file-download?statInfId=<id>&fileKind=0'

| File | From `<id>` | sha256 of the original, its start | Kept |
|---|---|---|---|
| `city-2026-11.xlsx` | `000040545258` (part 1) | `19b912d5f7fde6be…` | rows 1–11; 14 bread, 64 milk, 70 eggs |
| `city-2026-11-part3.xlsx` | `000040545260` (part 3) | `d3af332f39dd5a9d…` | rows 1–11; 111 petrol |
| `city-2020-12.xlsx` | `000032045262` (part 1) | `45b5214ed35c2053…` | rows 1–11; the rows of bread, milk and eggs; the whole second sheet |

Petrol is in another workbook than the food, so 2026-11 has two files. 2020-12 is the first month in this format; until 2023-05 a workbook also holds a list of towns, which has a column of item codes too. Document properties and printer settings are left out: they describe the office that made the file, not the prices.

## Made by hand, must be read

`small` (both sheets, a gap, a reading, entities), `stored`, `descriptor` (sizes after the data), `sheet-name`, `hidden-sheet` and `very-hidden-sheet` (the first of two), `external-rel`.

## Made by hand, must be refused

| What is wrong | Files |
|---|---|
| A cell | `formula`, `inline-string`, `boolean`, `error-cell`, `cell-type`, `number-form`, `huge-number`, `two-values`, `mixed-value`, `shared-index`, `duplicate-cell`, `stray-text`, `wrong-row`, `no-reference`, `log-line` |
| A row or a sheet | `duplicate-row`, `stray-element`, `no-row-number`, `no-sheet-data`, `sheet-outside`, `sheet-external` |
| The XML | `doctype`, `unknown-entity`, `bad-reference`, `cdata`, `broken-xml`, `cut-xml` (ends after row 2, checksum right), `bad-utf8`, `stray-string` |
| The archive | `encrypted` (the flag only; the data is plain), `zip64`, `method` (one entry says 12; it is packed like the others), `duplicate-entry`, `bad-crc`, `bomb` (21 MB, its header says 400 bytes), `bomb-declared` (21 MB, and says so), `comment`, `not-a-workbook.zip`, `page.html` |
