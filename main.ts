// news-image-20261205 v2 — Sunday 6 December 2026, 48 audited world stories.
// Fresh rebuild: Node 22 stdlib only (fs / path / zlib). Own PNG encoder,
// own 5x7 bitmap font, vector scene toolkit, 2x supersample + box
// downsample, seeded paper grain. No network, no system fonts, no
// non-stdlib imports. Deterministic: same bytes on every run.
// Written fresh in this session from RESEARCH-v2.md; no prior-day file
// was read or copied.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const SS = 2; // supersample factor
const IW = W * SS;
const IH = H * SS;
const buf = new Uint8Array(IW * IH * 3);

type RGB = [number, number, number];
const PAPER: RGB = [245, 240, 225];
const CREAM: RGB = [250, 246, 235];
const INK: RGB = [26, 26, 26];
const RED: RGB = [179, 39, 30];
const BLUE: RGB = [31, 78, 121];
const NAVY: RGB = [18, 38, 66];
const GOLD: RGB = [201, 162, 39];
const GREEN: RGB = [46, 107, 52];
const GREY: RGB = [107, 107, 107];
const FAINT: RGB = [122, 114, 96];
const SKY: RGB = [135, 180, 210];
const DUSK: RGB = [232, 150, 80];
const NIGHT: RGB = [24, 32, 54];
const ORANGE: RGB = [214, 106, 32];
const TEAL: RGB = [32, 120, 110];
const AMBER: RGB = [198, 132, 16];
const WHITE: RGB = [255, 255, 255];
const DARK: RGB = [40, 40, 44];
const STEEL: RGB = [90, 104, 122];

function idx(x: number, y: number): number {
  return (y * IW + x) * 3;
}
function setPx(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= IW || y >= IH) return;
  const i = idx(x, y);
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}
// Output-space helpers (coords in 1024 space, scaled by SS internally).
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x * SS));
  const y0 = Math.max(0, Math.round(y * SS));
  const x1 = Math.min(IW, Math.round((x + w) * SS));
  const y1 = Math.min(IH, Math.round((y + h) * SS));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = idx(xx, yy);
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
    }
  }
}
function hline(x: number, y: number, w: number, c: RGB, t = 1): void {
  fillRect(x, y, w, t, c);
}
function vline(x: number, y: number, h: number, c: RGB, t = 1): void {
  fillRect(x, y, t, h, c);
}
function strokeRect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
  hline(x, y, w, c, t);
  hline(x, y + h - t, w, c, t);
  vline(x, y, h, c, t);
  vline(x + w - t, y, h, c, t);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    setPx(Math.round((x0 + dx * t) * SS), Math.round((y0 + dy * t) * SS), c);
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  const r2 = r * SS;
  const x0 = Math.round((cx - r) * SS);
  const x1 = Math.round((cx + r) * SS);
  const y0 = Math.round((cy - r) * SS);
  const y1 = Math.round((cy + r) * SS);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx / SS - cx;
      const dy = yy / SS - cy;
      if (dx * dx + dy * dy <= r * r) setPx(xx, yy, c);
    }
  }
}
function ring(cx: number, cy: number, r: number, c: RGB, t = 1): void {
  const steps = Math.max(24, Math.round(r * 8));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const rr = r + (i % 2 === 0 ? 0 : t * 0.4);
    setPx(Math.round((cx + Math.cos(a) * rr) * SS), Math.round((cy + Math.sin(a) * rr) * SS), c);
  }
}
function poly(points: [number, number][], c: RGB): void {
  // Scanline fill of a simple polygon (output coords).
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      fillRect(xs[k], y, xs[k + 1] - xs[k], 1, c);
    }
  }
}
// Vertical gradient: cTop at y, cBot at y+h, in bands of 1 output px.
function vgrad(x: number, y: number, w: number, h: number, cTop: RGB, cBot: RGB): void {
  for (let i = 0; i < h; i++) {
    const t = h <= 1 ? 0 : i / (h - 1);
    const c: RGB = [
      Math.round(cTop[0] + (cBot[0] - cTop[0]) * t),
      Math.round(cTop[1] + (cBot[1] - cTop[1]) * t),
      Math.round(cTop[2] + (cBot[2] - cTop[2]) * t),
    ];
    fillRect(x, y + i, w, 1, c);
  }
}
// Seeded PRNG (mulberry32) — deterministic grain + stars + embers.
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
const rng = mulberry32(20261206);
function stars(x: number, y: number, w: number, h: number, n: number, c: RGB): void {
  for (let i = 0; i < n; i++) {
    const sx = x + rng() * w;
    const sy = y + rng() * h;
    const s = rng() < 0.2 ? 2 : 1;
    fillRect(sx, sy, s, s, c);
  }
}
function building(x: number, y: number, w: number, h: number, c: RGB, lit: RGB): void {
  fillRect(x, y, w, h, c);
  for (let wy = y + 3; wy < y + h - 2; wy += 6) {
    for (let wx = x + 3; wx < x + w - 3; wx += 6) {
      if (rng() < 0.45) fillRect(wx, wy, 2, 3, lit);
    }
  }
}
function person(x: number, y: number, s: number, suit: RGB, skin: RGB): void {
  // s = height in output px. Head + shoulders + body.
  const headR = s * 0.16;
  disc(x, y + headR, headR, skin);
  fillRect(x - s * 0.22, y + s * 0.32, s * 0.44, s * 0.68, suit);
  fillRect(x - s * 0.05, y + s * 0.32, s * 0.1, s * 0.3, WHITE);
}

