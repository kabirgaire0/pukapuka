# The run, and what to do when it stops

`npm run pipeline` fetches every series in `series-list.ts`, checks everything in memory and then writes what differs in `data/`. When it stops with an error from a source or a check, **nothing was written**: the site keeps yesterday's figures. The message begins with the series and, where there is one, the month. The next day's run tries again by itself.

## What a run asks for

| Provider | On a quiet day | When Tokyo has a new month |
|---|---|---|
| US Bureau of Labor Statistics | 1 request for all US series (at most 25 series fit in it) | the same |
| Bank of Japan | 4, one for each series | the same |
| e-Stat, Tokyo's prices | 5 or 6: the listing page and the three workbooks of the newest month we hold, and a listing page for each month after it | about 53 in one go, once a month: a listing page and three workbooks for each of the thirteen months from a year ago to the new one, and the page of the month after. One request a second or slower, about two minutes |
| e-Stat, the price index | 1, a file of 280 kB with every month since 1970 | the same |

Together that is 11 or 12 requests on a quiet day, and about 59 on the day of new prices.

On 2026-12-31 the months 2025-12 to 2026-11 were read once this way, 48 requests in 99 seconds: all 252 prices of the 21 things were the stored ones, e-Stat refused nothing, and no mark was unknown.

What an average household spends comes out once a year as a PDF. A person enters it in `spending.ts`.

## When it stops

"You" is the person who looks after the site. Never edit a file in `data/` by hand. Change the list or the code, then run again.

| The message says | What it means | What you do |
|---|---|---|
| `HTTP …`, `the connection to … failed`, `no full answer from …`, `the answer from … is empty`, `BLS refused` | The provider was away, or a daily allowance was used up | Wait a day. After three days, open the provider's site. From a Japanese office it stops the run; from BLS it does not, see "When BLS does not answer" |
| `BLS says: …` | The US provider answered with a remark of its own, not with figures alone | Read the sentence: it is theirs. It may name a wrong year, a closed series or planned work. If it asks for nothing, wait a day |
| `the newest figure is more than … months behind` (three) | The provider stopped, or moved or renamed its table | Open the provider's page. If newer figures are there, the reader in `sources/` must be changed. If not, the figures are late: the run stays stopped until they come |
| `… is …% from … in … ; the limit is …%`; for an interest rate `… points from … in … ; the limit is … points` | A figure far from the month before it: a real jump, or another item or unit | Read that month on the provider's page. If the figure is right, add the month to `known` of that series, as shown below, with the reason `"jump"`. Leave `max_step` as it is. If the price falls back as sharply later, that month needs its own entry |
| `… stored months changed in one run` | The provider revised many months, or sent another series | Look for the provider's notice. If it announces a new base year, see `its weight is …` below. If it announces the revision, raise `max_revised`, run once, and set it back |
| `… is outside the range` | As above, beyond what we thought possible | The same check, then `range` |
| `lost` | A month we hold is not in the new answer, or has no value there | Compare with the provider's page. If the provider took the figure back, add the month to `known` with the reason `"withdrawn"`: the next run takes the value out and lists it under `revised`. If it is only missing by mistake, wait: the stored figure stays |
| `missing` | The provider left out a month between two others | If it never published that month, or took it back, add the month to `known` with the reason `"withdrawn"` |
| `a month that has not come yet` | The answer holds a figure for a future month: a wrong column or year was read, or this machine's clock is wrong | Check the date of the machine, then the month on the provider's page. If theirs is wrong, wait for the correction |
| `the answer lacks the first month` | The very first run of a series got an answer that starts too late | Compare the first month on the provider's page with the list. For Tokyo's prices, check that the file in `data/seed/` is there |
| `where the seed has …` | A month read once by hand now differs | Read the month's file again by the way in `seed/README.md`. No run changes a seeded month |
| `was made from … and our list says …` | `source_id` was changed in the list, so two items would become one line | If the change is right, give the new series a new `id`. If not, undo it |
| `is not as we know it` | The survey changed the item itself, such as its name, size or unit | The most important one for Japan. Read the survey's description of the item. If it is another product now, the line must not simply go on: note the change under `events` and decide whether the months may be compared |
| `the page is not a listing` | e-Stat answered with another page: maintenance, or a new design | Open the address in a browser. Maintenance: wait. A new design: `sources/estat-rps.ts` must be changed |
| `its name is …, not as we know it`, `its weight is …, and we hold …` | The price index has new weights or a new base year (the next is due about 2031), or its columns moved | Read the office's notice. With a new base every figure changes: enter names, weights and base in `cpi-list.ts`, the new file's number in `series-list.ts` and `sources/cpi.ts`, and check each sentence of the site that names 2025. The next run then takes all months at once and writes one entry for each series in `corrections.json`, not one for each month |
| `is gone; the list only grows`, `is not on the list, and build.json names it as revised` | The list of corrected figures lost entries. It only grows, and no run shortens it | Put the file back from the project's history. Only a loss of the last run's entries, or of the whole file, is noticed |
| `is not a number`, `is not accepted`, `is not one we know`, `not as expected`, `cut short`, `not a workbook` | The answer has a form or a mark we have not seen | Open the file. A new mark or form needs a person's decision, then a change in `sources/` or `xlsx.ts` |
| `known: … no longer applies` | **No stop.** The withdrawn figure is back, or the jump is within the limit now | Take the entry off the list |
| `EACCES`, `ENOSPC` | This machine could not write | The one case where a part was written. Repair the cause and run again: the next run completes the rest. If several series had a corrected month, one may be missing under `revised` in `build.json`; to avoid that, put `data/` back as it was before the run |
| Anything else | The form of an answer changed | The message names the file, the sheet or the month. Open it and compare it with what the code expects |

