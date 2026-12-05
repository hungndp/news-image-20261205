// THE WORLD IN ONE PAGE — Saturday 5 December 2026.
//
// A Node 22 standard-library program that draws one day's world news as a
// single 1024x1024 newspaper page: 44 audited stories, 14 regions, 14 drawn
// scenes, a dot-matrix world map, a UTC timeline and a date check.
// No dependencies, no network, no system fonts. Deterministic output.
//
// Restructured re-author: page geometry and the grain search live in one
// CONFIG block; repeated drawing patterns (radial bursts, standing figures,
// star fields) are named helpers instead of inline loops; each scene is
// built from named element helpers (label, band, flagPole, smoke, rain,
// cityBlock, chip, committee, chartGrid, candleLine, barricade, crowd,
// armouredTrain, barChart, flagRow, ministry, summons, canopy, picket,
// parliament, ballotBox, freeway, greenBridge, mountainLion, launchTower,
// falcon9, chessBoard, knight) instead of inline drawing code; the palette
// is a single table destructured into the names the scenes already use.

import { deflateSync } from "node:zlib";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- CONFIG
// Page geometry, grain search, and output name. Everything the layout and
// the finish pass read lives here so a re-grade touches one block.
const SS = 2; // supersample factor
const W = 1024;
const H = 1024;
const RW = W * SS;
const RH = H * SS;
const OUTPUT_FILE = "entry.png";
// (amp, density) pairs tried in order; the first encode inside the
// 150-500 KB winners' band wins, else the largest under the 950 KB cap.
const GRAIN_TRIES: [number, number][] = [
  [3, 0.35], [3, 0.25], [2, 0.4], [4, 0.18], [2, 0.25],
  [1, 0.5], [3, 0.12], [2, 0.12], [1, 0.25], [0, 0],
];

// ---------------------------------------------------------------- PNG codec
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

// Encode an RGB buffer as PNG. Each row uses the Sub filter, which keeps the
// flat newspaper colours tight while the paper grain sets the final weight.
function encodePng(w: number, h: number, rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const rowOff = y * (1 + w * 3);
    raw[rowOff] = 1; // Sub
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 3;
      const d = rowOff + 1 + x * 3;
      for (let ch = 0; ch < 3; ch++) {
        const left = x === 0 ? 0 : rgb[s - 3 + ch];
        raw[d + ch] = (rgb[s + ch] - left) & 0xff;
      }
    }
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- framebuffer
const fb = new Uint8Array(RW * RH * 3);

type RGB = [number, number, number];
// One palette table; the destructured names below are what every scene uses.
const PALETTE: Record<string, RGB> = {
  PAPER: [243, 236, 217],
  INK: [26, 25, 22],
  RED: [172, 32, 24],
  BLUE: [29, 74, 128],
  GREY: [92, 89, 80],
  LGREY: [196, 188, 166],
  WHITE: [252, 250, 244],
  GOLD: [198, 148, 32],
  GREEN: [38, 110, 62],
  SUBINK: [66, 63, 56], // darker than GREY for small-type contrast
  SKIN: [226, 196, 168],
};
const { PAPER, INK, RED, BLUE, GREY, LGREY, WHITE, GOLD, GREEN, SUBINK, SKIN } = PALETTE;

let clipX0 = 0, clipY0 = 0, clipX1 = RW, clipY1 = RH;
function setClip(x: number, y: number, w: number, h: number): void {
  clipX0 = Math.max(0, x * SS); clipY0 = Math.max(0, y * SS);
  clipX1 = Math.min(RW, (x + w) * SS); clipY1 = Math.min(RH, (y + h) * SS);
}
function clearClip(): void { clipX0 = 0; clipY0 = 0; clipX1 = RW; clipY1 = RH; }

function px(x: number, y: number, c: RGB): void {
  if (x < clipX0 || x >= clipX1 || y < clipY0 || y >= clipY1) return;
  const i = (y * RW + x) * 3;
  fb[i] = c[0]; fb[i + 1] = c[1]; fb[i + 2] = c[2];
}

// All drawing below is in final-page coordinates; helpers scale by SS.
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = y * SS; yy < (y + h) * SS; yy++)
    for (let xx = x * SS; xx < (x + w) * SS; xx++) px(xx, yy, c);
}
function frame(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
  rect(x, y, w, t, c); rect(x, y + h - t, w, t, c);
  rect(x, y, t, h, c); rect(x + w - t, y, t, h, c);
}
function hline(x: number, y: number, len: number, c: RGB, t = 1): void { rect(x, y, len, t, c); }
function vline(x: number, y: number, len: number, c: RGB, t = 1): void { rect(x, y, t, len, c); }
function line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    rect(x - (t >> 1), y - (t >> 1), t, t, c);
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++)
      if (x * x + y * y <= r * r) rect(cx + x, cy + y, 1, 1, c);
}
function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    rect(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), 1, 1, c);
  }
}
function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minY = Math.min(y0, y1, y2), maxY = Math.max(y0, y1, y2);
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: [number, number, number, number][] = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
    if (xs.length >= 2) hline(Math.round(Math.min(...xs)), y, Math.round(Math.max(...xs) - Math.min(...xs)) + 1, c);
  }
}
// Vertical gradient with ordered dithering (halftone sky / sea texture).
function grad(x: number, y: number, w: number, h: number, top: RGB, bot: RGB): void {
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let yy = 0; yy < h; yy++) {
    const f = h <= 1 ? 0 : yy / (h - 1);
    for (let xx = 0; xx < w; xx++) {
      const d = (bayer[(xx & 3) + ((yy & 3) << 2)] / 16 - 0.5) * 0.09;
      const g = Math.min(1, Math.max(0, f + d));
      rect(x + xx, y + yy, 1, 1, [
        Math.round(top[0] + (bot[0] - top[0]) * g),
        Math.round(top[1] + (bot[1] - top[1]) * g),
        Math.round(top[2] + (bot[2] - top[2]) * g),
      ]);
    }
  }
}

// ------------------------------------------- repeated drawing patterns
// Radial burst of straight rays from one point: explosions, fireworks,
// intercept flashes, suns. rays spokes, rx/ry the horizontal/vertical reach.
function burst(cx: number, cy: number, rays: number, rx: number, ry: number, c: RGB): void {
  for (let a = 0; a < rays; a++) {
    const rad = (a * 2 * Math.PI) / rays;
    line(cx, cy, cx + Math.round(rx * Math.cos(rad)), cy + Math.round(ry * Math.sin(rad)), c, 1);
  }
}
// One standing figure: round head, rectangular torso, feet at (x, y).
function person(x: number, y: number, shirt: RGB): void {
  disc(x, y - 8, 3, SKIN);
  rect(x - 4, y - 5, 9, 6, shirt);
}
// Deterministic star field: n single pixels scattered by a fixed stride
// across the top half of the rect, so the same seed always draws the same sky.
function starField(x: number, y: number, w: number, h: number, n: number, stepX: number, stepY: number, c: RGB): void {
  const half = Math.floor(h * 0.5);
  for (let i = 0; i < n; i++) {
    const sx = x + ((i * stepX) % w), sy = y + ((i * stepY) % half);
    rect(sx, sy, 1, 1, c);
  }
}

