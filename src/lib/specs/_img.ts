// Browser-only image helpers shared by the image spec modules (canvas work on the main thread).
import type { Field, T } from './types.ts';

export type Canvas = OffscreenCanvas;
export type Ctx = OffscreenCanvasRenderingContext2D;
export const imageAccept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/svg+xml';
export const imageField = (multiple = false): Field => ({ id: 'files', kind: 'file', label: multiple ? ['Pilih gambar', 'Choose images'] : ['Pilih gambar', 'Choose an image'], accept: imageAccept, multiple });
export const formatField: Field = { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'auto', options: [['auto', ['Asli', 'Original']], ['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] };

export function canvas(w: number, h: number) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  if (typeof OffscreenCanvas !== 'undefined') { const c = new OffscreenCanvas(W, H); return [c, c.getContext('2d', { willReadFrequently: true })!] as const }
  // Safari before 16.4 has no OffscreenCanvas: a detached <canvas> with the same convertToBlob does the job.
  const el = document.createElement('canvas'); el.width = W; el.height = H;
  (el as any).convertToBlob = (o?: { type?: string; quality?: number }) => new Promise<Blob>((res, rej) => el.toBlob(b => b ? res(b) : rej(new Error('encode')), o?.type, o?.quality));
  return [el as unknown as OffscreenCanvas, el.getContext('2d', { willReadFrequently: true }) as unknown as Ctx] as const;
}
export async function bitmap(file: Blob, t: T) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) }
  catch {
    // SVG and a few formats only decode through an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      return await createImageBitmap(img);
    } catch { throw new Error(t('Gambar tidak bisa dibaca. Coba PNG, JPG atau WebP.', 'The image could not be read. Try PNG, JPG or WebP.')) }
    finally { URL.revokeObjectURL(url) }
  }
}
export async function draw(file: Blob, t: T, scale = 1) {
  const b = await bitmap(file, t);
  const [c, x] = canvas(b.width * scale, b.height * scale);
  x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return [c, x] as const;
}
export function need(files: File[] | undefined, t: T, min = 1) {
  if (!files?.length) return false;
  if (files.length < min) throw new Error(t(`Pilih minimal ${min} gambar.`, `Choose at least ${min} images.`));
  return true;
}
const types: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
export function typeFor(src: Blob | undefined, format = 'auto') {
  if (format !== 'auto') return types[format];
  return src && ['image/jpeg', 'image/webp', 'image/png'].includes(src.type) ? src.type : 'image/png';
}
export const ext = (type: string) => type === 'image/jpeg' ? 'jpg' : type.split('/')[1].replace('svg+xml', 'svg').replace('x-icon', 'ico');
export const stem = (name = 'image') => name.replace(/\.[^.]+$/, '') || 'image';
export async function encode(c: Canvas, type = 'image/png', quality = .92) {
  if (type === 'image/jpeg') {
    // JPEG has no alpha: flatten on white instead of black.
    const [f, x] = canvas(c.width, c.height); x.fillStyle = '#fff'; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0); c = f;
  }
  return c.convertToBlob({ type, quality });
}
export async function out(c: Canvas, src: File | undefined, suffix: string, format = 'auto', quality = .92) {
  const type = typeFor(src, format);
  return { name: `${stem(src?.name)}-${suffix}.${ext(type)}`, blob: await encode(c, type, quality) };
}
/** Per-pixel map over RGBA; fn mutates d at index i. */
export function each(x: Ctx, w: number, h: number, fn: (d: Uint8ClampedArray, i: number, px: number, py: number) => void) {
  const img = x.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0, i = 0; y < h; y++) for (let xx = 0; xx < w; xx++, i += 4) fn(d, i, xx, y);
  x.putImageData(img, 0, 0);
}
export function convolve(x: Ctx, w: number, h: number, k: number[], opts: { bias?: number; gray?: boolean; mix?: number } = {}) {
  const src = x.getImageData(0, 0, w, h), s = src.data, dst = x.createImageData(w, h), d = dst.data, n = Math.sqrt(k.length), half = n >> 1, mix = opts.mix ?? 1;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    let r = 0, g = 0, b = 0;
    for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
      const sy = Math.min(h - 1, Math.max(0, y + ky - half)), sx = Math.min(w - 1, Math.max(0, xx + kx - half)), j = (sy * w + sx) * 4, kv = k[ky * n + kx];
      r += s[j] * kv; g += s[j + 1] * kv; b += s[j + 2] * kv;
    }
    const i = (y * w + xx) * 4, bias = opts.bias ?? 0;
    if (opts.gray) r = g = b = (r + g + b) / 3;
    d[i] = s[i] + (r + bias - s[i]) * mix; d[i + 1] = s[i + 1] + (g + bias - s[i + 1]) * mix; d[i + 2] = s[i + 2] + (b + bias - s[i + 2]) * mix; d[i + 3] = s[i + 3];
  }
  x.putImageData(dst, 0, 0);
}
/** Three box blurs approximate a Gaussian; works on all engines (ctx.filter is missing in Safari). */
export function blur(x: Ctx, w: number, h: number, radius: number) {
  if (radius < 1) return;
  const img = x.getImageData(0, 0, w, h), d = img.data, tmp = new Float32Array(d.length);
  const r = Math.max(1, Math.round(radius / 1.7));
  const pass = (from: ArrayLike<number>, to: Float32Array | Uint8ClampedArray, horiz: boolean) => {
    const len = horiz ? w : h, lines = horiz ? h : w;
    for (let l = 0; l < lines; l++) for (let ch = 0; ch < 4; ch++) {
      const at = (p: number) => ((horiz ? l * w + p : p * w + l) * 4) + ch;
      let sum = 0;
      for (let p = -r; p <= r; p++) sum += from[at(Math.min(len - 1, Math.max(0, p)))];
      for (let p = 0; p < len; p++) {
        to[at(p)] = sum / (2 * r + 1);
        sum += from[at(Math.min(len - 1, p + r + 1))] - from[at(Math.max(0, p - r))];
      }
    }
  };
  for (let k = 0; k < 3; k++) { pass(d, tmp, true); pass(tmp, d, false) }
  x.putImageData(img, 0, 0);
}
export const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
export function hexRgb(hex: string) { const h = hex.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) }
export const rgbHex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export function rgbHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslRgb(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p) };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
/** Cover-fit an image into w×h (centered crop). */
export function cover(x: Ctx, b: CanvasImageSource & { width: number; height: number }, w: number, h: number, dx = 0, dy = 0) {
  const s = Math.max(w / b.width, h / b.height), sw = w / s, sh = h / s;
  x.drawImage(b, (b.width - sw) / 2, (b.height - sh) / 2, sw, sh, dx, dy, w, h);
}
export function contain(x: Ctx, b: CanvasImageSource & { width: number; height: number }, w: number, h: number, dx = 0, dy = 0) {
  const s = Math.min(w / b.width, h / b.height), dw = b.width * s, dh = b.height * s;
  x.drawImage(b, dx + (w - dw) / 2, dy + (h - dh) / 2, dw, dh);
}
export function roundRect(x: Ctx, px: number, py: number, w: number, h: number, r: number | number[]) {
  x.beginPath(); x.roundRect(px, py, w, h, r);
}
/** Wraps text to a max width; returns lines. */
export function wrap(x: Ctx, text: string, max: number) {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const test = line ? line + ' ' + word : word;
      if (x.measureText(test).width > max && line) { lines.push(line); line = word } else line = test;
    }
    lines.push(line);
  }
  return lines;
}
export const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const mono = 'ui-monospace, "Cascadia Code", Consolas, Menlo, monospace';
export async function blobPng(c: Canvas, name: string) { return { name, blob: await c.convertToBlob({ type: 'image/png' }) } }
