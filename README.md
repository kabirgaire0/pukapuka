# Pukapuka

What happens to everyday prices in Japan, from official statistics, in Japanese and English.
Things that got dearer float, things that got cheaper sink, and five tools let you work with your own numbers.

![The first page: things from Tokyo's shops hang from balloons or sink under water, by how much their price changed in a year](share/readme-home.png)

*The first page with the figures of November 2026.*

**Open the site: [pukapuka.kabir-gaire123.workers.dev](https://pukapuka.kabir-gaire123.workers.dev/en/)** · [日本語](https://pukapuka.kabir-gaire123.workers.dev/ja/)

**State on 2027-01-02:** online. GitHub looks for new figures twice a day, and Cloudflare publishes every change on `main` after the checks have passed.

**Who did what:** I am Kabir Gaire. I set the goal: a site of interactive finance graphs that costs about 500 yen a month to run, with the planning done first. I set up six AI sessions, one to hand out the work and five to do it. They wrote the code and most of the words, and checked each other's work under written rules.

A finished version had passed its checks. I sent it back: I had asked for a site, and it read like a blog post. In a later draft, Tokyo and the US raced to fill a basket. I asked what that was for, because it seemed to look down on Japan, and it went. I also asked for the switch between Japanese and English.

## How a figure gets from an office to the page

```text
Statistics Bureau of Japan   Bank of Japan   US Bureau of Labor Statistics
              \                    |                    /
               fetch      pipeline/sources/   only three hosts, no packages
                 |
               read       by label, never by place in the sheet
                 |
               check      a month lost? a jump too large? an item redefined?
                 |          any "yes": stop, nothing is written, a person looks
               write      data/*.json       59 monthly series, corrections listed
                 |
               build      src/              about 190 static pages, charts drawn in the HTML
                 |
               browser    the same drawing code makes the charts move
```

If the US office gives no answer, its stored figures stay and the rest goes on. Everything else stops the run.

## Five decisions worth reading

| Decision | Where it shows | What it costs |
|---|---|---|
| Stop rather than guess: all series pass, or nothing is saved | [pipeline/run.ts](pipeline/run.ts), and [what a person does then](pipeline/README.md) | one odd figure holds up all the others |
| No package runs where figures are fetched, because that job may write to the repository | [pipeline/xlsx.ts](pipeline/xlsx.ts), [daily.yml](.github/workflows/daily.yml) | our own spreadsheet reader, some 280 lines |
| No chart library and no framework in the browser; build and browser draw with the same code | [src/tools/chart.ts](src/tools/chart.ts), [src/lib/nodes.ts](src/lib/nodes.ts) | every axis, label and touch written by hand |
| When an office corrects a figure, the site keeps a list that only grows | [pipeline/contract.ts](pipeline/contract.ts), [check-corrections.ts](scripts/check-corrections.ts) | a correction older than twelve months waits for a yearly look by hand |
| A statement that rests on a page nobody has read holds up the release | [src/lib/unread.ts](src/lib/unread.ts), [check-release.ts](scripts/check-release.ts) | reading that no program can do |

## Tests

More than 1,200 automatic tests, all passing on 2027-01-02:

- about 750 on the pipeline, the data and the sums, with real files of the offices ([fixtures](fixtures)) and with answers made up to be wrong;
- about 180 on the site's code, the workflows and the guards, and some 20 on the built pages;
- about 330 in a real Chrome: phone and desktop, keyboard, no script, less motion.

Separate checks look for private data, for changed packages, and for unsafe settings in the workflows. For 17 of the 21 things, Tokyo's prices of the last twelve months (204 figures) were compared between two tables of the same survey: none differed. That finds mistakes in our reading, not in the survey.

## Run it

Node 24.12 or newer and npm 11.10 or newer. The browser tests need Chrome.

```sh
npm ci
npm test && npm run test:site
npm run build && npm start        # then open the address it prints
npm run test:dist && npm run test:browser
```

The figures are in the repository, so nothing above asks an office. `npm run pipeline` does, and the US office allows only so many requests a day: run it once, not in a loop.

## Sources and licences

- **Prices in Tokyo and the price index:** Statistics Bureau of Japan, Retail Price Survey and Consumer Price Index, through e-Stat, under its Public Data License 1.0. 出典：「小売物価統計調査」「消費者物価指数」（総務省統計局）. Amounts such as a dozen eggs, and all changes in per cent, are worked out by this site.
- **Exchange and interest rates:** This service uses the API provided by the "Bank of Japan Time-Series Data Search." The Bank of Japan does not guarantee the content of the service.
- **US prices:** U.S. Bureau of Labor Statistics, Average Price Data; public domain, as data.gov lists it. The terms of its data service are still unread. Each series names its source and licence in [data/registry.json](data/registry.json).
- **Fonts:** [Archivo](public/fonts/LICENSE-archivo) and [a cut of Noto Sans JP](public/fonts/LICENSE-site-ja), both under the SIL Open Font License 1.1.
- **This code:** no licence chosen yet, so all rights are reserved.

## 日本語の要約

ぷかぷかは、日本の身近な値段の動きを公的な統計から見せるサイトです。値上がりしたものは浮かび、値下がりしたものは沈みます。自分の数字で試せる試算も五つあります。数字はすべて自動で確認し、一つでもおかしければ更新を止めて人が見ます。サーバーもグラフのライブラリーも使わない静的サイトで、自動テストは1,200件以上。サイトは[こちら](https://pukapuka.kabir-gaire123.workers.dev/ja/)で公開中です（2027年1月2日現在）。