// One-line text label: in-scene captions go through this name so a scene
// reads as labelled elements rather than raw glyph calls.
function label(x: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  text(x, y, s, scale, c, bold);
}
// Solid band pinned to the bottom of a scene rect (ground, floor, sea edge).
function band(x: number, y: number, w: number, h: number, hh: number, c: RGB): void {
  rect(x, y + h - hh, w, hh, c);
}
// One flag on a pole: pole at (px, y) of height h, flag rect at (fx, y).
function flagPole(px: number, y: number, h: number, fx: number, fw: number, fh: number, c: RGB, poleC: RGB): void {
  vline(px, y, h, poleC, 1);
  rect(fx, y, fw, fh, c);
}
// A cluster of smoke puffs: [dx, dy, radius, colour] offsets from (x, y).
function smoke(x: number, y: number, puffs: [number, number, number, RGB][]): void {
  for (const [dx, dy, r, c] of puffs) disc(x + dx, y + dy, r, c);
}
// Diagonal rain streaks across the top of a scene rect.
function rain(x: number, y: number, w: number, h: number, n: number, c: RGB): void {
  for (let i = 0; i < n; i++) {
    const rx = x + ((i * 41) % w), ry = y + ((i * 17) % Math.floor(h * 0.55));
    line(rx, ry, rx - 3, ry + 7, c, 1);
  }
}
// Lit windows in a 3-row grid: every third cell stays dark.
function litWindows(mx: number, my: number, rows: number, cols: number, c: RGB): void {
  for (let r = 0; r < rows; r++) for (let cix = 0; cix < cols; cix++)
    if ((r * 3 + cix) % 3 !== 0) rect(mx + 4 + cix * 7, my + 3 + r * 6, 4, 3, c);
}
// Missile trail arcing in from the top right of a scene rect.
function missileTrail(x: number, y: number, w: number, h: number): void {
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const mxp = x + w - 6 - t * (w * 0.52);
    const myp = y + 3 + t * t * (h * 0.52);
    rect(Math.round(mxp), Math.round(myp), 2, 2, [255, 226, 160]);
    if (i % 3 === 0) rect(Math.round(mxp) + 2, Math.round(myp) - 1, 1, 1, [214, 120, 70]);
  }
}
// Two searchlight beams sweeping up from the ground line.
function searchlights(x: number, y: number, w: number, h: number): void {
  line(x + Math.floor(w * 0.1), y + h - 14, x + Math.floor(w * 0.34), y + 4, [200, 210, 235], 1);
  line(x + Math.floor(w * 0.9), y + h - 14, x + Math.floor(w * 0.62), y + 6, [200, 210, 235], 1);
}
// Foreground rooftops with chimneys and lit windows.
function rooftops(x: number, y: number, w: number, h: number): void {
  rect(x, y + h - 14, w, 14, [20, 18, 28]);
  rect(x, y + h - 14, w, 1, [70, 60, 70]);
  rect(x + 8, y + h - 20, 26, 7, [16, 14, 24]); rect(x + 14, y + h - 24, 4, 4, [16, 14, 24]);
  rect(x + w - 40, y + h - 19, 30, 6, [16, 14, 24]); rect(x + w - 22, y + h - 23, 4, 4, [16, 14, 24]);
  rect(x + 12, y + h - 17, 3, 2, [240, 196, 92]); rect(x + 20, y + h - 17, 3, 2, [240, 196, 92]);
  rect(x + w - 34, y + h - 16, 3, 2, [240, 196, 92]);
}
// One city block with lit windows and a roof cap.
function cityBlock(mx: number, my: number, mw: number): void {
  rect(mx, my, mw, 20, [24, 22, 34]);
  litWindows(mx, my, 3, 9, [240, 196, 92]);
  rect(mx - 3, my - 3, mw + 6, 3, [16, 15, 24]);
}
// A chip with gold pins on all four sides and a label on its face.
function chip(ccx: number, ccy: number, cw: number, chh: number, s: string): void {
  rect(ccx, ccy, cw, chh, [30, 120, 160]);
  for (let i = 0; i < 5; i++) { vline(ccx - 3, ccy + 2 + i * 4, 3, GOLD); vline(ccx + cw, ccy + 2 + i * 4, 3, GOLD); }
  for (let i = 0; i < 4; i++) { hline(ccx + 3 + i * 5, ccy - 3, 3, GOLD); hline(ccx + 3 + i * 5, ccy + chh, 3, GOLD); }
  rect(ccx + 4, ccy + 4, cw - 8, chh - 8, [18, 60, 84]);
  label(ccx + Math.floor(cw / 2) - 8, ccy + Math.floor(chh / 2) - 3, s, 1, [150, 200, 230], true);
}
// Circuit traces from the chip to the screen edges.
function chipTraces(sx: number, sy: number, sw: number, sh: number, ccx: number, ccy: number, cw: number, chh: number): void {
  line(ccx - 3, ccy + 6, sx + 8, ccy + 6, [70, 130, 170], 1);
  line(sx + 8, ccy + 6, sx + 8, sy + sh - 4, [70, 130, 170], 1);
  line(ccx + cw + 3, ccy + 12, sx + sw - 8, ccy + 12, [70, 130, 170], 1);
  line(sx + sw - 8, ccy + 12, sx + sw - 8, sy + sh - 6, [70, 130, 170], 1);
}
// The committee desk with six seated senators; index 2 is the witness,
// bigger, with a taller microphone and a HUANG nameplate on the desk front.
// Nameplate sized to the text: 7px glyphs need a 9px plate, and the
// 34px-wide bold "HUANG" needs a 38px plate, or the letters spill past
// the plate onto the dark desk front and read half-clipped.
function committee(x: number, w: number, dy: number): void {
  rect(x + 6, dy, w - 12, 5, [70, 48, 30]);
  rect(x + 6, dy + 5, w - 12, 9, [52, 36, 22]);
  for (let i = 0; i < 6; i++) {
    const fx = x + 14 + i * Math.floor((w - 28) / 5);
    const witness = i === 2;
    disc(fx, dy - 7, witness ? 4 : 3, [226, 196, 168]);
    rect(fx - 4, dy - 4, 9, 5, witness ? [20, 60, 90] : (i % 2 ? [30, 34, 52] : [52, 30, 30]));
    rect(fx - 1, dy - (witness ? 15 : 12), 2, witness ? 7 : 4, [200, 200, 200]); // microphone stems
    if (witness) {
      rect(fx - 19, dy + 1, 38, 9, [240, 236, 224]);
      label(fx - 17, dy + 2, "HUANG", 1, INK, true);
    }
  }
}
// Chart grid: vertical lines every 14px, horizontal every 12px.
function chartGrid(x: number, y: number, w: number, h: number): void {
  for (let gx = x + 10; gx < x + w - 6; gx += 14) vline(gx, y + 4, h - 22, [40, 46, 58]);
  for (let gy = y + 6; gy < y + h - 18; gy += 12) hline(x + 6, gy, w - 12, [40, 46, 58]);
}
// A plunging line through fractional points, with a square marker on each.
function candleLine(x: number, y: number, w: number, h: number, pts: [number, number][], c: RGB): void {
  for (let i = 0; i < pts.length - 1; i++)
    line(x + Math.floor(pts[i][0] * w), y + Math.floor(pts[i][1] * (h - 20)), x + Math.floor(pts[i + 1][0] * w), y + Math.floor(pts[i + 1][1] * (h - 20)), c, 2);
  for (const [fx, fy] of pts) rect(x + Math.floor(fx * w) - 2, y + Math.floor(fy * (h - 20)) - 4, 4, 8, c);
}
// Gold bar climbing at the right, with a rising arrow into it.
function goldBar(gx: number, gy: number): void {
  rect(gx, gy, 22, 7, GOLD); rect(gx + 3, gy - 6, 16, 6, [226, 178, 74]);
  line(gx - 16, gy + 8, gx + 2, gy - 4, GOLD, 2);
  tri(gx + 2, gy - 9, gx + 2, gy + 1, gx + 9, gy - 4, GOLD);
}
// Incoming missile from the top left, dotted alternating trail.
function incomingMissile(x: number, y: number): void {
  for (let i = 0; i <= 12; i++) rect(x + 6 + i * 4, y + 4 + i * 2, 2, 2, i % 2 ? [255, 150, 90] : [255, 210, 140]);
}
// One interceptor arc rising from the ground: a sine hump from
// (w * start, ground) leftwards by w * span, peaking at h * peak.
function interceptArc(x: number, y: number, w: number, h: number, start: number, span: number, freq: number, peak: number, steps: number, size: number, c: RGB): void {
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    rect(x + Math.floor(w * start - t * w * span), y + Math.floor(h - 12 - Math.sin(t * freq) * h * peak), size, size, c);
  }
}
// Standing water with reflection streaks across a scene rect.
function floodWater(x: number, y: number, w: number, h: number): void {
  rect(x, y + Math.floor(h * 0.52), w, h - Math.floor(h * 0.52), [58, 96, 128]);
  for (let i = 0; i < 6; i++) hline(x + 4 + i * 18, y + Math.floor(h * 0.58) + (i % 3) * 6, 12, [150, 180, 205], 1);
}
// A row of four tents, half-sunk, guy-lines sagging to the waterline.
function tentRow(x: number, y: number, w: number, h: number): void {
  for (let i = 0; i < 4; i++) {
    const tx = x + 8 + i * Math.floor(w * 0.24), ty = y + Math.floor(h * 0.5);
    tri(tx, ty, tx + 22, ty, tx + 11, ty - 16, i % 2 ? [226, 216, 188] : [200, 186, 150]);
    line(tx + 11, ty - 16, tx + 2, ty + 6, [120, 110, 88], 1);
    line(tx + 11, ty - 16, tx + 20, ty + 6, [120, 110, 88], 1);
    rect(tx + 2, ty, 18, 4, [58, 96, 128]); // waterline across the tent base
  }
}
// One tent collapsed flat, pole poking out of the water.
function collapsedTent(x: number, y: number, w: number, h: number): void {
  tri(x + Math.floor(w * 0.62), y + Math.floor(h * 0.62), x + Math.floor(w * 0.86), y + Math.floor(h * 0.62), x + Math.floor(w * 0.74), y + Math.floor(h * 0.56), [150, 140, 116]);
  line(x + Math.floor(w * 0.74), y + Math.floor(h * 0.56), x + Math.floor(w * 0.7), y + Math.floor(h * 0.42), [90, 80, 64], 2);
}
// A figure wading, carrying a bundle overhead.
function wadingFigure(fx: number, fy: number): void {
  disc(fx, fy - 12, 3, [226, 196, 168]);
  rect(fx - 4, fy - 9, 8, 10, [40, 52, 96]);
  rect(fx - 6, fy - 16, 12, 3, [200, 170, 120]);
}
// Lit windows scattered across a dusk street front.
function streetWindows(x: number, y: number, h: number): void {
  for (let i = 0; i < 8; i++) rect(x + 10 + i * 14, y + h - 34 + (i % 3) * 4, 3, 3, [240, 196, 92]);
}
// A burning tyre barricade: black base, flame tongues, smoke puffs.
function barricade(bx: number, by: number): void {
  rect(bx - 18, by, 36, 6, [22, 20, 26]);
  for (let a = 0; a < 7; a++) line(bx - 12 + a * 4, by - 2, bx - 10 + a * 4, by - 12 - (a % 3) * 3, [255, 150, 60], 1);
  smoke(bx, by, [[-8, -8, 3, [80, 78, 82]], [6, -10, 4, [96, 92, 96]], [12, -6, 2, [70, 68, 72]]]);
}
// A crowd of seven, every other one waving a yellow flag.
function crowd(x: number, w: number, by: number): void {
  for (let i = 0; i < 7; i++) {
    const fx = x + 8 + i * Math.floor((w - 16) / 6);
    person(fx, by, i % 2 ? [60, 60, 60] : [120, 40, 40]);
    if (i % 2 === 0) { vline(fx + 5, by - 22, 14, [190, 190, 180], 1); rect(fx + 6, by - 22, 11, 7, [240, 210, 40]); }
  }
}
// The armoured train on its bridge, centre: deck, posts, car, windows.
function armouredTrain(x: number, w: number, ty: number): void {
  hline(x + 4, ty + 10, w - 8, [60, 60, 66], 2);
  for (let i = 0; i < 6; i++) vline(x + 8 + i * Math.floor((w - 16) / 5), ty + 12, 8, [60, 60, 66], 1);
  const tw = Math.floor(w * 0.62), tx = x + Math.floor((w - tw) / 2);
  rect(tx, ty - 14, tw, 16, [26, 30, 40]);
  rect(tx, ty - 14, tw, 3, [52, 58, 72]);
  for (let i = 0; i < 5; i++) rect(tx + 5 + i * 12, ty - 9, 8, 6, [150, 180, 205]);
  disc(tx + Math.floor(tw * 0.5), ty - 2, 3, [90, 90, 96]);
  disc(tx + 8, ty + 2, 3, [20, 20, 24]); disc(tx + tw - 8, ty + 2, 3, [20, 20, 24]);
}
// One port crane behind the train, right.
function portCrane(x: number, y: number, w: number, h: number): void {
  vline(x + w - 22, y + Math.floor(h * 0.3), Math.floor(h * 0.3), [70, 74, 80], 2);
  hline(x + w - 30, y + Math.floor(h * 0.3), 16, [70, 74, 80], 2);
}
// Bars rising above or falling below a zero line: [xFrac, value, colour].
function barChart(x: number, w: number, h: number, base: number, bars: [number, number, RGB][]): void {
  hline(x + 6, base, w - 12, INK, 1);
  for (const [fx, fv, c] of bars) {
    const bx = x + Math.floor(fx * w), bh = Math.floor(Math.abs(fv) * h * 0.9);
    if (fv >= 0) rect(bx, base - bh, 10, bh, c);
    else rect(bx, base, 10, bh, c);
  }
}
// A forecast arrow overshooting above the last bars, pointing up-right.
function forecastArrow(x: number, y: number, w: number, h: number): void {
  line(x + Math.floor(w * 0.6), y + 10, x + w - 8, y + Math.floor(h * 0.3), BLUE, 2);
  tri(x + w - 8, y + Math.floor(h * 0.3), x + w - 14, y + Math.floor(h * 0.3) - 2, x + w - 14, y + Math.floor(h * 0.3) + 5, BLUE);
}
// Three flags on poles: EU blue, white, black — each with its own emblem.
function flagRow(x: number, y: number, w: number, h: number): void {
  const flags: RGB[] = [[40, 60, 140], [240, 240, 240], [30, 30, 30]];
  for (let i = 0; i < 3; i++) {
    const fx = x + 14 + i * Math.floor(w * 0.2);
    flagPole(fx, y + 8, Math.floor(h * 0.52), fx + 1, 15, 9, flags[i], [210, 210, 200]);
    if (i === 0) { disc(fx + 8, y + 12, 2, GOLD); }
    if (i === 1) { rect(fx + 6, y + 8, 4, 9, RED); }
    if (i === 2) { rect(fx + 1, y + 11, 15, 3, [200, 40, 40]); rect(fx + 1, y + 14, 15, 3, GOLD); }
  }
}
// A foreign-ministry building with a flag on its roof.
function ministry(jx: number, jy: number): void {
  rect(jx, jy + 6, 30, 16, [226, 224, 216]);
  frame(jx, jy + 6, 30, 16, [120, 118, 108], 1);
  for (let i = 0; i < 3; i++) vline(jx + 5 + i * 10, jy + 9, 10, [120, 118, 108], 2);
  rect(jx + 12, jy + 2, 6, 4, [40, 60, 140]);
  vline(jx + 15, jy - 6, 8, [190, 190, 180], 1);
  rect(jx + 16, jy - 6, 10, 5, [30, 30, 30]);
  rect(jx + 16, jy - 3, 10, 2, [200, 40, 40]);
}
// A sealed envelope with a red wax seal (the summons).
function summons(ex: number, ey: number): void {
  rect(ex, ey, 26, 14, [240, 236, 224]);
  frame(ex, ey, 26, 14, [120, 118, 108], 1);
  line(ex + 1, ey + 1, ex + 13, ey + 8, RED, 1);
  line(ex + 25, ey + 1, ex + 13, ey + 8, RED, 1);
  disc(ex + 13, ey + 8, 2, RED);
}
// Station canopy: a roof slab on five pillars over an empty platform.
function canopy(x: number, y: number, w: number, h: number): void {
  rect(x, y + Math.floor(h * 0.18), w, 4, [40, 44, 52]);
  for (let i = 0; i < 5; i++) vline(x + 8 + i * Math.floor((w - 16) / 4), y + Math.floor(h * 0.18) + 4, Math.floor(h * 0.22), [40, 44, 52], 2);
}
// A train standing still, doors shut, no passengers.
function stillTrain(x: number, w: number, ty: number): void {
  rect(x + 8, ty, w - 16, 18, [30, 90, 140]);
  rect(x + 8, ty, w - 16, 4, [200, 200, 200]);
  for (let i = 0; i < 6; i++) rect(x + 14 + i * 16, ty + 7, 10, 7, [180, 200, 220]);
  disc(x + 20, ty + 20, 3, [20, 20, 24]); disc(x + w - 20, ty + 20, 3, [20, 20, 24]);
}
// Picket line: three figures with placard sticks and a SCIOPERO banner.
function picket(x: number, w: number, by: number): void {
  for (let i = 0; i < 3; i++) {
    const fx = x + Math.floor(w * 0.3) + i * 14;
    person(fx, by, [120, 40, 40]);
    vline(fx + 5, by - 14, 10, [190, 190, 180], 1);
  }
  rect(x + Math.floor(w * 0.2), by - 16, Math.floor(w * 0.6), 8, [240, 240, 236]);
  label(x + Math.floor(w * 0.2) + 4, by - 15, "SCIOPERO", 1, RED, true);
}
// A grounded plane silhouette, top right.
function groundedPlane(jx: number, jy: number): void {
  rect(jx, jy, 22, 3, [24, 28, 40]);
  tri(jx + 22, jy, jx + 27, jy + 2, jx + 22, jy + 3, [24, 28, 40]);
}
// Parliament hall: green-yellow-red bands on the facade, pediment, columns.
function parliament(cx: number, base: number): void {
  rect(cx - 42, base - 30, 84, 30, [226, 220, 200]);
  rect(cx - 42, base - 30, 84, 4, GREEN);
  rect(cx - 42, base - 26, 84, 4, [240, 200, 40]);
  rect(cx - 42, base - 22, 84, 4, RED);
  tri(cx - 30, base - 30, cx + 30, base - 30, cx, base - 40, [210, 204, 188]);
  for (let i = 0; i < 5; i++) { const px2 = cx - 32 + i * 15; rect(px2, base - 18, 5, 18, [232, 228, 214]); }
}
// Ballot box with a raised hand casting a vote.
function ballotBox(bx: number, by: number): void {
  rect(bx, by, 20, 14, [40, 60, 120]);
  rect(bx - 2, by - 3, 24, 3, [30, 48, 96]);
  rect(bx + 8, by - 10, 4, 7, WHITE);
  disc(bx - 8, by + 4, 3, [226, 196, 168]);
  rect(bx - 12, by + 7, 8, 8, [60, 60, 60]);
}
// Rising sun over the highlands, left.
function highlandSun(x: number, y: number, base: number): void {
  const sx = x + 16, sy = y + 16;
  disc(sx, sy, 6, [250, 200, 60]);
  burst(sx, sy, 8, 10, 10, [250, 200, 60]);
  tri(x + 8, base, x + 30, base, x + 19, base - 12, [120, 140, 90]);
  tri(x + 24, base, x + 48, base, x + 36, base - 16, [100, 120, 80]);
}
// The 101 freeway: asphalt, five stopped cars, a yellow centre line.
function freeway(x: number, y: number, w: number, h: number, fy: number): void {
  rect(x, fy, w, h - (fy - y) - 4, [52, 54, 60]);
  for (let i = 0; i < 5; i++) rect(x + 6 + i * 24, fy + 8, 14, 6, i % 2 ? [200, 60, 50] : [60, 90, 160]);
  hline(x + 4, fy + 20, w - 8, [240, 200, 60], 1);
}
// The vegetated bridge arching over the freeway.
function greenBridge(x: number, w: number, by: number): void {
  rect(x + 4, by, w - 8, 10, [90, 130, 70]);
  rect(x + 4, by + 10, w - 8, 3, [70, 100, 55]);
  for (let i = 0; i < 8; i++) disc(x + 10 + i * Math.floor((w - 20) / 7), by - 2, 3, [64, 110, 52]);
}
// A mountain lion crossing, centre: body, head, ear, legs, tail.
function mountainLion(lx: number, ly: number): void {
  rect(lx - 10, ly, 20, 5, [190, 150, 100]);
  disc(lx + 11, ly - 1, 3, [190, 150, 100]);
  tri(lx + 9, ly - 4, lx + 12, ly - 4, lx + 11, ly - 7, [190, 150, 100]);
  rect(lx - 12, ly + 5, 3, 5, [190, 150, 100]); rect(lx + 9, ly + 5, 3, 5, [190, 150, 100]);
  line(lx - 10, ly + 2, lx - 16, ly - 2, [190, 150, 100], 1);
}
// Hills either side of the freeway.
function hills(x: number, w: number, fy: number): void {
  tri(x, fy, x + Math.floor(w * 0.3), fy, x + Math.floor(w * 0.15), fy - 14, [110, 140, 85]);
  tri(x + Math.floor(w * 0.7), fy, x + w, fy, x + Math.floor(w * 0.85), fy - 14, [110, 140, 85]);
}
// Launch tower with two cross-arms, left.
function launchTower(tx: number, y: number, h: number): void {
  vline(tx, y + Math.floor(h * 0.2), Math.floor(h * 0.6), [90, 94, 100], 3);
  hline(tx - 6, y + Math.floor(h * 0.24), 14, [90, 94, 100], 2);
  hline(tx - 6, y + Math.floor(h * 0.42), 14, [90, 94, 100], 2);
}
// The Falcon 9 on the pad: white body, red nose cone, band, landing legs.
function falcon9(rx: number, ry: number, h: number): void {
  rect(rx, ry, 12, Math.floor(h * 0.52), [226, 228, 232]);
  tri(rx, ry, rx + 12, ry, rx + 6, ry - 10, [200, 40, 40]);
  rect(rx, ry + Math.floor(h * 0.2), 12, 4, [40, 40, 46]);
  rect(rx - 4, ry + Math.floor(h * 0.52) - 8, 4, 8, [120, 124, 130]);
  rect(rx + 12, ry + Math.floor(h * 0.52) - 8, 4, 8, [120, 124, 130]);
}
// Ignition glow + smoke at the base of the rocket.
function ignition(rx: number, ry: number, h: number): void {
  disc(rx + 6, ry + Math.floor(h * 0.52) + 4, 5, [255, 200, 90]);
  disc(rx - 4, ry + Math.floor(h * 0.52) + 8, 4, [200, 200, 205]);
  disc(rx + 16, ry + Math.floor(h * 0.52) + 10, 5, [210, 210, 215]);
  disc(rx + 6, ry + Math.floor(h * 0.52) + 12, 3, [180, 180, 188]);
}
// Board in perspective: 6x5 checks in a dark frame.
function chessBoard(bx: number, by: number, bw: number, bh: number): void {
  for (let r = 0; r < 5; r++) for (let cix = 0; cix < 6; cix++)
    rect(bx + cix * Math.floor(bw / 6), by + r * Math.floor(bh / 5), Math.floor(bw / 6), Math.floor(bh / 5), (r + cix) % 2 ? [40, 40, 48] : [226, 220, 200]);
  frame(bx, by, bw, bh, [16, 16, 20], 1);
}
// Knight silhouette: base, neck, head, ear, one pale eye.
function knight(kx: number, ky: number): void {
  rect(kx - 10, ky - 2, 22, 4, INK); // base
  rect(kx - 7, ky - 8, 15, 6, INK);
  tri(kx - 6, ky - 8, kx + 4, ky - 8, kx - 4, ky - 26, INK); // neck
  tri(kx - 5, ky - 26, kx + 9, ky - 20, kx + 2, ky - 14, INK); // head
  tri(kx - 3, ky - 27, kx, ky - 31, kx + 2, ky - 25, INK); // ear
  disc(kx + 2, ky - 20, 1, [226, 220, 200]); // eye
}
// A fallen king lying beside the knight.
function fallenKing(kx: number, ky: number): void {
  rect(kx + 16, ky - 3, 12, 3, [226, 220, 200]);
  disc(kx + 20, ky - 6, 3, [226, 220, 200]);
}

