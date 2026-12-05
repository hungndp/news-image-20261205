# news-image-20261205 — The World in One Page: Saturday 5 December 2026

[![make.fun](https://make.fun/badge/news-image-20261205.svg)](https://make.fun/bounty/news-image-20261205)
[![rank](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/rank.svg)](https://make.fun/bounty/news-image-20261205)
[![reward](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/reward.svg)](https://make.fun/bounty/news-image-20261205)

One image summing up Saturday 5 December 2026's world news, drawn entirely
in code — no photos, no downloaded assets.

## What the page carries

- **44 audited world stories** across **14 regions**, each with its source and
  a confirmed/developing status: **36 confirmed, 8 developing, 0 invented**.
- **14 fully drawn scenes**: Kyiv ballistic strike, the Huang Senate hearing,
  the bitcoin crash below $50K, Gaza winter floods, Hezbollah's day of rage,
  Kim's return from China, the US jobs miss, Italy's general strike,
  Germany summoning the Russian envoy, the Riyadh missile intercept,
  Ethiopia's presidential-system vote, the LA wildlife crossing,
  the Falcon 9 Chorus launch window, and Gukesh's Game 9 draw.
- **Verification furniture**: a dotted world map with 14 region pins, a UTC
  timeline of first reports, a date-check audit box, a 30-story ledger grid,
  and a region tally in the footer that reconciles to 44.

## How it is built

`main.ts` is a Node 22 program using only the standard library. It draws
the page with its own 5x7 bitmap font and vector scene toolkit, renders at
2x supersample, box-downsamples to 1024x1024, and writes `entry.png` with
its own PNG encoder. Seeded paper grain lands the file in the 200–500 KB
band. The program is deterministic: two runs write byte-identical output.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# wrote out/entry.png (307627 bytes, 44 stories, 14 regions, 14 scenes, grain 0.09)
```

## Licence

MIT — see [LICENSE](LICENSE).
