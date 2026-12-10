import type { Spec, Field, T, RunCtx } from './types.ts';
import { imageField, formatField, canvas, bitmap, draw, need, out, each, convolve, blur, luma, hexRgb, rgbHex, rgbHsl, hslRgb, cover, contain, wrap, sans, mono, stem, typeFor, ext, encode } from './_img.ts';

type L = [string, string];
const range = (id: string, label: L, value: number, min: number, max: number, step = 1): Field => ({ id, label, kind: 'range', value, min, max, step });
const color = (id: string, label: L, value: string): Field => ({ id, label, kind: 'color', value });
const strength = range('amount', ['Kekuatan %', 'Strength %'], 100, 0, 100);

/** One image in, one processed image out. */
function filter(suffix: string, fields: Field[], apply: (x: OffscreenCanvasRenderingContext2D, w: number, h: number, v: Record<string, any>) => void | Promise<void>): Spec {
  return {
    browser: true,
    fields: [imageField(), ...fields, formatField],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const [c, x] = await draw(v.files[0], t);
      await apply(x, c.width, c.height, v);
      return { output: [await out(c, v.files[0], suffix, v.format)], rows: [[['Ukuran', 'Size'], `${c.width} × ${c.height}`]] };
    },
  };
}
const pixel = (suffix: string, fields: Field[], fn: (d: Uint8ClampedArray, i: number, v: Record<string, any>, px: number, py: number) => void) =>
  filter(suffix, fields, (x, w, h, v) => {
    const k = (v.amount ?? 100) / 100;
    each(x, w, h, (d, i, px, py) => {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      fn(d, i, v, px, py);
      if (k < 1) { d[i] = r + (d[i] - r) * k; d[i + 1] = g + (d[i + 1] - g) * k; d[i + 2] = b + (d[i + 2] - b) * k }
    });
  });

// Color vision deficiency matrices (Machado et al. 2009, severity 1.0) in linear RGB.
const cvd: Record<string, number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 };
const gam = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const linTable = Float32Array.from({ length: 256 }, (_, i) => lin(i));
export function simulate(r: number, g: number, b: number, kind: string) {
  const m = cvd[kind], R = linTable[r | 0], G = linTable[g | 0], B = linTable[b | 0];
  return [gam(m[0] * R + m[1] * G + m[2] * B), gam(m[3] * R + m[4] * G + m[5] * B), gam(m[6] * R + m[7] * G + m[8] * B)].map(v => Math.max(0, Math.min(255, v)));
}
const cvdField: Field = { id: 'kind', label: ['Jenis', 'Type'], kind: 'select', value: 'deuteranopia', options: [['protanopia', ['Protanopia (merah)', 'Protanopia (red)']], ['deuteranopia', ['Deuteranopia (hijau)', 'Deuteranopia (green)']], ['tritanopia', ['Tritanopia (biru)', 'Tritanopia (blue)']], ['achromatopsia', ['Akromatopsia (tanpa warna)', 'Achromatopsia (no color)']]] };

/** Median-cut palette from sampled pixels. */
export function palette(d: Uint8ClampedArray, count: number) {
  const px: number[][] = [];
  const step = Math.max(1, Math.floor(d.length / 4 / 40000));
  for (let i = 0; i < d.length; i += 4 * step) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
  let boxes = [px];
  while (boxes.length < count) {
    let best = -1, bi = 0, ch = 0;
    boxes.forEach((box, k) => { if (box.length < 2) return; for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const p of box) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c] } if (hi - lo > best) { best = hi - lo; bi = k; ch = c } } });
    if (best <= 0) break;
    const box = boxes[bi].sort((a, b) => a[ch] - b[ch]), mid = box.length >> 1;
    boxes.splice(bi, 1, box.slice(0, mid), box.slice(mid));
  }
  return boxes.filter(b => b.length).map(b => ({ rgb: [0, 1, 2].map(c => b.reduce((s, p) => s + p[c], 0) / b.length), share: b.length / px.length })).sort((a, b) => b.share - a.share);
}

async function images(files: File[], t: T) { return Promise.all(files.map(f => bitmap(f, t))) }
function layout(dir: string, list: ImageBitmap[], gap: number, cols: number, fit: string) {
  if (dir === 'vertical') { const w = fit === 'match' ? Math.min(...list.map(b => b.width)) : Math.max(...list.map(b => b.width)); const hs = list.map(b => fit === 'match' ? b.height * w / b.width : b.height); return { w, h: hs.reduce((a, b) => a + b, 0) + gap * (list.length - 1), at: list.map((b, i) => ({ x: fit === 'match' ? 0 : (w - b.width) / 2, y: hs.slice(0, i).reduce((a, b) => a + b, 0) + gap * i, w: fit === 'match' ? w : b.width, h: hs[i] })) } }
  if (dir === 'horizontal') { const h = fit === 'match' ? Math.min(...list.map(b => b.height)) : Math.max(...list.map(b => b.height)); const ws = list.map(b => fit === 'match' ? b.width * h / b.height : b.width); return { w: ws.reduce((a, b) => a + b, 0) + gap * (list.length - 1), h, at: list.map((b, i) => ({ x: ws.slice(0, i).reduce((a, b) => a + b, 0) + gap * i, y: fit === 'match' ? 0 : (h - b.height) / 2, w: ws[i], h: fit === 'match' ? h : b.height })) } }
  const cw = Math.max(...list.map(b => b.width)), ch = Math.max(...list.map(b => b.height)), rows = Math.ceil(list.length / cols);
  return { w: cols * cw + gap * (cols - 1), h: rows * ch + gap * (rows - 1), at: list.map((_, i) => ({ x: (i % cols) * (cw + gap), y: Math.floor(i / cols) * (ch + gap), w: cw, h: ch, cell: true })) };
}
const combineFields = (dir: string): Field[] => [imageField(true), { id: 'dir', label: ['Arah', 'Direction'], kind: 'seg', value: dir, options: [['vertical', ['Vertikal', 'Vertical']], ['horizontal', ['Horizontal', 'Horizontal']], ['grid', ['Grid', 'Grid']]] }, range('cols', ['Kolom (grid)', 'Columns (grid)'], 2, 1, 8), range('gap', ['Jarak', 'Gap'], 0, 0, 80), { id: 'fit', label: ['Ukuran', 'Sizing'], kind: 'seg', value: 'match', options: [['match', ['Samakan', 'Match']], ['keep', ['Asli', 'Original']]] }, color('bg', ['Latar', 'Background'], '#ffffff'), formatField];
const combine = (dir: string): Spec => ({
  browser: true, fields: combineFields(dir),
  run: async (v, t) => {
    if (!need(v.files, t, 2)) return '';
    const list = await images(v.files, t), L = layout(v.dir, list, +v.gap, +v.cols, v.fit);
    if (L.w * L.h > 16384 * 16384 / 2) throw new Error(t('Hasil terlalu besar. Kurangi jumlah atau ukuran gambar.', 'The result is too large. Use fewer or smaller images.'));
    const [c, x] = canvas(L.w, L.h); x.fillStyle = v.bg; x.fillRect(0, 0, c.width, c.height);
    L.at.forEach((a: any, i) => a.cell ? contain(x, list[i], a.w, a.h, a.x, a.y) : x.drawImage(list[i], a.x, a.y, a.w, a.h));
    list.forEach(b => b.close());
    return { output: [await out(c, v.files[0], 'combined', v.format)], rows: [[['Ukuran', 'Size'], `${c.width} × ${c.height}`], [['Gambar', 'Images'], list.length]] };
  },
});