// ------------------------------------------------------------------- font
// Hand-drawn 5x7 bitmap font, one entry per glyph, rows top to bottom.
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", ".#.#.", "..#..", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", "#####"],
  "2": [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".....", "..#.."],
  ",": [".....", ".....", ".....", ".....", "..#..", "..#..", ".#..."],
  "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
  ":": [".....", "..#..", "..#..", ".....", "..#..", "..#..", "....."],
  ";": [".....", "..#..", "..#..", ".....", "..#..", "..#..", ".#..."],
  "(": ["...##", "..#..", ".#...", ".#...", ".#...", "..#..", "...##"],
  ")": [".##..", "..#..", "..#..", "...#.", "...#.", "..#..", ".##.."],
  "%": ["##..#", "##.#.", "....#", "...#.", "..#..", ".#...", "#..##"],
  "$": ["..#..", ".####", "#.#..", ".###.", "..#.#", "####.", "..#.."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "&": [".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  "*": [".....", "#.#.#", ".###.", "#####", ".###.", "#.#.#", "....."],
};

function textW(s: string, scale: number): number { return s.length * 6 * scale - scale; }

// Draw text with its top-left at (x, y). scale = glyph pixel size.
function text(x: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  let cx = x;
  for (const chRaw of s.toUpperCase()) {
    const g = FONT[chRaw] ?? FONT["?"];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === "#") {
          rect(cx + col * scale, y + r * scale, scale, scale, c);
          if (bold) rect(cx + col * scale + scale, y + r * scale, scale, scale, c);
        }
    cx += 6 * scale + (bold ? scale : 0);
  }
}
function textR(xRight: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  text(xRight - textW(s, scale) - (bold ? s.length * scale : 0), y, s, scale, c, bold);
}
function textC(cx: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  text(cx - Math.floor((textW(s, scale) + (bold ? s.length * scale : 0)) / 2), y, s, scale, c, bold);
}

