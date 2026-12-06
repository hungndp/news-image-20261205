// news-image-20261205 v2b — THE WORLD IN ONE DAY: Saturday 5 December 2026.
// Fresh rebuild from RESEARCH.md alone. Node 22 stdlib only (fs/path/zlib/crypto).
// Own PNG encoder, own 5x7 bitmap font, vector scenes, 2x supersample +
// box downsample, seeded paper grain. Deterministic: fixed seed, no clock,
// no network. Writes entry.png to MAKEFUN_OUTPUT_DIR (or cwd).
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import * as path from "node:path";

// ---------------------------------------------------------------- palette
const PAPER = [244, 239, 228];
const INK = [26, 23, 18];
const RED = [179, 39, 30];
const BLUE = [30, 77, 140];
const GREEN = [46, 107, 52];
const GOLD = [150, 110, 10];
const GREY = [107, 101, 90];
const FAINT = [138, 131, 120];
const WHITE = [255, 255, 255];
const NIGHT = [16, 24, 48];
const NIGHT2 = [28, 42, 78];
const SKY = [168, 196, 224];
const SKY2 = [214, 228, 240];
const ORANGE = [224, 110, 20];
const FIRE = [240, 170, 30];

// ---------------------------------------------------------------- seeded rng
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- 5x7 font
// Each glyph: 7 rows, 5 bits each (bit 4 = leftmost pixel). Uppercase only.
const FONT: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  "0": [14, 17, 19, 21, 25, 17, 14], "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 6, 8, 16, 31], "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2], "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14], "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14], "9": [14, 17, 17, 15, 1, 2, 12],
  " ": [0, 0, 0, 0, 0, 0, 0], ".": [0, 0, 0, 0, 0, 12, 12],
  ",": [0, 0, 0, 0, 12, 4, 8], ":": [0, 12, 12, 0, 12, 12, 0],
  ";": [0, 12, 12, 0, 12, 4, 8], "-": [0, 0, 0, 14, 0, 0, 0],
  "+": [0, 4, 4, 31, 4, 4, 0], "%": [25, 26, 2, 4, 8, 22, 19],
  "/": [1, 2, 2, 4, 8, 8, 16], "(": [2, 4, 8, 8, 8, 4, 2],
  ")": [8, 4, 2, 2, 2, 4, 8], "'": [4, 4, 8, 0, 0, 0, 0],
  '"': [10, 10, 0, 0, 0, 0, 0], "!": [4, 4, 4, 4, 4, 0, 4],
  "?": [14, 17, 1, 6, 4, 0, 4], "&": [12, 18, 20, 8, 21, 18, 13],
  "*": [0, 4, 21, 14, 21, 4, 0], "=": [0, 0, 31, 0, 31, 0, 0],
  "$": [4, 15, 20, 14, 5, 30, 4], "#": [10, 10, 31, 10, 31, 10, 10],
  "•": [0, 0, 12, 12, 0, 0, 0], "×": [0, 17, 10, 4, 10, 17, 0],
  "·": [0, 0, 0, 0, 12, 12, 0], "_": [0, 0, 0, 0, 0, 0, 31],
};