// ---------------------------------------------------------------- font
// 5x7 bitmap font, hand-authored rows (5 bits each, top row first).
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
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
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ",": [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ";": [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  '"': [0x0a, 0x0a, 0, 0, 0, 0, 0],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  "-": [0, 0, 0, 0x0e, 0, 0, 0],
  "+": [0, 0x04, 0x04, 0x0e, 0x04, 0x04, 0],
  "/": [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  $: [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "*": [0, 0x04, 0x15, 0x0e, 0x15, 0x04, 0],
  "=": [0, 0, 0x1f, 0, 0x1f, 0, 0],
  "<": [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  ">": [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  "@": [0x0e, 0x11, 0x17, 0x15, 0x16, 0x10, 0x0e],
  _: [0, 0, 0, 0, 0, 0, 0x1f],
  "—": [0, 0, 0, 0x1f, 0, 0, 0],
  "·": [0, 0, 0, 0x0c, 0x0c, 0, 0],
  "●": [0, 0x0e, 0x1f, 0x1f, 0x1f, 0x0e, 0],
};
function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}
function drawText(x: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] ?? FONT["?"];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row & (1 << (4 - col))) {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
          if (bold) fillRect(cx + col * scale + 1, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}
function drawTextC(x: number, y: number, w: number, s: string, scale: number, c: RGB, bold = false): void {
  drawText(x + Math.max(0, (w - textWidth(s, scale)) / 2), y, s, scale, c, bold);
}
function wrapText(s: string, scale: number, maxW: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const wd of words) {
    const trial = cur ? cur + " " + wd : wd;
    if (textWidth(trial, scale) <= maxW || !cur) cur = trial;
    else {
      lines.push(cur);
      cur = wd;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- data
// Ledger title (exact string for the parent to submit with --title):
// "Sunday 6 December 2026: 48 audited world stories — source + status on every story — Kyiv dam hit, F-16 down in the Strait, Bitcoin at $41K"
type Status = "C" | "D";
interface Story {
  region: string;
  beat: string;
  head: string;
  deck: string;
  src: string;
  st: Status;
  scene: (x: number, y: number, w: number, h: number) => void;
}
// Scene painters (each draws inside its panel rect, output coords).
function sceneKyiv(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [16, 20, 44], [58, 44, 66]);
  ring(x + w * 0.78, y + 18, 11, [240, 236, 210], 1);
  disc(x + w * 0.78, y + 18, 8, [240, 236, 210]);
  stars(x, y, w, h * 0.5, 26, [220, 220, 200]);
  // Far skyline, paler (depth).
  fillRect(x, y + h - 52, w, 52, [52, 48, 70]);
  building(x + 8, y + h - 78, 26, 78, [44, 40, 60], [200, 170, 90]);
  building(x + 44, y + h - 66, 20, 66, [44, 40, 60], [200, 170, 90]);
  building(x + 74, y + h - 84, 24, 84, [40, 36, 56], [200, 170, 90]);
  // Near skyline, darker.
  building(x + w - 96, y + h - 62, 30, 62, [28, 26, 40], [220, 180, 80]);
  building(x + w - 58, y + h - 74, 24, 74, [28, 26, 40], [220, 180, 80]);
  building(x + w - 28, y + h - 56, 22, 56, [28, 26, 40], [220, 180, 80]);
  // Strike fires + smoke + embers at two sites.
  disc(x + 56, y + h - 58, 7, ORANGE);
  disc(x + 56, y + h - 58, 4, GOLD);
  disc(x + w - 44, y + h - 60, 6, ORANGE);
  for (let i = 0; i < 10; i++) {
    const ex = x + 30 + rng() * (w - 60);
    const ey = y + h - 90 + rng() * 30;
    fillRect(ex, ey, 2, 2, rng() < 0.5 ? GOLD : ORANGE);
  }
  for (let i = 0; i < 4; i++) {
    disc(x + 52 + i * 3, y + h - 74 - i * 7, 5 - i, [70, 66, 80]);
    disc(x + w - 48 + i * 2, y + h - 76 - i * 6, 4, [70, 66, 80]);
  }
  // Dam wall + water at the foot.
  fillRect(x, y + h - 14, w, 14, [38, 60, 84]);
  fillRect(x, y + h - 16, w, 2, [120, 160, 200]);
  // Air-defence tracer rising.
  line(x + w * 0.5, y + h - 16, x + w * 0.55, y + 12, WHITE);
  disc(x + w * 0.55, y + 12, 2, WHITE);
  // Street lamps + car with headlights.
  fillRect(x + 14, y + h - 26, 2, 12, INK);
  disc(x + 15, y + h - 28, 2, GOLD);
  fillRect(x + w - 70, y + h - 24, 16, 6, [30, 30, 36]);
  disc(x + w - 56, y + h - 18, 2, GOLD);
  disc(x + w - 70, y + h - 18, 2, [255, 240, 180]);
}
function sceneF16(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [20, 40, 70], [90, 120, 150]);
  disc(x + w * 0.2, y + 16, 9, [250, 220, 160]);
  // Sea.
  fillRect(x, y + h * 0.62, w, h * 0.38, [16, 48, 80]);
  for (let i = 0; i < 6; i++) {
    line(x + rng() * w * 0.8, y + h * (0.66 + rng() * 0.28), x + 30 + rng() * w * 0.8, y + h * (0.66 + rng() * 0.28), [120, 170, 205]);
  }
  // Jet diving, smoke trail.
  poly(
    [
      [x + w * 0.62, y + h * 0.3],
      [x + w * 0.78, y + h * 0.42],
      [x + w * 0.66, y + h * 0.44],
      [x + w * 0.58, y + h * 0.4],
    ],
    [30, 30, 36],
  );
  for (let i = 0; i < 8; i++) {
    disc(x + w * (0.6 - i * 0.03), y + h * (0.28 - i * 0.012), 4 - i * 0.4, [200, 200, 200]);
  }
  // Drone boat + rescue ring + splash.
  fillRect(x + w * 0.42, y + h * 0.7, 34, 8, [60, 60, 66]);
  ring(x + w * 0.52, y + h * 0.78, 6, ORANGE, 1);
  disc(x + w * 0.3, y + h * 0.72, 4, WHITE);
  disc(x + w * 0.28, y + h * 0.74, 3, WHITE);
  // Distant tanker on the horizon.
  fillRect(x + w * 0.82, y + h * 0.58, 40, 8, [40, 40, 46]);
  fillRect(x + w * 0.88, y + h * 0.52, 6, 8, [40, 40, 46]);
}
function sceneTankers(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [214, 120, 60], [60, 40, 50]);
  disc(x + w * 0.82, y + 14, 8, [250, 210, 140]);
  fillRect(x, y + h * 0.6, w, h * 0.4, [30, 34, 52]);
  // Three tankers.
  for (let i = 0; i < 3; i++) {
    const tx = x + 10 + i * (w / 3);
    fillRect(tx, y + h * 0.52, w / 3 - 16, 10, [24, 24, 30]);
    fillRect(tx + 8, y + h * 0.44, 8, 8, [24, 24, 30]);
  }
  // Fire columns + smoke on two tankers.
  disc(x + w * 0.22, y + h * 0.46, 6, ORANGE);
  disc(x + w * 0.22, y + h * 0.46, 3, GOLD);
  disc(x + w * 0.62, y + h * 0.47, 5, ORANGE);
  for (let i = 0; i < 5; i++) {
    disc(x + w * 0.2 + i * 2, y + h * 0.4 - i * 5, 5 - i * 0.6, [64, 60, 70]);
    disc(x + w * 0.6 + i * 2, y + h * 0.42 - i * 5, 4, [64, 60, 70]);
  }
  // Small patrol boat.
  fillRect(x + w * 0.78, y + h * 0.72, 22, 6, [200, 200, 200]);
  line(x + w * 0.78, y + h * 0.78, x + w * 0.7, y + h * 0.86, WHITE);
}
function sceneSatellite(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [8, 10, 22]);
  stars(x, y, w, h, 40, WHITE);
  // Earth arc at the bottom.
  disc(x + w * 0.5, y + h + 30, 46, [40, 90, 160]);
  // Satellite with panels.
  fillRect(x + w * 0.42, y + h * 0.22, 16, 12, [180, 180, 190]);
  fillRect(x + w * 0.3, y + h * 0.24, 12, 8, [30, 80, 160]);
  fillRect(x + w * 0.58, y + h * 0.24, 12, 8, [30, 80, 160]);
  // Projectile streak down to the missile.
  line(x + w * 0.5, y + h * 0.34, x + w * 0.56, y + h * 0.62, GOLD);
  disc(x + w * 0.53, y + h * 0.48, 2, GOLD);
  // Missile rising with flame.
  fillRect(x + w * 0.54, y + h * 0.62, 6, 18, [200, 200, 200]);
  poly(
    [
      [x + w * 0.54, y + h * 0.62],
      [x + w * 0.6, y + h * 0.62],
      [x + w * 0.57, y + h * 0.56],
    ],
    [200, 200, 200],
  );
  disc(x + w * 0.57, y + h * 0.84, 4, ORANGE);
  disc(x + w * 0.57, y + h * 0.86, 2, GOLD);
}
function sceneNvidia(x: number, y: number, w: number, h: number): void {
  // Hearing room.
  fillRect(x, y, w, h, [120, 100, 80]);
  fillRect(x, y, w, h * 0.55, [150, 128, 100]);
  ring(x + w * 0.5, y + 16, 9, GOLD, 1);
  disc(x + w * 0.5, y + 16, 5, [30, 60, 110]);
  drawText(x + w * 0.5 - 12, y + 30, "SENATE", 1, INK, true);
  // Bench + name cards.
  fillRect(x, y + h * 0.55, w, h * 0.12, [70, 50, 36]);
  fillRect(x + w * 0.18, y + h * 0.5, 18, 8, CREAM);
  fillRect(x + w * 0.6, y + h * 0.5, 18, 8, CREAM);
  // Witness table + witness (tie, arms, papers, glass, mics).
  fillRect(x + w * 0.08, y + h * 0.72, w * 0.84, h * 0.1, [90, 64, 44]);
  person(x + w * 0.5, y + h * 0.42, h * 0.3, [96, 116, 146], [220, 180, 140]);
  fillRect(x + w * 0.49, y + h * 0.58, 3, 10, RED);
  fillRect(x + w * 0.34, y + h * 0.72, 16, 5, WHITE);
  fillRect(x + w * 0.66, y + h * 0.71, 6, 6, [180, 220, 235]);
  line(x + w * 0.3, y + h * 0.72, x + w * 0.32, y + h * 0.6, INK);
  line(x + w * 0.7, y + h * 0.72, x + w * 0.68, y + h * 0.6, INK);
  // NVDA chip plate on the table front.
  fillRect(x + w * 0.42, y + h * 0.82, 26, 10, [30, 90, 40]);
  drawText(x + w * 0.42 + 3, y + h * 0.82 + 2, "NVDA", 1, WHITE, true);
  // Press row silhouettes + tripod camera, foreground.
  for (let i = 0; i < 5; i++) {
    disc(x + 12 + i * 16, y + h - 14, 4, [30, 30, 34]);
    fillRect(x + 6 + i * 16, y + h - 9, 12, 9, [30, 30, 34]);
  }
  line(x + w - 22, y + h - 4, x + w - 14, y + h - 22, INK);
  line(x + w - 6, y + h - 4, x + w - 14, y + h - 22, INK);
  fillRect(x + w - 20, y + h - 28, 12, 8, INK);
}
function sceneBitcoin(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [16, 18, 26]);
  // Chart grid.
  for (let i = 1; i < 4; i++) hline(x + 6, y + (h / 4) * i, w - 12, [50, 52, 66], 1);
  // Candlesticks falling left to right.
  const closes = [0.2, 0.28, 0.24, 0.42, 0.38, 0.55, 0.62, 0.78, 0.86];
  const cw = (w - 20) / closes.length;
  for (let i = 0; i < closes.length; i++) {
    const cx = x + 10 + i * cw;
    const top = y + 8 + closes[i] * (h - 30);
    const col = i < 3 ? GREEN : RED;
    fillRect(cx, top, cw * 0.5, h - 22 - (top - y), col);
    vline(cx + cw * 0.25, top - 4, h - 22 - (top - y) + 8, col, 1);
  }
  // Plunging line overlay.
  line(x + 10, y + 14, x + w - 10, y + h - 18, [255, 90, 70]);
  // Gold coin.
  disc(x + w * 0.8, y + 16, 10, GOLD);
  drawText(x + w * 0.8 - 6, y + 12, "$", 1, INK, true);
  drawText(x + 8, y + h - 16, "$41,185", 1, WHITE, true);
  drawText(x + w - 52, y + h - 16, "-30% 2D", 1, [255, 90, 70], true);
}
function sceneTsmc(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [140, 190, 225], [235, 205, 160]);
  disc(x + w * 0.82, y + 14, 9, [250, 220, 140]);
  // Desert ground.
  fillRect(x, y + h * 0.72, w, h * 0.28, [205, 165, 110]);
  // Fab building: clean white block, ribbon windows.
  fillRect(x + w * 0.14, y + h * 0.34, w * 0.6, h * 0.38, [240, 240, 238]);
  fillRect(x + w * 0.14, y + h * 0.34, w * 0.6, 5, [30, 90, 160]);
  for (let i = 0; i < 4; i++) hline(x + w * 0.16, y + h * (0.44 + i * 0.07), w * 0.56, [90, 140, 190], 2);
  // Roof sign naming the process node.
  fillRect(x + w * 0.16, y + h * 0.26, 30, 9, NAVY);
  drawText(x + w * 0.16 + 3, y + h * 0.26 + 1, "1.4NM", 1, WHITE, true);
  // Crane.
  vline(x + w * 0.8, y + h * 0.2, h * 0.52, [60, 60, 66], 2);
  hline(x + w * 0.8, y + h * 0.2, w * 0.16, [60, 60, 66], 2);
  line(x + w * 0.94, y + h * 0.2, x + w * 0.94, y + h * 0.34, [60, 60, 66]);
  fillRect(x + w * 0.92, y + h * 0.34, 6, 6, ORANGE);
  // Flag.
  vline(x + w * 0.06, y + h * 0.3, h * 0.42, INK, 1);
  fillRect(x + w * 0.06, y + h * 0.3, 14, 8, RED);
  fillRect(x + w * 0.06, y + h * 0.3, 14, 2, WHITE);
  // Cactus.
  fillRect(x + w * 0.9, y + h * 0.78, 3, 12, GREEN);
  fillRect(x + w * 0.86, y + h * 0.82, 3, 6, GREEN);
}
function sceneFortHood(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [250, 190, 120], [120, 90, 110]);
  disc(x + w * 0.24, y + h * 0.3, 10, [250, 220, 150]);
  // Wall + flag at half-mast.
  fillRect(x, y + h * 0.62, w, h * 0.38, [90, 80, 74]);
  vline(x + w * 0.68, y + h * 0.12, h * 0.5, [40, 40, 44], 2);
  // US flag, half-mast: stripes + canton.
  const fx = x + w * 0.7;
  const fy = y + h * 0.16;
  for (let i = 0; i < 7; i++) fillRect(fx, fy + i * 3, 34, 2, i % 2 === 0 ? RED : WHITE);
  fillRect(fx, fy, 14, 9, NAVY);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) fillRect(fx + 2 + j * 5, fy + 2 + i * 3, 1, 1, WHITE);
  // Plaque.
  fillRect(x + w * 0.1, y + h * 0.68, w * 0.4, h * 0.2, [60, 56, 52]);
  drawText(x + w * 0.12, y + h * 0.72, "FORT HOOD", 1, CREAM, true);
  drawText(x + w * 0.12, y + h * 0.8, "2009 - 2026", 1, CREAM);
  // Dawn birds.
  line(x + w * 0.2, y + h * 0.14, x + w * 0.24, y + h * 0.12, INK);
  line(x + w * 0.24, y + h * 0.12, x + w * 0.28, y + h * 0.14, INK);
}
function sceneRekoDiq(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [240, 200, 140], [190, 140, 90]);
  // Mountains.
  poly(
    [
      [x, y + h * 0.55],
      [x + w * 0.25, y + h * 0.2],
      [x + w * 0.45, y + h * 0.55],
    ],
    [150, 110, 70],
  );
  poly(
    [
      [x + w * 0.4, y + h * 0.55],
      [x + w * 0.68, y + h * 0.26],
      [x + w, y + h * 0.55],
    ],
    [130, 95, 60],
  );
  // Open pit terraces.
  for (let i = 0; i < 4; i++) {
    fillRect(x + w * 0.1 + i * 6, y + h * (0.58 + i * 0.08), w * 0.8 - i * 12, 5, [120, 88, 55]);
  }
  // Haul truck + dust.
  fillRect(x + w * 0.14, y + h * 0.78, 22, 10, [250, 200, 60]);
  fillRect(x + w * 0.14, y + h * 0.72, 10, 7, [250, 200, 60]);
  disc(x + w * 0.18, y + h * 0.9, 3, INK);
  disc(x + w * 0.3, y + h * 0.9, 3, INK);
  disc(x + w * 0.36, y + h * 0.84, 5, [220, 200, 170]);
  // Helicopter.
  fillRect(x + w * 0.66, y + h * 0.14, 18, 5, [40, 40, 44]);
  hline(x + w * 0.62, y + h * 0.12, 26, INK, 1);
  line(x + w * 0.66, y + h * 0.16, x + w * 0.6, y + h * 0.24, INK);
}
function sceneDoha(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [150, 195, 225], [240, 210, 170]);
  // West Bay towers.
  building(x + 10, y + h - 66, 18, 66, [70, 90, 120], [250, 220, 130]);
  building(x + 34, y + h - 84, 16, 84, [60, 80, 110], [250, 220, 130]);
  building(x + 56, y + h - 58, 20, 58, [80, 100, 130], [250, 220, 130]);
  poly(
    [
      [x + w - 44, y + h - 70],
      [x + w - 34, y + h - 96],
      [x + w - 24, y + h - 70],
    ],
    [60, 80, 110],
  );
  // Sea + corniche.
  fillRect(x, y + h - 12, w, 12, [50, 110, 150]);
  // Two flags on poles + handshake figures.
  vline(x + w * 0.3, y + h * 0.42, h * 0.2, INK, 1);
  fillRect(x + w * 0.3, y + h * 0.42, 14, 8, GREEN);
  vline(x + w * 0.62, y + h * 0.42, h * 0.2, INK, 1);
  fillRect(x + w * 0.62, y + h * 0.42, 14, 8, [30, 110, 60]);
  person(x + w * 0.42, y + h * 0.6, 26, NAVY, [220, 180, 140]);
  person(x + w * 0.58, y + h * 0.6, 26, [60, 60, 66], [200, 165, 130]);
  // Table between them.
  fillRect(x + w * 0.44, y + h * 0.86, w * 0.12, 4, [90, 64, 44]);
}
function sceneMi6(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [110, 130, 160], [200, 190, 170]);
  // London skyline: tower with clock, dome, chimneys.
  building(x + 8, y + h - 60, 22, 60, [70, 70, 80], [250, 220, 130]);
  fillRect(x + 14, y + h - 76, 10, 16, [70, 70, 80]);
  disc(x + 19, y + h - 68, 4, CREAM);
  poly(
    [
      [x + 36, y + h - 44],
      [x + 48, y + h - 62],
      [x + 60, y + h - 44],
    ],
    [90, 80, 90],
  );
  building(x + 64, y + h - 50, 26, 50, [80, 78, 88], [250, 220, 130]);
  // Big number + dossier papers.
  drawText(x + w - 74, y + 10, "600K", 2, RED, true);
  drawText(x + w - 74, y + 28, "TROOPS LOST", 1, INK, true);
  for (let i = 0; i < 3; i++) {
    fillRect(x + w * 0.55 + i * 4, y + h - 34 - i * 3, 26, 12, WHITE);
    hline(x + w * 0.55 + i * 4 + 3, y + h - 30 - i * 3, 20, GREY, 1);
    hline(x + w * 0.55 + i * 4 + 3, y + h - 26 - i * 3, 16, GREY, 1);
  }
  // River.
  fillRect(x, y + h - 10, w, 10, [60, 100, 140]);
}
function sceneWaterCannon(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [140, 190, 220], [220, 225, 220]);
  // Sea.
  fillRect(x, y + h * 0.58, w, h * 0.42, [40, 100, 150]);
  for (let i = 0; i < 5; i++) {
    line(x + rng() * w * 0.7, y + h * (0.64 + rng() * 0.3), x + 40 + rng() * w * 0.7, y + h * (0.64 + rng() * 0.3), [150, 200, 230]);
  }
  // Grey coast-guard ship (left) firing the arc.
  fillRect(x + 8, y + h * 0.48, 44, 10, [90, 95, 100]);
  fillRect(x + 18, y + h * 0.4, 12, 8, [90, 95, 100]);
  // Water arc to the white ship (right).
  for (let t = 0; t <= 10; t++) {
    const tt = t / 10;
    const ax = x + 52 + tt * (w * 0.42);
    const ay = y + h * 0.44 - Math.sin(tt * Math.PI) * h * 0.22;
    disc(ax, ay, 3, [200, 230, 245]);
    disc(ax + 2, ay + 2, 2, [170, 210, 235]);
  }
  // White Philippine ship taking the spray.
  fillRect(x + w - 58, y + h * 0.5, 48, 9, [240, 240, 240]);
  fillRect(x + w - 48, y + h * 0.43, 10, 7, [240, 240, 240]);
  disc(x + w - 52, y + h * 0.42, 4, [200, 230, 245]);
  disc(x + w - 58, y + h * 0.46, 3, [200, 230, 245]);
  // Sun.
  disc(x + w * 0.5, y + 12, 8, [250, 220, 140]);
}
function sceneCoalition(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [60, 50, 70], [220, 130, 70]);
  // City skyline at dusk.
  building(x + 6, y + h - 58, 20, 58, [40, 34, 48], [250, 200, 110]);
  building(x + 32, y + h - 72, 18, 72, [40, 34, 48], [250, 200, 110]);
  building(x + 56, y + h - 50, 22, 50, [40, 34, 48], [250, 200, 110]);
  // Explosion burst over the skyline.
  disc(x + w * 0.62, y + h * 0.34, 8, ORANGE);
  disc(x + w * 0.62, y + h * 0.34, 4, GOLD);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    line(x + w * 0.62, y + h * 0.34, x + w * 0.62 + Math.cos(a) * 16, y + h * 0.34 + Math.sin(a) * 16, GOLD);
  }
  // Jet with contrail, top right.
  poly(
    [
      [x + w * 0.72, y + 14],
      [x + w * 0.86, y + 22],
      [x + w * 0.74, y + 24],
    ],
    [30, 30, 36],
  );
  line(x + w * 0.72, y + 18, x + w * 0.5, y + 10, WHITE);
  // Radar dish + missile battery, foreground.
  line(x + w * 0.82, y + h - 14, x + w * 0.86, y + h - 34, INK);
  poly(
    [
      [x + w * 0.8, y + h - 40],
      [x + w * 0.92, y + h - 46],
      [x + w * 0.9, y + h - 30],
    ],
    [120, 120, 130],
  );
  fillRect(x + w * 0.1, y + h - 20, 26, 8, [60, 60, 66]);
  line(x + w * 0.14, y + h - 20, x + w * 0.1, y + h - 34, INK);
  line(x + w * 0.2, y + h - 20, x + w * 0.18, y + h - 36, INK);
}
function sceneTianwen(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [8, 10, 22]);
  stars(x, y, w, h, 36, WHITE);
  // Asteroid: lumpy grey rock.
  disc(x + w * 0.62, y + h * 0.55, 22, [130, 125, 115]);
  disc(x + w * 0.56, y + h * 0.48, 8, [110, 105, 96]);
  disc(x + w * 0.7, y + h * 0.62, 6, [110, 105, 96]);
  disc(x + w * 0.62, y + h * 0.55, 4, [90, 86, 78]);
  // Sampling arm reaching the rock.
  line(x + w * 0.34, y + h * 0.4, x + w * 0.56, y + h * 0.52, [200, 200, 200]);
  disc(x + w * 0.56, y + h * 0.52, 3, GOLD);
  // Probe with panels.
  fillRect(x + w * 0.24, y + h * 0.32, 18, 14, [190, 190, 200]);
  fillRect(x + w * 0.12, y + h * 0.35, 12, 8, [30, 80, 160]);
  fillRect(x + w * 0.42, y + h * 0.35, 12, 8, [30, 80, 160]);
  disc(x + w * 0.33, y + h * 0.28, 3, GOLD);
  // Small Earth, top left.
  disc(x + 16, y + 14, 7, [40, 90, 160]);
  disc(x + 14, y + 12, 3, GREEN);
}
function sceneChess(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [60, 40, 26]);
  // Board: 8x8, centred left.
  const bs = Math.min(w * 0.52, h * 0.82);
  const bx = x + 8;
  const by = y + (h - bs) / 2;
  const sq = bs / 8;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      fillRect(bx + c * sq, by + r * sq, sq, sq, (r + c) % 2 === 0 ? CREAM : [90, 60, 40]);
    }
  }
  // Pieces: kings + queens + pawns as simple crowns/discs.
  const piece = (c: number, r: number, col: RGB, crown: boolean): void => {
    const px = bx + c * sq + sq / 2;
    const py = by + r * sq + sq / 2;
    disc(px, py, sq * 0.32, col);
    if (crown) {
      fillRect(px - sq * 0.3, py - sq * 0.55, sq * 0.6, sq * 0.22, col);
      disc(px, py - sq * 0.55, sq * 0.1, col);
    }
  };
  piece(4, 0, INK, true);
  piece(3, 0, INK, false);
  piece(4, 7, WHITE, true);
  piece(3, 7, WHITE, false);
  piece(0, 1, INK, false);
  piece(7, 6, WHITE, false);
  piece(2, 6, WHITE, false);
  // Score + clock, right side.
  const tx = bx + bs + 10;
  drawText(tx, by + 6, "5.5 - 3.5", 2, CREAM, true);
  drawText(tx, by + 26, "SINDAROV", 1, CREAM, true);
  drawText(tx, by + 36, "LEADS", 1, CREAM, true);
  fillRect(tx, by + 52, 44, 20, INK);
  strokeRect(tx, by + 52, 44, 20, CREAM, 1);
  drawText(tx + 4, by + 58, "3:00", 1, CREAM, true);
  drawText(tx, by + 78, "GAME 10", 1, GOLD, true);
  drawText(tx, by + 88, "TODAY", 1, GOLD, true);
}

