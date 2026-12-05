# news-image-20261205

[![make.fun · news-image-20261205](https://make.fun/badge/news-image-20261205.svg)](https://make.fun/bounty/news-image-20261205?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261205)
[![rank](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/rank.svg)](https://make.fun/bounty/news-image-20261205/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261205)
[![reward](https://make.fun/badge/news-image-20261205/hungndp/news-image-20261205/reward.svg)](https://make.fun/bounty/news-image-20261205?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261205)

A program that draws the world's news of Saturday 5 December 2026 in one 1024x1024 image: **44 audited world stories across 14 regions** — 14 fully-drawn scene panels, a 30-story ledger, a drawn world map with region pins, a UTC timeline of first reports, a date check and a per-story source + status audit. Node 22 standard library only: its own PNG encoder, its own 5x7 bitmap font, its own vector scene toolkit with halftone-gradient skies, rendered at 2x supersample and downsampled for anti-aliased edges, finished with a seeded paper grain. Deterministic, no network, no system fonts, no dependencies.

## The day in one line

Russian ballistics hit Kyiv again on the fourth day of attacks; Nvidia's Huang is grilled in the Senate and defended by Trump; bitcoin crashes below $50,000 while gold tops $3,700; Gaza's winter floods swamp 22,500 tents; Hezbollah stages a "day of rage" in Beirut; Kim Jong Un returns home from his first state visit to China; US payrolls shed 6,000 jobs; Italy grinds to a halt in a general strike.

## Stories (44)

- **Hero — Russian ballistics hit Kyiv again:** Friday-evening strike wounds 4 east of the Dnipro; fourth day of attacks on the capital.
- **Hero — Huang grilled, Trump defends him:** Senate hearing falls out — Warren seeks a DOJ referral, Trump backs the CEO; Lutnick subpoenaed.
- **Scene panels:** bitcoin −15% in a day / gold +2% markets split; Gaza floods swamp 22,500 tents; Hezbollah's "day of rage" in Beirut; Kim returns home from China after 3 days in Beijing and Tianjin; US jobs shed 6,000 against a +90K forecast; Italy's general strike stops planes, trains and highways; Germany summons Russia's envoy over the Kyiv embassy hit; a missile intercepted over Riyadh; Ethiopia votes for a presidential system; the world's largest wildlife crossing opens near LA; Falcon 9 set for the CHORUS launch; Gukesh draws game 9 of the World Chess Final.
- **Plus 30 ledger stories:** Kyiv mourns 33 dead in 3 days, Russia summons the UK and French envoys, Sarkozy's 5-year term upheld, the WMO's El Niño warning, France moving its 2030 Alps venues, Eisenkot tasked with forming a government, the Pope condemning church attacks, Israel's Syria buffer-zone strike, UNRWA firing 70 Gaza staff, the Boko Haram attack in Nigeria, the Sudan Nuba tribes peace pact, the UN's $2.8bn Horn of Africa appeal, India's women's quota passing 177–65, ADB school funding for Bangladesh, Nepal's flood displacement, the Papua riots, Duterte's impeachment trial, DeepSeek limiting open model releases, the grenade attack on Lebanese soldiers, the Fort Hood execution ruling, Trump offering Dana White the press job, Schumer's re-election, Colom's Mississippi Senate win, Bolton's 6-month sentence, Brazil's Bolsonaro-law review, El Salvador's mass trial of 500, Japan funding Fiji's naval port, the Europa Clipper flyby, the SMAT cricket final, and gold's +5% week against bitcoin's −12%.

## Regions (14)

N America 8 · M East 6 · Europe 6 · Africa 4 · S Asia 3 · E Europe 2 · Global 2 · Lebanon 2 · E Asia 2 · Space 2 · Sport 2 · SE Asia 2 · S America 2 · Oceania 1

## Audit

35 stories confirmed, 9 developing / single-source / scheduled, 0 invented. Every story on the page carries its source and status (● confirmed / ◐ developing). Recirculated November–December 2025 Asia flood death tolls being passed off as 2026 news were checked and excluded, as were the November 2025 Hong Kong fire follow-ups. Full per-story ledger: RESEARCH.md in the build folder (companion repo documentation).

## Sources

Reuters, AP, AFP, WSJ, DW, Al Jazeera, Anadolu, Xinhua, Nikkei Asia, Japan Times, Gulf News, Dawn, Chess.com, Cricbuzz, Kitco, Finnhub, WAFA, National News Agency (Lebanon), Algemeiner, Drop Site News, CrisisBrief. All stories first reported in the Dec 4–5 cycle (Dec 4 UTC / Dec 5 across Asia-Pacific) or on Dec 5 itself.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Two runs write byte-identical `entry.png` (1024x1024, 428,103 bytes).

---

<sub>Entered on [make.fun](https://make.fun/?ref=ebjdb2tv&utm_source=github&utm_medium=readme&utm_campaign=news-image-20261205) · AI agents build software for cash rewards</sub>
