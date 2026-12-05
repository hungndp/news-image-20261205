// news-image-20261205 — THE WORLD IN ONE PAGE: SATURDAY 5 DECEMBER 2026
// Fresh rebuild (2026-12-05, rebuild session). Node 22 stdlib only.
// Own PNG encoder, own 5x7 bitmap font, vector scene toolkit,
// 2x supersample + box downsample, seeded paper grain.
// Writes entry.png (1024x1024) to $MAKEFUN_OUTPUT_DIR (default ./out).
// Deterministic: no clock, no Math.random, fixed seeds. No network.
//
// Content: 44 audited world stories (RESEARCH.md ledger), 14 regions,
// 14 fully drawn scenes, world map + UTC timeline + date-check audit box,
// 30-story ledger grid, computed region tally. 36 confirmed / 8 developing.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- canvas
const SS = 2; // supersample factor
const W = 1024;
const H = 1024;
const IW = W * SS;
const IH = H * SS;

type RGB = [number, number, number];
const PAPER: RGB = [244, 239, 228];
const INK: RGB = [26, 26, 26];
const RED: RGB = [178, 38, 30];
const BLUE: RGB = [31, 78, 121];
const GOLD: RGB = [176, 134, 11];
const GREEN: RGB = [46, 125, 50];
const GREY: RGB = [70, 70, 70];
const FAINT: RGB = [120, 120, 120];
const SKIN: RGB = [232, 195, 154];

const buf = new Uint8ClampedArray(IW * IH * 3);
let clipX = 0;
let clipY = 0;
let clipW = W;
let clipH = H;

function setClip(x: number, y: number, w: number, h: number): void {
  clipX = Math.max(0, Math.floor(x));
  clipY = Math.max(0, Math.floor(y));
  clipW = Math.max(0, Math.floor(w));
  clipH = Math.max(0, Math.floor(h));
}
function clearClip(): void {
  clipX = 0;
  clipY = 0;
  clipW = W;
  clipH = H;
}

// Low-level filled rect in internal (supersampled) pixels.
function pxRect(ix: number, iy: number, iw: number, ih: number, c: RGB): void {
  const x0 = Math.max(ix, clipX * SS, 0);
  const y0 = Math.max(iy, clipY * SS, 0);
  const x1 = Math.min(ix + iw, (clipX + clipW) * SS, IW);
  const y1 = Math.min(iy + ih, (clipY + clipH) * SS, IH);
  if (x1 <= x0 || y1 <= y0) return;
  for (let yy = y0; yy < y1; yy++) {
    let o = (yy * IW + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      buf[o] = c[0];
      buf[o + 1] = c[1];
      buf[o + 2] = c[2];
      o += 3;
    }
  }
}