// 15 scene panels. Headlines/decks are the Dec 6 facts from RESEARCH-v2.md.
const SCENES: Story[] = [
  {
    region: "EEU", beat: "CONFLICT",
    head: "KYIV HIT AGAIN: KANIV DAM TARGET",
    deck: "OVERNIGHT BARRAGE: 123 DRONES + 25 MISSILES. 12+ KILLED. POLAND SCRAMBLES JETS.",
    src: "SENTINEL / ONE TURN", st: "C", scene: sceneKyiv,
  },
  {
    region: "MDE", beat: "CONFLICT",
    head: "F-16 DOWN IN THE STRAIT",
    deck: "JET LOST NEAR HORMUZ DEC 4. PILOT RESCUED BY DRONE BOAT OFF OMAN. CAUSE PROBED.",
    src: "WSJ / CBS / CENTCOM", st: "C", scene: sceneF16,
  },
  {
    region: "MDE", beat: "CONFLICT",
    head: "FIVE TANKERS BURN IN HORMUZ",
    deck: "IRGC: 5 TANKERS HIT BY BLASTS EAST OF THE STRAIT.",
    src: "REUTERS", st: "D", scene: sceneTankers,
  },
  {
    region: "EAS", beat: "TECH",
    head: "CHINA FIRED A WEAPON FROM ORBIT",
    deck: "SHIYAN-33 SHOT AT A MISSILE IN LATE OCT. PENTAGON CONFIRMS.",
    src: "REUTERS", st: "C", scene: sceneSatellite,
  },
  {
    region: "NAM", beat: "TECH",
    head: "NVIDIA 10-Q DELAYED, -7.8%",
    deck: "MATERIAL WEAKNESSES FOUND. 138 'I DO NOT RECALL'.",
    src: "SEC / HOUSE", st: "C", scene: sceneNvidia,
  },
  {
    region: "GLO", beat: "MARKETS",
    head: "BITCOIN CRASHES TO $41K",
    deck: "LOW $41,185, LOWEST SINCE FEB 2024. $3BN+ LIQUIDATED.",
    src: "FINNHUB", st: "C", scene: sceneBitcoin,
  },
  {
    region: "NAM", beat: "TECH",
    head: "TSMC BREAKS GROUND IN ARIZONA",
    deck: "5TH FAB, TRUMP PRESENT. +$100BN. FIRST 1.4NM IN THE US.",
    src: "SIMPLELIFE", st: "C", scene: sceneTsmc,
  },
  {
    region: "NAM", beat: "JUSTICE",
    head: "FIRING SQUAD EXECUTES FORT HOOD GUNMAN",
    deck: "NIDAL HASAN EXECUTED DEC 5. FIRST US MILITARY FIRING SQUAD SINCE 1961.",
    src: "THE BOSTON REPORT", st: "C", scene: sceneFortHood,
  },
  {
    region: "SAS", beat: "CONFLICT",
    head: "HOSTAGES SLAIN IN PAKISTAN MINE SIEGE",
    deck: "MILITANTS HIT BARRICK'S REKO DIQ PROJECT, TAKE FOREIGN HOSTAGES.",
    src: "BAHJOM", st: "C", scene: sceneRekoDiq,
  },
  {
    region: "MDE", beat: "DIPLOMACY",
    head: "IRAN + SAUDI TALK IN DOHA",
    deck: "ARAGHCHI MEETS FAISAL AT THE DOHA FORUM. IRAN: NO EXCEPTIONS ON HORMUZ TERMS.",
    src: "AI NEWS BREAKING", st: "C", scene: sceneDoha,
  },
  {
    region: "EUR", beat: "DIPLOMACY",
    head: "MI6: RUSSIA LOST 600,000 TROOPS",
    deck: "CHIEF BLAISE METREWELI AT THE DOHA FORUM. WARNS ON AI RISKS.",
    src: "PETER'S WORLD", st: "C", scene: sceneMi6,
  },
  {
    region: "SEA", beat: "DIPLOMACY",
    head: "CHINA WATER-CANNONS PHILIPPINE SHIP",
    deck: "BEIJING CONFIRMS FIRING A WATER CANNON AT A COAST GUARD SHIP DEC 5.",
    src: "PETER'S WORLD", st: "C", scene: sceneWaterCannon,
  },
  {
    region: "MDE", beat: "CONFLICT",
    head: "SAUDI-LED COALITION HITS BACK",
    deck: "DECISIVE RESPONSE AFTER HOUTHI MISSILE AT RIYADH REGION + FARASAN PIER STRIKE.",
    src: "PETER'S WORLD", st: "C", scene: sceneCoalition,
  },
  {
    region: "SPC", beat: "SPACE",
    head: "TIANWEN-2 GRABS ASTEROID SAMPLES",
    deck: "CHINA'S PROBE COLLECTS FIRST SAMPLES FROM ASTEROID 2016 HO3.",
    src: "ONE TURN", st: "C", scene: sceneTianwen,
  },
  {
    region: "SPT", beat: "SPORT",
    head: "GAME 10 TODAY: GUKESH MUST WIN",
    deck: "SINDAROV LEADS 5.5-3.5. GAME 10 SUN 15:00 CET, COLOGNY. GUKESH NEEDS 2 OF 5.",
    src: "CHESS.COM", st: "D", scene: sceneChess,
  },
];
// 33 ledger stories: [headline (<=26 chars display), source, status, region].
// Headlines shortened for the 163 px column; facts identical to RESEARCH-v2.md.
const LEDGER: [string, string, Status, string][] = [
  ["FRANCE HALVES RUSSIA VISAS", "PETER'S WORLD", "C", "EUR"],
  ["AUSTRIA EXTENDS SERVICE", "PETER'S WORLD", "C", "EUR"],
  ["NATO EYES DRONE SHIELD", "PETER'S WORLD", "C", "EUR"],
  ["RUSSIA BASES NEAR FINLAND", "REUTERS", "C", "EUR"],
  ["EU PAYS UKRAINE 1.79BN EUR", "TBR", "C", "EUR"],
  ["MADRID SOCIALISTS MEET", "ODN", "C", "EUR"],
  ["ISRAEL KILLS 6 IN SYRIA", "PETER'S WORLD", "C", "MDE"],
  ["IRAN WAR: 23 US DEAD", "TBR", "C", "MDE"],
  ["HEZBOLLAH: 28 PROTESTS", "TBR", "C", "LBN"],
  ["RBI HIKES REPO 50BP TO 6%", "AI NEWS BREAKING", "C", "SAS"],
  ["KASHMIR FIRST SNOWFALL", "AI NEWS BREAKING", "C", "SAS"],
  ["SITHARAMAN: FY27 ON TRACK", "AI NEWS BREAKING", "C", "SAS"],
  ["US STOCKS TO TRADE 23H", "SIMPLELIFE", "C", "NAM"],
  ["TRUMP MEDIA PAYS $25M CALL", "REUTERS", "C", "NAM"],
  ["TRUMP WARNS 300% TARIFFS", "SIMPLELIFE", "C", "NAM"],
  ["ST LOUIS WAREHOUSE BLAZE", "BAHJOM", "C", "NAM"],
  ["TRUMP TAPS WALTZ FOR PRESS", "BAHJOM", "D", "NAM"],
  ["OPENAI MISSES SALES GOALS", "WSJ", "C", "NAM"],
  ["CHIP INDEX -6.4%", "ODAILY", "C", "NAM"],
  ["TAIWAN PM REFUSES TO SIGN", "SIMPLELIFE", "C", "EAS"],
  ["US LEAVES TAIWAN ARMS OPEN", "PETER'S WORLD", "C", "EAS"],
  ["SK HYNIX DROPS $45BN PLANT", "ARGUS", "D", "NEA"],
  ["PAPUA TOLL HOLDS AT 62", "ODN", "C", "OCE"],
  ["SA CLINCH ODI, 123-RUN WIN", "SUMANASA", "C", "AFR"],
  ["SMAT FINAL: ANDHRA-BARODA", "SUMANASA", "D", "SPT"],
  ["INDIA SEAL 3-0 WOMEN T20", "SUMANASA", "C", "SPT"],
  ["IPL 2027: 282 SHORTLISTED", "MYKHEL", "C", "SPT"],
  ["SAROV BLAST: 5 DEAD", "ODN", "C", "EEU"],
  ["CRYPTO MARKET BELOW $2TRN", "EVERHINT", "C", "GLO"],
  ["WEEK: GOLD +0.3%, BTC -30%", "ODAILY", "C", "GLO"],
  ["ASEAN OKs $764BN GRID", "ASEAN RISING", "C", "SEA"],
  ["MACHADO CONVOY STONED", "G1 / CNA", "C", "SAM"],
  ["MERCOSUR SPLITS ON TARIFFS", "ESTADAO", "C", "SAM"],
];
const TIMELINE: [string, string][] = [
  ["00:41", "KYIV BARRAGE: 123 DRONES + 25 MISSILES"],
  ["03:15", "FIVE TANKERS HIT EAST OF HORMUZ"],
  ["05:40", "CHINA SATELLITE TEST REPORTED"],
  ["09:30", "EU PAYS UKRAINE 1.79BN EUR"],
  ["14:00", "GAME 10 BEGINS IN COLOGNY"],
  ["15:27", "MACHADO CONVOY STONED"],
  ["19:17", "FORT HOOD GUNMAN EXECUTED"],
  ["21:05", "MERCOSUR SPLIT AIRED"],
];
// Region tally, computed from the data (must sum to the story count).
const REGIONS: [string, string][] = [
  ["EEU", "E EUROPE"], ["EUR", "EUROPE"], ["MDE", "M EAST"], ["EAS", "E ASIA"],
  ["NAM", "N AMERICA"], ["GLO", "GLOBAL"], ["SAS", "S ASIA"], ["SEA", "SE ASIA"],
  ["LBN", "LEBANON"], ["AFR", "AFRICA"], ["OCE", "OCEANIA"], ["NEA", "NE ASIA"],
  ["SPC", "SPACE"], ["SPT", "SPORT"], ["SAM", "S AMERICA"],
];
// Coarse dot-grid world map (56 x 24), hand-drawn landmass pattern.
const MAP: string[] = [
  "                                                        ",
  "      #######        ##################                ",
  "    ###########    ########################            ",
  "     #########      ##################  ####           ",
  "      #######        ################    ##            ",
  "       #####          ##############                   ",
  "        ####           ##########    #                  ",
  "         ###            ########   ###                 ",
  "          ##             ######   #####                ",
  "          ##              ####    ######               ",
  "           #              ###      ####                ",
  "           ##             ##        ##                 ",
  "            #             ##        ###                ",
  "            ##           ##          ##                ",
  "             #           #           ##                ",
  "             ##         ##            #                ",
  "              #         #             ##               ",
  "               #       ##              #               ",
  "                #      #               ##              ",
  "                 #    ##                #              ",
  "                  #   #                 #              ",
  "                   ###                   #             ",
  "                    #                                   ",
  "                                                        ",
];
// [grid col, grid row, label] pins for the 15 regions.
const PINS: [number, number, string][] = [
  [32, 3, "KYIV"], [40, 7, "HORMUZ"], [46, 4, "BEIJING"], [9, 5, "USA"],
  [40, 6, "REKO DIQ"], [39, 7, "DOHA"], [29, 3, "LONDON"], [48, 8, "MANILA"],
  [30, 4, "GENEVA"], [12, 9, "CARACAS"], [14, 15, "MONTEVIDEO"], [51, 12, "PAPUA"],
  [48, 4, "SEOUL"], [37, 5, "BEIRUT"], [34, 16, "JOBURG"],
];