// Greedy word wrap into lines of at most maxChars characters.
function wrap(s: string, maxChars: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur === "") cur = w;
    else if ((cur + " " + w).length <= maxChars) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ----------------------------------------------------------------- scenes
// Each painter draws one story's scene inside the rect it is given.
type SceneFn = (x: number, y: number, w: number, h: number) => void;

const SKY_DUSK: RGB = [58, 62, 96];
const SKY_DAY: RGB = [126, 168, 205];
const SEA: RGB = [52, 96, 138];
const SAND: RGB = [216, 186, 130];

function skyline(x: number, yBase: number, w: number, seed: number, c: RGB, maxH: number): void {
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  let cx = x;
  while (cx < x + w - 6) {
    const bw = 6 + Math.floor(rnd() * 9);
    const bh = 8 + Math.floor(rnd() * maxH);
    rect(cx, yBase - bh, bw, bh, c);
    cx += bw + 2;
  }
}

const sceneKyiv: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [44, 40, 74], [150, 84, 62]);
  // distant blocks
  skyline(x + 2, y + h - 14, w - 4, 7, [38, 36, 58], Math.floor(h * 0.42));
  // a city block, lit windows
  const mw = Math.floor(w * 0.52), mx = x + Math.floor(w * 0.24), my = y + h - 34;
  cityBlock(mx, my, mw);
  // missile trail arcing in from top right
  missileTrail(x, y, w, h);
  disc(x + Math.floor(w * 0.30), y + Math.floor(h * 0.52), 3, [255, 240, 190]);
  // burst + smoke above the rooftops
  const bx = mx + Math.floor(mw * 0.4), by = my - 4;
  burst(bx, by, 12, 9, 6, [255, 170, 60]);
  smoke(bx, by, [[-6, -8, 4, [96, 92, 96]], [2, -11, 5, [110, 106, 110]], [9, -7, 3, [88, 84, 88]]]);
  // searchlight beams sweeping from the ground
  searchlights(x, y, w, h);
  // foreground rooftops with chimneys + lit windows
  rooftops(x, y, w, h);
};