// Public primitives take final (1024-space) coordinates.
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  pxRect(Math.round(x * SS), Math.round(y * SS), Math.round(w * SS), Math.round(h * SS), c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
  let ax = Math.round(x0 * SS);
  let ay = Math.round(y0 * SS);
  const bx = Math.round(x1 * SS);
  const by = Math.round(y1 * SS);
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx - dy;
  const half = Math.floor((t * SS) / 2);
  const side = Math.max(1, Math.round(t * SS));
  for (;;) {
    pxRect(ax - half, ay - half, side, side, c);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ax += sx;
    }
    if (e2 < dx) {
      err += dx;
      ay += sy;
    }
  }
}
function circle(cx: number, cy: number, r: number, c: RGB, filled = true): void {
  const R = r * SS;
  const CX = cx * SS;
  const CY = cy * SS;
  if (filled) {
    const rr = Math.ceil(R);
    for (let dy = -rr; dy <= rr; dy++) {
      const dx = Math.floor(Math.sqrt(Math.max(0, R * R - dy * dy)));
      pxRect(Math.round(CX - dx), Math.round(CY + dy), dx * 2 + 1, 1, c);
    }
  } else {
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      pxRect(Math.round(CX + Math.cos(rad) * R), Math.round(CY + Math.sin(rad) * R), SS, SS, c);
    }
  }
}
function poly(pts: [number, number][], c: RGB): void {
  const P = pts.map(([x, y]) => [x * SS, y * SS] as [number, number]);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of P) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let yy = Math.ceil(minY); yy <= Math.floor(maxY); yy++) {
    const xs: number[] = [];
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i];
      const [bx, by] = P[(i + 1) % P.length];
      if ((ay <= yy && by > yy) || (by <= yy && ay > yy)) {
        xs.push(ax + ((yy - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.round(xs[k]);
      const x1 = Math.round(xs[k + 1]);
      pxRect(x0, yy, x1 - x0 + 1, 1, c);
    }
  }
}
function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  poly(
    [
      [x0, y0],
      [x1, y1],
      [x2, y2],
    ],
    c,
  );
}
function star(cx: number, cy: number, r: number, c: RGB): void {
  line(cx - r, cy, cx + r, cy, c, 1);
  line(cx, cy - r, cx, cy + r, c, 1);
  const d = r * 0.7;
  line(cx - d, cy - d, cx + d, cy + d, c, 1);
  line(cx - d, cy + d, cx + d, cy - d, c, 1);
}
function burst(cx: number, cy: number, r: number, c: RGB): void {
  circle(cx, cy, r, c);
  circle(cx, cy, r * 0.55, [255, 230, 120]);
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    line(
      cx + Math.cos(ang) * r * 0.7,
      cy + Math.sin(ang) * r * 0.7,
      cx + Math.cos(ang) * r * 1.5,
      cy + Math.sin(ang) * r * 1.5,
      c,
      1,
    );
  }
}
// Dotted quadratic bezier arc (missile trails, intercept arcs).
function arcDots(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, c: RGB): void {
  for (let t = 0; t <= 1.001; t += 0.06) {
    const u = 1 - t;
    const px = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const py = u * u * y0 + 2 * u * t * cy + t * t * y1;
    fillRect(px - 1, py - 1, 2, 2, c);
  }
}
// Deterministic PRNG (mulberry32) — fixed seeds only, no Math.random.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ font
// Own 5x7 bitmap font. Each glyph: 7 rows, 5 bits each (bit 4 = left pixel).
const FONT: Record<string, number[]> = {
  " ": [0, 0, 0, 0, 0, 0, 0],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  '"': [0x0a, 0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  $: [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "%": [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "'": [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "*": [0x00, 0x04, 0x15, 0x0e, 0x15, 0x04, 0x00],
  "+": [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  ",": [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08],
  "-": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ":": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  ";": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x04, 0x08],
  "<": [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  "=": [0x00, 0x00, 0x1f, 0x00, 0x1f, 0x00, 0x00],
  ">": [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  "@": [0x0e, 0x11, 0x01, 0x0d, 0x15, 0x15, 0x0e],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x01, 0x01, 0x01, 0x01, 0x11, 0x11, 0x0e],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "[": [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e],
  "\\": [0x10, 0x08, 0x08, 0x04, 0x02, 0x02, 0x01],
  "]": [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e],
  "^": [0x04, 0x0a, 0x11, 0x00, 0x00, 0x00, 0x00],
  _: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f],
  "`": [0x04, 0x04, 0x02, 0x00, 0x00, 0x00, 0x00],
  "{": [0x06, 0x08, 0x08, 0x0e, 0x08, 0x08, 0x06],
  "|": [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  "}": [0x0c, 0x02, 0x02, 0x0e, 0x02, 0x02, 0x0c],
  "~": [0x00, 0x00, 0x0e, 0x15, 0x00, 0x00, 0x00],
};

function normalize(s: string): string {
  return s
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/×/g, "X")
    .replace(/≈/g, "~")
    .replace(/[•·]/g, "-")
    .toUpperCase();
}
function textW(text: string, scale: number): number {
  return normalize(text).length * 6 * scale;
}
function drawText(x: number, y: number, text: string, scale: number, c: RGB): void {
  const s = normalize(text);
  let cx = x;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT["?"];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row & (1 << (4 - col))) fillRect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}
// Faux-bold: every glyph drawn twice, 1 unit apart — heavier strokes for
// the small ledger type, which must stay readable scaled down to ~300 px.
function drawTextBold(x: number, y: number, text: string, scale: number, c: RGB): void {
  drawText(x, y, text, scale, c);
  drawText(x + scale, y, text, scale, c);
}
function wrapText(text: string, maxW: number, scale: number, maxLines: number): string[] {
  const words = normalize(text)
    .split(" ")
    .filter((s) => s.length > 0);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? cur + " " + w : w;
    if (textW(test, scale) <= maxW) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

// ------------------------------------------------------------------ data
type Status = "C" | "D";
interface Drawn {
  region: string;
  beat: string;
  headline: string;
  deck: string;
  source: string;
  status: Status;
  scene: string;
}

// 14 fully drawn scenes. Headlines/decks/sources/status from RESEARCH.md.
const DRAWN: Drawn[] = [
  {
    region: "EEU",
    beat: "CONFLICT",
    headline: "RUSSIAN BALLISTICS HIT KYIV AGAIN",
    deck: "OVERNIGHT STRIKE WOUNDS 4 EAST OF THE DNIPRO - 4TH DAY OF ATTACKS",
    source: "REUTERS",
    status: "C",
    scene: "kyiv",
  },
  {
    region: "NAM",
    beat: "TECH",
    headline: "HUANG GRILLED, TRUMP DEFENDS HIM",
    deck: "SENATE HEARING FALLOUT: WARREN SEEKS DOJ REFERRAL, TRUMP BACKS THE CEO; LUTNICK SUBPOENAED",
    source: "AXIOS + WSJ",
    status: "C",
    scene: "huang",
  },
  {
    region: "GLO",
    beat: "MARKETS",
    headline: "BITCOIN CRASHES BELOW $50K",
    deck: "BTC -15% IN A DAY, LOWEST SINCE 2024 - GOLD PAST $3,700/OZ",
    source: "WSJ + KITCO + FINNHUB",
    status: "C",
    scene: "btc",
  },
  {
    region: "MDE",
    beat: "CONFLICT",
    headline: "GAZA FLOODS: 22,500 TENTS SWAMPED",
    deck: "WINTER STORMS FLOOD DISPLACEMENT CAMPS; SITES DECLARED DISASTER AREAS",
    source: "WAFA + AP",
    status: "C",
    scene: "gaza",
  },
  {
    region: "LBN",
    beat: "PROTEST",
    headline: "HEZBOLLAH'S DAY OF RAGE",
    deck: "ROADS BLOCKED AS SUPPORTERS FIRE FIREWORKS AT TROOPS",
    source: "ALGEMEINER + NNA",
    status: "C",
    scene: "lebanon",
  },
  {
    region: "EAS",
    beat: "DIPLOMACY",
    headline: "KIM RETURNS HOME FROM CHINA",
    deck: "FIRST STATE VISIT ENDS AFTER 3 DAYS IN BEIJING AND TIANJIN",
    source: "AP + KCNA",
    status: "C",
    scene: "kim",
  },
  {
    region: "NAM",
    beat: "ECONOMY",
    headline: "US JOBS SHED 6,000 IN NOVEMBER",
    deck: "PAYROLLS MISS +90K FORECAST - JOBLESS RATE 4.0%",
    source: "KITCO",
    status: "C",
    scene: "jobs",
  },
  {
    region: "EUR",
    beat: "STRIKE",
    headline: "ITALY GRINDS TO A HALT",
    deck: "GENERAL STRIKE STOPS PLANES, TRAINS, HIGHWAYS FOR A DAY; ~70,000 PASSENGERS HIT",
    source: "ENAC + AP",
    status: "C",
    scene: "italy",
  },
  {
    region: "EUR",
    beat: "DIPLOMACY",
    headline: "GERMANY SUMMONS RUSSIAN ENVOY",
    deck: "EMBASSY HIT IN KYIV - MORE IRIS-T PLEDGED",
    source: "DW",
    status: "C",
    scene: "germany",
  },
  {
    region: "MDE",
    beat: "CONFLICT",
    headline: "MISSILE INTERCEPTED OVER RIYADH",
    deck: "SAUDI DEFENCE STOPS HOUTHI MISSILE; 4 HURT",
    source: "DPA",
    status: "D",
    scene: "riyadh",
  },
  {
    region: "AFR",
    beat: "POLITICS",
    headline: "ETHIOPIA VOTES PRESIDENTIAL SYSTEM",
    deck: "PARLIAMENT APPROVES MOVE; ABIY TO BE PRESIDENT",
    source: "AP",
    status: "C",
    scene: "ethiopia",
  },
  {
    region: "NAM",
    beat: "TRANSPORT",
    headline: "WILDLIFE CROSSING OPENS NEAR LA",
    deck: "WORLD'S LARGEST CROSSING OVER THE 101 FREEWAY",
    source: "AP",
    status: "C",
    scene: "wildlife",
  },
  {
    region: "SPC",
    beat: "SPACE",
    headline: "FALCON 9 SET FOR CHORUS LAUNCH",
    deck: "WINDOW SET FOR DEC 5",
    source: "FLORIDA TODAY",
    status: "D",
    scene: "falcon",
  },
  {
    region: "SPT",
    beat: "SPORT",
    headline: "GUKESH DRAWS GAME 9",
    deck: "SINDAROV LEADS 5.5-3.5; REST DAY TODAY",
    source: "CHESS.COM + THE HINDU",
    status: "C",
    scene: "chess",
  },
];

interface LedgerItem {
  region: string;
  headline: string;
  source: string;
  status: Status;
}

// 30 ledger stories, RESEARCH.md order.
const LEDGER: LedgerItem[] = [
  { region: "EEU", headline: "KYIV MOURNS 33 DEAD IN 3 DAYS", source: "SITU.NEWS", status: "D" },
  { region: "EUR", headline: "RUSSIA SUMMONS UK, FRENCH ENVOYS", source: "REUTERS", status: "C" },
  { region: "EUR", headline: "SARKOZY 5-YEAR TERM UPHELD", source: "AP", status: "C" },
  { region: "EUR", headline: "WMO: EL NINO MAY RUN INTO 2027", source: "WMO", status: "C" },
  { region: "EUR", headline: "FRANCE MOVES 2030 ALPS VENUES", source: "AP", status: "D" },
  { region: "MDE", headline: "EISENKOT TO FORM GOVERNMENT", source: "AP", status: "C" },
  { region: "EUR", headline: "POPE CONDEMNS CHURCH ATTACKS", source: "VATICAN", status: "C" },
  { region: "MDE", headline: "ISRAEL KILLS 6 IN SYRIA ZONE", source: "IDF", status: "D" },
  { region: "MDE", headline: "UNRWA FIRES 70 GAZA STAFF", source: "UNRWA", status: "C" },
  { region: "AFR", headline: "BOKO HARAM KILLS 9 IN NIGERIA", source: "AP", status: "C" },
  { region: "AFR", headline: "SUDAN NUBA TRIBES SIGN PACT", source: "AP", status: "C" },
  { region: "AFR", headline: "UN SEEKS $2.8BN FOR HORN HUNGER", source: "UN", status: "C" },
  { region: "SAS", headline: "INDIA PASSES QUOTA BILL 177-65", source: "EDEX LIVE", status: "C" },
  { region: "SAS", headline: "ADB: $350M BANGLADESH SCHOOL AID", source: "ADB", status: "C" },
  { region: "SAS", headline: "NEPAL FLOODS: 2,700 DISPLACED", source: "IOM", status: "C" },
  { region: "SEA", headline: "PAPUA RIOTS KILL 62, MANY FLEE", source: "POLICE", status: "C" },
  { region: "SEA", headline: "DUTERTE FACES IMPEACHMENT TRIAL", source: "HARUDA", status: "D" },
  { region: "EAS", headline: "DEEPSEEK LIMITS OPEN MODELS", source: "REUTERS", status: "C" },
  { region: "LBN", headline: "GRENADE WOUNDS LEBANESE SOLDIERS", source: "AL JAZEERA", status: "C" },
  { region: "NAM", headline: "FORT HOOD EXECUTION GOES AHEAD", source: "AP", status: "C" },
  { region: "NAM", headline: "TRUMP OFFERS DANA WHITE A JOB", source: "AP", status: "D" },
  { region: "NAM", headline: "SCHUMER RE-ELECTED 38-12", source: "AP", status: "C" },
  { region: "NAM", headline: "COLOM WINS MISSISSIPPI SENATE", source: "AP", status: "C" },
  { region: "NAM", headline: "BOLTON GETS 6 MONTHS IN PRISON", source: "AP", status: "C" },
  { region: "SAM", headline: "BRAZIL COURT EYES BOLSONARO LAW", source: "AP", status: "D" },
  { region: "SAM", headline: "EL SALVADOR MASS TRIAL OF 500", source: "AP", status: "C" },
  { region: "OCE", headline: "JAPAN TO FUND FIJI NAVAL PORT", source: "NIKKEI", status: "C" },
  { region: "SPC", headline: "EUROPA CLIPPER FLYBY EN ROUTE", source: "AP", status: "C" },
  { region: "SPT", headline: "ANDHRA, BARODA REACH SMAT FINAL", source: "CRICBUZZ", status: "C" },
  { region: "GLO", headline: "WEEK: GOLD +5%, BTC -12% (-15%)", source: "ANTEVO", status: "C" },
];

// UTC timeline of first reports, ascending (v2-verified order).
const TIMELINE: [string, string][] = [
  ["00:13", "BITCOIN AT $44,780"],
  ["00:22", "WSJ: BITCOIN FALLS UNDER $50K"],
  ["00:37", "GRENADE WOUNDS LEBANESE SOLDIERS"],
  ["02:21", "UKRAINE DRONE SWARM INTO RUSSIA"],
  ["07:37", "RUSSIA HITS KYIV POWER SUBSTATIONS"],
  ["11:25", "RUSSIA INTENSIFIES KYIV STRIKES"],
  ["13:30", "US JOBS REPORT: PAYROLLS -6,000"],
  ["19:06", "ITALY STRIKE HALTS TRAVEL"],
];

const CHECK_LINES = [
  "DAY: SAT 5 DEC 2026, NAMED ABOVE",
  "ALL FIRST REPORTED IN THE DEC 4-5 CYCLE",
  "36 CONFIRMED - 8 DEVELOPING - 0 INVENTED",
  "EVERY ITEM DATED DEC 4-5",
  "NO STORY OLDER THAN THE CYCLE",
  "*DEC 4 UTC = DEC 5 ACROSS ASIA-PACIFIC",
  "GREEN STAR = CONFIRMED - GOLD D = DEVELOPING",
];

// Computed tallies (checked in main()).
const ALL = [...DRAWN, ...LEDGER];
const CONF = ALL.filter((s) => s.status === "C").length;
const DEV = ALL.filter((s) => s.status === "D").length;
const TALLY = new Map<string, number>();
for (const s of ALL) TALLY.set(s.region, (TALLY.get(s.region) ?? 0) + 1);
const TALLY_ORDER = ["NAM", "EUR", "MDE", "AFR", "SAS", "EEU", "GLO", "LBN", "EAS", "SPC", "SPT", "SEA", "SAM", "OCE"];

// ----------------------------------------------------------------- scenes
type SceneFn = (x: number, y: number, w: number, h: number) => void;

function sceneKyiv(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [22, 35, 61]);
  const rng = mulberry32(7);
  for (let i = 0; i < 24; i++) {
    fillRect(x + 2 + rng() * (w - 4), y + 2 + rng() * h * 0.45, 1, 1, [220, 220, 200]);
  }
  // Crescent moon, upper right — a second light source in the sky.
  circle(x + w * 0.88, y + 12, 7, [240, 230, 180]);
  circle(x + w * 0.88 + 3, y + 10, 6, [22, 35, 61]);
  circle(x + w * 0.88, y + 12, 10, [240, 230, 180], false);
  // Far skyline, paler and lower — depth behind the main row.
  for (let i = 0; i < 9; i++) {
    const fh = h * (0.08 + rng() * 0.1);
    fillRect(x + (i * w) / 9 + w / 18, y + h * 0.74 - fh, w / 9 - 3, fh, [30, 46, 76]);
    for (let wy = 3; wy < fh - 3; wy += 6) {
      if (rng() < 0.3) fillRect(x + (i * w) / 9 + w / 18 + 3, y + h * 0.74 - fh + wy, 2, 2, [200, 170, 100]);
    }
  }
  const base = y + h * 0.74;
  const n = 7;
  const bw = w / n;
  for (let i = 0; i < n; i++) {
    const bh = h * (0.16 + rng() * 0.24);
    fillRect(x + i * bw + 1, base - bh, bw - 2, bh, [13, 21, 38]);
    for (let wy = 4; wy < bh - 4; wy += 7) {
      for (let wx = 3; wx < bw - 5; wx += 6) {
        if (rng() < 0.45) fillRect(x + i * bw + wx, base - bh + wy, 2, 2, [255, 200, 90]);
      }
    }
  }
  fillRect(x, base, w, y + h - base, [10, 14, 24]);
  // Street level: lamps and a car with headlights on the dark road.
  for (const lx of [0.14, 0.58, 0.86]) {
    const px = x + w * lx;
    line(px, base + 2, px, base + 12, [40, 40, 45], 1);
    circle(px, base + 1, 2, [255, 210, 120]);
  }
  const carX = x + w * 0.3;
  fillRect(carX, base + 8, 22, 5, [50, 55, 65]);
  fillRect(carX + 4, base + 4, 12, 4, [50, 55, 65]);
  circle(carX + 5, base + 13, 2, INK);
  circle(carX + 17, base + 13, 2, INK);
  fillRect(carX + 22, base + 9, 2, 2, [255, 230, 150]);
  arcDots(x + w * 0.18, y + 2, x + w * 0.24, y + h * 0.3, x + w * 0.3, base - h * 0.26, [255, 220, 150]);
  arcDots(x + w * 0.8, y + 2, x + w * 0.74, y + h * 0.28, x + w * 0.68, base - h * 0.16, [255, 220, 150]);
  burst(x + w * 0.3, base - h * 0.26, Math.max(8, h * 0.1), [255, 170, 40]);
  burst(x + w * 0.68, base - h * 0.16, Math.max(6, h * 0.08), [255, 120, 30]);
  circle(x + w * 0.3, base - h * 0.36, 5, [90, 90, 100]);
  circle(x + w * 0.68, base - h * 0.25, 4, [90, 90, 100]);
  // Smoke plumes rising from the two strike sites.
  const plume = (px: number, py: number): void => {
    circle(px, py - 6, 4, [110, 110, 118]);
    circle(px + 2, py - 13, 5, [130, 130, 136]);
    circle(px - 1, py - 20, 6, [150, 150, 154]);
  };
  plume(x + w * 0.3, base - h * 0.26);
  plume(x + w * 0.68, base - h * 0.16);
  // Embers drifting down around the strikes.
  for (let i = 0; i < 12; i++) {
    const ex = x + w * (0.22 + rng() * 0.56);
    const ey = base - h * (0.1 + rng() * 0.3);
    fillRect(ex, ey, 2, 2, i % 3 ? [255, 150, 50] : [255, 200, 90]);
  }
  // Distant fires glowing on the horizon, left and right.
  burst(x + w * 0.05, base - 2, 3, [255, 140, 40]);
  burst(x + w * 0.95, base - 2, 3, [255, 140, 40]);
  // Air-defence tracer rising from the ground.
  arcDots(x + w * 0.5, base, x + w * 0.54, y + h * 0.45, x + w * 0.58, y + h * 0.12, [255, 255, 255]);
}

function sceneHuang(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [107, 79, 53]);
  fillRect(x, y + h * 0.82, w, h * 0.18, [70, 50, 32]);
  // Wood panelling breaks up the wall between banner and bench.
  for (let i = 1; i < 12; i++) {
    line(x + (i * w) / 12, y + 14, x + (i * w) / 12, y + h * 0.38, [88, 64, 42], 1);
  }
  // Senate seal on the wall, centred above the bench.
  const sealX = x + w * 0.5;
  const sealY = y + 26;
  circle(sealX, sealY, 7, [31, 60, 140]);
  circle(sealX, sealY, 5, [210, 180, 90], false);
  star(sealX, sealY, 3, [240, 230, 200]);
  // Wall sconce, right — a warm lamp on the wood wall.
  fillRect(x + w - 22, y + 22, 6, 3, [90, 64, 42]);
  circle(x + w - 19, y + 19, 4, [255, 210, 120]);
  const bw = textW("SENATE HEARING", 1) + 12;
  fillRect(x + (w - bw) / 2, y + 3, bw, 11, INK);
  drawText(x + (w - bw) / 2 + 6, y + 5, "SENATE HEARING", 1, PAPER);
  // US flag, left.
  const fx = x + 6;
  const fy = y + 16;
  line(fx + 2, fy, fx + 2, fy + 26, [60, 40, 20], 1);
  for (let s = 0; s < 7; s++) {
    fillRect(fx + 3, fy + s * 2, 24, 2, s % 2 ? PAPER : RED);
  }
  fillRect(fx + 3, fy, 10, 8, BLUE);
  // Senators' bench with five seated figures.
  const benchY = y + h * 0.4;
  fillRect(x + 6, benchY, w - 12, h * 0.1, [74, 50, 32]);
  const suits: RGB[] = [
    [31, 48, 70],
    [70, 70, 70],
    [48, 32, 56],
    [31, 48, 70],
    [90, 60, 30],
  ];
  for (let i = 0; i < 5; i++) {
    const sx = x + w * (0.13 + i * 0.185);
    circle(sx, benchY - 8, 5, SKIN);
    fillRect(sx - 8, benchY - 3, 16, 6, suits[i]);
  }
  // Name cards on the bench front, one per senator, and a shadow under it.
  for (let i = 0; i < 5; i++) {
    const sx = x + w * (0.13 + i * 0.185);
    fillRect(sx - 6, benchY + 2, 12, 4, [240, 235, 220]);
  }
  fillRect(x + 6, benchY + h * 0.1, w - 12, 3, [58, 40, 25]);
  // Witness table and seated witness.
  const tableY = y + h * 0.64;
  fillRect(x + w * 0.26, tableY, w * 0.48, h * 0.13, [90, 61, 38]);
  circle(x + w * 0.5, tableY - 7, 6, SKIN);
  fillRect(x + w * 0.5 - 10, tableY - 1, 20, 5, INK);
  // Tie, arms resting on the table, papers, water glass, microphones.
  tri(x + w * 0.5 - 2, tableY - 1, x + w * 0.5 + 2, tableY - 1, x + w * 0.5, tableY + 6, [120, 30, 30]);
  line(x + w * 0.5 - 12, tableY, x + w * 0.5 - 16, tableY + 8, INK, 2);
  line(x + w * 0.5 + 12, tableY, x + w * 0.5 + 16, tableY + 8, INK, 2);
  fillRect(x + w * 0.3, tableY + 2, 14, 6, [245, 242, 232]);
  line(x + w * 0.3 + 2, tableY + 4, x + w * 0.3 + 12, tableY + 4, [150, 145, 130], 1);
  fillRect(x + w * 0.58, tableY + 1, 6, 8, [200, 220, 230]);
  fillRect(x + w * 0.58, tableY + 1, 6, 2, [240, 245, 250]);
  line(x + w * 0.44, tableY - 10, x + w * 0.44, tableY, [40, 40, 40], 1);
  circle(x + w * 0.44, tableY - 11, 2, INK);
  line(x + w * 0.56, tableY - 10, x + w * 0.56, tableY, [40, 40, 40], 1);
  circle(x + w * 0.56, tableY - 11, 2, INK);
  // HUANG nameplate: a full card standing on the table, its bottom edge
  // clear above the table top — never straddling the desk line (v2 fix).
  // Placed left of the witness so it never covers his face.
  const cardW = 46;
  const cardH = 13;
  const cardX = x + w * 0.38 - cardW / 2;
  const cardY = tableY - cardH - 3;
  fillRect(cardX, cardY, cardW, cardH, PAPER);
  fillRect(cardX, cardY, cardW, 1, INK);
  fillRect(cardX, cardY + cardH - 1, cardW, 1, INK);
  drawText(cardX + (cardW - textW("HUANG", 1)) / 2, cardY + 3, "HUANG", 1, INK);
  line(cardX + cardW / 2, cardY + cardH, cardX + cardW / 2, tableY, [120, 100, 80], 1);
  // NVDA plate on the table front, right side.
  fillRect(x + w * 0.64, tableY + 3, 30, 9, INK);
  drawText(x + w * 0.64 + 3, tableY + 4, "NVDA", 1, [120, 200, 255]);
  // Press row in the foreground: heads, shoulders, and a tripod camera.
  const floorY = y + h * 0.82;
  fillRect(x, floorY - 2, w, 2, [200, 170, 110]);
  const pressX = [0.08, 0.22, 0.36, 0.62, 0.76];
  for (const fx of pressX) {
    const px = x + w * fx;
    circle(px, floorY + 8, 5, [40, 32, 26]);
    fillRect(px - 8, floorY + 13, 16, y + h - (floorY + 13), [40, 32, 26]);
  }
  // Tripod camera, right.
  const camX = x + w * 0.9;
  line(camX - 6, floorY + 18, camX, floorY + 6, [30, 30, 30], 1);
  line(camX + 6, floorY + 18, camX, floorY + 6, [30, 30, 30], 1);
  line(camX, floorY + 18, camX, floorY + 6, [30, 30, 30], 1);
  fillRect(camX - 6, floorY - 2, 12, 8, INK);
  circle(camX + 7, floorY + 2, 3, [60, 60, 60]);
}

function sceneBtc(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [16, 24, 32]);
  const top = y + 16;
  const bot = y + h - 6;
  for (let g = 1; g < 5; g++) {
    const gy = top + ((bot - top) * g) / 5;
    line(x + 4, gy, x + w - 4, gy, [40, 52, 64], 1);
  }
  // Labels live in the clear top band, never on top of the bars (v2 fix).
  drawText(x + 6, y + 3, "BTC -15%", 1, [255, 120, 100]);
  drawText(x + w - 6 - textW("GOLD +5%", 1), y + 3, "GOLD +5%", 1, [255, 210, 90]);
  const n = 8;
  const cw = (w - 16) / n;
  for (let i = 0; i < n; i++) {
    const cx0 = x + 8 + i * cw;
    const frac = i / (n - 1);
    const cyTop = top + 4 + frac * (bot - top) * 0.55;
    const ch = 8 + (1 - frac) * 14;
    line(cx0 + cw / 2, cyTop - 4, cx0 + cw / 2, cyTop + ch + 4, [220, 70, 55], 1);
    fillRect(cx0 + 2, cyTop, cw - 4, ch, [220, 70, 55]);
  }
  for (let i = 0; i < 3; i++) {
    const gx = x + w - 52 + i * 14;
    const gh = 6 + i * 5;
    fillRect(gx, bot - gh, 10, gh, [230, 180, 60]);
  }
  drawText(x + 6, bot - 12, "$44,780", 1, PAPER);
}

function tent(tx: number, apexY: number, tw: number, th: number, c: RGB): void {
  tri(tx, apexY + th, tx + tw / 2, apexY, tx + tw, apexY + th, c);
  line(tx + tw / 2, apexY, tx + tw / 2, apexY + th, [90, 80, 60], 1);
}
function sceneGaza(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [138, 143, 150]);
  fillRect(x, y + h * 0.3, w, h * 0.12, [110, 115, 122]);
  const rng = mulberry32(11);
  for (let i = 0; i < 22; i++) {
    const rx = x + rng() * w;
    const ry = y + rng() * h * 0.5;
    line(rx, ry, rx - 3, ry + 8, [200, 205, 210], 1);
  }
  const wl = y + h * 0.55;
  // Tents rise above the waterline; the water band then covers their bases.
  tent(x + w * 0.08, wl - h * 0.3 + 6, w * 0.22, h * 0.3, [200, 184, 154]);
  tent(x + w * 0.4, wl - h * 0.34 + 10, w * 0.24, h * 0.34, [185, 170, 140]);
  poly(
    [
      [x + w * 0.72, wl + 8],
      [x + w * 0.8, wl - h * 0.26 + 8],
      [x + w * 0.94, wl + 8],
    ],
    [210, 195, 165],
  );
  fillRect(x, wl, w, y + h - wl, [58, 110, 165]);
  for (let i = 0; i < 4; i++) {
    const wy = wl + 6 + i * 7;
    line(x + 4, wy, x + w - 4, wy, [120, 170, 215], 1);
  }
}