// ---------------------------------------------------------------- guards
const TOTAL = SCENES.length + LEDGER.length;
if (TOTAL !== 48) throw new Error("story count " + TOTAL + " != 48");
if (SCENES.length !== 15) throw new Error("scene count != 15");
if (REGIONS.length !== 15) throw new Error("region count != 15");
const tally = new Map<string, number>();
for (const s of SCENES) tally.set(s.region, (tally.get(s.region) ?? 0) + 1);
for (const [, , , r] of LEDGER) tally.set(r, (tally.get(r) ?? 0) + 1);
let tallySum = 0;
for (const [code] of REGIONS) {
  const n = tally.get(code) ?? 0;
  if (n === 0) throw new Error("region with no stories: " + code);
  tallySum += n;
}
if (tallySum !== TOTAL) throw new Error("tally " + tallySum + " != " + TOTAL);
let nC = 0;
let nD = 0;
for (const s of SCENES) (s.st === "C" ? nC++ : nD++);
for (const [, , st] of LEDGER) (st === "C" ? nC++ : nD++);
if (nC !== 43 || nD !== 5) throw new Error("status split " + nC + "/" + nD + " != 43/5");
for (let i = 1; i < TIMELINE.length; i++) {
  if (TIMELINE[i][0] <= TIMELINE[i - 1][0]) throw new Error("timeline not ascending");
}
for (const [head] of LEDGER) {
  if (textWidth(head, 1) > 156) throw new Error("ledger headline too wide: " + head);
}