An entry in `known`, in `series-list.ts`. It excuses that one month and nothing else:

    known: [{ month: "2027-02", reason: "jump", note: "Read on the provider's page on 2027-03-12: 3.910 is right." }],

The run goes twice a day, at 06:17 and 12:37 in Japan, so each office is asked twice as often as the table for one run says.

**When BLS does not answer** (it refuses, or cannot be reached), the run keeps the stored US figures, takes Japan's, and ends without an error. It prints one warning, `No answer from BLS since …`, which GitHub shows on the page of the run, and `no_answer` in `build.json` names the office and the first day; it is empty again with the next answer. An answer that arrives and fails a check still stops the whole run.

Nobody gets a message about such a warning, so look at `no_answer` in `build.json` at the monthly look at the US figures (below). If nobody does, the run itself stops once the newest US figure lies more than three months back: with figures up to November, on 1 March. From that day Japan's figures stand still too, and the failed run is what GitHub reports.

What no run notices: a correction to an older month of Tokyo's prices until the next month is out; one to a month older than twelve months, for which a person looks once a year (below); and one to a month in a seed (2019-01 to 2020-11 for eggs, milk, bread and petrol, to 2025-11 for the other things).

When the survey changes an item, its table prints the month beside it, and the run stops with `is not as we know it`. Add the month to `changedIn` of that series in `series-list.ts` and to `revisions` in `sources/estat-rps.ts`: the charts then mark it.

## Dates to keep

No run reminds you of these, except of the rules behind "My pay".