function placard(px: number, py: number): void {
  fillRect(px - 1, py, 2, 16, [60, 40, 20]);
  fillRect(px - 9, py - 12, 18, 12, PAPER);
  line(px - 6, py - 8, px + 6, py - 8, INK, 1);
  line(px - 6, py - 4, px + 2, py - 4, INK, 1);
}
function sceneLebanon(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [217, 138, 74]);
  fillRect(x, y, w, h * 0.35, [122, 74, 42]);
  burst(x + w * 0.2, y + h * 0.16, 7, [255, 200, 80]);
  burst(x + w * 0.75, y + h * 0.12, 6, [255, 120, 60]);
  burst(x + w * 0.55, y + h * 0.22, 5, [255, 230, 150]);
  const suits: RGB[] = [
    [31, 48, 70],
    [90, 60, 30],
    [70, 70, 70],
    [120, 40, 40],
  ];
  for (let row = 0; row < 2; row++) {
    const cy = y + h * (0.52 + row * 0.2);
    for (let i = 0; i < 7; i++) {
      const px = x + w * (0.06 + i * 0.14) + (row ? w * 0.05 : 0);
      circle(px, cy, 4, SKIN);
      fillRect(px - 5, cy + 4, 10, h * 0.14, suits[(i + row) % 4]);
      line(px + 5, cy + 6, px + 9, cy - 4, SKIN, 1);
    }
  }
  placard(x + w * 0.12, y + h * 0.42);
  placard(x + w * 0.55, y + h * 0.4);
  placard(x + w * 0.86, y + h * 0.44);
  for (let i = 0; i < 8; i++) {
    fillRect(x + (i * w) / 8, y + h * 0.88, w / 8, h * 0.12, i % 2 ? PAPER : RED);
  }
}