// ---------------------------------------------------------------- layout
fillRect(0, 0, W, H, PAPER);
// Masthead.
drawTextC(0, 6, W, "THE WORLD IN ONE PICTURE", 3, INK, true);
drawTextC(0, 32, W, "SUNDAY 6 DECEMBER 2026", 2, RED, true);
hline(8, 54, W - 16, INK, 2);
// Audit strap.
fillRect(0, 58, W, 18, RED);
drawTextC(0, 62, W, "48 AUDITED WORLD STORIES - SOURCE + STATUS ON EVERY STORY", 1, WHITE, true);
// Heroes: 2 panels, y 80..290.
function drawPanel(s: Story, x: number, y: number, w: number, h: number, hero: boolean): void {
  strokeRect(x, y, w, h, INK, 1);
  const sceneH = hero ? 128 : 80;
  const pad = 5;
  s.scene(x + 1, y + 1, w - 2, sceneH);
  hline(x, y + 1 + sceneH, w, INK, 1);
  let ty = y + 1 + sceneH + 4;
  // Kicker: region - beat + status dot.
  const kick = s.region + " - " + s.beat;
  drawText(x + pad, ty, kick, 1, RED, true);
  const dotX = x + pad + textWidth(kick, 1) + 6;
  disc(dotX + 3, ty + 3, 3, s.st === "C" ? GREEN : AMBER);
  drawText(dotX + 8, ty, s.st, 1, s.st === "C" ? GREEN : AMBER, true);
  ty += 11;
  // Headline.
  const hScale = hero ? 2 : 1;
  const hLines = wrapText(s.head, hScale, w - pad * 2);
  if (hLines.length > 2) throw new Error("headline wraps to " + hLines.length + " lines: " + s.head);
  for (const ln of hLines) {
    drawText(x + pad, ty, ln, hScale, INK, true);
    ty += 7 * hScale + 1;
  }
  // Deck.
  const dLines = wrapText(s.deck, 1, w - pad * 2);
  if (dLines.length > 2) throw new Error("deck wraps to " + dLines.length + " lines: " + s.head);
  for (const ln of dLines) {
    drawText(x + pad, ty, ln, 1, [60, 58, 52]);
    ty += 9;
  }
  // Source line.
  drawText(x + pad, y + h - 11, "SRC: " + s.src, 1, FAINT);
}
const HERO_Y = 80;
const HERO_H = 210;
drawPanel(SCENES[0], 8, HERO_Y, 500, HERO_H, true);
drawPanel(SCENES[1], 516, HERO_Y, 500, HERO_H, true);
// Scene rows: 5 + 4 + 4 minis.
const ROW_A_Y = 296;
const ROW_B_Y = 442;
const ROW_C_Y = 588;
const MINI_H = 140;
const MINI_W5 = 198;
for (let i = 0; i < 5; i++) {
  drawPanel(SCENES[2 + i], 8 + i * (MINI_W5 + 4), ROW_A_Y, MINI_W5, MINI_H, false);
}
const MINI_W4 = 250;
for (let i = 0; i < 4; i++) {
  drawPanel(SCENES[7 + i], 8 + i * (MINI_W4 + 4), ROW_B_Y, MINI_W4, MINI_H, false);
}
for (let i = 0; i < 4; i++) {
  drawPanel(SCENES[11 + i], 8 + i * (MINI_W4 + 4), ROW_C_Y, MINI_W4, MINI_H, false);
}
// Map + timeline + date-check band, y 734..850.
const BAND_Y = 734;
const BAND_H = 116;
// Map panel.
{
  const mx = 8;
  const mw = 330;
  strokeRect(mx, BAND_Y, mw, BAND_H, INK, 1);
  drawText(mx + 6, BAND_Y + 4, "WHERE IT HAPPENED", 1, INK, true);
  const gx = mx + 10;
  const gy = BAND_Y + 16;
  const cw = (mw - 20) / 56;
  const ch = (BAND_H - 22) / 24;
  for (let r = 0; r < 24; r++) {
    for (let c = 0; c < 56; c++) {
      if (MAP[r][c] === "#") fillRect(gx + c * cw, gy + r * ch, Math.max(1, cw - 0.5), Math.max(1, ch - 0.5), [70, 90, 110]);
    }
  }
  for (const [gc, gr] of PINS) {
    const px = gx + gc * cw;
    const py = gy + gr * ch;
    disc(px, py, 3, RED);
    ring(px, py, 3, WHITE, 1);
  }
  drawText(mx + 6, BAND_Y + BAND_H - 10, "15 REGIONS PINNED", 1, FAINT);
}
// Timeline panel.
{
  const tx = 346;
  const tw = 340;
  strokeRect(tx, BAND_Y, tw, BAND_H, INK, 1);
  drawText(tx + 6, BAND_Y + 4, "FIRST REPORTS - UTC", 1, INK, true);
  let ty = BAND_Y + 17;
  for (const [t, label] of TIMELINE) {
    drawText(tx + 6, ty, t, 1, RED, true);
    const lines = wrapText(label, 1, tw - 48);
    drawText(tx + 44, ty, lines[0], 1, INK);
    ty += 11;
    if (lines.length > 1) throw new Error("timeline label wraps: " + label);
  }
}
// Date-check panel.
{
  const dx = 694;
  const dw = 322;
  strokeRect(dx, BAND_Y, dw, BAND_H, INK, 1);
  fillRect(dx + 1, BAND_Y + 1, dw - 2, 16, NAVY);
  drawText(dx + 6, BAND_Y + 5, "DATE CHECK", 1, WHITE, true);
  const lines = [
    "DAY: SUN 6 DEC 2026, NAMED ABOVE",
    "ALL FIRST REPORTED IN THE DEC 5-6 CYCLE",
    "43 CONFIRMED / 5 DEVELOPING / 0 INVENTED",
    "SOURCE + STATUS ON EVERY STORY",
    "NO 2025 DATA: ASIA FLOOD TOLLS EXCLUDED",
    "GAME 10 + SMAT FINAL: SCHEDULED TODAY",
  ];
  let ty = BAND_Y + 24;
  for (const ln of lines) {
    drawText(dx + 6, ty, ln, 1, INK);
    ty += 13;
  }
  drawText(dx + 6, BAND_Y + BAND_H - 12, "AUDIT: 48 = 43C + 5D", 1, GREEN, true);
}
// Ledger: 6 cols x 6 rows, y 856..1000.
{
  const ly = 856;
  drawTextC(0, ly, W, "THE LEDGER - EVERY STORY, ITS SOURCE, ITS STATUS", 1, INK, true);
  hline(8, ly + 11, W - 16, INK, 1);
  const colW = 163;
  const gap = 6;
  const pitch = 22;
  let idxL = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      if (idxL >= LEDGER.length) break;
      const [head, src, st] = LEDGER[idxL];
      const lx = 8 + c * (colW + gap);
      const lyy = ly + 16 + r * pitch;
      drawText(lx, lyy, head, 1, INK, true);
      drawText(lx, lyy + 9, src, 1, FAINT);
      const sw = textWidth(src, 1);
      disc(lx + sw + 8, lyy + 12, 3, st === "C" ? GREEN : AMBER);
      drawText(lx + sw + 13, lyy + 9, st, 1, st === "C" ? GREEN : AMBER, true);
      idxL++;
    }
  }
  if (idxL !== LEDGER.length) throw new Error("ledger rows miscounted");
}
// Footer tally, y 1006..1022.
{
  const parts: string[] = [];
  for (const [code] of REGIONS) parts.push(code + " " + (tally.get(code) ?? 0));
  const tallyLine = parts.join(" · ") + "  =  48 STORIES";
  drawTextC(0, 1008, W, tallyLine, 1, INK, true);
  hline(8, 1004, W - 16, INK, 1);
}

