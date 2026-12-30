# The recorded price index

`cpi-1970-2026.csv` is cut by `cut.py` from e-Stat's file `statInfId=000040482943`, `fileKind=1`, downloaded on 2026-12-30 (280,169 bytes): the consumer price index of Japan by group, 2025 = 100, linked back to 1970. It keeps the thirteen columns we read, one we do not (0003), and every month. The file is Shift_JIS with CRLF; six rows of headings stand above the months: names in Japanese and in English, codes, two more, and the weights.

Source: Statistics Bureau of Japan, Consumer Price Index. 出典：「消費者物価指数」（総務省統計局）
