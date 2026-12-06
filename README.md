# news-image-20261205 — v2b: The World in One Day, Saturday 5 December 2026

[![make.fun](https://make.fun/badge/news-image-20261205.svg)](https://make.fun/bounty/news-image-20261205)
[![rank](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/rank.svg)](https://make.fun/bounty/news-image-20261205)
[![reward](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/reward.svg)](https://make.fun/bounty/news-image-20261205)

One image that sums up Saturday 5 December 2026's world news: **46 audited
world stories across 15 regions, 16 fully-drawn scene panels, a 30-story
ledger, a dot world map, a UTC timeline of first reports, and a date check** —
every story carrying its source and its status (38 confirmed, 8 developing,
0 invented).

## The day

Russian ballistics hit Kyiv again; Nvidia's Huang is grilled in the Senate
and defended by Trump; bitcoin crashes below $50K while gold tops $3,700;
Gaza's winter floods swamp 22,500 tents; Hezbollah's "day of rage" in Beirut;
Kim Jong Un returns home from his first state visit to China; US payrolls
shed 6,000 jobs; Italy's general strike stops planes, trains and highways.

## How it is made

`main.ts` (Node 22, standard library only) draws the whole page itself: its
own PNG encoder, its own 5×7 bitmap font, vector scene art, 2× supersampling
with box downsampling, halftone sky gradients and seeded paper grain. No
network, no system fonts, no dependencies. The render is deterministic —
two runs write byte-identical files.

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node --experimental-strip-types main.ts
# wrote /tmp/out/entry.png (431717 bytes, 46 stories, 15 regions, 16 scenes)
```

## Sources

Every story is drawn from the research ledger in the builder's notes
(`RESEARCH.md` in the competition workspace): Reuters, AP, AFP, WSJ, DW,
Al Jazeera, Anadolu, Xinhua, Nikkei Asia, Japan Times, Gulf News, Dawn,
Chess.com, Cricbuzz, Kitco, Finnhub, WAFA, National News Agency (Lebanon),
Algemeiner, Drop Site News, CrisisBrief. Date traps excluded: recirculated
Nov–Dec 2025 Asia flood tolls misreported as 2026, November 2025 Hong Kong
fire follow-ups, and 1 December items reported as stale.

## License

MIT — see [LICENSE](LICENSE).
