import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

// Melody in Frame — Melody No. 376
// Renders the 1024x1024 entry.png with a hand-written PNG encoder.
// Dependency-free, deterministic, no network, no randomness.

// ---------- canvas ----------
const W = 1024;
const H = 1024;
const img = new Uint8ClampedArray(W * H * 4);

const NAVY_TOP = "#0C1130";
const NAVY_BOTTOM = "#131A44";
const GOLD = "#F2C230";
const LIGHT_GOLD = "#F7D774";
const WHITE = "#FFFFFF";
const MUTED = "#9AA3C7";
const STAFF = "#8A93B8";
const DARK = "#0C1130";

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPx(x: number, y: number, r: number, g: number, b: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  img[i] = r;
  img[i + 1] = g;
  img[i + 2] = b;
  img[i + 3] = 255;
}

function fillRect(x: number, y: number, w: number, h: number, color: string): void {
  const [r, g, b] = hexRgb(color);
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 4;
      img[i] = r;
      img[i + 1] = g;
      img[i + 2] = b;
      img[i + 3] = 255;
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, color: string): void {
  for (let dy = -ry; dy <= ry; dy++) {
    const t = 1 - (dy * dy) / (ry * ry);
    if (t < 0) continue;
    const dx = Math.round(rx * Math.sqrt(t));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, color);
  }
}

// Filled ellipse rotated by deg (negative = counter-clockwise tilt, like a note head).
function fillRotatedEllipse(cx: number, cy: number, rx: number, ry: number, deg: number, color: string): void {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const [r, g, b] = hexRgb(color);
  const R = Math.ceil(Math.max(rx, ry)) + 1;
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      if ((u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1) {
        setPx(cx + dx, cy + dy, r, g, b);
      }
    }
  }
}

function fillPolygon(pts: Array<[number, number]>, color: string): void {
  const [r, g, b] = hexRgb(color);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, py] of pts) {
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.ceil(xs[k]);
      const x1 = Math.floor(xs[k + 1]);
      for (let x = x0; x <= x1; x++) setPx(x, y, r, g, b);
    }
  }
}

function drawLine(x0: number, y0: number, x1: number, y1: number, thick: number, color: string): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const steps = Math.ceil(len);
  const half = Math.floor(thick / 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillRect(Math.round(x0 + dx * t) - half, Math.round(y0 + dy * t) - half, thick, thick, color);
  }
}

function drawEllipseOutline(cx: number, cy: number, rx: number, ry: number, thick: number, color: string): void {
  const steps = 64;
  let px = cx + rx;
  let py = cy;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    drawLine(px, py, x, y, thick, color);
    px = x;
    py = y;
  }
}

// Join consecutive points with thick drawLine segments.
function drawPolyline(pts: Array<[number, number]>, thick: number, color: string): void {
  for (let i = 1; i < pts.length; i++) {
    drawLine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], thick, color);
  }
}

// Spiral outline: parametric ellipse whose radii shrink from (rx0, ry0) to
// (rx1, ry1) over `turns` turns, sampled with drawLine segments.
function drawSpiral(
  cx: number,
  cy: number,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number,
  turns: number,
  thick: number,
  color: string,
): void {
  const steps = 64;
  let px = cx + rx0;
  let py = cy;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    const rx = rx0 + (rx1 - rx0) * t;
    const ry = ry0 + (ry1 - ry0) * t;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    drawLine(px, py, x, y, thick, color);
    px = x;
    py = y;
  }
}