// ---------------------------------------------------------------- render
// Box-downsample 2x2 -> output buffer, then seeded paper grain.
const out = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let dy = 0; dy < SS; dy++) {
      for (let dx = 0; dx < SS; dx++) {
        const i = idx(x * SS + dx, y * SS + dy);
        r += buf[i];
        g += buf[i + 1];
        b += buf[i + 2];
      }
    }
    const o = (y * W + x) * 3;
    out[o] = Math.round(r / (SS * SS));
    out[o + 1] = Math.round(g / (SS * SS));
    out[o + 2] = Math.round(b / (SS * SS));
  }
}
const GRAIN_DENSITY = 0.06;
const GRAIN_AMP = 7;
for (let i = 0; i < W * H * 3; i++) {
  if (rng() < GRAIN_DENSITY) {
    const d = Math.round((rng() * 2 - 1) * GRAIN_AMP);
    let v = out[i] + d;
    if (v < 0) v = 0;
    if (v > 255) v = 255;
    out[i] = v;
  }
}
// CRC32 + PNG encode (filter 0 scanlines, zlib level 6).
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(out.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const png = encodePng();
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "entry.png");
fs.writeFileSync(outPath, png);
console.log(
  `wrote ${outPath} (${png.length} bytes, ${TOTAL} stories, ${REGIONS.length} regions, ${SCENES.length} scenes)`,
);