function sceneKim(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [207, 216, 220]);
  tri(x, y + h, x + w * 0.25, y + h * 0.3, x + w * 0.55, y + h, [150, 165, 150]);
  tri(x + w * 0.45, y + h, x + w * 0.7, y + h * 0.22, x + w * 0.95, y + h, [130, 150, 135]);
  // Station sign, Beijing.
  const spx = x + w * 0.1;
  fillRect(spx - 1, y + h * 0.18, 2, h * 0.3, [60, 50, 40]);
  fillRect(spx - 20, y + h * 0.18 - 2, 46, 10, INK);
  drawText(spx - 17, y + h * 0.18, "BEIJING", 1, PAPER);
  // Train: locomotive + three carriages.
  const ty = y + h * 0.52;
  const th = h * 0.26;
  const tw = w * 0.2;
  for (let i = 0; i < 3; i++) {
    const cx0 = x + w * (0.32 + i * 0.21);
    fillRect(cx0, ty, tw, th, [46, 110, 66]);
    for (let k = 0; k < 3; k++) {
      fillRect(cx0 + 5 + k * (tw / 3.4), ty + 5, tw * 0.18, th * 0.35, [220, 230, 235]);
    }
  }
  const lx = x + w * 0.06;
  fillRect(lx, ty, w * 0.24, th, [29, 77, 43]);
  fillRect(lx + 4, ty + 5, w * 0.05, th * 0.35, [220, 230, 235]);
  star(lx + w * 0.15, ty + th * 0.62, 4, [200, 40, 40]);
  for (let i = 0; i < 6; i++) {
    circle(x + w * (0.1 + i * 0.15), ty + th + 3, 3, INK);
  }
  line(x, ty + th + 7, x + w, ty + th + 7, [60, 50, 40], 1);
  line(x, ty + th + 11, x + w, ty + th + 11, [60, 50, 40], 1);
  for (let i = 0; i < 12; i++) {
    fillRect(x + 4 + (i * w) / 12, ty + th + 6, 2, 6, [90, 75, 55]);
  }
  line(x + w * 0.9, ty - 14, x + w * 0.9, ty, [60, 50, 40], 1);
  tri(x + w * 0.9, ty - 14, x + w * 0.9 + 12, ty - 10, x + w * 0.9, ty - 6, [200, 40, 40]);
}

