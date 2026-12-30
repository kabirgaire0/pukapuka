# A recorded answer of the Bank of Japan

`usdjpy-2019-2026.json` is one real answer of the API of the "Bank of Japan Time-Series Data Search", exactly as it arrived. `tests/unit/boj.test.ts` reads it; no test opens a connection.

| | |
|---|---|
| Asked for | Database `FM08`, series `FXERM07`: yen per US dollar, spot rate at 17:00 in Tokyo, average in the month, from 2019-01 |
| Recorded | 2026-12-30 15:19 JST, with one request, after the notice below was read |
| Size | 1,873 bytes; its sha-256 begins `fab496b22de4` |
| Holds | 95 months, January 2019 to November 2026, oldest first, none empty. The month still running is not listed |

```sh
curl -sS -A 'official-price-pipeline/0.1' 'https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en&db=FM08&code=FXERM07&startDate=201901'
```

## The bank's conditions

From its [notice on the use of the API](https://www.stat-search.boj.or.jp/info/api_notice_en.pdf), read on 2026-12-30. The [manual](https://www.stat-search.boj.or.jp/info/api_manual_en.pdf) describes the address and the answer.

- **Credit**, in any service that is released, where users find it easily:
  > This service uses the API provided by the "Bank of Japan Time-Series Data Search." The Bank of Japan does not guarantee the content of the service.
- **At release**, an email to the bank's Research and Statistics Department. The notice gives the address and the subject line. A person sends it.
- **Automated use** is what the service is for. "Excessive access frequency" is forbidden and may lead to a restriction; no number is given. We ask four times a run, once for each series.
- The bank may change or suspend the service without notice.

## The interest rates

`deposit-2022-2026.json` (IR02, DLDR121N), `deposit-1year-2022-2026.json` (IR02, DLDR43TL61YN) and `loans-long-2019-2026.json` (IR04, DLLR2CIDBNL3) are whole answers of 2026-12-30, from the same address with those codes and `startDate` 202204, 202204 and 201901.
