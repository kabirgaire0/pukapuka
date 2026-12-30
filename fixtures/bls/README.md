# A recorded answer of the U.S. Bureau of Labor Statistics

`eggs-2019-2026.json` is one real answer of the Bureau's public data API, version 1, exactly as it arrived. `tests/unit/bls.test.ts` reads it; no test opens a connection.

| | |
|---|---|
| Asked for | Series `APU0000708111` (eggs, one dozen, U.S. city average, not seasonally adjusted), 2019 to 2026 |
| Recorded | 2026-12-30 13:42 JST, with one request |
| Size | 8,397 bytes; its sha-256 begins `583e89ac078d` |
| Holds | 95 rows, newest first, January 2019 to November 2026: 94 numbers, and October 2025 as `"-"` with footnote `X` ("Data unavailable due to the 2025 lapse in appropriations") |

The command, run in `app/`:

```sh
node --input-type=module -e '
import { writeFileSync } from "node:fs";
import { fetchBytes } from "./pipeline/http.ts";
const body = JSON.stringify({ seriesid: ["APU0000708111"], startyear: "2019", endyear: "2026" });
writeFileSync("fixtures/bls/eggs-2019-2026.json", await fetchBytes("https://api.bls.gov/publicAPI/v1/timeseries/data/", { method: "POST", body, contentType: "application/json", maxBytes: 2_000_000 }));'
```

The service allows few requests a day without a key, so record again only for a reason. A figure that then differs from the tests is a finding to report, not a test to change.

## What else the service does

Seen with two more requests in the same minute. Their answers are not kept here; the tests quote the two messages word for word.

- **A year with no figure yet (2019 to 2027).** The status is still `REQUEST_SUCCEEDED`, the 95 rows are the same, and `message` holds "No Data Available for Series APU0000708111 Year: 2027". This is normal every January, until the first figure of the new year is out.
- **More than ten years (2015 to 2026).** The status is still `REQUEST_SUCCEEDED`, but the rows end in December 2024: the newest years are dropped. `message` holds "Year range has been reduced to the system-allowed limit of 10 years." `fetchBls` therefore refuses a span of more than ten years. A request that starts in 2019 reaches that point in January 2029, and has to be split in two by then.

Footnote `P` ("preliminary") does not occur in this answer. The Bureau's wage series carry it on their newest two months (seen in spike A on the same day).