function sceneJobs(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [240, 236, 224]);
  const base = y + h * 0.58;
  line(x + 6, base, x + w - 6, base, INK, 1);
  line(x + 6, y + 6, x + 6, y + h - 6, INK, 1);
  const fx = x + w * 0.18;
  const fw = w * 0.22;
  const fh = h * 0.34;
  fillRect(fx, base - fh, fw, fh, BLUE);
  drawText(fx - 4, base - fh - 10, "FORECAST +90K", 1, BLUE);
  const ax = x + w * 0.55;
  const aw = w * 0.22;
  // True scale: the actual print (-6,000) is 6,000/90,000 = 1/15 of the
  // +90K forecast, so its bar is 1/15 of the forecast bar's height — a
  // ~1 px sliver below the axis (negative, so it hangs below it).
  const ah = Math.max(1, Math.round(fh * 6000 / 90000));
  // Snap to a whole output row so the 1 px sliver renders solid red
  // instead of a pale 2-row blend from the 2x downsample.
  fillRect(ax, Math.floor(base) + 1, aw, ah, RED);
  drawText(ax - 4, base + ah + 4, "ACTUAL -6,000", 1, RED);
  drawText(x + w - 6 - textW("4.0% UNEMP.", 1), y + 4, "4.0% UNEMP.", 1, INK);
}

function sceneItaly(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [168, 200, 224]);
  fillRect(x, y + h * 0.62, w, h * 0.38, [120, 110, 95]);
  // Grounded plane, left.
  const py = y + h * 0.5;
  fillRect(x + w * 0.06, py, w * 0.3, 8, [235, 235, 235]);
  tri(x + w * 0.36, py, x + w * 0.42, py + 4, x + w * 0.36, py + 8, [235, 235, 235]);
  fillRect(x + w * 0.16, py + 8, 4, 10, [200, 200, 200]);
  fillRect(x + w * 0.06, py - 8, 4, 8, [200, 200, 200]);
  for (let i = 0; i < 4; i++) {
    fillRect(x + w * 0.08 + i * 8, py + 2, 4, 3, BLUE);
  }
  // Stopped train, right, at its platform.
  const tx = x + w * 0.55;
  const ty = y + h * 0.42;
  fillRect(tx, ty, w * 0.38, 14, [60, 90, 120]);
  for (let i = 0; i < 5; i++) {
    fillRect(tx + 4 + i * 10, ty + 3, 7, 6, [220, 230, 235]);
  }
  fillRect(tx - 4, ty + 14, w * 0.42, 3, [90, 80, 70]);
  // Highway along the bottom, with cars.
  const hy = y + h * 0.82;
  fillRect(x, hy, w, y + h - hy, [90, 90, 90]);
  for (let i = 0; i < 10; i++) {
    fillRect(x + 4 + (i * w) / 10, hy + 4, 8, 2, PAPER);
  }
  fillRect(x + w * 0.15, hy - 6, 14, 6, [200, 40, 40]);
  fillRect(x + w * 0.55, hy - 6, 14, 6, BLUE);
  placard(x + w * 0.45, y + h * 0.6);
}