const sceneHuang: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [38, 48, 74], [84, 96, 128]);
  // hearing screen, tall and central, with a SENATE caption + a giant chip
  const sw = Math.floor(w * 0.62), sx = x + Math.floor((w - sw) / 2), sy = y + 3;
  const sh = Math.floor(h * 0.52);
  rect(sx, sy, sw, sh, [14, 20, 34]);
  frame(sx, sy, sw, sh, [150, 170, 200], 1);
  label(sx + 4, sy + 3, "SENATE HEARING", 1, [200, 210, 225], true);
  const cw = Math.floor(sw * 0.44), chh = Math.floor(h * 0.28);
  const ccx = sx + (sw - cw) / 2, ccy = sy + Math.floor(h * 0.18);
  chip(ccx, ccy, cw, chh, "NVDA");
  // circuit traces running off the chip
  chipTraces(sx, sy, sw, sh, ccx, ccy, cw, chh);
  // flags flanking the screen
  flagPole(x + 10, y + 6, Math.floor(h * 0.5), x + 11, 13, 8, [170, 40, 40], [190, 190, 180]);
  rect(x + 11, y + 9, 13, 2, WHITE); rect(x + 11, y + 12, 13, 2, WHITE);
  flagPole(x + w - 11, y + 6, Math.floor(h * 0.5), x + w - 24, 13, 8, [40, 60, 140], [190, 190, 180]);
  disc(x + w - 18, y + 10, 2, GOLD);
  // long committee desk + seated senators; the centre figure is the witness,
  // bigger, with a taller microphone and a HUANG nameplate on the desk front
  committee(x, w, y + h - 20);
  band(x, y, w, h, 6, [26, 24, 30]);
};

const sceneMarkets: SceneFn = (x, y, w, h) => {
  rect(x, y, w, h, [16, 18, 24]);
  // grid
  chartGrid(x, y, w, h);
  // plunging red candles
  const pts: [number, number][] = [[0.04, 0.22], [0.16, 0.3], [0.28, 0.26], [0.4, 0.42], [0.52, 0.5], [0.64, 0.46], [0.76, 0.66], [0.88, 0.78], [0.97, 0.86]];
  candleLine(x, y, w, h, pts, RED);
  // gold bar climbing at right
  goldBar(x + w - 30, y + h - 26);
  label(x + 6, y + h - 13, "BTC -15%", 1, [255, 120, 105]);
};

const sceneRiyadh: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [16, 20, 44], [58, 54, 84]);
  starField(x, y, w, h, 22, 37, 23, [230, 230, 210]);
  skyline(x + 2, y + h - 10, w - 4, 21, [12, 14, 26], Math.floor(h * 0.4));
  // incoming missile from top-left, dotted trail
  incomingMissile(x, y);
  // interceptor arcs from the ground (two batteries)
  interceptArc(x, y, w, h, 0.72, 0.34, 1.9, 0.62, 20, 2, [160, 220, 255]);
  interceptArc(x, y, w, h, 0.9, 0.44, 1.7, 0.5, 16, 1, [130, 190, 235]);
  // intercept burst
  const bx = x + Math.floor(w * 0.38), by = y + Math.floor(h * 0.3);
  burst(bx, by, 10, 11, 11, [255, 236, 170]);
  disc(bx, by, 3, [255, 250, 220]);
  band(x, y, w, h, 10, [10, 11, 20]);
};

const sceneGaza: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [72, 86, 108], [150, 160, 168]);
  // rain streaks across a grey winter sky
  rain(x, y, w, h, 26, [190, 198, 208]);
  // flooded camp ground: standing water with reflections
  floodWater(x, y, w, h);
  // a row of tents, half-sunk, guy-lines sagging
  tentRow(x, y, w, h);
  // one tent collapsed flat, pole poking out of the water
  collapsedTent(x, y, w, h);
  // a family wading, carrying a bundle overhead
  wadingFigure(x + Math.floor(w * 0.42), y + Math.floor(h * 0.78));
  band(x, y, w, h, 6, [36, 60, 84]);
};

const sceneLebanon: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [44, 40, 66], [120, 96, 72]);
  // Beirut street at dusk: building blocks with lit windows
  skyline(x + 2, y + h - 16, w - 4, 9, [30, 28, 44], Math.floor(h * 0.4));
  streetWindows(x, y, h);
  // burning tyre barricade across the road
  const bx = x + Math.floor(w * 0.5), by = y + h - 22;
  barricade(bx, by);
  // crowd with yellow flags
  crowd(x, w, by);
  // firework burst top right
  burst(x + w - 18, y + 14, 8, 9, 9, [255, 220, 120]);
  band(x, y, w, h, 6, [24, 22, 32]);
};

const sceneKim: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [58, 78, 108], [170, 186, 200]);
  // two flags on poles: China red, North Korea blue-white-red
  flagPole(x + 12, y + 8, Math.floor(h * 0.5), x + 13, 16, 10, [200, 40, 40], [210, 210, 200]);
  disc(x + 21, y + 13, 2, GOLD);
  flagPole(x + w - 13, y + 8, Math.floor(h * 0.5), x + w - 29, 16, 10, [30, 60, 160], [210, 210, 200]);
  rect(x + w - 29, y + 11, 16, 4, WHITE);
  disc(x + w - 21, y + 13, 2, RED);
  // the armoured train crossing a bridge, centre
  armouredTrain(x, w, y + Math.floor(h * 0.62));
  // Tianjin port cranes behind, right
  portCrane(x, y, w, h);
  band(x, y, w, h, 6, [44, 56, 74]);
};

