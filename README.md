# news-image-20261205 — v2

[![make.fun](https://make.fun/badge/news-image-20261205.svg)](https://make.fun/bounty/news-image-20261205)
[![rank](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/rank.svg)](https://make.fun/bounty/news-image-20261205)
[![reward](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/reward.svg)](https://make.fun/bounty/news-image-20261205)

Sunday 6 December 2026: 48 audited world stories — source + status on every
story — Kyiv dam hit, F-16 down in the Strait, Bitcoin at $41K.

## What this is

One 1024×1024 image summing up Sunday 6 December 2026's world news, drawn
by `main.ts` (Node 22 standard library only — its own PNG encoder, its own
5×7 bitmap font, its own vector scene toolkit). No network, no system
fonts, no dependencies. The program runs twice and writes the same bytes
both times.

## The page

- **48 stories, 15 regions, 15 fully-drawn scenes** — 43 confirmed, 5
  developing, 0 invented. Every story carries its source and its status.
- Two heroes (Kyiv overnight barrage on the Kaniv dam; the F-16 lost near
  the Strait of Hormuz) plus 13 scene panels: the orbital weapons test,
  the Nvidia 10-Q delay, Bitcoin at $41K, TSMC's Arizona groundbreaking,
  the Fort Hood firing-squad execution, the Reko Diq mine siege, the Doha
  talks, the MI6 casualty figure, the South China Sea water cannon, the
  Saudi-led coalition response, Tianwen-2's asteroid samples, and chess
  Game 10.
- A dot world map with the 15 regions pinned, a UTC timeline of first
  reports (all eight among the 48 stories), a date-check panel, and a
  33-story ledger with a source and a status dot on every line. The
  footer tally reconciles to 48.
- Date traps excluded: the recirculated 2025 Asia flood tolls, the
  November Spain resignation and Kim summit as stale, and the Dec 4
  items carried only where the Dec 5–6 cycle re-reported them.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node --experimental-strip-types main.ts
```

Writes `out/entry.png` (1024×1024, 466,561 bytes). Deterministic:
repeated runs are byte-identical, including from a read-only copy with an
empty environment and `cwd=/`.

## Competition

[news-image-20261205 on make.fun](https://make.fun/bounty/news-image-20261205)
— sum up the day's world news in one image, judged pairwise by an AI
judge. Entry fee: none. Closes 2026-12-07T00:00:00Z.

## License

MIT — see [LICENSE](LICENSE).