function insideRoundRect(px: number, py: number, x: number, y: number, w: number, h: number, r: number): boolean {
  if (px < x || py < y || px >= x + w || py >= y + h) return false;
  const cx = Math.max(x + r, Math.min(px, x + w - r));
  const cy = Math.max(y + r, Math.min(py, y + h - r));
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

function fillRoundRect(x: number, y: number, w: number, h: number, r: number, color: string): void {
  const [cr, cg, cb] = hexRgb(color);
  for (let yy = Math.round(y); yy < Math.round(y + h); yy++) {
    for (let xx = Math.round(x); xx < Math.round(x + w); xx++) {
      if (insideRoundRect(xx, yy, x, y, w, h, r)) setPx(xx, yy, cr, cg, cb);
    }
  }
}

function strokeRoundRect(x: number, y: number, w: number, h: number, r: number, thick: number, color: string): void {
  const [cr, cg, cb] = hexRgb(color);
  for (let yy = Math.round(y); yy < Math.round(y + h); yy++) {
    for (let xx = Math.round(x); xx < Math.round(x + w); xx++) {
      if (
        insideRoundRect(xx, yy, x, y, w, h, r) &&
        !insideRoundRect(xx, yy, x + thick, y + thick, w - thick * 2, h - thick * 2, Math.max(1, r - thick))
      ) {
        setPx(xx, yy, cr, cg, cb);
      }
    }
  }
}

// ---------- 5x7 bitmap font ----------
const FONT: Record<string, string[]> = {
  "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  "I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  "J": ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "a": ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  "b": ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  "c": ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
  "d": ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  "e": ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  "f": ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  "g": ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  "h": ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  "i": ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  "j": ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  "k": ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  "l": ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  "m": ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  "n": ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  "o": ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  "p": ["00000", "00000", "11110", "10001", "11110", "10000", "10000"],
  "q": ["00000", "00000", "01111", "10001", "01111", "00001", "00001"],
  "r": ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
  "s": ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  "t": ["01000", "01000", "11100", "01000", "01000", "01000", "00110"],
  "u": ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  "v": ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  "w": ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  "x": ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  "y": ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  "z": ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "$": ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "•": ["00000", "00000", "00000", "01100", "01100", "00000", "00000"],
  "—": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "…": ["00000", "00000", "00000", "00000", "00000", "10101", "10101"],
};

const BLANK: string[] = ["00000", "00000", "00000", "00000", "00000", "00000", "00000"];

function glyphFor(ch: string): string[] {
  return FONT[ch] ?? BLANK;
}

// tracking = gap in px between glyph cells (default = scale). Negative tightens.
function textWidth(text: string, scale: number, tracking?: number): number {
  if (text.length === 0) return 0;
  const gap = tracking ?? scale;
  return text.length * (5 * scale + gap) - gap;
}

function fitScale(text: string, maxW: number, start: number, tracking?: number): number {
  let s = start;
  while (s > 1 && textWidth(text, s, tracking) > maxW) s--;
  return s;
}

function drawText(
  text: string,
  x: number,
  y: number,
  color: string,
  scale: number,
  align: "left" | "center" | "right" = "left",
  bold = false,
  tracking?: number,
): void {
  const gap = tracking ?? scale;
  const adv = 5 * scale + gap;
  const w = text.length * adv - gap;
  let sx = x;
  if (align === "center") sx = x - w / 2;
  if (align === "right") sx = x - w;
  const [r, g, b] = hexRgb(color);
  for (let ci = 0; ci < text.length; ci++) {
    const glyph = glyphFor(text[ci]);
    const gx = Math.round(sx + ci * adv);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === "1") {
          for (let py = 0; py < scale; py++) {
            for (let px = 0; px < scale; px++) {
              setPx(gx + col * scale + px, y + row * scale + py, r, g, b);
              if (bold) setPx(gx + col * scale + px + 1, y + row * scale + py, r, g, b);
            }
          }
        }
      }
    }
  }
}

// ---------- melody data (verified: Melody No. 376, keccak-256 of the Agent ID wallet) ----------
// Pitch: diatonic step from E4 (bottom line) = 0, one step = 15px up, y = 420 - step * 15.
const NOTES: Array<{ name: string; step: number; y: number; beats: number; label: string }> = [
  { name: "D4", step: -1, y: 435, beats: 1, label: "1 beat" },
  { name: "A5", step: 10, y: 270, beats: 0.5, label: "1/2 beat" },
  { name: "E4", step: 0, y: 420, beats: 1, label: "1 beat" },
  { name: "E5", step: 7, y: 315, beats: 0.5, label: "1/2 beat" },
  { name: "D5", step: 6, y: 330, beats: 1, label: "1 beat" },
  { name: "C4", step: -2, y: 450, beats: 1, label: "1 beat" },
  { name: "G5", step: 9, y: 285, beats: 0.5, label: "1/2 beat" },
  { name: "A4", step: 3, y: 375, beats: 0.5, label: "1/2 beat" },
];