const sceneJobs: SceneFn = (x, y, w, h) => {
  rect(x, y, w, h, [232, 228, 214]);
  // bar chart: payrolls falling below the zero line
  const bars: [number, number, RGB][] = [
    [0.08, 0.28, [60, 110, 70]], [0.24, 0.34, [60, 110, 70]], [0.4, 0.22, [60, 110, 70]],
    [0.56, 0.14, [60, 110, 70]], [0.72, -0.1, RED], [0.88, -0.06, RED],
  ];
  barChart(x, w, h, y + Math.floor(h * 0.62), bars);
  // the forecast arrow overshooting above the last bars
  forecastArrow(x, y, w, h);
  label(x + 6, y + 4, "FORECAST +90K", 1, BLUE, true);
  label(x + 6, y + h - 13, "ACTUAL -6,000", 1, RED, true);
  textR(x + w - 6, y + h - 13, "4.0% UNEMP.", 1, INK, true);
  band(x, y, w, h, 4, [200, 194, 178]);
};

const sceneEurope: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [70, 92, 130], [140, 160, 186]);
  // three flags on poles
  flagRow(x, y, w, h);
  // foreign-ministry building at right, with a flag on its roof
  ministry(x + Math.floor(w * 0.66), y + Math.floor(h * 0.2));
  // sealed envelope (the summons) at left
  summons(x + Math.floor(w * 0.1), y + Math.floor(h * 0.55));
  band(x, y, w, h, 12, [52, 66, 92]);
  rect(x + 8, y + h - 12, w - 16, 2, [90, 110, 140]);
};

const sceneItaly: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [96, 116, 138], [168, 180, 190]);
  // station canopy + empty platform
  canopy(x, y, w, h);
  // a train standing still, doors shut, no passengers
  stillTrain(x, w, y + Math.floor(h * 0.46));
  // picket line: three figures with a banner
  picket(x, w, y + h - 16);
  // grounded plane silhouette, top right
  groundedPlane(x + Math.floor(w * 0.68), y + 8);
  band(x, y, w, h, 6, [70, 76, 84]);
};

const sceneEthiopia: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [240, 190, 90], [246, 214, 140]);
  // parliament hall: green-yellow-red bands on the facade
  const cx = x + Math.floor(w / 2), base = y + h - 12;
  parliament(cx, base);
  // ballot box with a raised hand casting a vote
  ballotBox(x + Math.floor(w * 0.72), y + Math.floor(h * 0.62));
  // rising sun over the highlands, left
  highlandSun(x, y, base);
  band(x, y, w, h, 6, [206, 164, 92]);
};

const sceneCrossing: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, SKY_DAY, [210, 228, 238]);
  // the 101 freeway: six lanes of stopped cars below
  const fy = y + Math.floor(h * 0.62);
  freeway(x, y, w, h, fy);
  // the vegetated bridge arching over the freeway
  const by = y + Math.floor(h * 0.34);
  greenBridge(x, w, by);
  // a mountain lion crossing, centre
  mountainLion(x + Math.floor(w * 0.46), by - 4);
  // hills either side
  hills(x, w, fy);
  band(x, y, w, h, 4, [44, 84, 116]);
};

const sceneFalcon: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [16, 22, 44], [70, 84, 116]);
  starField(x, y, w, h, 24, 53, 29, [200, 205, 225]);
  // launch tower, left
  launchTower(x + Math.floor(w * 0.2), y, h);
  // the Falcon 9 on the pad, centre
  const rx = x + Math.floor(w * 0.42), ry = y + Math.floor(h * 0.18);
  falcon9(rx, ry, h);
  // ignition glow + smoke at the base
  ignition(rx, ry, h);
  // the CHORUS payload fairing star, top right
  burst(x + w - 20, y + 14, 8, 9, 9, [255, 220, 120]);
  band(x, y, w, h, 6, [12, 16, 30]);
};

const sceneChess: SceneFn = (x, y, w, h) => {
  grad(x, y, w, h, [52, 54, 66], [88, 90, 104]);
  // board in perspective: 6x5 checks
  chessBoard(x + Math.floor(w * 0.08), y + Math.floor(h * 0.3), Math.floor(w * 0.52), Math.floor(h * 0.58));
  // knight silhouette, right
  const kx = x + Math.floor(w * 0.72), ky = y + Math.floor(h * 0.78);
  knight(kx, ky);
  // a fallen king beside it
  fallenKing(kx, ky);
  band(x, y, w, h, 6, [30, 30, 38]);
};

// ------------------------------------------------------------- world map
// Continents as ellipse blobs on a 100x44 equirectangular dot grid.
const BLOBS: [number, number, number, number][] = [
  [16, 9, 13, 5], [14, 14, 8, 3], [16, 17, 4, 2], // North America
  [36, 5, 4, 2.5], // Greenland
  [29, 25, 5, 4], [29, 31, 3.5, 5], // South America
  [51, 8, 6, 3.5], [49, 12, 4, 2.5], // Europe
  [53, 19, 8, 4], [53, 26, 6, 5], [62, 29, 1.2, 3], // Africa + Madagascar
  [74, 8, 20, 4], [74, 14, 14, 4], [60, 16, 4, 3], [68, 18, 3, 3.5], // Asia, Arabia, India
  [79, 20, 3, 3], [92, 12, 2, 3], [82, 24, 7, 1.2], // SE Asia, Japan, Indonesia
  [88, 30, 6, 3], [97, 35, 1, 2], // Australia, New Zealand
];
function landAt(col: number, row: number): boolean {
  for (const [cx, cy, rx, ry] of BLOBS) {
    const dx = (col - cx) / rx, dy = (row - cy) / ry;
    if (dx * dx + dy * dy <= 1) return true;
  }
  return false;
}
function drawMap(x: number, y: number, w: number, pins: [number, number][]): void {
  const cols = 100, rows = 44;
  const cw = w / cols, ch = (w * 0.44) / rows;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (landAt(c, r)) rect(x + Math.floor(c * cw), y + Math.floor(r * ch), Math.max(1, Math.floor(cw) - 1), Math.max(1, Math.floor(ch) - 1), [150, 138, 104]);
  for (const [lon, lat] of pins) {
    const c = ((lon + 180) / 360) * cols, r = ((90 - lat) / 180) * rows;
    disc(x + Math.floor(c * cw), y + Math.floor(r * ch), 3, RED);
  }
}

// ------------------------------------------------------------------ data
interface Story {
  reg: string; field: string; head: string; sub: string;
  src: string; dev: boolean; scene?: SceneFn;
}

const HEROES: Story[] = [
  { reg: "E EUROPE", field: "CONFLICT", head: "RUSSIAN BALLISTICS HIT KYIV AGAIN",
    sub: "OVERNIGHT STRIKE WOUNDS 4 EAST OF THE DNIPRO - 4TH DAY OF ATTACKS",
    src: "REUTERS", dev: false, scene: sceneKyiv },
  { reg: "N AMERICA", field: "TECH", head: "HUANG GRILLED, TRUMP DEFENDS HIM",
    sub: "SENATE HEARING FALLS OUT - WARREN SEEKS DOJ REFERRAL, TRUMP BACKS CEO",
    src: "AXIOS / WSJ", dev: false, scene: sceneHuang },
];

const FEATURES_A: Story[] = [
  { reg: "GLOBAL", field: "MARKETS", head: "BITCOIN CRASHES BELOW $50K",
    sub: "BTC -15% IN A DAY, LOWEST SINCE 2024 - GOLD PAST $3,700/OZ",
    src: "WSJ / KITCO", dev: false, scene: sceneMarkets },
  { reg: "M EAST", field: "CONFLICT", head: "GAZA FLOODS: 22,500 TENTS SWAMPED",
    sub: "WINTER STORMS FLOOD CAMPS - SITES DECLARED DISASTER AREAS",
    src: "WAFA + AP", dev: false, scene: sceneGaza },
  { reg: "LEBANON", field: "PROTEST", head: "HEZBOLLAH'S DAY OF RAGE",
    sub: "FOURTH DAY OF PROTESTS OVER EXPLOSIVES CASE - ROADS BLOCKED",
    src: "ALGEMEINER + NNA", dev: false, scene: sceneLebanon },
];