function textBlock(x: OffscreenCanvasRenderingContext2D, text: string, cx: number, y: number, max: number, size: number, opts: { fill: string; stroke?: string; align?: CanvasTextAlign; base?: CanvasTextBaseline; weight?: number; font?: string; up?: boolean }) {
  x.font = `${opts.weight ?? 800} ${size}px ${opts.font ?? sans}`; x.textAlign = opts.align ?? 'center'; x.textBaseline = 'top';
  const lines = wrap(x, text, max), lh = size * 1.15, top = opts.up ? y - lines.length * lh : y;
  lines.forEach((l, i) => { if (opts.stroke) { x.lineWidth = Math.max(2, size / 8); x.strokeStyle = opts.stroke; x.lineJoin = 'round'; x.strokeText(l, cx, top + i * lh) } x.fillStyle = opts.fill; x.fillText(l, cx, top + i * lh) });
  return lines.length * lh;
}

const asciiRamp = ' .:-=+*#%@';
const specs: Record<string, Spec> = {
  'grayscale-image': pixel('grayscale', [strength], (d, i) => { d[i] = d[i + 1] = d[i + 2] = luma(d, i) }),
  'sepia-filter': pixel('sepia', [strength], (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = .393 * r + .769 * g + .189 * b; d[i + 1] = .349 * r + .686 * g + .168 * b; d[i + 2] = .272 * r + .534 * g + .131 * b }),
  'invert-image': pixel('invert', [strength], (d, i) => { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2] }),
  'duotone-generator': pixel('duotone', [color('dark', ['Warna gelap', 'Shadow color'], '#1e1b4b'), color('light', ['Warna terang', 'Highlight color'], '#fbbf24'), strength], (d, i, v) => { const k = luma(d, i) / 255, a = hexRgb(v.dark), b = hexRgb(v.light); d[i] = a[0] + (b[0] - a[0]) * k; d[i + 1] = a[1] + (b[1] - a[1]) * k; d[i + 2] = a[2] + (b[2] - a[2]) * k }),
  'posterize-image': pixel('posterize', [range('levels', ['Tingkat warna', 'Levels'], 4, 2, 16)], (d, i, v) => { const n = +v.levels - 1; for (let c = 0; c < 3; c++) d[i + c] = Math.round(d[i + c] / 255 * n) / n * 255 }),
  'threshold-image': pixel('threshold', [range('level', ['Ambang', 'Threshold'], 128, 0, 255)], (d, i, v) => { d[i] = d[i + 1] = d[i + 2] = luma(d, i) >= +v.level ? 255 : 0 }),
  'solarize-image': pixel('solarize', [range('level', ['Ambang', 'Threshold'], 128, 0, 255)], (d, i, v) => { for (let c = 0; c < 3; c++) if (d[i + c] > +v.level) d[i + c] = 255 - d[i + c] }),
  'gamma-correction': pixel('gamma', [range('gamma', ['Gamma', 'Gamma'], 1.4, .2, 3, .05)], (d, i, v) => { const g = 1 / +v.gamma; for (let c = 0; c < 3; c++) d[i + c] = 255 * (d[i + c] / 255) ** g }),
  'hue-shift': pixel('hue', [range('deg', ['Geser hue (°)', 'Hue shift (°)'], 90, -180, 180), range('sat', ['Saturasi %', 'Saturation %'], 100, 0, 200)], (d, i, v) => { const [h, s, l] = rgbHsl(d[i], d[i + 1], d[i + 2]); const [r, g, b] = hslRgb(h + +v.deg, Math.min(1, s * +v.sat / 100), l); d[i] = r; d[i + 1] = g; d[i + 2] = b }),
  'colorize-image': pixel('colorize', [color('tint', ['Warna', 'Color'], '#2563eb'), range('amount', ['Kekuatan %', 'Strength %'], 80, 0, 100)], (d, i, v) => { const [h, s] = rgbHsl(...hexRgb(v.tint) as [number, number, number]); const [r, g, b] = hslRgb(h, s, luma(d, i) / 255); d[i] = r; d[i + 1] = g; d[i + 2] = b }),
  'image-color-blindness': pixel('cvd', [cvdField], (d, i, v) => { const [r, g, b] = simulate(d[i], d[i + 1], d[i + 2], v.kind); d[i] = r; d[i + 1] = g; d[i + 2] = b }),
  'vignette-effect': filter('vignette', [range('size', ['Ukuran %', 'Size %'], 60, 10, 100), range('amount', ['Kekuatan %', 'Strength %'], 70, 0, 100), color('color', ['Warna', 'Color'], '#000000')], (x, w, h, v) => {
    const [r, g, b] = hexRgb(v.color), k = +v.amount / 100, inner = +v.size / 100, cx = w / 2, cy = h / 2, max = Math.hypot(cx, cy);
    each(x, w, h, (d, i, px, py) => { const f = Math.min(1, Math.max(0, (Math.hypot(px - cx, py - cy) / max - inner * .7) / (1 - inner * .7))) ** 1.6 * k; d[i] += (r - d[i]) * f; d[i + 1] += (g - d[i + 1]) * f; d[i + 2] += (b - d[i + 2]) * f });
  }),
  'film-grain': filter('grain', [range('amount', ['Butiran', 'Grain'], 25, 0, 100), { id: 'mono', label: ['Butiran hitam-putih', 'Monochrome grain'], kind: 'check', value: true }, range('fade', ['Pudar %', 'Fade %'], 10, 0, 50)], (x, w, h, v) => {
    const a = +v.amount * 1.2, fade = +v.fade / 100;
    each(x, w, h, (d, i) => { const n = (Math.random() - .5) * a; for (let c = 0; c < 3; c++) { const nc = v.mono ? n : (Math.random() - .5) * a; d[i + c] = d[i + c] * (1 - fade) + 128 * fade * .6 + 20 * fade + nc } });
  }),
  'blur-image': filter('blur', [range('radius', ['Radius blur', 'Blur radius'], 8, 1, 60)], (x, w, h, v) => blur(x, w, h, +v.radius)),
  'sharpen-image': filter('sharp', [range('amount', ['Kekuatan %', 'Strength %'], 60, 0, 200)], (x, w, h, v) => convolve(x, w, h, [0, -1, 0, -1, 5, -1, 0, -1, 0], { mix: +v.amount / 100 })),
  'emboss-image': filter('emboss', [{ id: 'gray', label: ['Abu-abu', 'Grayscale'], kind: 'check', value: true }], (x, w, h, v) => convolve(x, w, h, [-2, -1, 0, -1, 1, 1, 0, 1, 2], { gray: v.gray, bias: v.gray ? 0 : 0 })),
  'edge-detection': filter('edges', [{ id: 'invert', label: ['Garis gelap di latar putih', 'Dark lines on white'], kind: 'check', value: false }, range('boost', ['Penguatan', 'Boost'], 2, 1, 6, .5)], (x, w, h, v) => {
    const src = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = luma(src, i * 4);
    each(x, w, h, (d, i, px, py) => {
      const at = (dx: number, dy: number) => g[Math.min(h - 1, Math.max(0, py + dy)) * w + Math.min(w - 1, Math.max(0, px + dx))];
      const gx = -at(-1, -1) - 2 * at(-1, 0) - at(-1, 1) + at(1, -1) + 2 * at(1, 0) + at(1, 1), gy = -at(-1, -1) - 2 * at(0, -1) - at(1, -1) + at(-1, 1) + 2 * at(0, 1) + at(1, 1);
      let m = Math.min(255, Math.hypot(gx, gy) / 4 * +v.boost); if (v.invert) m = 255 - m;
      d[i] = d[i + 1] = d[i + 2] = m;
    });
  }),
  'photo-to-sketch': filter('sketch', [range('detail', ['Detail', 'Detail'], 8, 2, 30), range('dark', ['Ketebalan garis', 'Line darkness'], 100, 50, 200)], (x, w, h, v) => {
    // Color dodge of grayscale with its blurred negative.
    each(x, w, h, (d, i) => { d[i] = d[i + 1] = d[i + 2] = luma(d, i) });
    const gray = x.getImageData(0, 0, w, h);
    each(x, w, h, (d, i) => { d[i] = d[i + 1] = d[i + 2] = 255 - d[i] });
    blur(x, w, h, +v.detail);
    const k = +v.dark / 100;
    each(x, w, h, (d, i) => { const base = gray.data[i], top = d[i]; let r = top >= 255 ? 255 : Math.min(255, base * 255 / (255 - top)); r = 255 - (255 - r) * k; d[i] = d[i + 1] = d[i + 2] = r });
  }),
  'halftone-generator': filter('halftone', [range('cell', ['Ukuran titik', 'Dot size'], 10, 4, 40), { id: 'shape', label: ['Bentuk', 'Shape'], kind: 'seg', value: 'dot', options: [['dot', ['Titik', 'Dots']], ['line', ['Garis', 'Lines']], ['square', ['Kotak', 'Squares']]] }, color('ink', ['Tinta', 'Ink'], '#111111'), color('paper', ['Kertas', 'Paper'], '#ffffff')], (x, w, h, v) => {
    const d = x.getImageData(0, 0, w, h).data, s = +v.cell;
    x.fillStyle = v.paper; x.fillRect(0, 0, w, h); x.fillStyle = v.ink;
    for (let y = 0; y < h; y += s) for (let xx = 0; xx < w; xx += s) {
      const i = (Math.min(h - 1, y + (s >> 1)) * w + Math.min(w - 1, xx + (s >> 1))) * 4, k = 1 - luma(d, i) / 255;
      if (v.shape === 'line') x.fillRect(xx, y + s / 2 - k * s / 2, s, k * s);
      else if (v.shape === 'square') { const q = s * Math.sqrt(k); x.fillRect(xx + (s - q) / 2, y + (s - q) / 2, q, q) }
      else { x.beginPath(); x.arc(xx + s / 2, y + s / 2, s / 2 * Math.sqrt(k) * 1.2, 0, Math.PI * 2); x.fill() }
    }
  }),
  'image-pixelate': filter('pixelate', [range('size', ['Ukuran piksel', 'Pixel size'], 12, 2, 80)], (x, w, h, v) => {
    const s = +v.size, [small, sx] = canvas(Math.ceil(w / s), Math.ceil(h / s));
    sx.drawImage(x.canvas, 0, 0, small.width, small.height);
    x.imageSmoothingEnabled = false; x.clearRect(0, 0, w, h); x.drawImage(small, 0, 0, small.width * s, small.height * s);
  }),
  'pixel-art-maker': filter('pixel-art', [range('width', ['Lebar piksel', 'Pixels wide'], 64, 8, 256), range('colors', ['Jumlah warna', 'Colors'], 16, 2, 64), range('scale', ['Perbesar hasil', 'Output scale'], 8, 1, 20), { id: 'grid', label: ['Garis kisi', 'Grid lines'], kind: 'check', value: false }], (x, w, h, v) => {
    const pw = +v.width, ph = Math.max(1, Math.round(h * pw / w)), [small, sx] = canvas(pw, ph);
    sx.drawImage(x.canvas, 0, 0, pw, ph);
    const img = sx.getImageData(0, 0, pw, ph), pal = palette(img.data, +v.colors).map(p => p.rgb);
    for (let i = 0; i < img.data.length; i += 4) { let best = pal[0], bd = Infinity; for (const p of pal) { const dd = (p[0] - img.data[i]) ** 2 + (p[1] - img.data[i + 1]) ** 2 + (p[2] - img.data[i + 2]) ** 2; if (dd < bd) { bd = dd; best = p } } img.data[i] = best[0]; img.data[i + 1] = best[1]; img.data[i + 2] = best[2] }
    sx.putImageData(img, 0, 0);
    const s = +v.scale; x.canvas.width = pw * s; x.canvas.height = ph * s; x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, pw * s, ph * s);
    if (v.grid && s >= 4) { x.strokeStyle = 'rgba(0,0,0,.15)'; x.lineWidth = 1; x.beginPath(); for (let i = 0; i <= pw; i++) { x.moveTo(i * s + .5, 0); x.lineTo(i * s + .5, ph * s) } for (let j = 0; j <= ph; j++) { x.moveTo(0, j * s + .5); x.lineTo(pw * s, j * s + .5) } x.stroke() }
  }),
  'remove-white-background': filter('transparent', [range('tolerance', ['Toleransi', 'Tolerance'], 30, 0, 120), range('soft', ['Tepi halus', 'Soft edge'], 20, 0, 80), { id: 'flood', label: ['Hanya dari tepi gambar', 'Only connected to the edges'], kind: 'check', value: true }], (x, w, h, v) => chroma(x, w, h, [255, 255, 255], +v.tolerance, +v.soft, v.flood)),
  'green-screen-remover': filter('keyed', [color('key', ['Warna latar', 'Key color'], '#00b140'), range('tolerance', ['Toleransi', 'Tolerance'], 70, 0, 200), range('soft', ['Tepi halus', 'Soft edge'], 30, 0, 100), { id: 'spill', label: ['Kurangi pantulan hijau', 'Reduce green spill'], kind: 'check', value: true }], (x, w, h, v) => {
    chroma(x, w, h, hexRgb(v.key), +v.tolerance, +v.soft, false);
    if (v.spill) each(x, w, h, (d, i) => { const lim = (d[i] + d[i + 2]) / 2; if (d[i + 1] > lim) d[i + 1] = lim });
  }),
  'signature-extractor': filter('signature', [range('level', ['Ambang tinta', 'Ink threshold'], 150, 40, 240), color('ink', ['Warna tinta', 'Ink color'], '#0b1f66'), { id: 'keep', label: ['Pertahankan warna asli', 'Keep original color'], kind: 'check', value: false }], (x, w, h, v) => {
    const ink = hexRgb(v.ink), lv = +v.level;
    each(x, w, h, (d, i) => { const l = luma(d, i); const a = l >= lv ? 0 : Math.min(255, (lv - l) / lv * 255 * 2.5); if (!v.keep) { d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2] } d[i + 3] = a });
  }),
  'image-redact': filter('redacted', [range('x', ['X %', 'X %'], 25, 0, 100), range('y', ['Y %', 'Y %'], 25, 0, 100), range('w', ['Lebar %', 'Width %'], 50, 1, 100), range('h', ['Tinggi %', 'Height %'], 20, 1, 100), { id: 'mode', label: ['Cara', 'Method'], kind: 'seg', value: 'box', options: [['box', ['Kotak hitam', 'Black box']], ['pixel', ['Piksel', 'Pixelate']], ['blur', 'Blur']] }], (x, w, h, v) => {
    const rx = Math.round(w * v.x / 100), ry = Math.round(h * v.y / 100), rw = Math.max(1, Math.min(w - rx, Math.round(w * v.w / 100))), rh = Math.max(1, Math.min(h - ry, Math.round(h * v.h / 100)));
    if (v.mode === 'box') { x.fillStyle = '#000'; x.fillRect(rx, ry, rw, rh); return }
    const [part, px] = canvas(rw, rh); px.drawImage(x.canvas, rx, ry, rw, rh, 0, 0, rw, rh);
    if (v.mode === 'pixel') { const s = Math.max(8, Math.round(Math.min(rw, rh) / 8)), [sm, smx] = canvas(Math.ceil(rw / s), Math.ceil(rh / s)); smx.drawImage(part, 0, 0, sm.width, sm.height); x.imageSmoothingEnabled = false; x.drawImage(sm, 0, 0, sm.width, sm.height, rx, ry, sm.width * s, sm.height * s); x.imageSmoothingEnabled = true }
    else { blur(px, rw, rh, Math.max(12, Math.min(rw, rh) / 6)); x.drawImage(part, rx, ry) }
  }),
  'circle-crop': filter('circle', [{ id: 'shape', label: ['Bentuk', 'Shape'], kind: 'seg', value: 'circle', options: [['circle', ['Lingkaran', 'Circle']], ['rounded', ['Sudut membulat', 'Rounded']], ['squircle', 'Squircle']] }, range('border', ['Bingkai', 'Border'], 0, 0, 40), color('borderColor', ['Warna bingkai', 'Border color'], '#ffffff'), { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['webp', 'WebP']] }], (x, w, h, v) => {
    const s = Math.min(w, h), [c, cx] = canvas(s, s);
    cx.beginPath();
    if (v.shape === 'circle') cx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); else cx.roundRect(0, 0, s, s, v.shape === 'rounded' ? s * .18 : s * .32);
    cx.save(); cx.clip(); cover(cx, x.canvas, s, s); cx.restore();
    if (+v.border) { cx.lineWidth = +v.border * 2; cx.strokeStyle = v.borderColor; cx.stroke() }
    x.canvas.width = x.canvas.height = s; x.drawImage(c, 0, 0);
  }),
  'image-watermark': filter('watermark', [{ id: 'text', label: ['Teks', 'Text'], kind: 'text', value: '© LaciKit' }, { id: 'pos', label: ['Posisi', 'Position'], kind: 'select', value: 'br', options: [['br', ['Kanan bawah', 'Bottom right']], ['bl', ['Kiri bawah', 'Bottom left']], ['tr', ['Kanan atas', 'Top right']], ['tl', ['Kiri atas', 'Top left']], ['c', ['Tengah', 'Center']], ['tile', ['Ulang (pola)', 'Tiled']]] }, range('size', ['Ukuran %', 'Size %'], 4, 1, 15), range('opacity', ['Opasitas %', 'Opacity %'], 60, 5, 100), color('color', ['Warna', 'Color'], '#ffffff'), { id: 'shadow', label: ['Bayangan', 'Shadow'], kind: 'check', value: true }], (x, w, h, v) => {
    const size = Math.max(10, Math.round(Math.min(w, h) * +v.size / 100 * 2)), pad = size;
    x.font = `700 ${size}px ${sans}`; x.globalAlpha = +v.opacity / 100; x.fillStyle = v.color; x.textBaseline = 'middle';
    if (v.shadow) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = size / 4 }
    if (v.pos === 'tile') {
      const tw = x.measureText(v.text).width + size * 3;
      x.translate(w / 2, h / 2); x.rotate(-Math.PI / 6); x.textAlign = 'center';
      for (let yy = -h; yy < h; yy += size * 4) for (let xx = -w; xx < w; xx += tw) x.fillText(v.text, xx, yy);
      return;
    }
    x.textAlign = v.pos === 'c' ? 'center' : v.pos[1] === 'r' ? 'right' : 'left';
    x.fillText(v.text, v.pos === 'c' ? w / 2 : v.pos[1] === 'r' ? w - pad : pad, v.pos === 'c' ? h / 2 : v.pos[0] === 'b' ? h - pad : pad);
  }),
  'meme-generator': filter('meme', [{ id: 'top', label: ['Teks atas', 'Top text'], kind: 'text', value: 'KETIKA BUILD' }, { id: 'bottom', label: ['Teks bawah', 'Bottom text'], kind: 'text', value: 'LANGSUNG BERHASIL' }, range('size', ['Ukuran %', 'Size %'], 10, 4, 20), { id: 'caps', label: ['HURUF BESAR', 'UPPERCASE'], kind: 'check', value: true }], (x, w, h, v) => {
    const size = Math.round(Math.min(w, h) * +v.size / 100), f = (s: string) => v.caps ? s.toUpperCase() : s, font = 'Impact, "Arial Black", sans-serif';
    if (v.top) textBlock(x, f(v.top), w / 2, size * .4, w * .92, size, { fill: '#fff', stroke: '#000', font });
    if (v.bottom) textBlock(x, f(v.bottom), w / 2, h - size * .4, w * .92, size, { fill: '#fff', stroke: '#000', font, up: true });
  }),
  'add-caption': {
    browser: true,
    fields: [imageField(), { id: 'text', label: ['Keterangan', 'Caption'], kind: 'text', value: 'Foto: tim LaciKit, 2026' }, { id: 'pos', label: ['Posisi', 'Position'], kind: 'seg', value: 'below', options: [['below', ['Di bawah', 'Below']], ['above', ['Di atas', 'Above']], ['overlay', ['Di atas foto', 'Overlay']]] }, range('size', ['Ukuran huruf %', 'Font size %'], 4, 2, 10), color('bg', ['Latar', 'Background'], '#ffffff'), color('fg', ['Warna teks', 'Text color'], '#111111'), { id: 'align', label: ['Rata', 'Align'], kind: 'seg', value: 'center', options: [['left', ['Kiri', 'Left']], ['center', ['Tengah', 'Center']]] }, formatField],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), size = Math.max(12, Math.round(b.width * +v.size / 100)), pad = size;
      const [m, mx] = canvas(1, 1); mx.font = `500 ${size}px ${sans}`;
      const lines = wrap(mx, v.text || ' ', b.width - pad * 2), bandH = lines.length * size * 1.3 + pad * 1.4;
      const over = v.pos === 'overlay', [c, x] = canvas(b.width, b.height + (over ? 0 : bandH));
      const imgY = v.pos === 'above' ? bandH : 0; x.drawImage(b, 0, imgY); b.close(); void m;
      const bandY = v.pos === 'above' ? 0 : over ? b.height - bandH : b.height;
      x.fillStyle = over ? 'rgba(0,0,0,.55)' : v.bg; x.fillRect(0, bandY, c.width, bandH);
      x.font = `500 ${size}px ${sans}`; x.fillStyle = over ? '#fff' : v.fg; x.textBaseline = 'top'; x.textAlign = v.align;
      lines.forEach((l, i) => x.fillText(l, v.align === 'center' ? c.width / 2 : pad, bandY + pad * .7 + i * size * 1.3));
      return { output: [await out(c, v.files[0], 'caption', v.format)] };
    },
  },
  'image-dimensions': {
    browser: true, fields: [imageField(true)],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const g = (a: number, b: number): number => b ? g(b, a % b) : a;
      const rows = await Promise.all((v.files as File[]).map(async f => { const b = await bitmap(f, t), k = g(b.width, b.height), r = [f.name, b.width, b.height, `${b.width / k}:${b.height / k}`, +(b.width * b.height / 1e6).toFixed(2), f.type || '—', (f.size / 1024).toFixed(1) + ' KB']; b.close(); return r }));
      return { table: { head: [t('File', 'File'), t('Lebar', 'Width'), t('Tinggi', 'Height'), t('Rasio', 'Ratio'), 'MP', t('Tipe', 'Type'), t('Ukuran', 'Size')], rows } };
    },
  },
  'image-viewer': {
    browser: true, fields: [imageField(true), { id: 'bg', label: ['Latar', 'Background'], kind: 'seg', value: 'checker', options: [['checker', ['Kotak-kotak', 'Checker']], ['white', ['Putih', 'White']], ['black', ['Hitam', 'Black']]] }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const rows: [L, string | number][] = [];
      const output = await Promise.all((v.files as File[]).map(async f => { const b = await bitmap(f, t); if (!rows.length) rows.push([['Ukuran', 'Size'], `${b.width} × ${b.height}`], [['Tipe', 'Type'], f.type || '—'], [['Diubah', 'Modified'], new Date(f.lastModified).toLocaleString()]); b.close(); return { name: f.name, blob: f as Blob } }));
      return { output, rows };
    },
  },
  'image-to-base64': {
    browser: true, fields: [imageField(), { id: 'as', label: ['Format', 'Format'], kind: 'seg', value: 'uri', options: [['uri', 'Data URI'], ['raw', 'Base64'], ['css', 'CSS'], ['html', 'HTML <img>'], ['md', 'Markdown']] }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const f: File = v.files[0], bytes = new Uint8Array(await f.arrayBuffer());
      let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const raw = btoa(bin), uri = `data:${f.type || 'application/octet-stream'};base64,${raw}`;
      const text = v.as === 'raw' ? raw : v.as === 'css' ? `background-image: url("${uri}");` : v.as === 'html' ? `<img src="${uri}" alt="">` : v.as === 'md' ? `![](${uri})` : uri;
      return { text, note: [`${f.size} B → ${text.length} karakter (+${Math.round((text.length / f.size - 1) * 100)}%)`, `${f.size} B → ${text.length} characters (+${Math.round((text.length / f.size - 1) * 100)}%)`] };
    },
  },
  'image-to-ascii': {
    browser: true, fields: [imageField(), range('cols', ['Lebar (karakter)', 'Width (characters)'], 100, 20, 240), { id: 'ramp', label: ['Karakter', 'Characters'], kind: 'seg', value: 'simple', options: [['simple', ' .:-=+*#%@'], ['blocks', ' ░▒▓█'], ['detailed', ['Detail', 'Detailed']]] }, { id: 'invert', label: ['Balik terang-gelap', 'Invert'], kind: 'check', value: false }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), cols = +v.cols, rows = Math.max(1, Math.round(b.height / b.width * cols * .5)), [, x] = canvas(cols, rows);
      x.fillStyle = '#fff'; x.fillRect(0, 0, cols, rows); x.drawImage(b, 0, 0, cols, rows); b.close();
      const d = x.getImageData(0, 0, cols, rows).data, ramp = v.ramp === 'blocks' ? ' ░▒▓█' : v.ramp === 'detailed' ? " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" : asciiRamp;
      let s = '';
      for (let y = 0; y < rows; y++) { for (let xx = 0; xx < cols; xx++) { let k = 1 - luma(d, (y * cols + xx) * 4) / 255; if (v.invert) k = 1 - k; s += ramp[Math.min(ramp.length - 1, Math.floor(k * ramp.length))] } s += '\n' }
      return { text: s, file: 'txt' };
    },
  },
  'color-extractor': {
    browser: true, fields: [imageField(), range('count', ['Jumlah warna', 'Colors'], 6, 2, 16)],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const [c, x] = await draw(v.files[0], t, 1), sc = Math.min(1, 300 / Math.max(c.width, c.height)), [, sx] = canvas(c.width * sc, c.height * sc); sx.drawImage(c, 0, 0, sx.canvas.width, sx.canvas.height); void x;
      const pal = palette(sx.getImageData(0, 0, sx.canvas.width, sx.canvas.height).data, +v.count), w = 80;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pal.length * w} 120" width="${pal.length * w}" height="120">${pal.map((p, i) => `<rect x="${i * w}" width="${w}" height="120" fill="${rgbHex(...p.rgb as [number, number, number])}"/>`).join('')}</svg>`;
      return { svg, table: { head: ['HEX', 'RGB', t('Porsi', 'Share')], rows: pal.map(p => [rgbHex(...p.rgb as [number, number, number]), p.rgb.map(Math.round).join(', '), (p.share * 100).toFixed(1) + '%']) }, text: pal.map(p => rgbHex(...p.rgb as [number, number, number])).join('\n') };
    },
  },
  'image-compare': {
    browser: true, fields: [{ ...imageField(true), label: ['Pilih dua gambar', 'Choose two images'] }, { id: 'mode', label: ['Tampilan', 'View'], kind: 'seg', value: 'diff', options: [['diff', ['Beda disorot', 'Highlight diff']], ['side', ['Berdampingan', 'Side by side']], ['blend', ['Tumpuk 50%', 'Overlay 50%']]] }, range('tol', ['Toleransi', 'Tolerance'], 16, 0, 100)],
    run: async (v, t) => {
      if (!need(v.files, t, 2)) return '';
      const [a, b] = await images(v.files.slice(0, 2), t), w = Math.max(a.width, b.width), h = Math.max(a.height, b.height);
      const [ca, xa] = canvas(w, h), [cb, xb] = canvas(w, h); xa.drawImage(a, 0, 0); xb.drawImage(b, 0, 0);
      const da = xa.getImageData(0, 0, w, h).data, db = xb.getImageData(0, 0, w, h).data, tol = +v.tol;
      let changed = 0;
      const diff = xa.createImageData(w, h);
      for (let i = 0; i < da.length; i += 4) { const dd = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]), Math.abs(da[i + 3] - db[i + 3])); const l = luma(da, i) * .3 + 178; if (dd > tol) { changed++; diff.data.set([255, 0, 80, 255], i) } else diff.data.set([l, l, l, 255], i) }
      let c: OffscreenCanvas;
      if (v.mode === 'side') { const [s, sx] = canvas(w * 2 + 16, h); sx.fillStyle = '#fff'; sx.fillRect(0, 0, s.width, h); sx.drawImage(ca, 0, 0); sx.drawImage(cb, w + 16, 0); c = s }
      else if (v.mode === 'blend') { xa.globalAlpha = .5; xa.drawImage(cb, 0, 0); c = ca }
      else { xa.putImageData(diff, 0, 0); c = ca }
      a.close(); b.close();
      return { output: [{ name: 'compare.png', blob: await encode(c) }], rows: [[['Piksel berbeda', 'Changed pixels'], changed.toLocaleString()], [['Persentase', 'Percent'], (changed / (w * h) * 100).toFixed(3) + '%'], [['Ukuran sama', 'Same size'], a.width === b.width && a.height === b.height ? t('Ya', 'Yes') : `${a.width}×${a.height} / ${b.width}×${b.height}`]] };
    },
  },
  'image-combine': combine('horizontal'),
  'screenshot-stitch-vertical': combine('vertical'),
  'screenshot-stitch-horizontal': combine('horizontal'),
  'image-split': {
    browser: true, fields: [imageField(), range('cols', ['Kolom', 'Columns'], 3, 1, 10), range('rows', ['Baris', 'Rows'], 1, 1, 10), formatField],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), cw = Math.floor(b.width / v.cols), ch = Math.floor(b.height / v.rows), type = typeFor(v.files[0], v.format), list = [];
      for (let r = 0; r < +v.rows; r++) for (let k = 0; k < +v.cols; k++) { const [c, x] = canvas(cw, ch); x.drawImage(b, k * cw, r * ch, cw, ch, 0, 0, cw, ch); list.push({ name: `${stem(v.files[0].name)}-${r + 1}-${k + 1}.${ext(type)}`, blob: await encode(c, type) }) }
      b.close();
      return { output: list, rows: [[['Potongan', 'Pieces'], list.length], [['Ukuran tiap potongan', 'Piece size'], `${cw} × ${ch}`]] };
    },
  },
  'contact-sheet': {
    browser: true, fields: [imageField(true), range('cols', ['Kolom', 'Columns'], 4, 1, 10), range('thumb', ['Lebar thumbnail', 'Thumbnail width'], 240, 80, 600), { id: 'names', label: ['Tampilkan nama file', 'Show file names'], kind: 'check', value: true }, { id: 'title', label: ['Judul', 'Title'], kind: 'text', value: '' }, color('bg', ['Latar', 'Background'], '#ffffff')],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const list = await images(v.files, t), cols = Math.min(+v.cols, list.length), tw = +v.thumb, th = tw * .75, gap = 16, label = v.names ? 22 : 0, top = v.title ? 56 : gap, rows = Math.ceil(list.length / cols);
      const [c, x] = canvas(cols * (tw + gap) + gap, top + rows * (th + label + gap)); x.fillStyle = v.bg; x.fillRect(0, 0, c.width, c.height);
      const dark = luma(Uint8ClampedArray.from(hexRgb(v.bg).concat(255)), 0) < 128;
      x.fillStyle = dark ? '#fff' : '#111';
      if (v.title) { x.font = `700 24px ${sans}`; x.textBaseline = 'middle'; x.fillText(v.title, gap, 30) }
      x.font = `13px ${sans}`; x.textBaseline = 'top';
      list.forEach((b, i) => { const px = gap + (i % cols) * (tw + gap), py = top + Math.floor(i / cols) * (th + label + gap); x.fillStyle = dark ? '#222' : '#f1f5f9'; x.fillRect(px, py, tw, th); contain(x, b, tw, th, px, py); if (v.names) { x.fillStyle = dark ? '#ddd' : '#333'; let n = v.files[i].name; while (x.measureText(n).width > tw && n.length > 4) n = n.slice(0, -4) + '…'; x.fillText(n, px, py + th + 4) } b.close() });
      return { output: [{ name: 'contact-sheet.jpg', blob: await encode(c, 'image/jpeg', .9) }], rows: [[['Gambar', 'Images'], list.length], [['Ukuran', 'Size'], `${c.width} × ${c.height}`]] };
    },
  },
  'sprite-sheet-generator': {
    browser: true, fields: [imageField(true), range('cols', ['Kolom', 'Columns'], 4, 1, 16), range('pad', ['Jarak', 'Padding'], 2, 0, 32), { id: 'prefix', label: ['Awalan kelas CSS', 'CSS class prefix'], kind: 'text', value: 'icon' }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const list = await images(v.files, t), cw = Math.max(...list.map(b => b.width)), ch = Math.max(...list.map(b => b.height)), cols = Math.min(+v.cols, list.length), pad = +v.pad, rows = Math.ceil(list.length / cols);
      const [c, x] = canvas(cols * (cw + pad) - pad, rows * (ch + pad) - pad);
      const css = [`.${v.prefix} { background-image: url("sprite.png"); background-repeat: no-repeat; display: inline-block; }`];
      list.forEach((b, i) => { const px = (i % cols) * (cw + pad), py = Math.floor(i / cols) * (ch + pad); x.drawImage(b, px, py); css.push(`.${v.prefix}-${stem(v.files[i].name).toLowerCase().replace(/[^a-z0-9]+/g, '-')} { width: ${b.width}px; height: ${b.height}px; background-position: -${px}px -${py}px; }`); b.close() });
      return { output: [{ name: 'sprite.png', blob: await encode(c) }, { name: 'sprite.css', blob: new Blob([css.join('\n')], { type: 'text/css' }) }], text: css.join('\n'), file: 'css' };
    },
  },
  'svg-to-png': {
    browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih SVG', 'Choose an SVG'], accept: 'image/svg+xml,.svg' }, range('scale', ['Skala', 'Scale'], 2, 1, 8), range('width', ['Atau lebar tetap (0 = pakai skala)', 'Or fixed width (0 = use scale)'], 0, 0, 4096, 16), { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] }, { id: 'bg', label: ['Latar putih', 'White background'], kind: 'check', value: false }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), k = +v.width ? +v.width / b.width : +v.scale, [c, x] = canvas(b.width * k, b.height * k);
      if (v.bg) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height) }
      x.drawImage(b, 0, 0, c.width, c.height); b.close();
      return { output: [await out(c, v.files[0], `${c.width}w`, v.format)], rows: [[['Ukuran', 'Size'], `${c.width} × ${c.height}`]] };
    },
  },
  'color-blindness-simulator': {
    fields: [{ id: 'colors', label: ['Warna (HEX, satu per baris)', 'Colors (HEX, one per line)'], kind: 'area', value: '#e11d48\n#16a34a\n#2563eb\n#f59e0b\n#7c3aed' }],
    run: (v, t) => {
      const list = String(v.colors).match(/#?[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)?.map(c => { c = c.replace('#', ''); return '#' + (c.length === 3 ? c.split('').map(x => x + x).join('') : c).toLowerCase() }) ?? [];
      if (!list.length) return '';
      const kinds = Object.keys(cvd), sim = (hex: string, k: string) => rgbHex(...simulate(...hexRgb(hex) as [number, number, number], k) as [number, number, number]);
      const cell = 56, svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${110 + list.length * cell} ${(kinds.length + 1) * cell}" width="${110 + list.length * cell}" height="${(kinds.length + 1) * cell}" font-family="system-ui,sans-serif" font-size="12">${['normal', ...kinds].map((k, r) => `<text x="0" y="${r * cell + cell / 2 + 4}">${k}</text>` + list.map((c, i) => `<rect x="${110 + i * cell}" y="${r * cell}" width="${cell - 4}" height="${cell - 4}" rx="8" fill="${r ? sim(c, k) : c}"/>`).join('')).join('')}</svg>`;
      return { svg, table: { head: [t('Asli', 'Original'), ...kinds], rows: list.map(c => [c, ...kinds.map(k => sim(c, k))]) } };
    },
    sample: { colors: '#ff0000\n#00ff00' }, expect: /protanopia/,
  },
};

