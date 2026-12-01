// Plane Text: generate the app icons.
//
//   npm run icons
//
// The mark is a camera in the Maybe house style (Maybe Rain, Maybe Christmas):
// a rounded tile holding a 5 x 5 grid of rounded cells, 64 wide on an 80 pitch
// in a 512 box, so 16 between cells. The tile, frame and empty cell are the
// house colours; the camera has its own, one per part. The SVG markup matches
// the Maybe favicons, so app/icon.svg opens in the Maybe Icons editor. Edit
// GRID below, or redraw there and copy the grid back.
//
// Drawn from one grid so the SVG and the PNGs cannot drift apart.
//
// PNGs exist because iOS ignores manifest icons and wants an apple-touch-icon,
// and because a maskable icon needs its own art with the safe zone honoured
// (content inside the central 80% circle, background full bleed). They use the
// dark theme, like the app. The SVG carries both and follows the system.
//
// The Tauri builds take theirs from these: `npm run icons:native`. Android
// masks harder than the web (a 66dp circle in a 108dp layer), so its
// foreground is the same full-bleed art with a smaller grid.
//
// No dependencies: zlib and a CRC table are enough for an 8-bit RGBA PNG.

import assert from 'node:assert';
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'app');

const GRID = [
  'e      topSh top   e    btn  ', // viewfinder hump, red shutter button
  'topSh  top   top   top  flash', // silver top plate, gold flash
  'body   ring  ring  ring body ',
  'bodySh ring  glass ring body ', // lens barrel around the glass
  'bodySh ring  ring  ring body ',
].flatMap((row) => row.trim().split(/\s+/));

// name: [light, dark]. Light falls from the top right, shade sits bottom left.
const COLOURS = {
  e: ['#E2E5DE', '#141C29'],
  top: ['#A4ABB7', '#C9CFD9'],
  topSh: ['#8A92A0', '#A7AEBB'],
  body: ['#4A505C', '#6F7786'],
  bodySh: ['#393E48', '#596070'],
  ring: ['#1B2A5E', '#213A80'],
  glass: ['#2F6FE4', '#4A8CFF'],
  flash: ['#E9A100', '#FFD700'],
  btn: ['#C4372E', '#D8463A'],
};
const E_STROKE = ['rgba(0,0,0,0.06)', 'rgba(150,180,225,0.10)'];
const TILE = ['#EDEFEA', '#000000'];
const FAVICON_DARK_TILE = '#0B0E13';
const FRAME = ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.08)'];
const DARK = 1;

assert(GRID.length === 25 && GRID.every((k) => COLOURS[k]), 'GRID must be 5 x 5 names from COLOURS');

const cellXY = (i) => [64 + (i % 5) * 80, 64 + Math.floor(i / 5) * 80];

function svg() {
  const names = [...new Set(GRID)];
  const vars = (m) => names.map((k) => `--${k}:${COLOURS[k][m]};` + (k === 'e' ? ` --e-s:${E_STROKE[m]};` : '')).join(' ');
  const classes = names.map((k) => (k === 'e'
    ? '.e{fill:var(--e);stroke:var(--e-s);stroke-width:1.5}' : `.${k}{fill:var(--${k})}`)).join('\n');
  const cells = GRID.map((k, i) => {
    const [x, y] = cellXY(i);
    return `<rect class="${k}" x="${x}" y="${y}" width="64" height="64" rx="13"/>`;
  }).join('\n');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Plane Text">\n<title>Plane Text</title>\n<style>\n'
    + `svg{ --tile:${TILE[0]}; --frame:${FRAME[0]}; ${vars(0)} }\n`
    + `@media (prefers-color-scheme:dark){ svg{ --tile:${FAVICON_DARK_TILE}; --frame:${FRAME[1]}; ${vars(1)} } }\n`
    + `.tile{fill:var(--tile)} .frame{fill:none;stroke:var(--frame);stroke-width:2}\n${classes}\n</style>\n`
    + '<rect class="tile" x="4" y="4" width="504" height="504" rx="112"/>\n<rect class="frame" x="5" y="5" width="502" height="502" rx="111"/>\n'
    + `${cells}\n</svg>\n`;
}

// --- raster -----------------------------------------------------------------