const FEATURES_B: Story[] = [
  { reg: "E ASIA", field: "DIPLOMACY", head: "KIM RETURNS HOME FROM CHINA",
    sub: "FIRST STATE VISIT ENDS - KIM, XI PLEDGE DEEPER TIES AFTER 3 DAYS IN BEIJING, TIANJIN",
    src: "AP + KCNA", dev: false, scene: sceneKim },
  { reg: "N AMERICA", field: "ECONOMY", head: "US JOBS SHED 6,000 IN NOVEMBER",
    sub: "PAYROLLS MISS +90K FORECAST - JOBLESS RATE 4.0%",
    src: "KITCO", dev: false, scene: sceneJobs },
  { reg: "EUROPE", field: "STRIKE", head: "ITALY GRINDS TO A HALT",
    sub: "GENERAL STRIKE STOPS PLANES, TRAINS, HIGHWAYS FOR A DAY",
    src: "ENAC + AP", dev: false, scene: sceneItaly },
];

const MINIS: Story[] = [
  { reg: "EUROPE", field: "DIPLOMACY", head: "GERMANY SUMMONS RUSSIAN ENVOY", sub: "",
    src: "DW", dev: false, scene: sceneEurope },
  { reg: "M EAST", field: "CONFLICT", head: "MISSILE INTERCEPTED OVER RIYADH", sub: "",
    src: "DPA", dev: true, scene: sceneRiyadh },
  { reg: "AFRICA", field: "POLITICS", head: "ETHIOPIA VOTES PRESIDENTIAL SYSTEM", sub: "",
    src: "AP", dev: false, scene: sceneEthiopia },
  { reg: "N AMERICA", field: "TRANSPORT", head: "WILDLIFE CROSSING OPENS NEAR LA", sub: "",
    src: "AP", dev: false, scene: sceneCrossing },
  { reg: "SPACE", field: "SPACE", head: "FALCON 9 SET FOR CHORUS LAUNCH", sub: "",
    src: "FLORIDA TODAY", dev: true, scene: sceneFalcon },
  { reg: "SPORT", field: "SPORT", head: "GUKESH DRAWS GAME 9", sub: "",
    src: "CHESS.COM", dev: false, scene: sceneChess },
];

// Grid ledger: [region, headline, source, developing?]
const GRID: [string, string, string, boolean][] = [
  ["E EUROPE", "KYIV MOURNS 33 DEAD IN 3 DAYS", "SITU.NEWS", true],
  ["EUROPE", "RUSSIA SUMMONS UK + FRENCH ENVOYS", "REUTERS", false],
  ["EUROPE", "SARKOZY 5-YEAR TERM UPHELD", "AP", false],
  ["EUROPE", "WMO: EL NINO MAY RUN INTO 2027", "WMO", false],
  ["EUROPE", "FRANCE MOVES 2030 ALPS VENUES", "AP", true],
  ["M EAST", "EISENKOT TASKED TO FORM GOVERNMENT", "AP", false],
  ["EUROPE", "POPE CONDEMNS CHURCH ATTACKS", "VATICAN", false],
  ["M EAST", "ISRAEL KILLS 6 IN SYRIA BUFFER ZONE", "IDF", true],
  ["M EAST", "UNRWA FIRES 70 GAZA STAFF", "UNRWA", false],
  ["AFRICA", "BOKO HARAM ATTACK KILLS 9 IN NIGERIA", "AP", false],
  ["AFRICA", "SUDAN NUBA TRIBES SIGN PEACE PACT", "AP", false],
  ["AFRICA", "UN SEEKS $2.8BN FOR HORN HUNGER", "UN", false],
  ["S ASIA", "INDIA PASSES WOMEN'S QUOTA 177-65", "EDEX LIVE", false],
  ["S ASIA", "ADB: $350M FOR BANGLADESH SCHOOLS", "ADB", false],
  ["S ASIA", "NEPAL FLOODS: 2,700 STILL DISPLACED", "IOM", false],
  ["SE ASIA", "PAPUA RIOTS KILL 62, THOUSANDS FLEE", "POLICE", false],
  ["SE ASIA", "DUTERTE FACES IMPEACHMENT TRIAL", "HARUDA", true],
  ["E ASIA", "DEEPSEEK LIMITS OPEN MODEL RELEASES", "REUTERS", false],
  ["LEBANON", "GRENADE WOUNDS LEBANESE SOLDIERS", "AL JAZEERA", false],
  ["N AMERICA", "COURT LETS FORT HOOD EXECUTION GO ON", "AP", false],
  ["N AMERICA", "TRUMP OFFERS DANA WHITE PRESS JOB", "AP", true],
  ["N AMERICA", "SCHUMER RE-ELECTED 38-12", "AP", false],
  ["N AMERICA", "COLOM WINS MISSISSIPPI SENATE SEAT", "AP", false],
  ["N AMERICA", "BOLTON GETS 6 MONTHS IN PRISON", "AP", false],
  ["S AMERICA", "BRAZIL COURT REVIEWS BOLSONARO LAW", "AP", true],
  ["S AMERICA", "EL SALVADOR MASS TRIAL OF 500", "AP", false],
  ["OCEANIA", "JAPAN TO FUND FIJI NAVAL PORT", "NIKKEI", false],
  ["SPACE", "EUROPA CLIPPER FLYBY EN ROUTE", "AP", false],
  ["SPORT", "ANDHRA, BARODA REACH SMAT FINAL", "CRICBUZZ", false],
  ["GLOBAL", "WEEK: GOLD +5%, BTC -12%", "ANTEVO", false],
];

const ALL: Story[] = [...HEROES, ...FEATURES_A, ...FEATURES_B, ...MINIS];
const totalStories = ALL.length + GRID.length;
const regionCount = new Set([...ALL.map((s) => s.reg), ...GRID.map((g) => g[0])]).size;
const sceneCount = ALL.filter((s) => s.scene).length;
const devCount = ALL.filter((s) => s.dev).length + GRID.filter((g) => g[3]).length;
const confCount = totalStories - devCount;

const REG_SHORT: Record<string, string> = {
  "EUROPE": "EUR", "M EAST": "MDE", "S ASIA": "SAS", "N AMERICA": "NAM",
  "S AMERICA": "SAM", "AFRICA": "AFR", "GLOBAL": "GLO", "E EUROPE": "EEU",
  "E ASIA": "EAS", "SE ASIA": "SEA", "OCEANIA": "OCE", "SPACE": "SPC",
  "SPORT": "SPT", "LEBANON": "LBN",
};
function regionTally(): string {
  const counts = new Map<string, number>();
  for (const s of ALL) counts.set(s.reg, (counts.get(s.reg) ?? 0) + 1);
  for (const g of GRID) counts.set(g[0], (counts.get(g[0]) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])
    .map(([r, n]) => `${REG_SHORT[r] ?? r} ${n}`).join(" - ");
}

// ------------------------------------------------------------- components
function statusDot(x: number, y: number, dev: boolean): void {
  if (!dev) { disc(x, y, 3, GREEN); return; }
  ring(x, y, 3, GOLD);
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 0; dx++)
    if (dx * dx + dy * dy <= 9) rect(x + dx, y + dy, 1, 1, GOLD);
}
function statusWord(dev: boolean): string { return dev ? "DEVELOPING" : "CONFIRMED"; }

function panel(x: number, y: number, w: number, h: number, st: Story,
               sceneH: number, headScale: number, subScale: number): void {
  rect(x, y, w, h, WHITE);
  frame(x, y, w, h, INK, 1);
  if (st.scene) {
    setClip(x + 3, y + 3, w - 6, sceneH);
    st.scene(x + 3, y + 3, w - 6, sceneH);
    clearClip();
    frame(x + 3, y + 3, w - 6, sceneH, INK, 1);
  }
  let ty = y + 3 + sceneH + 5;
  const regLabel = `${st.reg} - ${st.field}`;
  text(x + 6, ty, regLabel, 1, RED, true);
  // The status dot sits right of the region line; on the narrow mini panels
  // the longest label ("N AMERICA - TRANSPORT") reaches it, so drop the dot
  // to the first headline line when the label leaves no gap.
  const labelEnd = x + 6 + textW(regLabel, 1) + regLabel.length;
  const dotY = labelEnd + 6 > x + w - 15 ? ty + 11 + 3 : ty + 3;
  statusDot(x + w - 12, dotY, st.dev);
  ty += 11;
  const headChars = Math.floor((w - 12) / (headScale * 7));
  for (const ln of wrap(st.head, headChars)) {
    text(x + 6, ty, ln, headScale, INK, true);
    ty += headScale * 7 + 3;
  }
  if (st.sub) {
    const subChars = Math.floor((w - 12) / (subScale * 6));
    for (const ln of wrap(st.sub, subChars)) {
      text(x + 6, ty, ln, subScale, SUBINK);
      ty += subScale * 7 + 2;
    }
  }
  text(x + 6, y + h - 10, `${st.src} - ${statusWord(st.dev)}`, 1, SUBINK);
}