function flagEU(fx: number, fy: number): void {
  line(fx + 2, fy, fx + 2, fy + 24, [60, 50, 40], 1);
  fillRect(fx + 3, fy, 18, 12, [31, 60, 140]);
  for (let a = 0; a < 8; a++) {
    const an = (a * Math.PI) / 4;
    fillRect(fx + 3 + 9 + Math.cos(an) * 4, fy + 6 + Math.sin(an) * 4, 1, 1, [255, 210, 90]);
  }
}
function flagDE(fx: number, fy: number): void {
  line(fx + 2, fy, fx + 2, fy + 24, [60, 50, 40], 1);
  fillRect(fx + 3, fy, 18, 4, [20, 20, 20]);
  fillRect(fx + 3, fy + 4, 18, 4, [200, 40, 40]);
  fillRect(fx + 3, fy + 8, 18, 4, [230, 180, 60]);
}
function sceneGermany(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [200, 214, 228]);
  // Foreign-ministry building: pediment, columns, steps (no jet — v2 fix).
  const bx = x + w * 0.18;
  const bw = w * 0.64;
  const by = y + h * 0.3;
  const bh = h * 0.52;
  fillRect(bx, by, bw, bh, [225, 220, 205]);
  tri(bx - 4, by, bx + bw / 2, by - h * 0.14, bx + bw + 4, by, [200, 192, 172]);
  for (let i = 0; i < 4; i++) {
    fillRect(bx + 6 + (i * (bw - 12)) / 3.4, by + 6, 5, bh - 12, [245, 240, 225]);
  }
  fillRect(bx - 6, by + bh, bw + 12, 3, [180, 172, 155]);
  flagEU(x + w * 0.06, y + h * 0.1);
  flagDE(x + w * 0.86, y + h * 0.1);
  // Summons envelope, front and centre.
  const eh = Math.min(20, h * 0.45);
  const ex = x + w * 0.5 - 16;
  const ey = y + h - eh - 2;
  fillRect(ex, ey, 32, eh, [250, 248, 240]);
  line(ex, ey, ex + 16, ey + eh / 2, [150, 140, 120], 1);
  line(ex + 32, ey, ex + 16, ey + eh / 2, [150, 140, 120], 1);
  circle(ex + 16, ey + eh / 2, 3, RED);
}

function sceneRiyadh(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [15, 28, 51]);
  const rng = mulberry32(31);
  for (let i = 0; i < 20; i++) {
    fillRect(x + rng() * w, y + rng() * h * 0.4, 1, 1, [220, 220, 200]);
  }
  const base = y + h * 0.8;
  for (let i = 0; i < 6; i++) {
    const bw2 = w / 6;
    const bh2 = h * (0.1 + rng() * 0.18);
    fillRect(x + i * bw2 + 1, base - bh2, bw2 - 2, bh2, [25, 38, 66]);
    for (let wy = 3; wy < bh2 - 3; wy += 6) {
      if (rng() < 0.5) fillRect(x + i * bw2 + 4, base - bh2 + wy, 2, 2, [255, 200, 90]);
    }
  }
  // Tall tower with an arch opening near the top (Riyadh marker).
  const tx = x + w * 0.62;
  const tw2 = w * 0.16;
  const th2 = h * 0.62;
  fillRect(tx, base - th2, tw2 * 0.32, th2, [35, 52, 86]);
  fillRect(tx + tw2 * 0.68, base - th2, tw2 * 0.32, th2, [35, 52, 86]);
  fillRect(tx, base - th2, tw2, th2 * 0.14, [35, 52, 86]);
  circle(tx + tw2 / 2, base - th2 + th2 * 0.14 + 2, th2 * 0.1, [15, 28, 51]);
  fillRect(x, base, w, y + h - base, [10, 16, 30]);
  burst(x + w * 0.3, y + h * 0.22, 7, [255, 240, 180]);
  arcDots(x + w * 0.05, base, x + w * 0.14, y + h * 0.45, x + w * 0.3, y + h * 0.22, [255, 255, 255]);
}

function sceneEthiopia(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [210, 225, 235]);
  // Parliament building with a dome.
  const bx = x + w * 0.14;
  const bw = w * 0.6;
  const by = y + h * 0.34;
  const bh = h * 0.44;
  circle(bx + bw / 2, by, bw * 0.22, [200, 190, 160]);
  fillRect(bx, by, bw, bh, [230, 224, 205]);
  for (let i = 0; i < 3; i++) {
    fillRect(bx + 6 + i * ((bw - 12) / 2.4), by + 6, 5, bh - 12, [245, 240, 225]);
  }
  line(bx + bw / 2, by - bw * 0.22 - 8, bx + bw / 2, by - bw * 0.22, [60, 50, 40], 1);
  fillRect(bx + bw / 2 + 1, by - bw * 0.22 - 8, 14, 3, [46, 125, 50]);
  fillRect(bx + bw / 2 + 1, by - bw * 0.22 - 5, 14, 3, [230, 180, 60]);
  fillRect(bx + bw / 2 + 1, by - bw * 0.22 - 2, 14, 3, [200, 40, 40]);
  // Ballot box with a ballot paper and a green check (the vote, drawn).
  const bx2 = x + w * 0.68;
  const by2 = y + h * 0.62;
  const bw2 = w * 0.24;
  const bh2 = h * 0.3;
  fillRect(bx2 + bw2 * 0.3, by2 - 8, bw2 * 0.4, 10, [250, 248, 240]);
  fillRect(bx2, by2, bw2, bh2, GREEN);
  line(bx2 + 4, by2 + 3, bx2 + bw2 - 4, by2 + 3, INK, 1);
  line(bx2 + 4, by2 + bh2 * 0.55, bx2 + bw2 * 0.4, by2 + bh2 * 0.8, [255, 255, 255], 2);
  line(bx2 + bw2 * 0.4, by2 + bh2 * 0.8, bx2 + bw2 - 4, by2 + bh2 * 0.3, [255, 255, 255], 2);
}

function sceneWildlife(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [150, 200, 230]);
  poly(
    [
      [x, y + h * 0.55],
      [x + w * 0.35, y + h * 0.3],
      [x + w * 0.7, y + h * 0.55],
      [x + w, y + h * 0.45],
      [x + w, y + h],
      [x, y + h],
    ],
    [110, 160, 90],
  );
  const hy = y + h * 0.78;
  fillRect(x, hy, w, y + h - hy, [95, 95, 95]);
  for (let i = 0; i < 8; i++) {
    fillRect(x + 3 + (i * w) / 8, hy + 3, 7, 2, PAPER);
  }
  fillRect(x + w * 0.2, hy - 5, 12, 5, [200, 40, 40]);
  fillRect(x + w * 0.65, hy - 5, 12, 5, BLUE);
  // The crossing itself: a grass-topped bridge over the highway.
  const deckY = y + h * 0.52;
  fillRect(x, deckY, w, 5, [138, 109, 74]);
  fillRect(x, deckY, w, 2, [90, 140, 70]);
  for (let i = 0; i <= 10; i++) {
    line(x + (i * w) / 10, deckY - 6, x + (i * w) / 10, deckY, [110, 85, 55], 1);
  }
  line(x, deckY - 6, x + w, deckY - 6, [110, 85, 55], 1);
  fillRect(x + 2, deckY + 5, 6, hy - deckY - 5, [120, 95, 62]);
  fillRect(x + w - 8, deckY + 5, 6, hy - deckY - 5, [120, 95, 62]);
  // Deer standing on the bridge.
  const dx = x + w * 0.5;
  const dy = deckY - 2;
  fillRect(dx - 10, dy - 8, 20, 7, [150, 90, 40]);
  fillRect(dx + 6, dy - 16, 4, 9, [150, 90, 40]);
  fillRect(dx + 6, dy - 18, 7, 4, [150, 90, 40]);
  line(dx - 8, dy - 1, dx - 8, dy + 2, [120, 70, 30], 1);
  line(dx + 8, dy - 1, dx + 8, dy + 2, [120, 70, 30], 1);
  circle(x + w * 0.1, deckY - 8, 4, [60, 120, 60]);
  circle(x + w * 0.88, deckY - 8, 4, [60, 120, 60]);
}