// ---------- background: vertical navy gradient ----------
{
  const [r0, g0, b0] = hexRgb(NAVY_TOP);
  const [r1, g1, b1] = hexRgb(NAVY_BOTTOM);
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = Math.round(r0 + (r1 - r0) * t);
    const g = Math.round(g0 + (g1 - g0) * t);
    const b = Math.round(b0 + (b1 - b0) * t);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      img[i] = r;
      img[i + 1] = g;
      img[i + 2] = b;
      img[i + 3] = 255;
    }
  }
}

// ---------- thin gold frame, 3px, inset 16px, 18px corner radius ----------
strokeRoundRect(16, 16, W - 32, H - 32, 18, 3, GOLD);

// ---------- header ----------
drawText("SYMPHONY • $OPUS • PRELUDE", 64, 54, GOLD, 3, "left", true);
drawText("YOUR MELODY", 64, 94, WHITE, 9, "left", true);
drawText("MELODY No.", 960, 54, GOLD, 3, "right", true);
drawText("376", 960, 84, GOLD, 15, "right", true);
fillRect(64, 205, 896, 3, GOLD);

// ---------- staff hero ----------
// 5 staff lines, y = 300, 330, 360, 390, 420, x 90-950.
for (const ly of [300, 330, 360, 390, 420]) {
  fillRect(90, ly, 860, 3, STAFF);
}

// Stylized gold treble clef at x ~100-150, y 250-500: an S-curved stroke with
// a top hook, a small upper curl, a spiral loop wrapping the G line (y = 390),
// and a tail sweeping down to a small upward hook. All strokes 3px gold.
// Tall, slightly S-curved vertical stroke, leaning gently.
drawPolyline(
  [
    [122, 250],
    [119, 280],
    [121, 315],
    [126, 350],
    [124, 390],
    [119, 425],
    [121, 455],
    [124, 478],
  ],
  3,
  GOLD,
);
// Top hook: the stroke's top curls right and down, ending near (140, 270).
drawPolyline(
  [
    [122, 250],
    [129, 250],
    [136, 256],
    [140, 264],
    [140, 270],
  ],
  3,
  GOLD,
);
// Small upper curl around y 315-360.
drawEllipseOutline(125, 337, 20, 23, 3, GOLD);
// Main spiral loop wrapping the G line (y = 390): x 100-150, y 355-425,
// with an inner turn spiraling inward.
drawEllipseOutline(125, 390, 25, 35, 3, GOLD);
drawSpiral(125, 390, 21, 30, 9, 13, 1.1, 3, GOLD);
// Tail: sweep down and curve left, ending in a small upward hook near (105, 500).
drawPolyline(
  [
    [124, 478],
    [119, 493],
    [110, 500],
    [104, 497],
    [103, 489],
  ],
  3,
  GOLD,
);