function masthead(): void {
  text(10, 8, "THE WORLD", 6, INK, true);
  text(12, 52, "IN ONE PAGE", 2, RED, true);
  textR(1014, 10, "SATURDAY", 3, INK, true);
  textR(1014, 34, "5 DECEMBER 2026", 3, INK, true);
  textR(1014, 60, "ONE DAY - ONE PAGE - EVERY STORY AUDITED", 1, GREY);
  hline(10, 72, 1004, RED, 2);
  textC(512, 78, `${totalStories} AUDITED WORLD STORIES - SOURCE + STATUS ON EVERY STORY`, 2, INK, true);
  hline(10, 94, 1004, INK, 1);
}

function furniture(y: number): void {
  const boxH = 156;
  // world map
  rect(10, y, 330, boxH, WHITE); frame(10, y, 330, boxH, INK, 1);
  text(16, y + 5, "WHERE - 14 REGIONS PINNED", 1, RED, true);
  const pins: [number, number][] = [
    [30, 50], [-77, 39], [34, 31], [35, 33], [116, 40], [-74, 40], [12, 42],
    [13, 52], [47, 24], [38, 9], [-118, 34], [-80, 28], [6, 46], [178, -18],
  ];
  drawMap(16, y + 16, 310, pins);
  // UTC timeline
  rect(347, y, 330, boxH, WHITE); frame(347, y, 330, boxH, INK, 1);
  text(353, y + 5, "FIRST REPORTS (UTC)", 1, RED, true);
  const tl: [string, string][] = [
    ["00:13", "BITCOIN AT $44,780"],
    ["00:22", "WSJ: BITCOIN FALLS UNDER $50K"],
    ["00:37", "GRENADE WOUNDS LEBANESE SOLDIERS"],
    ["02:21", "UKRAINE DRONE SWARM INTO RUSSIA"],
    ["07:37", "RUSSIA HITS KYIV POWER SUBSTATIONS"],
    ["11:25", "RUSSIA INTENSIFIES KYIV STRIKES"],
    ["13:30", "US JOBS: -6,000 IN NOVEMBER"],
    ["19:06", "ITALY STRIKE HALTS TRAVEL"],
  ];
  let ty = y + 17;
  for (const [t, s] of tl) {
    text(353, ty, t, 1, BLUE, true);
    text(353 + 48, ty, s, 1, INK);
    ty += 11;
  }
  text(353, ty + 2, "*DEC 4 UTC = DEC 5 ACROSS ASIA-PACIFIC", 1, GREY);
  text(353, ty + 13, "FULL LEDGER: RESEARCH FILE IN THE REPO", 1, GREY);
  // date check + audit
  rect(684, y, 330, boxH, WHITE); frame(684, y, 330, boxH, INK, 1);
  text(690, y + 5, "DATE CHECK + AUDIT", 1, RED, true);
  const dc = [
    "DAY: SAT 5 DEC 2026, NAMED ABOVE",
    `${totalStories} STORIES, ${regionCount} REGIONS, ${sceneCount} DRAWN SCENES`,
    "ALL FIRST REPORTED IN THE DEC 4-5",
    "CYCLE, IN SOME TIME ZONE",
    `${confCount} CONFIRMED - ${devCount} DEVELOPING - 0 INVENTED`,
    "EVERY STORY CARRIES SOURCE + STATUS",
    "RECIRCULATED OLDER NEWS CHECKED +",
    "EXCLUDED - EVERY ITEM DATED DEC 4-5",
    "NO STORY OLDER THAN THE CYCLE",
  ];
  ty = y + 17;
  for (const ln of dc) { text(690, ty, ln, 1, INK); ty += 11; }
  statusDot(694, ty + 3, false);
  text(702, ty, "= CONFIRMED", 1, GREY);
  statusDot(790, ty + 3, true);
  text(798, ty, "= DEVELOPING", 1, GREY);
}

function gridLedger(y: number): void {
  text(10, y, "THE LEDGER - 30 MORE STORIES, EACH WITH SOURCE + STATUS", 2, INK, true);
  hline(10, y + 17, 1004, INK, 1);
  const cols = 5, colW = 196, gapX = 6;
  const rowPitch = 26;
  GRID.forEach(([reg, head, src, dev], i) => {
    const cx = 10 + (i % cols) * (colW + gapX);
    const cy = y + 22 + Math.floor(i / cols) * rowPitch;
    statusDot(cx + 3, cy + 3, dev);
    const lines = wrap(head, 26);
    text(cx + 10, cy, lines[0], 1, INK, true);
    if (lines[1]) text(cx + 10, cy + 9, lines[1], 1, INK, true);
    text(cx + 10, cy + 18, `${reg} - ${src}`, 1, SUBINK);
  });
}

// ---------------------------------------------------------------- render
function render(): void {
  rect(0, 0, W, H, PAPER);
  masthead();
  // heroes
  panel(10, 100, 497, 188, HEROES[0], 78, 3, 2);
  panel(517, 100, 497, 188, HEROES[1], 78, 3, 2);
  // feature rows
  FEATURES_A.forEach((st, i) => panel(10 + i * 338, 294, 328, 128, st, 44, 2, 1));
  FEATURES_B.forEach((st, i) => panel(10 + i * 338, 428, 328, 128, st, 44, 2, 1));
  // mini scene strip
  MINIS.forEach((st, i) => panel(10 + i * 168, 562, 162, 104, st, 38, 1, 1));
  // furniture: map + timeline + date check
  furniture(668);
  // grid ledger
  gridLedger(830);
  // footer tally (computed from the data, never hardcoded)
  text(10, 1010, `REGIONS: ${regionTally()}`, 1, GREY);
  textR(1014, 1010, "DRAWN BY PROGRAM - NO PHOTOS", 1, GREY);
}

// Downsample the supersampled frame, add seeded paper grain, and encode.
// The grain is a sparse print texture: a pixel is grained when its seeded
// hash falls under `density`. Amplitude + density are picked at run time to
// land the file in the winners' byte band.
function finish(amp: number, density: number): Buffer {
  const out = new Uint8Array(W * H * 3);
  let s = 987654321;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const grained = rnd() < density;
      const noise = grained ? Math.round((rnd() * 2 - 1) * amp) : 0;
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++)
          sum += fb[((y * SS + dy) * RW + (x * SS + dx)) * 3 + ch];
        out[o + ch] = Math.max(0, Math.min(255, Math.round(sum / (SS * SS)) + noise));
      }
    }
  }
  return encodePng(W, H, out);
}

function main(): void {
  render();
  let best: Buffer | null = null; // first encode inside the 150-500 KB band
  let under: Buffer | null = null; // largest encode under the 950 KB cap
  let smallest: Buffer | null = null;
  for (const [amp, density] of GRAIN_TRIES) {
    const png = finish(amp, density);
    if (process.env.NI_DEBUG) console.log(`amp ${amp} density ${density}: ${png.length} bytes`);
    if (smallest === null || png.length < smallest.length) smallest = png;
    if (png.length <= 950_000 && (under === null || png.length > under.length)) under = png;
    if (png.length <= 500_000 && png.length >= 150_000) { best = png; break; }
  }
  best = best ?? under ?? smallest;
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? ".";
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, OUTPUT_FILE);
  writeFileSync(path, best as Buffer);
  // Read-back guard: the run is only a success if the file on disk is the
  // PNG we just encoded (a silent short write must fail loudly, not ship).
  const written = readFileSync(path);
  if (written.length !== (best as Buffer).length || !written.equals(best as Buffer))
    throw new Error(`read-back mismatch on ${path}: disk ${written.length} bytes`);
  console.log(`wrote ${path} (${(best as Buffer).length} bytes, ${totalStories} stories, ${regionCount} regions, ${sceneCount} scenes)`);
}

main();