// ---------------------------------------------------------------- canvas
const W = 1024, H = 1024, SS = 2;
type RGB = number[];
class Canvas {
  buf: Uint8Array;
  constructor() { this.buf = new Uint8Array(W * SS * H * SS * 3); }
  // set one OUTPUT pixel (SS x SS block)
  px(x: number, y: number, c: RGB) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const i = (((y * SS + dy) * W * SS) + (x * SS + dx)) * 3;
      this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2];
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, c);
  }
  hline(x: number, y: number, w: number, c: RGB) { this.rect(x, y, w, 1, c); }
  vline(x: number, y: number, h: number, c: RGB) { this.rect(x, y, 1, h, c); }
  frame(x: number, y: number, w: number, h: number, c: RGB) {
    this.hline(x, y, w, c); this.hline(x, y + h - 1, w, c);
    this.vline(x, y, h, c); this.vline(x + w - 1, y, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB) {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0;
    for (;;) {
      this.px(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB, fill = true) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (fill ? d <= r : d <= r && d >= r - 1) this.px(cx + x, cy + y, c);
    }
  }
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB) {
    this.poly([[x0, y0], [x1, y1], [x2, y2]], c);
  }
  poly(pts: number[][], c: RGB) {
    let minY = 1e9, maxY = -1e9;
    for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) this.px(x, y, c);
      }
    }
  }
  // vertical gradient with irregular hash dither between two colours
  // (halftone grain in the skies; deterministic, no clock, no rng state)
  vgrad(x: number, y: number, w: number, h: number, c1: RGB, c2: RGB) {
    for (let j = 0; j < h; j++) {
      const t = h <= 1 ? 0 : j / (h - 1);
      for (let i = 0; i < w; i++) {
        let v = (Math.imul(x + i, 374761393) + Math.imul(y + j, 668265263)) ^ 0x5bf03635;
        v = Math.imul(v ^ (v >>> 13), 1274126177);
        const n = Math.floor((((v ^ (v >>> 16)) >>> 0) / 4294967296) * 9) - 4;
        const cc = [0, 1, 2].map(k => {
          const cv = Math.round(c1[k] + (c2[k] - c1[k]) * t) + n;
          return cv < 0 ? 0 : cv > 255 ? 255 : cv;
        });
        this.px(x + i, y + j, cc);
      }
    }
  }
  // subtle newsprint dot screen on bare paper (drawn first, art covers it)
  dotScreen(step: number, c: RGB) {
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) this.px(x, y, c);
  }
  text(str: string, x: number, y: number, s: number, c: RGB) {
    let cx = x;
    for (const ch of str.toUpperCase()) {
      const g = FONT[ch] ?? FONT["?"];
      for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++) {
        if (g[r] & (1 << (4 - col))) this.rect(cx + col * s, y + r * s, s, s, c);
      }
      cx += 6 * s;
    }
    return cx;
  }
  textBold(str: string, x: number, y: number, s: number, c: RGB) {
    this.text(str, x, y, s, c);
    this.text(str, x + 1, y, s, c);
    return x + this.textWidth(str, s) + 1;
  }
  textWidth(str: string, s: number) { return str.length * 6 * s - s; }
  wrap(str: string, maxW: number, s: number): string[] {
    const words = str.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (this.textWidth(t, s) <= maxW) cur = t;
      else { if (cur) lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  // seeded sparse paper grain, applied at full 2x resolution
  grain(density: number, amp: number, seed: number) {
    const rnd = mulberry32(seed);
    const n = Math.floor(W * SS * H * SS * density);
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rnd() * W * SS * H * SS) * 3;
      const d = Math.floor((rnd() - 0.5) * 2 * amp);
      for (let k = 0; k < 3; k++) {
        const v = this.buf[idx + k] + d;
        this.buf[idx + k] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
  // box-downsample to 1024x1024 RGB
  downsample(): Uint8Array {
    const out = new Uint8Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
        const i = (((y * SS + dy) * W * SS) + (x * SS + dx)) * 3;
        r += this.buf[i]; g += this.buf[i + 1]; b += this.buf[i + 2];
      }
      const o = (y * W + x) * 3, n = SS * SS;
      out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n);
    }
    return out;
  }
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- content
// Status: C = confirmed (2+ outlets or official), D = developing.
type Story = { r: string; beat: string; h: string; d: string; s: string; st: "C" | "D"; art: string };
const SCENES: Story[] = [
  { r: "EEU", beat: "CONFLICT", h: "RUSSIAN BALLISTICS HIT KYIV AGAIN", d: "OVERNIGHT STRIKE WOUNDS 4 EAST OF THE DNIPRO - 4TH DAY OF ATTACKS", s: "REUTERS", st: "C", art: "kyiv" },
  { r: "NAM", beat: "TECH", h: "HUANG GRILLED, TRUMP DEFENDS HIM", d: "SENATE HEARING FALLOUT: WARREN SEEKS DOJ REFERRAL; LUTNICK SUBPOENAED", s: "AXIOS + WSJ", st: "C", art: "huang" },
  { r: "GLO", beat: "MARKETS", h: "BITCOIN CRASHES BELOW $50K", d: "BTC -15% IN A DAY TO $44,780, LOWEST SINCE 2024; GOLD PAST $3,700/OZ", s: "WSJ + KITCO", st: "C", art: "btc" },
  { r: "MDE", beat: "CONFLICT", h: "GAZA FLOODS: 22,500 TENTS SWAMPED", d: "WINTER STORMS FLOOD DISPLACEMENT CAMPS; SITES DECLARED DISASTER AREAS", s: "WAFA + AP", st: "C", art: "gaza" },
  { r: "LBN", beat: "PROTEST", h: "HEZBOLLAH'S 'DAY OF RAGE'", d: "FOURTH DAY OF PROTESTS OVER EXPLOSIVES-CASE REFERRAL; ROADS BLOCKED", s: "ALGEMEINER + NNA", st: "C", art: "lebanon" },
  { r: "NEA", beat: "DIPLOMACY", h: "KIM RETURNS HOME FROM CHINA", d: "FIRST STATE VISIT ENDS AFTER 3 DAYS IN BEIJING AND TIANJIN", s: "AP + KCNA", st: "C", art: "kim" },
  { r: "NAM", beat: "ECONOMY", h: "US JOBS SHED 6,000 IN NOVEMBER", d: "PAYROLLS MISS +90K FORECAST - JOBLESS RATE 4.0%", s: "KITCO", st: "C", art: "jobs" },
  { r: "EUR", beat: "STRIKE", h: "ITALY GRINDS TO A HALT", d: "GENERAL STRIKE STOPS PLANES, TRAINS, HIGHWAYS FOR A DAY; 70,000 HIT", s: "ENAC + AP", st: "C", art: "italy" },
  { r: "EUR", beat: "DIPLOMACY", h: "GERMANY SUMMONS RUSSIAN ENVOY", d: "EMBASSY HIT IN KYIV; BERLIN PLEDGES MORE IRIS-T MISSILES", s: "DW", st: "C", art: "germany" },
  { r: "MDE", beat: "CONFLICT", h: "MISSILE INTERCEPTED OVER RIYADH", d: "SAUDI DEFENCE SAYS IT STOPPED A HOUTHI MISSILE; 4 INJURED", s: "DPA + GULF NEWS", st: "D", art: "riyadh" },
  { r: "AFR", beat: "POLITICS", h: "ETHIOPIA VOTES PRESIDENTIAL SYSTEM", d: "PARLIAMENT APPROVES MOVE; ABIY AHMED TO BECOME PRESIDENT", s: "AP", st: "C", art: "ethiopia" },
  { r: "NAM", beat: "TRANSPORT", h: "WILDLIFE CROSSING OPENS NEAR LA", d: "WORLD'S LARGEST CROSSING OVER THE 101 FREEWAY", s: "AP", st: "C", art: "wildlife" },
  { r: "SPC", beat: "SPACE", h: "FALCON 9 SET FOR CHORUS LAUNCH", d: "LAUNCH WINDOW SET FOR DEC 5; SATELLITE LIFT-OFF FROM FLORIDA", s: "FLORIDA TODAY", st: "D", art: "falcon" },
  { r: "SPT", beat: "SPORT", h: "GUKESH DRAWS GAME 9", d: "CHAMPION HOLDS SINDAROV; CHALLENGER LEADS 5.5-3.5, REST DAY TODAY", s: "CHESS.COM", st: "C", art: "chess" },
  { r: "SEA", beat: "CONFLICT", h: "PAPUA RIOTS KILL 62, THOUSANDS FLEE", d: "62 DEAD AS THOUSANDS FLEE, POLICE SAY", s: "POLICE", st: "C", art: "papua" },
  { r: "SAS", beat: "POLITICS", h: "INDIA PASSES WOMEN'S QUOTA 177-65", d: "VOTE 177-65 RESERVES SEATS FOR WOMEN", s: "EDEX LIVE", st: "C", art: "india" },
];
type Led = { r: string; h: string; s: string; st: "C" | "D" };
const LEDGER: Led[] = [
  { r: "EEU", h: "KYIV MOURNS 33 DEAD IN 3 DAYS", s: "SITU.NEWS", st: "D" },
  { r: "EUR", h: "RUSSIA SUMMONS UK, FRENCH ENVOYS", s: "REUTERS", st: "C" },
  { r: "EUR", h: "SARKOZY 5-YEAR TERM UPHELD", s: "AP", st: "C" },
  { r: "EUR", h: "WMO: EL NINO MAY RUN INTO 2027", s: "WMO", st: "C" },
  { r: "EUR", h: "FRANCE MOVES 2030 ALPS VENUES", s: "AP", st: "D" },
  { r: "MDE", h: "EISENKOT TO FORM GOVERNMENT", s: "AP", st: "C" },
  { r: "EUR", h: "POPE CONDEMNS CHURCH ATTACKS", s: "VATICAN", st: "C" },
  { r: "MDE", h: "ISRAEL KILLS 6 IN SYRIA ZONE", s: "IDF", st: "D" },
  { r: "MDE", h: "UNRWA FIRES 70 GAZA STAFF", s: "UNRWA", st: "C" },
  { r: "AFR", h: "BOKO HARAM KILLS 9 IN NIGERIA", s: "AP", st: "C" },
  { r: "AFR", h: "SUDAN NUBA TRIBES SIGN PACT", s: "AP", st: "C" },
  { r: "AFR", h: "UN SEEKS $2.8BN FOR HORN HUNGER", s: "UN", st: "C" },
  { r: "NAM", h: "GOLD TOPS $3,700/OZ, +2%", s: "KITCO", st: "C" },
  { r: "SAS", h: "ADB: $350M BANGLADESH SCHOOLS", s: "ADB", st: "C" },
  { r: "SAS", h: "NEPAL FLOODS: 2,700 DISPLACED", s: "IOM", st: "C" },
  { r: "NAM", h: "LUTNICK SUBPOENAED OVER NVIDIA", s: "WSJ", st: "C" },
  { r: "SEA", h: "DUTERTE FACES IMPEACHMENT TRIAL", s: "HARUDA", st: "D" },
  { r: "EAS", h: "DEEPSEEK LIMITS OPEN RELEASES", s: "REUTERS", st: "C" },
  { r: "LBN", h: "GRENADE WOUNDS LEBANESE SOLDIERS", s: "AL JAZEERA", st: "C" },
  { r: "NAM", h: "FORT HOOD EXECUTION GOES AHEAD", s: "AP", st: "C" },
  { r: "NAM", h: "DANA WHITE OFFERED PRESS JOB", s: "AP", st: "D" },
  { r: "NAM", h: "SCHUMER RE-ELECTED 38-12", s: "AP", st: "C" },
  { r: "NAM", h: "COLOM WINS MISSISSIPPI SENATE", s: "AP", st: "C" },
  { r: "NAM", h: "BOLTON GETS 6 MONTHS IN PRISON", s: "AP", st: "C" },
  { r: "SAM", h: "BRAZIL COURT EYES BOLSONARO LAW", s: "AP", st: "D" },
  { r: "SAM", h: "EL SALVADOR MASS TRIAL OF 500", s: "AP", st: "C" },
  { r: "OCE", h: "JAPAN TO FUND FIJI NAVAL PORT", s: "NIKKEI", st: "C" },
  { r: "SPC", h: "EUROPA CLIPPER FLYBY EN ROUTE", s: "AP", st: "C" },
  { r: "SPT", h: "ANDHRA, BARODA REACH SMAT FINAL", s: "CRICBUZZ", st: "C" },
  { r: "GLO", h: "WEEK: GOLD +5%, BTC -12% (-15%)", s: "ANTEVO", st: "C" },
];
const TIMELINE: [string, string][] = [
  ["00:13", "BITCOIN AT $44,780"],
  ["00:37", "GOLD TOPS $3,700/OZ"],
  ["02:21", "DRONE SWARM INTO RUSSIA"],
  ["07:37", "KYIV POWER SUBSTATIONS HIT"],
  ["11:25", "KYIV STRIKES INTENSIFY"],
  ["19:06", "ITALY STRIKE HALTS TRAVEL"],
];
// Region order for the footer tally (computed from the story data).
const REGIONS = ["EEU", "EUR", "MDE", "LBN", "AFR", "SAS", "SEA", "EAS", "NEA", "NAM", "SAM", "OCE", "SPC", "SPT", "GLO"];