/** Removes pixels near a key color; with flood, only regions touching the border. */
function chroma(x: OffscreenCanvasRenderingContext2D, w: number, h: number, key: number[], tol: number, soft: number, flood: boolean) {
  const img = x.getImageData(0, 0, w, h), d = img.data, dist = (i: number) => Math.hypot(d[i] - key[0], d[i + 1] - key[1], d[i + 2] - key[2]);
  const alpha = (dd: number) => dd <= tol ? 0 : dd >= tol + soft ? 255 : (dd - tol) / soft * 255;
  if (!flood) { for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.min(d[i + 3], alpha(dist(i))) }
  else {
    const seen = new Uint8Array(w * h), stack: number[] = [];
    for (let xx = 0; xx < w; xx++) stack.push(xx, (h - 1) * w + xx);
    for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
    while (stack.length) {
      const p = stack.pop()!; if (seen[p]) continue; seen[p] = 1;
      const dd = dist(p * 4); if (dd > tol + soft) continue;
      d[p * 4 + 3] = Math.min(d[p * 4 + 3], alpha(dd));
      const px = p % w, py = (p / w) | 0;
      if (px > 0) stack.push(p - 1); if (px < w - 1) stack.push(p + 1); if (py > 0) stack.push(p - w); if (py < h - 1) stack.push(p + w);
    }
  }
  x.putImageData(img, 0, 0);
}