// '#RRGGBB' or 'rgba(r,g,b,a)' to [r, g, b, a], colour 0..255, alpha 0..1.
function rgba(c) {
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1);
  return c.match(/[\d.]+/g).map(Number);
}

// Rounded rectangles in the 512 box: [x, y, w, h, radius, fill, stroke, strokeWidth].
// scale 1 is the tile. Below 1 there are no baked corners: the background is
// full bleed and the grid shrinks about the centre for the OS to mask. A grid
// corner sits 0.52 * scale of the width from the centre.
function shapes(s) {
  const at = (v) => 256 + (v - 256) * s;
  const cells = GRID.map((k, i) => {
    const [x, y] = cellXY(i);
    return [at(x), at(y), 64 * s, 64 * s, 13 * s, COLOURS[k][DARK], k === 'e' ? E_STROKE[DARK] : null, 1.5 * s];
  });
  return s < 1
    ? [[0, 0, 512, 512, 0, TILE[DARK]], ...cells]
    : [[4, 4, 504, 504, 112, TILE[DARK]], [5, 5, 502, 502, 111, null, FRAME[DARK], 2], ...cells];
}

const inside = (px, py, x, y, w, h, r) => {
  const dx = Math.max(x + r - px, px - (x + w - r), 0);
  const dy = Math.max(y + r - py, py - (y + h - r), 0);
  return dx * dx + dy * dy <= r * r;
};

function raster(size, scale = 1) {
  const SS = 4; // samples per pixel, each way
  const k = 512 / size;
  const px = new Float64Array(size * size * 4); // premultiplied
  const over = (test, x0, y0, x1, y1, [r, g, b, a]) => {
    for (let j = Math.max(0, Math.floor(y0 / k)); j < Math.min(size, Math.ceil(y1 / k)); j++) {
      for (let i = Math.max(0, Math.floor(x0 / k)); i < Math.min(size, Math.ceil(x1 / k)); i++) {
        let n = 0;
        for (let v = 0; v < SS; v++) {
          for (let u = 0; u < SS; u++) if (test((i + (u + 0.5) / SS) * k, (j + (v + 0.5) / SS) * k)) n++;
        }
        if (!n) continue;
        const sa = a * n / (SS * SS);
        const o = (j * size + i) * 4;
        px[o] = r * sa + px[o] * (1 - sa);
        px[o + 1] = g * sa + px[o + 1] * (1 - sa);
        px[o + 2] = b * sa + px[o + 2] * (1 - sa);
        px[o + 3] = sa + px[o + 3] * (1 - sa);
      }
    }
  };
  for (const [x, y, w, h, r, fill, stroke, sw] of shapes(scale)) {
    if (fill) over((p, q) => inside(p, q, x, y, w, h, r), x, y, x + w, y + h, rgba(fill));
    if (stroke) {
      const d = sw / 2; // stroke straddles the edge, as in SVG
      over((p, q) => inside(p, q, x - d, y - d, w + sw, h + sw, r + d) && !inside(p, q, x + d, y + d, w - sw, h - sw, r - d),
        x - d, y - d, x + w + d, y + h + d, rgba(stroke));
    }
  }
  const out = Buffer.alloc(size * size * 4);
  for (let o = 0; o < px.length; o += 4) {
    const a = px[o + 3];
    if (!a) continue;
    out[o] = Math.round(px[o] / a);
    out[o + 1] = Math.round(px[o + 1] / a);
    out[o + 2] = Math.round(px[o + 2] / a);
    out[o + 3] = Math.round(a * 255);
  }
  return png(size, size, out);
}

// --- minimal PNG ------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(w, h, rgbaBytes) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // truecolour with alpha
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter: none
    rgbaBytes.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- write ------------------------------------------------------------------

const files = [
  ['icon.svg', Buffer.from(svg(), 'utf8')],
  ['icon-192.png', raster(192)],
  ['icon-512.png', raster(512)],
  // 0.76: inside the web's 80% safe circle, same as the Maybe icons.
  ['icon-maskable-512.png', raster(512, 0.76)],
  // 0.58: inside Android's 61% safe circle. Source only, for `tauri icon`.
  ['../src-tauri/icons/android-fg.png', raster(512, 0.58)],
];

for (const [name, buf] of files) {
  writeFileSync(path.join(OUT, name), buf);
  console.log(`${path.relative(ROOT, path.join(OUT, name))}: ${buf.length} bytes`);
}