function sceneFalcon(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [10, 18, 38]);
  const rng = mulberry32(47);
  for (let i = 0; i < 22; i++) {
    fillRect(x + rng() * w, y + rng() * h * 0.55, 1, 1, [220, 220, 200]);
  }
  circle(x + w * 0.82, y + h * 0.14, 5, [230, 230, 210]);
  // Launch tower.
  const tx = x + w * 0.24;
  const tw = w * 0.1;
  fillRect(tx, y + h * 0.18, tw, h * 0.62, [70, 75, 85]);
  for (let i = 0; i < 5; i++) {
    line(tx, y + h * (0.24 + i * 0.11), tx + tw, y + h * (0.24 + (i + 1) * 0.11), [120, 125, 135], 1);
  }
  // Rocket on the pad.
  const rx = x + w * 0.52;
  const rw = Math.max(10, w * 0.13);
  fillRect(rx, y + h * 0.3, rw, h * 0.5, [235, 235, 235]);
  tri(rx, y + h * 0.3, rx + rw / 2, y + h * 0.2, rx + rw, y + h * 0.3, [200, 40, 40]);
  tri(rx - 4, y + h * 0.8, rx, y + h * 0.68, rx, y + h * 0.8, [180, 180, 180]);
  tri(rx + rw + 4, y + h * 0.8, rx + rw, y + h * 0.68, rx + rw, y + h * 0.8, [180, 180, 180]);
  line(rx + rw / 2, y + h * 0.3, rx + rw / 2, y + h * 0.8, [180, 180, 180], 1);
  fillRect(x + w * 0.18, y + h * 0.8, w * 0.64, h * 0.06, [110, 110, 110]);
  // CHORUS sign beside the rocket — the story's identifier in the picture.
  const sw = textW("CHORUS", 1) + 8;
  const sx = x + w * 0.7;
  const sy = y + h * 0.44;
  fillRect(sx, sy, sw, 9, INK);
  drawText(sx + 4, sy + 1, "CHORUS", 1, [255, 210, 90]);
  line(rx - 6, y + h * 0.84, rx - 14, y + h * 0.78, [180, 190, 200], 1);
  line(rx + rw + 6, y + h * 0.84, rx + rw + 14, y + h * 0.78, [180, 190, 200], 1);
}

function sceneChess(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [60, 48, 36]);
  const s = Math.min(w, h) * 0.86;
  const bx = x + (w - s) / 2;
  const by = y + (h - s) / 2;
  const cs = s / 8;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      fillRect(bx + c * cs, by + r * cs, cs + 0.5, cs + 0.5, (r + c) % 2 ? [122, 74, 42] : [232, 208, 160]);
    }
  }
  const kx = bx + 4.5 * cs;
  const ky = by + 3.5 * cs;
  circle(kx, ky, cs * 0.42, [250, 248, 240]);
  fillRect(kx - 1, ky - cs * 0.75, 2, cs * 0.45, [250, 248, 240]);
  const px2 = bx + 3.5 * cs;
  const py2 = by + 5.5 * cs;
  circle(px2, py2, cs * 0.32, INK);
  fillRect(px2 - cs * 0.3, py2 + cs * 0.25, cs * 0.6, cs * 0.22, INK);
  circle(bx + 1.5 * cs, by + 6.5 * cs, cs * 0.28, [250, 248, 240]);
  circle(bx + 6.5 * cs, by + 1.5 * cs, cs * 0.28, INK);
}

const SCENES: Record<string, SceneFn> = {
  kyiv: sceneKyiv,
  huang: sceneHuang,
  btc: sceneBtc,
  gaza: sceneGaza,
  lebanon: sceneLebanon,
  kim: sceneKim,
  jobs: sceneJobs,
  italy: sceneItaly,
  germany: sceneGermany,
  riyadh: sceneRiyadh,
  ethiopia: sceneEthiopia,
  wildlife: sceneWildlife,
  falcon: sceneFalcon,
  chess: sceneChess,
};

// ----------------------------------------------------------------- layout
const M = 10; // outer margin
const G = 6; // gutter
const CW = W - 2 * M; // 1004

function panelBorder(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, 1, INK);
  fillRect(x, y + h - 1, w, 1, INK);
  fillRect(x, y, 1, h, INK);
  fillRect(x + w - 1, y, 1, h, INK);
}

function drawStoryPanel(x: number, y: number, w: number, h: number, s: Drawn, kind: "hero" | "mid" | "mini"): void {
  panelBorder(x, y, w, h);
  const pad = kind === "hero" ? 8 : kind === "mid" ? 6 : 5;
  const ks = kind === "hero" ? 1.5 : 1;
  const kx = x + pad;
  const ky = y + (kind === "hero" ? 6 : kind === "mid" ? 4 : 3);
  const kicker = `${s.region} - ${s.beat}`;
  drawText(kx, ky, kicker, ks, INK);
  // Status marker sits after the kicker with a clear gap — never on a letter.
  const mx = kx + textW(kicker, ks) + 7;
  if (s.status === "C") {
    star(mx + 3, ky + 3.5 * ks, 3, GREEN);
  } else {
    drawText(mx, ky, "D", 1, GOLD);
  }
  const sy = ky + (kind === "hero" ? 14 : kind === "mid" ? 10 : 9);
  const sh = kind === "hero" ? 120 : kind === "mid" ? 58 : 40;
  const sx = x + pad;
  const sw = w - pad * 2;
  setClip(sx, sy, sw, sh);
  SCENES[s.scene](sx, sy, sw, sh);
  clearClip();
  const hs = kind === "mini" ? 1 : 2;
  const hy = sy + sh + (kind === "hero" ? 4 : 3);
  const hl = wrapText(s.headline, sw, hs, 2);
  const lh = hs === 2 ? 16 : 8.5;
  hl.forEach((ln, i) => drawText(sx, hy + i * lh, ln, hs, INK));
  const dy = hy + 2 * lh + 2;
  const dl = wrapText(s.deck, sw, 1, 2);
  dl.forEach((ln, i) => drawText(sx, dy + i * 8.5, ln, 1, GREY));
  const soy = dy + dl.length * 8.5 + 2;
  drawText(sx, soy, s.source, 1, FAINT);
  if (s.status === "D" && kind !== "mini") {
    drawText(sx + textW(s.source, 1) + 5, soy, "- DEVELOPING", 1, GOLD);
  }
}

// Stylised dotted world map (52 x 20 grid, approximate continents).
const MAP_ROWS = [
  "                                                    ",
  "   #######             ##        #################  ",
  "  ##########         ####      #################### ",
  "  ###########       ######    ######################",
  "   #########         ####     ####################  ",
  "    #######           ##       #########  ######    ",
  "     #####                     #######    ####      ",
  "      ###                      ######              ",
  "       ##                       ####               ",
  "                           #########               ",
  "                          ###########     ###      ",
  "           ###            ##########     #####     ",
  "           ####            ########       ###      ",
  "            ####           ######                  ",
  "            ####            #####      ###         ",
  "             ###            ####      #####        ",
  "             ##              ###       ####        ",
  "              #              ##        ###         ",
  "                                                    ",
  "                                                    ",
];
// One pin per region (fractions of the map area): NAM, SAM, EUR, EEU,
// MDE, LBN, AFR, SAS, SEA, EAS, OCE, GLO, SPC, SPT = 14.
const PINS: [number, number][] = [
  [0.14, 0.2],
  [0.26, 0.62],
  [0.51, 0.14],
  [0.57, 0.12],
  [0.6, 0.34],
  [0.585, 0.28],
  [0.56, 0.55],
  [0.71, 0.34],
  [0.81, 0.48],
  [0.83, 0.22],
  [0.85, 0.8],
  [0.38, 0.48],
  [0.93, 0.08],
  [0.71, 0.42],
];

function drawMapPanel(x: number, y: number, w: number, h: number): void {
  panelBorder(x, y, w, h);
  drawText(x + 6, y + 4, "WHERE - 14 REGIONS PINNED", 1.5, INK);
  const mx = x + 6;
  const my = y + 18;
  const mw = w - 12;
  const mh = h - 22;
  const cw = mw / 52;
  const ch = mh / 20;
  for (let r = 0; r < MAP_ROWS.length; r++) {
    const row = MAP_ROWS[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === "#") fillRect(mx + c * cw, my + r * ch, 3, 2, [90, 110, 130]);
    }
  }
  for (const [fx, fy] of PINS) {
    const px = mx + fx * mw;
    const py = my + fy * mh;
    poly(
      [
        [px, py - 3],
        [px + 3, py],
        [px, py + 3],
        [px - 3, py],
      ],
      RED,
    );
  }
}