// Batch tools: many images through the same resize / rotate / crop / convert.
const fitSize = (w: number, h: number, mode: string, a: number, b: number) => {
  if (mode === 'width') return [a, Math.round(h * a / w)];
  if (mode === 'height') return [Math.round(w * b / h), b];
  if (mode === 'percent') return [Math.round(w * a / 100), Math.round(h * a / 100)];
  if (mode === 'max') { const s = Math.min(1, a / Math.max(w, h)); return [Math.round(w * s), Math.round(h * s)] }
  return [a, b];
};
const batch = (suffix: string, fields: Field[], fn: (b: ImageBitmap, v: Record<string, any>) => OffscreenCanvas): Spec => ({
  browser: true, fields: [imageField(true), ...fields, formatField, range('quality', ['Kualitas JPG/WebP', 'JPG/WebP quality'], 90, 40, 100)],
  run: async (v, t) => {
    if (!need(v.files, t)) return '';
    const output: { name: string; blob: Blob }[] = [], rows: (string | number)[][] = [];
    for (const f of v.files as File[]) { const b = await bitmap(f, t), c = fn(b, v); rows.push([f.name, `${b.width}×${b.height}`, `${c.width}×${c.height}`]); b.close(); output.push(await out(c, f, suffix, v.format, +v.quality / 100)) }
    rows.forEach((r, i) => r.push((output[i].blob.size / 1024).toFixed(1) + ' KB'));
    return { output, table: { head: ['File', t('Sebelum', 'Before'), t('Sesudah', 'After'), t('Ukuran', 'Size')], rows } };
  },
});
const resizeFields: Field[] = [{ id: 'mode', label: ['Cara', 'Mode'], kind: 'select', value: 'max', options: [['max', ['Sisi terpanjang', 'Longest side']], ['width', ['Lebar tetap', 'Fixed width']], ['height', ['Tinggi tetap', 'Fixed height']], ['percent', ['Persen', 'Percent']], ['exact', ['Lebar × tinggi tepat', 'Exact width × height']]] }, { id: 'a', label: ['Lebar / sisi / persen', 'Width / side / percent'], kind: 'number', value: 1600 }, { id: 'b', label: ['Tinggi', 'Height'], kind: 'number', value: 1200, when: ['mode', ['height', 'exact']] }];
const resize = (b: ImageBitmap, v: Record<string, any>) => { const [w, h] = fitSize(b.width, b.height, v.mode, +v.a || 1, +v.b || 1), [c, x] = canvas(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); return c };
Object.assign(specs, {
  'batch-resize': batch('resized', resizeFields, resize),
  'batch-images': batch('converted', [{ id: 'mode', label: ['Ubah ukuran', 'Resize'], kind: 'select', value: 'none', options: [['none', ['Tidak', 'No']], ['max', ['Sisi terpanjang', 'Longest side']], ['percent', ['Persen', 'Percent']]] }, { id: 'a', label: ['Sisi / persen', 'Side / percent'], kind: 'number', value: 1920, when: ['mode', ['max', 'percent']] }], (b, v) => v.mode === 'none' ? (() => { const [c, x] = canvas(b.width, b.height); x.drawImage(b, 0, 0); return c })() : resize(b, v)),
  'batch-rotate': batch('rotated', [{ id: 'deg', label: ['Putar', 'Rotate'], kind: 'seg', value: 90, options: [[90, '90°'], [180, '180°'], [270, '270°']] }, { id: 'flip', label: ['Cermin', 'Mirror'], kind: 'seg', value: 'none', options: [['none', ['Tidak', 'None']], ['h', ['Horizontal', 'Horizontal']], ['v', ['Vertikal', 'Vertical']]] }], (b, v) => {
    const deg = +v.deg, side = deg % 180 !== 0, [c, x] = canvas(side ? b.height : b.width, side ? b.width : b.height);
    x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180); if (v.flip === 'h') x.scale(-1, 1); if (v.flip === 'v') x.scale(1, -1); x.drawImage(b, -b.width / 2, -b.height / 2); return c;
  }),
  'batch-crop': batch('cropped', [{ id: 'ratio', label: ['Rasio', 'Ratio'], kind: 'select', value: '1:1', options: [['1:1', '1:1'], ['4:3', '4:3'], ['3:2', '3:2'], ['16:9', '16:9'], ['9:16', '9:16'], ['4:5', '4:5'], ['3:4', '3:4'], ['2:3', '2:3']] }, { id: 'anchor', label: ['Titik', 'Anchor'], kind: 'seg', value: 'center', options: [['start', ['Atas/kiri', 'Top/left']], ['center', ['Tengah', 'Center']], ['end', ['Bawah/kanan', 'Bottom/right']]] }], (b, v) => {
    const [rw, rh] = String(v.ratio).split(':').map(Number), r = rw / rh, w = Math.min(b.width, b.height * r), h = w / r, k = v.anchor === 'start' ? 0 : v.anchor === 'end' ? 1 : .5;
    const [c, x] = canvas(w, h); x.drawImage(b, (b.width - w) * k, (b.height - h) * k, w, h, 0, 0, c.width, c.height); return c;
  }),
});
// Solid-background remover: the key color is the median of the image border, then a flood fill from the edges.
// The mask comes from a model in a worker (rembg.worker.ts); here it becomes the picture's transparency.
async function aiCut(x: OffscreenCanvasRenderingContext2D, w: number, h: number, t: T, ctx?: RunCtx) {
  const [small, sx] = canvas(320, 320);
  sx.drawImage(x.canvas, 0, 0, 320, 320);
  const worker = new Worker(new URL('../rembg.worker.ts', import.meta.url), { type: 'module' });
  const failed = () => new Error(t('Model AI gagal dijalankan. Periksa koneksi (unduhan pertama 43 MB) atau pakai mode Warna polos.', 'The AI model could not run. Check your connection (the first download is 43 MB) or use the Solid color mode.'));
  try {
    const mask = await new Promise<Uint8ClampedArray>((resolve, reject) => {
      ctx?.signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
      worker.onerror = () => reject(failed());
      worker.onmessage = ({ data }) => {
        if (data.progress !== undefined) ctx?.progress(data.progress * 0.8);
        else if (data.mask) resolve(data.mask);
        else reject(failed());
      };
      worker.postMessage({ pixels: sx.getImageData(0, 0, 320, 320).data });
    });
    const image = sx.createImageData(320, 320);
    mask.forEach((a, i) => { image.data[i * 4 + 3] = a });
    sx.putImageData(image, 0, 0);
    x.globalCompositeOperation = 'destination-in';
    x.imageSmoothingQuality = 'high';
    x.drawImage(small, 0, 0, w, h);
    x.globalCompositeOperation = 'source-over';
  } finally { worker.terminate(); small.width = 0 }
}
const colorOnly: [string, string[]] = ['mode', ['color']];
specs['remove-background'] = {
  browser: true, manual: true, button: ['Hapus latar', 'Remove background'],
  fields: [imageField(),
    { id: 'mode', label: ['Cara', 'Method'], kind: 'seg', value: 'ai', options: [['ai', ['AI (foto)', 'AI (photos)']], ['color', ['Warna polos', 'Solid color']]] },
    { ...range('tolerance', ['Toleransi', 'Tolerance'], 45, 5, 140), when: colorOnly }, { ...range('soft', ['Tepi halus', 'Soft edge'], 30, 0, 100), when: colorOnly }, formatField],
  run: async (v, t, ctx) => {
    if (!need(v.files, t)) return '';
    const [c, x] = await draw(v.files[0], t), w = c.width, h = c.height;
    if (v.mode === 'color') {
      const d = x.getImageData(0, 0, w, h).data, edge: number[][] = [];
      for (let i = 0; i < w; i++) { edge.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], [d[((h - 1) * w + i) * 4], d[((h - 1) * w + i) * 4 + 1], d[((h - 1) * w + i) * 4 + 2]]) }
      for (let j = 0; j < h; j++) { edge.push([d[j * w * 4], d[j * w * 4 + 1], d[j * w * 4 + 2]], [d[(j * w + w - 1) * 4], d[(j * w + w - 1) * 4 + 1], d[(j * w + w - 1) * 4 + 2]]) }
      const med = (n: number) => edge.map(e => e[n]).sort((a, b) => a - b)[edge.length >> 1];
      chroma(x, w, h, [med(0), med(1), med(2)], +v.tolerance, +v.soft, true);
    } else await aiCut(x, w, h, t, ctx);
    // JPEG cannot hold transparency, so "Original" means PNG here unless the source is WebP.
    const format = v.format === 'auto' && v.files[0].type === 'image/jpeg' ? 'png' : v.format;
    return { output: [await out(c, v.files[0], 'no-bg', format)], rows: [[['Ukuran', 'Size'], `${w} × ${h}`]],
      ...(v.mode === 'color' ? {} : { note: ['Diproses di perangkat ini. Model 43 MB diunduh sekali, lalu bisa dipakai offline.', 'Processed on this device. The 43 MB model downloads once, then works offline.'] as [string, string] }) };
  },
};
specs['image-palette'] = specs['color-extractor'];
export default specs;