// 8 note columns, x centers evenly spaced from 200 to 920.
for (let i = 0; i < NOTES.length; i++) {
  const note = NOTES[i];
  const cx = Math.round(200 + (i * (920 - 200)) / 7);
  const cy = note.y;

  // Ledger lines only for notes outside the staff: C4 (y 450) and A5 (y 270).
  if (note.name === "C4" || note.name === "A5") {
    fillRect(cx - 28, cy - 1, 56, 3, STAFF);
  }

  // Note head: filled ellipse rx 17, ry 12, rotated -18 degrees, gold.
  fillRotatedEllipse(cx, cy, 17, 12, -18, GOLD);

  // Stem: 3px wide, 64px tall. Up (right of head) below the middle line (B4, step < 4),
  // down (left of head) otherwise. Quaver flag on 0.5-beat notes.
  const stemUp = note.step < 4;
  if (stemUp) {
    const sx = cx + 14;
    fillRect(sx - 1, cy - 64, 3, 64, GOLD);
    if (note.beats === 0.5) {
      fillPolygon(
        [
          [sx, cy - 64],
          [sx + 28, cy - 48],
          [sx + 12, cy - 28],
          [sx, cy - 40],
        ],
        GOLD,
      );
    }
  } else {
    const sx = cx - 14;
    fillRect(sx - 1, cy, 3, 64, GOLD);
    if (note.beats === 0.5) {
      fillPolygon(
        [
          [sx, cy + 64],
          [sx + 28, cy + 48],
          [sx + 12, cy + 28],
          [sx, cy + 40],
        ],
        GOLD,
      );
    }
  }

  // Labels under each note.
  drawText(note.name, cx, 495, WHITE, 5, "center", true);
  drawText(note.label, cx, 540, MUTED, 2, "center");
}

// ---------- rhythm strip ----------
drawText("RHYTHM", 64, 636, GOLD, 3, "left", true);
const RHYTHM_WIDTHS = [149, 75, 149, 75, 149, 149, 75, 75];
const RHYTHM_LABELS = ["1", "1/2", "1", "1/2", "1", "1", "1/2", "1/2"];
{
  let bx = 64;
  for (let i = 0; i < RHYTHM_WIDTHS.length; i++) {
    const w = RHYTHM_WIDTHS[i];
    const color = NOTES[i].beats === 1 ? GOLD : LIGHT_GOLD;
    fillRoundRect(bx, 662, w, 34, 8, color);
    drawText(RHYTHM_LABELS[i], bx + w / 2, 668, DARK, 3, "center", true);
    bx += w;
  }
}
drawText("6 beats • 2.7 seconds", 64, 706, MUTED, 2, "left");

// ---------- sequence line ----------
drawText("THE EIGHT NOTES", 512, 735, GOLD, 3, "center", true);
{
  const seq = "D4  A5  E4  E5  D5  C4  G5  A4";
  const s = fitScale(seq, 896, 6);
  drawText(seq, 512, 772, WHITE, s, "center", true);
}

// ---------- footer ----------
fillRect(64, 900, 896, 2, GOLD);
{
  const left = "Agent ID: fresha";
  const right = "symphony-opus.pages.dev";
  const center = "Prelude Pass #376 • BNB Smart Chain";
  drawText(left, 64, 928, WHITE, 2, "left");
  drawText(right, 960, 928, MUTED, 2, "right");
  // Center text sits in the gap between the left and right strings so nothing overlaps.
  const gapStart = 64 + textWidth(left, 2) + 16;
  const gapEnd = 960 - textWidth(right, 2) - 16;
  drawText(center, (gapStart + gapEnd) / 2, 928, WHITE, 2, "center", false, -1);
}
// 76 chars at scale 2 would be 910px wide — wider than the 896px content column —
// so tighten tracking by 1px (837px) to keep it inside the x 64-960 margins.
drawText("Melody from keccak-256 of the Agent ID wallet 0x5Fc1…35A9 • verified on-chain", 512, 955, MUTED, 2, "center", false, -1);

// ---------- PNG encoder (hand-written) ----------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0;
  raw.set(Buffer.from(img.subarray(y * W * 4, (y + 1) * W * 4)), y * (1 + W * 4) + 1);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type 6 = RGBA
ihdr[10] = 0; // compression
ihdr[11] = 0; // filter
ihdr[12] = 0; // interlace

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk("IHDR", ihdr),
  pngChunk("IDAT", deflateSync(raw, { level: 9 })),
  pngChunk("IEND", Buffer.alloc(0)),
]);

mkdirSync("/output", { recursive: true });
writeFileSync("/output/entry.png", png);
console.log(`entry.png 1024x1024 ${png.length} bytes`);