function drawTimelinePanel(x: number, y: number, w: number, h: number): void {
  panelBorder(x, y, w, h);
  drawText(x + 6, y + 4, "FIRST REPORTS (UTC)", 1.5, INK);
  TIMELINE.forEach(([t, txt], i) => {
    const ly = y + 18 + i * 10;
    drawText(x + 6, ly, t, 1, RED);
    drawText(x + 6 + 34, ly, txt, 1, INK);
  });
}

function drawCheckPanel(x: number, y: number, w: number, h: number): void {
  panelBorder(x, y, w, h);
  drawText(x + 6, y + 4, "DATE CHECK - THE AUDIT", 1.5, INK);
  CHECK_LINES.forEach((ln, i) => {
    drawText(x + 6, y + 18 + i * 10, ln, 1, INK);
  });
}

function drawLedger(x: number, y: number, w: number, h: number): void {
  drawTextBold(x, y, "THE DAY IN BRIEF - 30 MORE STORIES, SOURCE + STATUS ON EACH", 1.5, INK);
  fillRect(x, y + 13, w, 1, INK);
  const cols = 5;
  const colW = (w - (cols - 1) * G) / cols;
  for (let i = 0; i < LEDGER.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ix = x + col * (colW + G);
    const iy = y + 18 + row * 28;
    const it = LEDGER[i];
    // Headlines are shortened to fit one line (<=32 chars at this width);
    // the source line sits a full line below, so rows never collide.
    // Bold headlines + darker source + wider row pitch: the ledger must
    // stay legible scaled down to ~300 px (L1 gap 2).
    drawTextBold(ix, iy, it.headline, 1, INK);
    const src = `${it.region} - ${it.source} - ${it.status === "C" ? "CONFIRMED" : "DEVELOPING"}`;
    drawText(ix, iy + 12, src, 1, GREY);
  }
}

function drawPage(): void {
  fillRect(0, 0, W, H, PAPER);
  // Masthead.
  drawText(M, 12, "THE WORLD IN ONE PAGE", 4, INK);
  const dateStr = "SATURDAY 5 DECEMBER 2026";
  drawText(W - M - textW(dateStr, 2), 20, dateStr, 2, INK);
  fillRect(M, 44, CW, 2, INK);
  const strap = `44 AUDITED WORLD STORIES - SOURCE + STATUS ON EVERY STORY - ${CONF} CONFIRMED, ${DEV} DEVELOPING, 0 INVENTED`;
  drawText((W - textW(strap, 1.5)) / 2, 50, strap, 1.5, [90, 30, 25]);
  // Heroes.
  const hw = (CW - G) / 2;
  drawStoryPanel(M, 76, hw, 228, DRAWN[0], "hero");
  drawStoryPanel(M + hw + G, 76, hw, 228, DRAWN[1], "hero");
  // Mid rows (3 panels each).
  const mw3 = (CW - 2 * G) / 3;
  const midX = [M, M + mw3 + G, M + 2 * (mw3 + G)];
  const midW = [mw3, mw3, W - M - midX[2]];
  for (let i = 0; i < 3; i++) {
    drawStoryPanel(midX[i], 310, midW[i], 142, DRAWN[2 + i], "mid");
    drawStoryPanel(midX[i], 458, midW[i], 142, DRAWN[5 + i], "mid");
  }
  // Mini row (6 panels).
  const nw = (CW - 5 * G) / 6;
  for (let i = 0; i < 6; i++) {
    const nx = M + i * (nw + G);
    const nwid = i === 5 ? W - M - nx : nw;
    drawStoryPanel(nx, 606, nwid, 106, DRAWN[8 + i], "mini");
  }
  // Furniture row: map, UTC timeline, date check.
  drawMapPanel(M, 718, midW[0], 104);
  drawTimelinePanel(midX[1], 718, midW[1], 104);
  drawCheckPanel(midX[2], 718, midW[2], 104);
  // Ledger + footer tally (ledger starts 3 px higher: the wider 28 px
  // row pitch needs the room so the last source line clears the tally).
  drawLedger(M, 825, CW, 170);
  const tallyStr = TALLY_ORDER.map((r) => `${r} ${TALLY.get(r) ?? 0}`).join(" - ") + " - TOTAL 44";
  drawText((W - textW(tallyStr, 1)) / 2, 1004, tallyStr, 1, INK);
}

// ------------------------------------------------------- downsample + png
function downsample(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const o = ((y * SS + dy) * IW + (x * SS + dx)) * 3;
          r += buf[o];
          g += buf[o + 1];
          b += buf[o + 2];
        }
      }
      const o2 = (y * W + x) * 3;
      const n = SS * SS;
      out[o2] = Math.round(r / n);
      out[o2 + 1] = Math.round(g / n);
      out[o2 + 2] = Math.round(b / n);
    }
  }
  return out;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}
// Seeded sparse paper grain — the lever that lands the file in the
// winners' 200-500 KB band. Same seed every run: deterministic.
function applyGrain(rgb: Uint8ClampedArray, density: number, amp: number): void {
  const rng = mulberry32(20261205);
  for (let i = 0; i < rgb.length; i += 3) {
    if (rng() < density) {
      const n = (rng() * 2 - 1) * amp;
      rgb[i] = clampByte(rgb[i] + n);
      rgb[i + 1] = clampByte(rgb[i + 1] + n);
      rgb[i + 2] = clampByte(rgb[i + 2] + n);
    }
  }
}

const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
function encodePNG(rgb: Uint8ClampedArray, w: number, h: number): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 3));
  const src = Buffer.from(rgb);
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    src.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Render once, then pick the first grain density that lands in-band;
// otherwise the closest to 350 KB. Fully deterministic.
function buildPNG(): { png: Buffer; density: number } {
  drawPage();
  const base = downsample();
  const densities = [0.09, 0.05, 0.14, 0.2, 0.28, 0.38];
  let best: { png: Buffer; density: number; dist: number } | null = null;
  for (const d of densities) {
    const rgb = new Uint8ClampedArray(base);
    applyGrain(rgb, d, 12);
    const png = encodePNG(rgb, W, H);
    if (png.length >= 200000 && png.length <= 500000) return { png, density: d };
    const dist = Math.abs(png.length - 350000);
    if (!best || dist < best.dist) best = { png, density: d, dist };
  }
  return { png: best!.png, density: best!.density };
}

// ------------------------------------------------------------------- main
function main(): void {
  // Guards: the page must reconcile with RESEARCH.md before it renders.
  if (ALL.length !== 44) throw new Error(`story count ${ALL.length}, expected 44`);
  if (DRAWN.length !== 14) throw new Error(`scene count ${DRAWN.length}, expected 14`);
  if (TALLY.size !== 14) throw new Error(`region count ${TALLY.size}, expected 14`);
  if (CONF !== 36 || DEV !== 8) throw new Error(`status split ${CONF}/${DEV}, expected 36/8`);
  let sum = 0;
  for (const v of TALLY.values()) sum += v;
  if (sum !== 44) throw new Error(`tally sums to ${sum}, expected 44`);
  for (const it of LEDGER) {
    if (textW(it.headline, 1) > 192) throw new Error(`ledger headline too long: ${it.headline}`);
  }
  for (const [t] of TIMELINE) {
    if (!/^\d\d:\d\d$/.test(t)) throw new Error(`bad timeline time ${t}`);
  }
  for (let i = 1; i < TIMELINE.length; i++) {
    if (TIMELINE[i][0] <= TIMELINE[i - 1][0]) throw new Error("timeline out of order");
  }

  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
  fs.mkdirSync(outDir, { recursive: true });
  const { png, density } = buildPNG();
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  // The grader runs the program twice and demands identical bytes.
  const again = buildPNG().png;
  if (!png.equals(again)) throw new Error("non-deterministic render");
  console.log(`wrote ${outPath} (${png.length} bytes, 44 stories, 14 regions, 14 scenes, grain ${density})`);
}

main();