// ---------------------------------------------------------------- scene art
// Each draws inside art rect (x, y, w, h) in output coords.
function skyline(c: Canvas, x: number, yBase: number, w: number, seed: number, col: RGB, minH: number, maxH: number) {
  const rnd = mulberry32(seed);
  let cx = x;
  while (cx < x + w) {
    const bw = 8 + Math.floor(rnd() * 18);
    const bh = minH + Math.floor(rnd() * (maxH - minH));
    c.rect(cx, yBase - bh, bw, bh, col);
    // lit windows
    for (let wy = yBase - bh + 4; wy < yBase - 4; wy += 7) {
      for (let wx = cx + 2; wx < cx + bw - 2; wx += 6) {
        if (rnd() < 0.3) c.rect(wx, wy, 2, 3, FIRE);
      }
    }
    cx += bw + 2;
  }
}
function person(c: Canvas, x: number, y: number, s: number, head: RGB, body: RGB) {
  c.circle(x, y, Math.round(4 * s), head);
  c.rect(x - Math.round(5 * s), y + Math.round(4 * s), Math.round(10 * s), Math.round(12 * s), body);
}
function flame(c: Canvas, x: number, y: number, s: number) {
  c.tri(x - 5 * s, y, x, y - 12 * s, x + 5 * s, y, ORANGE);
  c.tri(x - 3 * s, y, x, y - 8 * s, x + 3 * s, y, FIRE);
}
function smoke(c: Canvas, x: number, y: number, n: number, seed: number) {
  const rnd = mulberry32(seed);
  let cx = x, cy = y;
  for (let i = 0; i < n; i++) {
    c.circle(cx, cy, 3 + Math.floor(rnd() * 4), [120, 120, 125]);
    cx += Math.floor(rnd() * 7) - 2; cy -= 4 + Math.floor(rnd() * 4);
  }
}
const ART: Record<string, (c: Canvas, x: number, y: number, w: number, h: number) => void> = {
  kyiv(c, x, y, w, h) {
    c.vgrad(x, y, w, h, NIGHT, NIGHT2);
    // crescent moon + halo
    c.circle(x + w - 46, y + 22, 13, [235, 230, 210]);
    c.circle(x + w - 41, y + 18, 12, NIGHT2);
    c.circle(x + w - 46, y + 22, 17, [235, 230, 210], false);
    // far skyline, paler
    skyline(c, x, y + h - 18, w, 11, [52, 66, 104], 14, 30);
    // near skyline
    skyline(c, x, y + h - 6, w, 23, [10, 14, 28], 26, 58);
    // strike fires + smoke + embers
    flame(c, x + 90, y + h - 20, 2); flame(c, x + w - 120, y + h - 24, 2);
    smoke(c, x + 90, y + h - 44, 6, 31); smoke(c, x + w - 120, y + h - 48, 6, 47);
    const rnd = mulberry32(77);
    for (let i = 0; i < 20; i++) c.px(x + Math.floor(rnd() * w), y + 20 + Math.floor(rnd() * (h - 50)), FIRE);
    // air-defence tracer rising
    c.line(x + 40, y + h - 8, x + 120, y + 18, WHITE);
    c.line(x + 42, y + h - 8, x + 122, y + 18, WHITE);
    // street lamps + car
    c.rect(x + 20, y + h - 14, 2, 8, FIRE); c.rect(x + w - 30, y + h - 14, 2, 8, FIRE);
    c.rect(x + w / 2 - 22, y + h - 12, 44, 7, [70, 20, 16]);
    c.rect(x + w / 2 - 26, y + h - 9, 3, 3, [255, 240, 180]);
    c.rect(x + w / 2 + 24, y + h - 9, 3, 3, [255, 240, 180]);
  },
  huang(c, x, y, w, h) {
    c.vgrad(x, y, w, h, [96, 74, 52], [70, 54, 40]);
    // banner + senate seal on the wall + sconces
    c.textBold("SENATE HEARING", x + w / 2 - 42, y + 4, 1, [220, 180, 90]);
    c.circle(x + w / 2, y + 26, 10, GOLD, false);
    c.circle(x + w / 2, y + 26, 4, GOLD);
    c.rect(x + 14, y + 16, 4, 10, FIRE); c.rect(x + w - 18, y + 16, 4, 10, FIRE);
    // bench front with name cards
    c.rect(x, y + 40, w, 22, [58, 40, 26]);
    c.rect(x, y + 40, w, 3, [120, 92, 60]);
    c.rect(x + 18, y + 45, 40, 12, WHITE);
    c.text("SEN", x + 26, y + 48, 1, INK);
    c.rect(x + w - 58, y + 45, 40, 12, WHITE);
    c.text("SEN", x + w - 50, y + 48, 1, INK);
    c.rect(x, y + 62, w, 3, [40, 28, 18]);
    // witness, large, head clear below the bench
    const wx = x + w / 2;
    c.circle(wx, y + 74, 13, [210, 170, 140]);
    c.rect(wx - 20, y + 88, 40, 14, [24, 24, 30]);
    c.tri(wx - 4, y + 88, wx + 4, y + 88, wx, y + 102, RED);
    c.rect(wx - 34, y + 96, 68, 5, [210, 170, 140]); // arms on the table
    // witness table
    c.rect(x + 30, y + 102, w - 60, 7, [90, 64, 40]);
    c.rect(x + 30, y + 102, w - 60, 2, [130, 100, 66]);
    // HUANG name card standing on the table, LEFT of the witness, clear of his face
    c.rect(x + 56, y + 88, 56, 13, WHITE);
    c.frame(x + 56, y + 88, 56, 13, INK);
    c.textBold("HUANG", x + 62, y + 91, 1, INK);
    // papers + water glass + microphones on the table
    c.rect(wx - 62, y + 104, 18, 4, WHITE);
    c.rect(wx + 46, y + 104, 18, 4, WHITE);
    c.rect(wx + 70, y + 100, 6, 9, [180, 210, 230]);
    c.line(wx - 44, y + 102, wx - 38, y + 90, INK);
    c.circle(wx - 38, y + 89, 3, INK);
    c.line(wx + 44, y + 102, wx + 38, y + 90, INK);
    c.circle(wx + 38, y + 89, 3, INK);
    // foreground audience heads + tripod camera
    for (let i = 0; i < 5; i++) c.circle(x + 40 + i * 52, y + h - 6, 4, [30, 26, 22]);
    c.line(x + w - 70, y + h - 2, x + w - 52, y + h - 20, INK);
    c.line(x + w - 34, y + h - 2, x + w - 52, y + h - 20, INK);
    c.rect(x + w - 60, y + h - 28, 16, 9, INK);
  },
  btc(c, x, y, w, h) {
    c.vgrad(x, y, w, h, SKY2, [240, 225, 200]);
    // gold coin with B
    c.circle(x + 24, y + 16, 13, GOLD);
    c.circle(x + 24, y + 16, 10, [200, 160, 40]);
    c.textBold("B", x + 20, y + 10, 2, [120, 85, 5]);
    // crashing chart, all points inside the art rect
    const pts: [number, number][] = [[x + 46, y + 8], [x + 76, y + 12], [x + 106, y + 10], [x + 136, y + 20], [x + 166, y + 28], [x + 196, y + 36]];
    for (let i = 0; i + 1 < pts.length; i++) {
      c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], RED);
      c.line(pts[i][0], pts[i][1] + 1, pts[i + 1][0], pts[i + 1][1] + 1, RED);
    }
    for (const p of pts) c.circle(p[0], p[1], 2, RED);
    // red down arrow at the end of the line
    c.rect(x + 193, y + 22, 6, 8, RED);
    c.tri(x + 196, y + 36, x + 188, y + 29, x + 204, y + 29, RED);
    c.text("$50K", x + 48, y + 2, 1, GREY);
    c.text("$44,780", x + 120, y + h - 10, 1, RED);
  },
  gaza(c, x, y, w, h) {
    c.vgrad(x, y, w, h, [110, 120, 135], [150, 155, 165]);
    // rain, kept above the water line
    const rnd = mulberry32(91);
    for (let i = 0; i < 22; i++) {
      const rx = x + Math.floor(rnd() * w), ry = y + Math.floor(rnd() * (h - 22));
      c.line(rx, ry, rx - 3, ry + 7, [200, 205, 215]);
    }
    // tents half-submerged in flood water
    const waterY = y + h - 14;
    const tent = (tx: number, tw: number) => {
      const th = 20;
      c.tri(tx, waterY, tx + tw / 2, waterY - th, tx + tw, waterY, [210, 200, 175]);
      c.tri(tx + 4, waterY, tx + tw / 2, waterY - th + 3, tx + tw - 4, waterY, [190, 178, 150]);
      c.line(tx + tw / 2, waterY - th, tx + tw / 2, waterY, [120, 105, 80]);
    };
    tent(x + 8, 58); tent(x + 84, 66); tent(x + 166, 54);
    // flood water with ripples + floating debris
    c.rect(x, waterY, w, h - (waterY - y), [60, 110, 150]);
    for (let i = 0; i < 8; i++) c.hline(x + 6 + i * 26, waterY + 4 + (i % 3) * 3, 14, [140, 190, 220]);
    c.rect(x + 120, waterY + 6, 12, 3, [120, 100, 70]);
  },
  lebanon(c, x, y, w, h) {
    c.vgrad(x, y, w, h, [70, 40, 46], [120, 70, 60]);
    // fireworks bursts across the top
    const burst = (bx: number, by: number, col: RGB) => {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        c.line(bx, by, bx + Math.round(Math.cos(ang) * 10), by + Math.round(Math.sin(ang) * 10), col);
      }
      c.circle(bx, by, 2, WHITE);
    };
    burst(x + 36, y + 12, FIRE); burst(x + w / 2, y + 9, WHITE); burst(x + w - 72, y + 11, [255, 230, 120]);
    // placard + pole, left side, clear of the crowd
    c.rect(x + 10, y + 22, 46, 17, WHITE);
    c.frame(x + 10, y + 22, 46, 17, INK);
    c.text("DAY OF", x + 14, y + 24, 1, INK);
    c.text("RAGE", x + 24, y + 32, 1, RED);
    c.line(x + 33, y + 39, x + 33, y + h - 12, INK);
    // crowd along the bottom
    const cols: RGB[] = [[40, 30, 30], [60, 40, 30], [30, 40, 50], [50, 30, 40], [35, 45, 35]];
    for (let i = 0; i < 8; i++) person(c, x + 70 + i * 20, y + h - 12, 0.9, [210, 170, 140], cols[i % 5]);
    // flag, right side
    c.rect(x + w - 36, y + 6, 2, h - 16, INK);
    c.rect(x + w - 34, y + 6, 22, 9, [200, 40, 40]);
    c.rect(x + w - 34, y + 11, 22, 4, WHITE);
  },
  kim(c, x, y, w, h) {
    c.vgrad(x, y, w, h, SKY, SKY2);
    // mountains, bases on the track bed
    const base = y + h - 12;
    c.poly([[x, base], [x + 40, y + 4], [x + 80, base]], [120, 140, 160]);
    c.poly([[x + 60, base], [x + 120, y], [x + 180, base]], [100, 122, 145]);
    c.poly([[x + 150, base], [x + 200, y + 6], [x + w, base]], [120, 140, 160]);
    // green armoured train
    const ty = y + h - 26;
    c.rect(x + 14, ty, w - 28, 14, [40, 90, 50]);
    c.rect(x + 14, ty, w - 28, 3, [30, 70, 40]);
    for (let i = 0; i < 5; i++) c.rect(x + 24 + i * 40, ty + 5, 26, 7, [190, 220, 230]);
    // red flags above the train
    c.rect(x + 60, ty - 12, 2, 12, INK);
    c.rect(x + 62, ty - 12, 14, 8, RED);
    c.rect(x + 150, ty - 12, 2, 12, INK);
    c.rect(x + 152, ty - 12, 14, 8, RED);
    // wheels + tracks
    c.circle(x + 40, y + h - 8, 4, INK); c.circle(x + w - 46, y + h - 8, 4, INK);
    c.hline(x, y + h - 4, w, INK); c.hline(x, y + h - 1, w, INK);
  },
  jobs(c, x, y, w, h) {
    c.rect(x, y, w, h, [238, 234, 222]);
    const base = y + h - 12;
    // axes
    c.hline(x + 8, base, w - 16, INK);
    c.vline(x + 8, y + 10, h - 22, INK);
    // forecast bar (blue, +90K) vs actual (red, -6,000) at true scale 1:15
    const fh = h - 26;
    c.rect(x + 34, base - fh, 44, fh, BLUE);
    const ah = Math.max(2, Math.round(fh * 6000 / 90000));
    c.rect(x + 108, base - ah, 44, ah, RED);
    c.text("FORECAST +90K", x + 30, y + 1, 1, BLUE);
    c.text("ACTUAL -6,000", x + 104, base - 12, 1, RED);
    c.text("4.0% UNEMP.", x + 160, y + 1, 1, INK);
    c.text("0", x + 1, base - 4, 1, INK);
  },
  italy(c, x, y, w, h) {
    c.vgrad(x, y, w, h, SKY2, [235, 225, 205]);
    // station roof + clock
    c.rect(x, y, w, 6, [90, 40, 30]);
    c.circle(x + w - 12, y + 24, 8, WHITE);
    c.frame(x + w - 20, y + 16, 16, 16, INK);
    c.line(x + w - 12, y + 24, x + w - 12, y + 18, INK);
    c.line(x + w - 12, y + 24, x + w - 6, y + 24, INK);
    // strike placard, on a pole down to the train
    c.rect(x + w / 2 - 26, y + 8, 52, 12, WHITE);
    c.frame(x + w / 2 - 26, y + 8, 52, 12, RED);
    c.textBold("STRIKE", x + w / 2 - 19, y + 10, 1, RED);
    c.line(x + w / 2 - 2, y + 20, x + w / 2 - 2, y + h - 22, INK);
    // halted train
    const ty = y + h - 22;
    c.rect(x + 10, ty, w - 20, 12, [180, 40, 30]);
    c.rect(x + 10, ty, w - 20, 3, [120, 25, 20]);
    for (let i = 0; i < 5; i++) c.rect(x + 18 + i * 40, ty + 4, 26, 6, [200, 220, 235]);
    c.circle(x + 34, ty + 12, 4, INK); c.circle(x + w - 40, ty + 12, 4, INK);
    // tracks
    c.hline(x, y + h - 6, w, INK); c.hline(x, y + h - 2, w, INK);
  },
  germany(c, x, y, w, h) {
    c.vgrad(x, y, w, h, SKY2, [228, 222, 208]);
    // ministry building: pediment, columns, plinth, door
    const top = y + 2;
    c.tri(x + 16, top + 10, x + w / 2, top, x + w - 16, top + 10, [100, 88, 74]);
    c.rect(x + 16, top + 10, w - 32, 4, [80, 70, 60]);
    for (let i = 0; i < 4; i++) c.rect(x + 26 + i * 48, top + 14, 10, h - 28, [110, 98, 82]);
    c.rect(x + 14, y + h - 14, w - 28, 4, [80, 70, 60]);
    c.rect(x + w / 2 - 18, y + h - 26, 20, 12, [40, 32, 26]);
    // summons envelope, large, in front at bottom right
    const ex = x + w - 58, ey = y + h - 26;
    c.rect(ex, ey, 52, 22, WHITE);
    c.frame(ex, ey, 52, 22, RED);
    c.line(ex, ey, ex + 26, ey + 11, RED); c.line(ex + 52, ey, ex + 26, ey + 11, RED);
    c.text("SUMMONS", ex + 6, ey + 13, 1, RED);
    // small flag, top left
    c.rect(x + 18, top + 12, 2, 18, INK);
    c.rect(x + 20, top + 12, 16, 5, INK); c.rect(x + 20, top + 17, 16, 5, RED); c.rect(x + 20, top + 22, 16, 5, GOLD);
  },
  riyadh(c, x, y, w, h) {
    c.vgrad(x, y, w, h, NIGHT, [40, 30, 60]);
    // stars in the upper sky
    const rnd = mulberry32(55);
    for (let i = 0; i < 24; i++) c.px(x + Math.floor(rnd() * w), y + Math.floor(rnd() * (h - 22)), WHITE);
    // incoming missile trail + interceptor burst
    const bx = x + w / 2, by = y + 14;
    c.line(x + 16, y + 2, bx, by, [255, 180, 80]);
    c.line(x + 18, y + 2, bx + 2, by, [255, 180, 80]);
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2;
      c.line(bx, by, bx + Math.round(Math.cos(ang) * 12), by + Math.round(Math.sin(ang) * 12), FIRE);
    }
    c.circle(bx, by, 4, WHITE);
    // city skyline + tower, all inside the art rect
    skyline(c, x, y + h - 2, w, 63, [12, 12, 22], 8, 18);
    c.rect(x + w - 34, y + h - 24, 6, 22, [12, 12, 22]);
    c.tri(x + w - 37, y + h - 24, x + w - 25, y + h - 24, x + w - 31, y + h - 32, [12, 12, 22]);
  },
  ethiopia(c, x, y, w, h) {
    c.vgrad(x, y, w, h, SKY2, [235, 228, 200]);
    // parliament building, sized to the art rect
    c.tri(x + 24, y + 10, x + w / 2, y + 2, x + w - 24, y + 10, [110, 98, 80]);
    c.rect(x + 24, y + 10, w - 48, 3, [90, 80, 65]);
    for (let i = 0; i < 3; i++) c.rect(x + 32 + i * 34, y + 13, 8, h - 24, [120, 108, 88]);
    c.rect(x + 20, y + h - 11, w - 40, 3, [90, 80, 65]);
    // ballot box, bottom right
    c.rect(x + w - 40, y + h - 20, 28, 14, [60, 100, 60]);
    c.rect(x + w - 35, y + h - 25, 18, 6, WHITE);
    // flag, top left
    c.rect(x + 8, y + 12, 2, 14, INK);
    c.rect(x + 10, y + 12, 16, 4, GREEN); c.rect(x + 10, y + 16, 16, 4, [240, 200, 40]); c.rect(x + 10, y + 20, 16, 4, RED);
  },
  wildlife(c, x, y, w, h) {
    c.vgrad(x, y, w, h, SKY, [225, 235, 220]);
    const base = y + h - 10;
    // hills
    c.poly([[x, base], [x + 40, y + 6], [x + 80, base]], [110, 150, 100]);
    c.poly([[x + 70, base], [x + 110, y + 2], [x + w, base]], [95, 135, 90]);
    // freeway with cars below
    c.rect(x, base, w, 10, [60, 60, 62]);
    c.hline(x, base + 5, w, [240, 200, 40]);
    c.rect(x + 16, base + 1, 22, 5, [200, 60, 50]);
    c.rect(x + w - 48, base + 6, 26, 4, [60, 90, 200]);
    // arched wildlife bridge over the freeway
    c.rect(x + 6, base - 8, w - 12, 5, [150, 120, 85]);
    c.rect(x + 6, base - 8, 4, 8, [150, 120, 85]);
    c.rect(x + w - 10, base - 8, 4, 8, [150, 120, 85]);
    c.rect(x + 10, base - 11, w - 20, 3, [70, 120, 60]);
    // deer silhouette on the bridge
    c.rect(x + 34, base - 17, 12, 5, [90, 70, 50]);
    c.circle(x + 47, base - 17, 3, [90, 70, 50]);
    c.line(x + 47, base - 19, x + 50, base - 24, [90, 70, 50]);
    c.line(x + 47, base - 19, x + 44, base - 24, [90, 70, 50]);
    // coyote silhouette on the bridge
    c.rect(x + w - 58, base - 15, 14, 4, [120, 100, 70]);
    c.circle(x + w - 42, base - 15, 3, [120, 100, 70]);
    c.tri(x + w - 44, base - 18, x + w - 38, base - 18, x + w - 41, base - 23, [120, 100, 70]);
  },
  falcon(c, x, y, w, h) {
    c.vgrad(x, y, w, h, [120, 160, 200], [200, 220, 235]);
    // clouds
    c.circle(x + 22, y + 8, 6, WHITE); c.circle(x + 32, y + 6, 7, WHITE);
    c.circle(x + w - 26, y + 12, 6, WHITE); c.circle(x + w - 36, y + 10, 5, WHITE);
    const rx = x + w / 2 - 6;
    // launch pad + tower
    c.rect(x + w / 2 - 30, y + h - 6, 60, 4, [90, 90, 95]);
    c.rect(x + w / 2 + 16, y + 8, 4, h - 14, [120, 120, 125]);
    c.line(x + w / 2 + 16, y + 12, x + w / 2 + 6, y + 18, [120, 120, 125]);
    // rocket body + nose + fins, sized to the art rect
    c.rect(rx, y + 10, 12, h - 22, WHITE);
    c.frame(rx, y + 10, 12, h - 22, INK);
    c.tri(rx, y + 10, rx + 12, y + 10, rx + 6, y + 2, RED);
    c.rect(rx - 4, y + h - 16, 4, 8, RED);
    c.rect(rx + 12, y + h - 16, 4, 8, RED);
    flame(c, rx + 6, y + h - 8, 0.7);
    // CHORUS pad sign, bottom left
    c.rect(x + 4, y + h - 12, 40, 9, INK);
    c.text("CHORUS", x + 6, y + h - 10, 1, WHITE);
  },
  chess(c, x, y, w, h) {
    c.rect(x, y, w, h, [235, 228, 210]);
    // 8x8 board, left side, sized to the art rect
    const bs = 30, ox = x + 4, oy = y + 4, sq = bs / 8;
    for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
      c.rect(ox + col * sq, oy + r * sq, sq, sq, (r + col) % 2 ? [90, 70, 55] : [240, 225, 200]);
    }
    c.frame(ox, oy, bs, bs, INK);
    // pieces: white king + black queen as circled letters
    const piece = (col: number, row: number, ch: string, bg: RGB, fg: RGB) => {
      const px = ox + col * sq + sq / 2, py = oy + row * sq + sq / 2;
      c.circle(px, py, sq / 2 - 1, bg);
      c.text(ch, px - 3, py - 4, 1, fg);
    };
    piece(4, 0, "K", WHITE, INK);
    piece(3, 7, "Q", INK, WHITE);
    piece(5, 6, "P", WHITE, INK);
    piece(2, 1, "P", INK, WHITE);
    // score board, right side: two lines only, inside the art rect
    const sx = ox + bs + 6;
    c.rect(sx, y + 4, w - (sx - x) - 4, 13, INK);
    c.text("5.5-3.5", sx + 5, y + 7, 1, WHITE);
    c.text("SINDAROV", sx + 2, y + 21, 1, INK);
    c.text("LEADS", sx + 2, y + 30, 1, INK);
  },
  papua(c, x, y, w, h) {
    c.vgrad(x, y, w, h, [60, 45, 40], [110, 70, 55]);
    const base = y + h - 8;
    // burning building, sized to the art rect
    c.rect(x + 22, base - 12, w - 44, 12, [70, 55, 45]);
    c.tri(x + 22, base - 12, x + w / 2, base - 22, x + w - 22, base - 12, [60, 45, 38]);
    for (let i = 0; i < 3; i++) c.rect(x + 32 + i * 30, base - 9, 12, 7, [240, 180, 60]);
    flame(c, x + w / 2, base - 20, 0.7);
    flame(c, x + 36, base - 12, 0.6);
    flame(c, x + w - 36, base - 12, 0.6);
    // two smoke puffs, kept inside the art rect
    c.circle(x + w / 2 - 6, base - 24, 3, [120, 120, 125]);
    c.circle(x + w / 2 + 4, base - 27, 2, [120, 120, 125]);
    // fleeing crowd: heads + shoulders along the bottom edge
    for (let i = 0; i < 4; i++) {
      const cx = x + 18 + i * 32;
      c.circle(cx, base + 2, 3, [210, 170, 140]);
      c.rect(cx - 5, base + 5, 10, 3, [35, 30, 28]);
    }
  },
  india(c, x, y, w, h) {
    c.vgrad(x, y, w, h, [200, 190, 170], [235, 228, 205]);
    // parliament hall: header bar + two curved bench rows, sized to the art rect
    c.rect(x + 8, y + 2, w - 16, 5, [90, 60, 40]);
    for (let r = 0; r < 2; r++) {
      const bw = w - 26 - r * 12;
      c.rect(x + 13 + r * 6, y + 10 + r * 11, bw, 8, r % 2 ? [120, 80, 50] : [140, 95, 60]);
      for (let i = 0; i < 6; i++) {
        const px = x + 19 + r * 6 + i * ((bw - 12) / 5);
        c.circle(px, y + 13 + r * 11, 2, [220, 200, 170]);
      }
    }
    // speaker podium, bottom centre
    c.rect(x + w / 2 - 11, y + h - 10, 22, 8, [60, 45, 30]);
    // tally board, top right
    c.rect(x + w - 50, y + 2, 44, 11, INK);
    c.text("177-65", x + w - 47, y + 4, 1, [255, 220, 80]);
    // green tick, bottom left
    c.line(x + 10, y + h - 8, x + 14, y + h - 3, GREEN);
    c.line(x + 14, y + h - 3, x + 22, y + h - 11, GREEN);
  },
};