- **Once a month: the five newest US figures, by eye.** A person compares the newest price of eggs, milk, bread, petrol and electricity with the BLS pages named as `source_url` in the registry. No second route exists for them that a program may use, and the BLS pages refuse programs.
- **50 days without a commit: see that the schedules are still on.** In a public repository GitHub switches scheduled workflows off "when no repository activity has occurred in 60 days" ([GitHub's page](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows), read on 2026-12-30). It does not say what counts as activity; we count commits. The daily run, the watcher and the weekly look would stop together, so none of them could report it. New figures bring a commit about once a month, so this happens only if the data stand still. If the newest commit is over 50 days old, open the Actions page and see that all three workflows are on.
- **Each February or March: what households spend.** The Statistics Bureau publishes the survey of the year before. Enter it in `spending.ts`; the run checks that the ten groups make the total.
- **Each time the government announces a discount on electricity and gas:** add its period to `DISCOUNTS` in `series-list.ts`, in months of the survey, which are the months of use plus one, with a page that was read and the ministry's announcement. The last one listed is 2027-01 to 2027-03.
- **By early March 2027: does the winter's discount go on?** On 2026-10-29 the [Prime Minister](https://www.kantei.go.jp/jp/105/statement/2026/1029kaiken.html) named the use of December to February and left March open. If March is added, change the last entry of `DISCOUNTS` from `2027-03` to `2027-04`, with the page that says so.
- **Before the release: the terms of the US data service.** They refuse programs, so nobody has read them; they may wish for a credit line, and may limit how often a program asks. The figures themselves are in the public domain, as data.gov lists them. `check-release` stops at every US series until the owner has read the terms, or has accepted going out without that: the owner's answer, with its day, then replaces `US_TERMS` in `series-list.ts`, in one of the two forms written there.
- **If a person has the time: the pages no program may open.** The seven announcements of the ministry and the energy agency's page on petrol stand in the notes of `jp.rps.tokyo.electricity` and `jp.rps.tokyo.petrol`. What we say rests on other official pages, which a session read on 2026-12-31. The US office's [fact sheet on average prices](https://www.bls.gov/cpi/factsheets/average-prices.htm) should say whether US food prices leave sales tax out; until somebody has read it, the site does not say so.
- **By 19 March 2027, and then every few months: the days of the next prices.** They are copied by hand into `OUT` in `src/lib/load.ts` from the [office's calendar](https://www.e-stat.go.jp/release-calendar/statistics/00200571). On 2026-12-30 it named 2027-01-22, 2027-02-19 and 2027-03-19, and nothing later. The days a week later are for the early Tokyo table, which the run does not read. Add one entry for each month of prices, written like `"2027-02": "2027-03-19"`, then run `npm run build`. A day that has passed, or is missing, is simply not shown.
- **Whenever Japanese words in `src/` or `data/things/` change: the headline font.** `public/fonts/site-ja.woff2` holds only the characters it was cut for; any other would show in the reader's own font. In `app/`, in this order:

      npm run build
      node share/cut-font.ts ../spikes/U-font/node_modules/@expo-google-fonts/noto-sans-jp
      npm run build

  The second command writes the font and `share/site-ja.txt`, the list of its characters. It needs `hb-subset` on the machine and the folder of the package `@expo-google-fonts/noto-sans-jp` 0.4.4, which stays outside `app/`. Then enter the new sha256 of the font (`shasum -a 256 public/fonts/site-ja.woff2`) under `KNOWN` in `scripts/scan-tree.ts`.
- **Each February and March: the rules behind "My pay".** They stand in `src/tools/takehome-rules.ts`, each with its page, the day it was read and its last day (`until`). The weekly job runs `scripts/check-rules.ts`, which fails from 30 days before the first of them ends. If nobody acts, the page says from the day after that some of its rules have run out, and goes on counting by them.

  | Last day | What ends | Where the new one stands |
  |---|---|---|
  | 2027-02-28 | health and care insurance rates, and the pay grades (Tokyo) | 協会けんぽ has a page for each year; [the one for 2026](https://www.kyoukaikenpo.or.jp/about/business/insurance_rate/rate_prefectures/r08/index.html), and the premium table for Tokyo. No page we read says on which day the new rates come out |
  | 2027-03-31 | the child support levy; employment insurance | the same premium table; a new leaflet of the labour ministry ([2026](https://www.mhlw.go.jp/content/001692566.pdf)) |
  | 2027-08-31 | the pension's highest standard pay, 650,000 yen | already law: 680,000 from 2027-09-01, 710,000 from 2028-09-01, 750,000 from 2029-09-01 ([ministry](https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000147284_00024.html)) |
  | 2027-12-31 | the basic deduction for income tax, and the least salary deduction for income tax and for resident tax | the tax agency's year-end guide of the new year ([2026](https://www.nta.go.jp/publication/pamph/gensen/nencho2026/pdf/nencho_all.pdf)); for resident tax [the interior ministry](https://www.soumu.go.jp/main_content/001053325.pdf) |

  For each new rule enter the value, `from`, `until`, `read` and `page`. Set `YEAR` only when all the rules have been read again. Then run `npm test`: `tests/unit/takehome-math.test.ts` compares with the printed table of 2026 in `tests/unit/takehome-table.ts` and with sums done by hand, so it fails until the new table is typed in and the sums are done again. Look also at the steps of the salary table in `takehome-math.ts` and at the sentences about 2026 and 2027 in `takehome.ts`.
- **Each January: Tokyo's older prices, by hand.** The run reads only the last twelve months again, so a correction older than that is not noticed. Open the survey's Table 2 (主要品目の東京都区部小売価格) on e-Stat, in the December issues of the last few years: each holds thirteen months. Compare a few months of each thing with `data/series/`, and look for a notice of corrections. If a figure was corrected, do not edit `data/`: the change goes through the code, and for a seeded month through its seed.
- **March 2027: Japan's tax on food.** By the law of 2026-12-14 it falls from 8% to 1% on 2027-04-01, for two years. The site says so by itself as soon as the prices of April 2027 are in. Open the [National Tax Agency's page](https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/zeiritsuhikisage.htm) and check that the rate and the date still stand. If not, change or remove `FOOD_TAX` in `series-list.ts` before those prices come in.
- **Early 2029: the end of those two years.** The return to 8% is not in the list. When its date is certain, add it to `FOOD_TAX` as a second event.