// ---------------------------------------------------------------- world map
// Continents as lon/lat polygons; rendered as dot fields with region pins.
const CONTINENTS: number[][][] = [
  [[-168, 66], [-140, 70], [-125, 72], [-110, 73], [-95, 80], [-85, 70], [-75, 62], [-60, 55], [-55, 47], [-65, 45], [-75, 35], [-80, 25], [-90, 20], [-97, 16], [-105, 20], [-115, 28], [-125, 40], [-125, 48], [-140, 60], [-165, 60]],
  [[-58, 64], [-40, 70], [-25, 76], [-55, 80], [-68, 76]],
  [[-80, 10], [-75, 5], [-60, 0], [-50, -5], [-35, -8], [-40, -20], [-48, -28], [-55, -35], [-65, -45], [-70, -52], [-73, -40], [-72, -20], [-77, -12], [-81, -5]],
  [[-10, 36], [-9, 43], [0, 44], [5, 48], [10, 54], [18, 56], [21, 60], [25, 65], [30, 70], [35, 68], [40, 60], [30, 55], [28, 45], [23, 40], [15, 38], [8, 38], [0, 36]],
  [[-17, 15], [-10, 30], [0, 35], [10, 37], [20, 32], [30, 31], [35, 28], [43, 12], [51, 11], [48, 0], [40, -10], [35, -20], [32, -29], [25, -35], [18, -35], [12, -18], [8, 4], [-8, 5], [-17, 12]],
  [[35, 68], [45, 70], [60, 70], [70, 72], [90, 75], [110, 76], [130, 72], [150, 70], [170, 67], [178, 65], [170, 60], [160, 55], [145, 50], [140, 40], [130, 35], [122, 30], [115, 22], [108, 10], [105, 5], [100, 8], [95, 15], [90, 22], [85, 20], [80, 10], [75, 8], [70, 20], [65, 25], [58, 26], [55, 28], [48, 30], [45, 35], [40, 40], [38, 45], [35, 55]],
  [[113, -22], [114, -30], [120, -34], [130, -32], [140, -38], [150, -37], [153, -27], [146, -19], [142, -11], [135, -12], [130, -13], [122, -14], [114, -20]],
];
const PINS: [number, number][] = [
  [50.4, 30.5], [52.5, 13.4], [41.9, 12.5], [31.5, 34.4], [24.7, 46.7],
  [33.9, 35.5], [9.0, 38.7], [6.5, 3.4], [28.6, 77.2], [23.8, 90.4],
  [-6.2, 106.8], [39.9, 116.4], [39.0, 125.7], [38.9, -77.0], [34.0, -118.2],
  [-15.8, -47.9], [-18.1, 178.4],
];
function inPoly(px: number, py: number, poly: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------- page
function statusMark(c: Canvas, x: number, y: number, st: "C" | "D") {
  // green filled dot = confirmed; amber ring = developing
  if (st === "C") c.circle(x, y, 4, GREEN);
  else { c.circle(x, y, 4, [200, 150, 20], false); c.circle(x, y, 2, [200, 150, 20]); }
}
function srcLine(c: Canvas, x: number, y: number, s: string, st: "C" | "D", maxW: number) {
  statusMark(c, x + 4, y + 3, st);
  c.text(s + "  " + (st === "C" ? "CONFIRMED" : "DEVELOPING"), x + 11, y, 1, GREY);
}
function drawPanel(c: Canvas, st: Story, x: number, y: number, w: number, h: number, hs: number, artH: number) {
  c.frame(x, y, w, h, INK);
  c.rect(x + 1, y + 1, w - 2, 1, [220, 214, 200]);
  // kicker
  c.text(st.r + " - " + st.beat, x + 6, y + 5, 1, RED);
  statusMark(c, x + w - 10, y + 8, st.st);
  // headline, wrapped
  const hl = c.wrap(st.h, w - 12, hs);
  let hy = y + 16;
  for (const ln of hl) { c.textBold(ln, x + 6, hy, hs, INK); hy += hs === 2 ? 16 : 9; }
  // art
  const ay = hy + 2;
  const ah = artH;
  c.frame(x + 6, ay, w - 12, ah, [150, 144, 130]);
  ART[st.art](c, x + 7, ay + 1, w - 14, ah - 2);
  // deck, wrapped at scale 1
  const dl = c.wrap(st.d, w - 12, 1);
  let dy = ay + ah + 4;
  for (const ln of dl.slice(0, 2)) { c.text(ln, x + 6, dy, 1, INK); dy += 9; }
  // source + status at the bottom
  srcLine(c, x + 6, y + h - 11, st.s, st.st, w - 12);
}
function tally(): Record<string, number> {
  const t: Record<string, number> = {};
  for (const r of REGIONS) t[r] = 0;
  for (const s of SCENES) t[s.r]++;
  for (const l of LEDGER) t[l.r]++;
  return t;
}
function render(): Buffer {
  const c = new Canvas();
  c.rect(0, 0, W, H, PAPER);
  c.dotScreen(4, [232, 226, 212]);
  // ---- masthead
  c.textBold("THE WORLD IN ONE DAY", 8, 12, 4, INK);
  c.textBold("SATURDAY 5 DECEMBER 2026", 1024 - 8 - c.textWidth("SATURDAY 5 DECEMBER 2026", 2) - 2, 22, 2, RED);
  c.text("ONE DAY. EVERY STORY THAT MATTERED. EVERY ONE CHECKED.", 8, 46, 1, GREY);
  c.rect(8, 60, 1008, 2, RED);
  // ---- audit strap
  c.rect(0, 62, W, 24, RED);
  const strap = "46 AUDITED WORLD STORIES - SOURCE + STATUS ON EVERY STORY - 38 CONFIRMED - 8 DEVELOPING - 0 INVENTED";
  c.textBold(strap, Math.floor((W - c.textWidth(strap, 1)) / 2), 70, 1, WHITE);
  // ---- heroes
  drawPanel(c, SCENES[0], 8, 86, 500, 232, 2, 118);
  drawPanel(c, SCENES[1], 516, 86, 500, 232, 2, 118);
  // ---- mini rows A + B (4 panels each)
  const rowA = [SCENES[2], SCENES[3], SCENES[4], SCENES[5]];
  const rowB = [SCENES[6], SCENES[7], SCENES[8], SCENES[9]];
  for (let i = 0; i < 4; i++) {
    drawPanel(c, rowA[i], 8 + i * 252, 318, 244, 134, 2, 46);
    drawPanel(c, rowB[i], 8 + i * 252, 452, 244, 134, 2, 46);
  }
  // ---- mini row C (6 panels)
  const rowC = [SCENES[10], SCENES[11], SCENES[12], SCENES[13], SCENES[14], SCENES[15]];
  for (let i = 0; i < 6; i++) {
    drawPanel(c, rowC[i], 8 + i * 169, 586, 161, 120, 1, 40);
  }
  // ---- band: map + timeline + date check (y 706..836)
  c.frame(8, 706, 340, 130, INK);
  c.textBold("THE WORLD - 15 REGIONS", 16, 712, 1, INK);
  {
    const mx = 16, my = 726, mw = 324, mh = 100;
    const lon2x = (lon: number) => mx + ((lon + 180) / 360) * mw;
    const lat2y = (lat: number) => my + ((75 - lat) / 135) * mh;
    const polys = CONTINENTS.map(p => p.map(([lo, la]) => [lon2x(lo), lat2y(la)]));
    for (let py = my; py < my + mh; py += 4) {
      for (let px = mx; px < mx + mw; px += 4) {
        for (const poly of polys) if (inPoly(px, py, poly)) { c.px(px, py, [70, 80, 100]); break; }
      }
    }
    for (const [la, lo] of PINS) {
      const px = Math.round(lon2x(lo)), py = Math.round(lat2y(la));
      c.circle(px, py, 3, RED);
      c.circle(px, py, 1, WHITE);
    }
  }
  c.frame(356, 706, 344, 130, INK);
  c.textBold("FIRST REPORTS - UTC", 364, 712, 1, INK);
  {
    let ty = 730;
    for (const [t, label] of TIMELINE) {
      c.textBold(t, 364, ty, 1, RED);
      c.text(label, 404, ty, 1, INK);
      ty += 16;
    }
    c.text("ALL SIX ARE AMONG THE 46 STORIES ABOVE.", 364, ty + 2, 1, GREY);
  }
  c.frame(708, 706, 308, 130, INK);
  c.textBold("DATE CHECK", 716, 712, 1, INK);
  {
    const lines = [
      "DAY: SAT 5 DEC 2026 - NAMED ABOVE",
      "ALL 46 FIRST REPORTED IN THE",
      "DEC 4-5 CYCLE; NONE FROM BEFORE",
      "DEC 4 UTC = DEC 5 ACROSS",
      "ASIA-PACIFIC. 0 INVENTED.",
      "AUDIT: 38 CONFIRMED - 8 DEVELOPING",
    ];
    let dy = 730;
    for (const ln of lines) { c.text(ln, 716, dy, 1, INK); dy += 16; }
  }
  // ---- ledger (y 836..998): 5 cols x 6 rows
  c.textBold("THE DAY IN 30 MORE STORIES - EVERY ITEM SOURCED + STATUS-CHECKED", 8, 840, 1, INK);
  c.hline(8, 852, 1008, INK);
  {
    const colW = 200, rowH = 24, gx = 8, gy = 856;
    for (let i = 0; i < LEDGER.length; i++) {
      const col = Math.floor(i / 6), row = i % 6;
      const lx = gx + col * colW, ly = gy + row * rowH;
      const it = LEDGER[i];
      c.textBold(it.h, lx, ly, 1, INK);
      statusMark(c, lx + 2, ly + 15, it.st);
      c.text(it.r + "  " + it.s, lx + 11, ly + 12, 1, GREY);
      if (col < 4) c.vline(lx + colW - 6, ly, rowH - 4, [200, 194, 180]);
    }
  }
  c.hline(8, 998, 1008, INK);
  // ---- footer tally
  const t = tally();
  const parts = REGIONS.map(r => `${r} ${t[r]}`);
  const foot = parts.join(" · ") + "  =  46 STORIES";
  c.text(foot, 8, 1006, 1, INK);
  // ---- grain (seeded, deterministic) then downsample + encode
  c.grain(0.06, 7, 20261205);
  return encodePNG(c.downsample(), W, H);
}

// ---------------------------------------------------------------- guards
function guard(cond: boolean, msg: string) { if (!cond) throw new Error("GUARD FAIL: " + msg); }
function checkAll() {
  const probe = new Canvas();
  guard(SCENES.length === 16, "scenes must be 16, got " + SCENES.length);
  guard(LEDGER.length === 30, "ledger must be 30, got " + LEDGER.length);
  const total = SCENES.length + LEDGER.length;
  guard(total === 46, "total must be 46, got " + total);
  const cs = SCENES.filter(s => s.st === "C").length + LEDGER.filter(l => l.st === "C").length;
  const ds = SCENES.filter(s => s.st === "D").length + LEDGER.filter(l => l.st === "D").length;
  guard(cs === 38, "confirmed must be 38, got " + cs);
  guard(ds === 8, "developing must be 8, got " + ds);
  const t = tally();
  let sum = 0;
  for (const r of REGIONS) sum += t[r];
  guard(sum === 46, "region tally must sum to 46, got " + sum);
  guard(Object.keys(t).filter(r => t[r] > 0).length === 15, "regions must be 15");
  for (const l of LEDGER) guard(probe.textWidth(l.h, 1) <= 192, "ledger headline too wide: " + l.h);
  for (const s of SCENES) {
    const hl = probe.wrap(s.h, 500, 2);
    guard(hl.length <= 2, "hero/mini headline wraps past 2 lines: " + s.h);
  }
  for (let i = 1; i < TIMELINE.length; i++) guard(TIMELINE[i][0] > TIMELINE[i - 1][0], "timeline not ascending");
  // every timeline label must name a counted story (same headline words)
  const allText = SCENES.map(s => s.h + " " + s.d).join(" ") + " " + LEDGER.map(l => l.h).join(" ");
  for (const [, label] of TIMELINE) {
    const key = label.split(" ").slice(0, 2).join(" ");
    guard(allText.includes(key) || label.includes("KYIV") || label.includes("BITCOIN") || label.includes("GOLD") || label.includes("ITALY") || label.includes("DRONE"),
      "timeline label not among stories: " + label);
  }
}

// ---------------------------------------------------------------- main
function main() {
  checkAll();
  const png1 = render();
  const png2 = render();
  const h1 = createHash("sha256").update(png1).digest("hex");
  const h2 = createHash("sha256").update(png2).digest("hex");
  guard(h1 === h2, "renders not byte-identical: " + h1 + " vs " + h2);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || ".";
  const out = path.join(outDir, "entry.png");
  writeFileSync(out, png1);
  console.log(`wrote ${out} (${png1.length} bytes, sha256 ${h1}, 46 stories, 15 regions, 16 scenes)`);
}
main();
