import type { Spec, T, Field } from './types.ts';

type L = [string, string];
const n = (id: string, label: L, value: number, min?: number, max?: number, step?: number): Field => ({ id, label, kind: min !== undefined && max !== undefined ? 'range' : 'number', value, min, max, step });
const c = (id: string, label: L, value: string): Field => ({ id, label, kind: 'color', value });
const hexA = (hex: string, a: number) => { const h = hex.replace('#', ''); const v = h.length === 3 ? h.split('').map(x => x + x).join('') : h; return `rgba(${parseInt(v.slice(0, 2), 16)}, ${parseInt(v.slice(2, 4), 16)}, ${parseInt(v.slice(4, 6), 16)}, ${+a.toFixed(2)})` };
const shade = (hex: string, k: number) => { const h = hex.replace('#', ''); return '#' + [0, 2, 4].map(i => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k)))).map(x => x.toString(16).padStart(2, '0')).join('') };
// Split on semicolons outside parentheses so data URIs inside url() stay whole.
const decls = (css: string) => css.trim().replace(/;\s*$/, '').split(/;(?![^(]*\))/).map(s => '  ' + s.trim().replace(/^([\w-]+)\s*:\s*/, '$1: ') + ';').join('\n');
const block = (sel: string, css: string) => `${sel} {\n${decls(css)}\n}`;
const backdrop = 'background:linear-gradient(135deg,#f97316 0%,#e11d48 35%,#7c3aed 70%,#0ea5e9 100%)';
const round = (x: number, d = 4) => +x.toFixed(d);

// Barcodes, drawn as SVG modules.
const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
export function code128(text: string, t: T) {
  if (![...text].every(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 126)) throw new Error(t('Code 128 hanya untuk karakter ASCII yang tercetak.', 'Code 128 supports printable ASCII only.'));
  const codes = [104, ...[...text].map(ch => ch.charCodeAt(0) - 32)];
  codes.push(codes.reduce((sum, v, i) => sum + v * (i || 1), 0) % 103, 106);
  let bits = '';
  for (const code of codes) [...C128[code]].forEach((w, i) => { bits += (i % 2 ? '0' : '1').repeat(+w) });
  return bits;
}
const EL = '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ');
const EG = '0100111 0110011 0011011 0100001 0011101 0111001 0000101 0010001 0001001 0010111'.split(' ');
const ER = '1110010 1100110 1101100 1000010 1011100 1001110 1010000 1000100 1001000 1110100'.split(' ');
const parity = 'LLLLLL LLGLGG LLGGLG LLGGGL LGLLGG LGGLLG LGGGLL LGLGLG LGLGGL LGGLGL'.split(' ');
export const eanCheck = (d: string) => (10 - [...d].reduce((s, x, i) => s + +x * (i % 2 ? 3 : 1), 0) % 10) % 10;
export function ean13(input: string, t: T) {
  let d = input.replace(/\D/g, '');
  if (d.length === 12) d += eanCheck(d);
  if (d.length !== 13) throw new Error(t('EAN-13 butuh 12 atau 13 digit.', 'EAN-13 needs 12 or 13 digits.'));
  if (eanCheck(d.slice(0, 12)) !== +d[12]) throw new Error(t(`Digit cek salah; seharusnya ${eanCheck(d.slice(0, 12))}.`, `Wrong check digit; it should be ${eanCheck(d.slice(0, 12))}.`));
  const p = parity[+d[0]];
  const bits = '101' + [...d.slice(1, 7)].map((x, i) => (p[i] === 'L' ? EL : EG)[+x]).join('') + '01010' + [...d.slice(7)].map(x => ER[+x]).join('') + '101';
  return { bits, digits: d };
}
function barSvg(bits: string, label: string, opts: { h: number; module: number; color: string; bg: string; text: boolean; guards?: number[] }) {
  const q = 10, W = (bits.length + 2 * q) * opts.module, H = opts.h + (opts.text ? 30 : 0) + 20;
  let rects = '', i = 0;
  while (i < bits.length) { if (bits[i] === '1') { let j = i; while (bits[j] === '1') j++; const guard = opts.guards?.some(g => i >= g && i < g + 5); rects += `<rect x="${(q + i) * opts.module}" y="10" width="${(j - i) * opts.module}" height="${opts.h + (guard && opts.text ? 10 : 0)}"/>`; i = j } else i++ }
  const label2 = opts.text ? `<text x="${W / 2}" y="${opts.h + 38}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="${Math.max(12, opts.module * 9)}" fill="${opts.color}">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" shape-rendering="crispEdges"><rect width="${W}" height="${H}" fill="${opts.bg}"/><g fill="${opts.color}">${rects}</g>${label2}</svg>`;
}
const barFields: Field[] = [n('h', ['Tinggi batang', 'Bar height'], 80, 30, 200), n('module', ['Lebar modul (px)', 'Module width (px)'], 2, 1, 5), c('color', ['Warna', 'Color'], '#000000'), c('bg', ['Latar', 'Background'], '#ffffff'), { id: 'text', label: ['Tampilkan teks', 'Show text'], kind: 'check', value: true }];

function optimizeSvg(src: string, precision: number) {
  let s = src.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<metadata[\s\S]*?<\/metadata>/gi, '').replace(/<(sodipodi|inkscape):[\s\S]*?(\/>|<\/\1:[^>]*>)/gi, '')
    .replace(/\s+(xmlns:(sodipodi|inkscape|sketch|dc|cc|rdf)|(sodipodi|inkscape|sketch|data-name):[\w-]+)="[^"]*"/gi, '')
    .replace(/\s+(id|class)=""/g, '').replace(/\s+version="1\.1"/, '').replace(/\s+xml:space="preserve"/, '')
    .replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ');
  s = s.replace(/(\d*\.\d+|\d+\.\d*)(?=[\s,"'a-zA-Z-]|$)/g, m => String(+(+m).toFixed(precision)));
  s = s.replace(/\s*([,;:])\s*/g, '$1').replace(/" \/>/g, '"/>').trim();
  return s;
}
const svgSample = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generator: Editor -->\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="120" height="120" viewBox="0 0 120 120" version="1.1">\n  <metadata>info</metadata>\n  <circle cx="60.000000" cy="60.000000" r="48.123456" fill="#174bd6" id=""/>\n  <path d="M 40.5000 60 L 55.25 75.75 L 82 45" stroke="#ffffff" stroke-width="8" fill="none"/>\n</svg>';
const fonts: [string, string, string, string][] = [
  ['Georgia, "Times New Roman", serif', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 'Klasik + modern', 'Classic + modern'],
  ['"Palatino Linotype", Palatino, "Book Antiqua", serif', '"Trebuchet MS", "Lucida Sans", sans-serif', 'Elegan', 'Elegant'],
  ['"Arial Black", "Helvetica Neue", Arial, sans-serif', 'Georgia, serif', 'Tegas + editorial', 'Bold + editorial'],
  ['"Segoe UI", system-ui, sans-serif', '"Segoe UI", system-ui, sans-serif', 'Satu keluarga', 'One family'],
  ['"Courier New", ui-monospace, monospace', 'system-ui, sans-serif', 'Teknis', 'Technical'],
  ['Impact, "Arial Narrow Bold", sans-serif', 'Verdana, Geneva, sans-serif', 'Poster', 'Poster'],
  ['"Gill Sans", "Gill Sans MT", Calibri, sans-serif', 'Garamond, "Times New Roman", serif', 'Humanis', 'Humanist'],
  ['Didot, "Bodoni MT", "Times New Roman", serif', '"Helvetica Neue", Helvetica, Arial, sans-serif', 'Mode/majalah', 'Fashion magazine'],
];
const scales: [number, string][] = [[1.067, 'Minor Second'], [1.125, 'Major Second'], [1.2, 'Minor Third'], [1.25, 'Major Third'], [1.333, 'Perfect Fourth'], [1.414, 'Augmented Fourth'], [1.5, 'Perfect Fifth'], [1.618, 'Golden Ratio']];
const pattern = (kind: string, a: string, b: string, s: number) => ({
  stripes: `background-color:${b};background-image:repeating-linear-gradient(45deg,${a} 0 ${s / 4}px,transparent ${s / 4}px ${s / 2}px)`,
  dots: `background-color:${b};background-image:radial-gradient(${a} ${round(s / 8, 1)}px,transparent ${round(s / 8, 1) + .5}px);background-size:${s / 2}px ${s / 2}px`,
  grid: `background-color:${b};background-image:linear-gradient(${a} 1px,transparent 1px),linear-gradient(90deg,${a} 1px,transparent 1px);background-size:${s / 2}px ${s / 2}px`,
  checker: `background-color:${b};background-image:conic-gradient(${a} 25%,transparent 0 50%,${a} 0 75%,transparent 0);background-size:${s}px ${s}px`,
  zigzag: `background-color:${b};background-image:linear-gradient(135deg,${a} 25%,transparent 25%),linear-gradient(225deg,${a} 25%,transparent 25%),linear-gradient(45deg,${a} 25%,transparent 25%),linear-gradient(315deg,${a} 25%,${b} 25%);background-position:${s / 2}px 0,${s / 2}px 0,0 0,0 0;background-size:${s}px ${s}px`,
  waves: `background-color:${b};background-image:radial-gradient(circle at 100% 50%,transparent 20%,${a} 21%,${a} 34%,transparent 35%,transparent),radial-gradient(circle at 0% 50%,transparent 20%,${a} 21%,${a} 34%,transparent 35%,transparent);background-size:${s}px ${s * 1.5}px`,
  diagonal: `background-color:${b};background-image:repeating-linear-gradient(-45deg,${a} 0 1px,transparent 1px ${s / 3}px)`,
  cross: `background-color:${b};background-image:radial-gradient(circle,transparent ${s / 5}px,${b} ${s / 5}px),linear-gradient(${a} 2px,transparent 2px),linear-gradient(90deg,${a} 2px,transparent 2px);background-size:${s}px ${s}px`,
} as Record<string, string>)[kind];
const noiseSvg = (freq: number, octaves: number, opacity: number) => `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='${octaves}' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`;
function blob(seed: number, points: number, wobble: number) {
  let r = seed || 1;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pts = Array.from({ length: points }, (_, i) => { const a = i / points * Math.PI * 2, rad = 100 * (1 - wobble / 100 * rnd()); return [120 + rad * Math.cos(a), 120 + rad * Math.sin(a)] });
  const mid = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let d = `M${mid(pts[points - 1], pts[0]).map(x => x.toFixed(1)).join(' ')}`;
  pts.forEach((p, i) => { const m = mid(p, pts[(i + 1) % points]); d += `Q${p.map(x => x.toFixed(1)).join(' ')} ${m.map(x => x.toFixed(1)).join(' ')}` });
  return d + 'Z';
}
const radiusFields = (['tl', 'tr', 'br', 'bl'] as const).map((k, i) => n(k, [['Kiri atas', 'Kanan atas', 'Kanan bawah', 'Kiri bawah'][i], ['Top left', 'Top right', 'Bottom right', 'Bottom left'][i]] as L, 24, 0, 200));

const specs: Record<string, Spec> = {
  'css-shadow': {
    fields: [n('x', ['Geser X', 'Offset X'], 0, -60, 60), n('y', ['Geser Y', 'Offset Y'], 12, -60, 60), n('blur', ['Blur', 'Blur'], 32, 0, 120), n('spread', ['Sebar', 'Spread'], -8, -40, 60), c('color', ['Warna', 'Color'], '#0f172a'), n('alpha', ['Opasitas %', 'Opacity %'], 25, 0, 100),
      { id: 'inset', label: ['Inset', 'Inset'], kind: 'check' }, { id: 'layers', label: ['Lapisan halus (3×)', 'Soft layers (3×)'], kind: 'check' }, c('box', ['Warna kotak', 'Box color'], '#ffffff')],
    run: v => {
      const a = +v.alpha / 100, base = `${v.inset ? 'inset ' : ''}${v.x}px ${v.y}px ${v.blur}px ${v.spread}px ${hexA(v.color, a)}`;
      const shadow = v.layers ? [1, 2, 4].map(k => `${v.inset ? 'inset ' : ''}${round(v.x * k / 4, 1)}px ${round(v.y * k / 4, 1)}px ${round(v.blur * k / 4, 1)}px ${round(v.spread * k / 4, 1)}px ${hexA(v.color, round(a / 2, 2))}`).join(', ') : base;
      return { css: `box-shadow:${shadow};background:${v.box};border-radius:16px`, stage: 'background:#f1f5f9', text: block('.box', `box-shadow: ${shadow};`), file: 'css' };
    },
    sample: { y: 10, blur: 30, spread: 0, alpha: 20 }, expect: 'box-shadow: 0px 10px 30px 0px rgba(15, 23, 42, 0.2);',
  },
  'border-radius': {
    fields: [...radiusFields, { id: 'unit', label: ['Satuan', 'Unit'], kind: 'seg', value: 'px', options: [['px', 'px'], ['%', '%']] }, { id: 'link', label: ['Samakan semua sudut', 'Same for all corners'], kind: 'check' }],
    run: v => { const r = (k: string) => (v.link ? v.tl : v[k]) + v.unit; const val = [r('tl'), r('tr'), r('br'), r('bl')]; const short = val.every(x => x === val[0]) ? val[0] : val.join(' '); return { css: `border-radius:${short};background:#174bd6;color:#fff`, text: block('.box', `border-radius: ${short};`), file: 'css' } },
    sample: { tl: 30, tr: 0, br: 30, bl: 0 }, expect: 'border-radius: 30px 0px 30px 0px;',
  },
  'text-shadow-generator': {
    fields: [{ id: 'text', label: ['Teks', 'Text'], kind: 'text', value: 'LaciKit' }, n('x', ['Geser X', 'Offset X'], 2, -30, 30), n('y', ['Geser Y', 'Offset Y'], 2, -30, 30), n('blur', ['Blur', 'Blur'], 4, 0, 60), c('color', ['Warna bayangan', 'Shadow color'], '#000000'), n('alpha', ['Opasitas %', 'Opacity %'], 40, 0, 100),
      { id: 'style', label: ['Gaya', 'Style'], kind: 'seg', value: 'plain', options: [['plain', ['Biasa', 'Plain']], ['glow', ['Pendar', 'Glow']], ['3d', '3D'], ['outline', ['Garis tepi', 'Outline']]] }, c('fg', ['Warna teks', 'Text color'], '#174bd6')],
    run: v => {
      const col = hexA(v.color, +v.alpha / 100);
      const shadow = v.style === 'glow' ? `0 0 ${v.blur || 8}px ${col}, 0 0 ${(v.blur || 8) * 2}px ${col}` : v.style === '3d' ? Array.from({ length: 6 }, (_, i) => `${i + 1}px ${i + 1}px 0 ${shade(v.fg, .7 - i * .06)}`).join(', ') : v.style === 'outline' ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => `${a}px ${b}px 0 ${v.color}`).join(', ') : `${v.x}px ${v.y}px ${v.blur}px ${col}`;
      return { css: `text-shadow:${shadow};color:${v.fg};font:800 40px system-ui,sans-serif;width:auto;padding:0 16px`, label: v.text || 'LaciKit', text: block('.title', `color: ${v.fg}; text-shadow: ${shadow};`), file: 'css' };
    },
    sample: { x: 2, y: 2, blur: 4, alpha: 50 }, expect: 'text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);',
  },
  'glassmorphism-generator': {
    fields: [n('blur', ['Blur', 'Blur'], 16, 0, 40), n('alpha', ['Transparansi %', 'Transparency %'], 20, 0, 100), c('tint', ['Warna kaca', 'Glass tint'], '#ffffff'), n('border', ['Opasitas tepi %', 'Border opacity %'], 30, 0, 100), n('radius', ['Sudut', 'Radius'], 20, 0, 60), n('sat', ['Saturasi %', 'Saturation %'], 140, 100, 200)],
    run: v => { const css = `background:${hexA(v.tint, +v.alpha / 100)};backdrop-filter:blur(${v.blur}px) saturate(${v.sat}%);-webkit-backdrop-filter:blur(${v.blur}px) saturate(${v.sat}%);border:1px solid ${hexA(v.tint, +v.border / 100)};border-radius:${v.radius}px;box-shadow:0 8px 32px rgba(0, 0, 0, 0.15)`; return { css: css + ';color:#fff', stage: backdrop, text: block('.glass', css), file: 'css' } },
    sample: { blur: 12, alpha: 25 }, expect: 'backdrop-filter: blur(12px) saturate(140%);',
  },
  'neumorphism-generator': {
    fields: [c('bg', ['Warna latar', 'Background'], '#e0e5ec'), n('dist', ['Jarak', 'Distance'], 12, 2, 40), n('blur', ['Blur', 'Blur'], 24, 0, 80), n('intensity', ['Intensitas %', 'Intensity %'], 15, 5, 40), n('radius', ['Sudut', 'Radius'], 24, 0, 80),
      { id: 'shape', label: ['Bentuk', 'Shape'], kind: 'seg', value: 'flat', options: [['flat', ['Datar', 'Flat']], ['concave', ['Cekung', 'Concave']], ['convex', ['Cembung', 'Convex']], ['pressed', ['Ditekan', 'Pressed']]] }],
    run: v => {
      const k = +v.intensity / 100, dark = shade(v.bg, 1 - k), light = shade(v.bg, 1 + k), d = v.dist;
      const shadow = v.shape === 'pressed' ? `inset ${d}px ${d}px ${v.blur}px ${dark}, inset -${d}px -${d}px ${v.blur}px ${light}` : `${d}px ${d}px ${v.blur}px ${dark}, -${d}px -${d}px ${v.blur}px ${light}`;
      const bg = v.shape === 'concave' ? `linear-gradient(145deg, ${shade(v.bg, .92)}, ${shade(v.bg, 1.07)})` : v.shape === 'convex' ? `linear-gradient(145deg, ${shade(v.bg, 1.07)}, ${shade(v.bg, .92)})` : v.bg;
      const css = `border-radius:${v.radius}px;background:${bg};box-shadow:${shadow}`;
      return { css: css + ';color:#64748b', stage: `background:${v.bg}`, text: block('.neu', css), file: 'css' };
    },
    sample: { bg: '#e0e5ec', dist: 10, blur: 20, intensity: 15 }, expect: 'box-shadow: 10px 10px 20px #bec3c9, -10px -10px 20px #ffffff;',
  },
  'neo-brutalism-generator': {
    fields: [c('bg', ['Warna isi', 'Fill'], '#facc15'), c('ink', ['Warna garis', 'Ink'], '#111111'), n('border', ['Tebal garis', 'Border width'], 3, 1, 8), n('offset', ['Bayangan', 'Shadow offset'], 6, 0, 16), n('radius', ['Sudut', 'Radius'], 8, 0, 30)],
    run: v => { const css = `background:${v.bg};color:${v.ink};border:${v.border}px solid ${v.ink};border-radius:${v.radius}px;box-shadow:${v.offset}px ${v.offset}px 0 ${v.ink};font-weight:800`; return { css, stage: 'background:#fef3c7', text: block('.brutal', css) + '\n\n' + block('.brutal:hover', `transform: translate(${v.offset / 2}px, ${v.offset / 2}px); box-shadow: ${v.offset / 2}px ${v.offset / 2}px 0 ${v.ink};`), file: 'css' } },
    sample: { offset: 6 }, expect: 'box-shadow: 6px 6px 0 #111111;',
  },
  'css-button-generator': {
    fields: [{ id: 'label', label: ['Teks tombol', 'Button text'], kind: 'text', value: 'Mulai sekarang' }, c('bg', ['Warna', 'Color'], '#174bd6'), c('fg', ['Warna teks', 'Text color'], '#ffffff'), n('px', ['Padding horizontal', 'Horizontal padding'], 24, 4, 60), n('py', ['Padding vertikal', 'Vertical padding'], 12, 2, 30), n('radius', ['Sudut', 'Radius'], 10, 0, 40), n('size', ['Ukuran huruf', 'Font size'], 16, 10, 32),
      { id: 'style', label: ['Gaya', 'Style'], kind: 'seg', value: 'solid', options: [['solid', ['Solid', 'Solid']], ['outline', ['Garis', 'Outline']], ['gradient', ['Gradien', 'Gradient']], ['soft', ['Lembut', 'Soft']]] }],
    run: v => {
      const bg = v.style === 'outline' ? 'transparent' : v.style === 'gradient' ? `linear-gradient(135deg, ${v.bg}, ${shade(v.bg, .7)})` : v.style === 'soft' ? hexA(v.bg, .14) : v.bg;
      const color = v.style === 'outline' || v.style === 'soft' ? v.bg : v.fg;
      const css = `display:inline-flex;align-items:center;justify-content:center;padding:${v.py}px ${v.px}px;font:600 ${v.size}px system-ui,sans-serif;color:${color};background:${bg};border:2px solid ${v.style === 'outline' ? v.bg : 'transparent'};border-radius:${v.radius}px;cursor:pointer;transition:transform .15s,box-shadow .15s`;
      return { css: css + ';width:auto;height:auto', label: v.label, stage: 'background:#fff', text: block('.btn', css) + '\n\n' + block('.btn:hover', `transform: translateY(-1px); box-shadow: 0 6px 16px ${hexA(v.bg, .35)};`) + '\n\n' + block('.btn:focus-visible', `outline: 3px solid ${hexA(v.bg, .45)}; outline-offset: 2px;`), file: 'css' };
    },
    sample: { style: 'solid' }, expect: 'padding: 12px 24px;',
  },
  'css-blob-generator': {
    fields: [n('points', ['Titik', 'Points'], 7, 3, 12), n('wobble', ['Keacakan %', 'Randomness %'], 35, 0, 70), n('seed', ['Seed', 'Seed'], 7), c('color', ['Warna', 'Color'], '#174bd6'), c('color2', ['Warna 2', 'Color 2'], '#e11d48')],
    button: ['Bentuk baru', 'New shape'],
    run: (v, _t) => {
      const seed = +v.seed || Math.floor(Math.random() * 1e6);
      const d = blob(seed, +v.points, +v.wobble);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.color}"/><stop offset="1" stop-color="${v.color2}"/></linearGradient></defs><path d="${d}" fill="url(#g)"/></svg>`;
      return { svg, text: svg, file: 'svg' };
    },
    sample: { seed: 7 }, expect: '<path d="M',
  },
  'css-noise-generator': {
    fields: [n('freq', ['Frekuensi', 'Frequency'], .8, .1, 2, .05), n('octaves', ['Oktaf', 'Octaves'], 3, 1, 6), n('opacity', ['Opasitas %', 'Opacity %'], 25, 0, 100), c('bg', ['Warna dasar', 'Base color'], '#174bd6')],
    run: v => { const url = `url("data:image/svg+xml,${noiseSvg(+v.freq, +v.octaves, +v.opacity / 100).replace(/%/g, '%25').replace(/"/g, "'").replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`; const css = `background-color:${v.bg};background-image:${url}`; return { css: css + ';width:100%;height:220px;color:#fff', text: block('.noise', css), file: 'css' } },
    sample: { freq: .8 }, expect: 'feTurbulence',
  },
  'css-pattern-generator': {
    fields: [{ id: 'kind', label: ['Pola', 'Pattern'], kind: 'select', value: 'dots', options: [['dots', ['Titik', 'Dots']], ['stripes', ['Garis miring', 'Stripes']], ['grid', ['Kisi', 'Grid']], ['checker', ['Papan catur', 'Checkerboard']], ['zigzag', 'Zigzag'], ['waves', ['Gelombang', 'Waves']], ['diagonal', ['Diagonal tipis', 'Fine diagonal']], ['cross', ['Silang', 'Cross']]] }, c('a', ['Warna pola', 'Pattern color'], '#174bd6'), c('b', ['Warna latar', 'Background'], '#e0e7ff'), n('size', ['Ukuran', 'Size'], 32, 8, 120)],
    run: v => { const css = pattern(v.kind, v.a, v.b, +v.size); return { css: css + ';width:100%;height:220px;color:transparent', text: block('.pattern', css), file: 'css' } },
    sample: { kind: 'grid', size: 40 }, expect: 'background-size: 20px 20px;',
  },
  'type-scale': {
    fields: [n('base', ['Ukuran dasar (px)', 'Base size (px)'], 16, 10, 24), { id: 'ratio', label: ['Rasio', 'Ratio'], kind: 'select', value: 1.25, options: scales.map(([r, name]) => [r, `${r} · ${name}`]) }, n('steps', ['Langkah naik', 'Steps up'], 6, 2, 10), { id: 'unit', label: ['Satuan', 'Unit'], kind: 'seg', value: 'rem', options: [['rem', 'rem'], ['px', 'px']] }],
    run: v => {
      const names = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl'];
      const list = Array.from({ length: +v.steps + 2 }, (_, i) => { const px = +v.base * (+v.ratio) ** (i - 2); return [names[i], px] as [string, number] });
      const val = (px: number) => v.unit === 'rem' ? round(px / 16, 3) + 'rem' : round(px, 2) + 'px';
      const html = `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui,sans-serif;margin:16px">${[...list].reverse().map(([nm, px]) => `<div style="font-size:${px}px;line-height:1.2;margin:4px 0;white-space:nowrap;overflow:hidden">${nm} · ${round(px, 1)}px — Laci</div>`).join('')}</body>`;
      return { html, table: { head: ['Token', 'px', v.unit], rows: list.map(([nm, px]) => [nm, round(px, 2), val(px)]) }, text: ':root {\n' + list.map(([nm, px]) => `  --text-${nm}: ${val(px)};`).join('\n') + '\n}', file: 'css' };
    },
    sample: { base: 16, ratio: 1.25, steps: 4, unit: 'rem' }, expect: '--text-lg: 1.25rem;',
  },
  'font-pairing': {
    fields: [{ id: 'pair', label: ['Pasangan', 'Pairing'], kind: 'select', value: 0, options: fonts.map((f, i) => [i, [f[2], f[3]]]) }, { id: 'head', label: ['Judul contoh', 'Sample heading'], kind: 'text', value: 'Semua alat dalam satu laci' }, n('hsize', ['Ukuran judul', 'Heading size'], 40, 20, 72)],
    run: v => {
      const [h, b] = fonts[+v.pair];
      const html = `<!doctype html><meta charset="utf-8"><body style="margin:24px;color:#111"><h1 style="font-family:${h.replace(/"/g, "'")};font-size:${v.hsize}px;line-height:1.15;margin:0 0 12px">${String(v.head).replace(/</g, '&lt;')}</h1><p style="font-family:${b.replace(/"/g, "'")};font-size:17px;line-height:1.6;max-width:60ch">LaciKit memproses file langsung di browser. Tidak ada unggahan, tidak ada akun. Pasangan huruf ini memakai font sistem, jadi tanpa unduhan tambahan.</p></body>`;
      return { html, text: block('h1, h2, h3', `font-family: ${h};`) + '\n\n' + block('body', `font-family: ${b};`), file: 'css', note: ['Hanya font bawaan sistem; tidak ada permintaan ke layanan font.', 'System fonts only; nothing is requested from font services.'] };
    },
    sample: { pair: 0 }, expect: 'font-family: Georgia',
  },
  'spacing-calculator': {
    fields: [n('base', ['Unit dasar (px)', 'Base unit (px)'], 4, 2, 16), { id: 'scale', label: ['Skala', 'Scale'], kind: 'seg', value: 'linear', options: [['linear', ['Linear', 'Linear']], ['tailwind', 'Tailwind'], ['fib', 'Fibonacci'], ['double', ['Kelipatan 2', 'Doubling']]] }, n('steps', ['Jumlah', 'Steps'], 10, 4, 16)],
    run: v => {
      const b = +v.base, k = +v.steps;
      const mult = v.scale === 'tailwind' ? [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32] : v.scale === 'fib' ? [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597] : v.scale === 'double' ? Array.from({ length: 16 }, (_, i) => 2 ** (i - 1)) : Array.from({ length: 16 }, (_, i) => i + 1);
      const list = mult.slice(0, k).map((m, i) => [i + 1, round(m * b, 2)] as [number, number]);
      return { table: { head: ['Token', 'px', 'rem'], rows: list.map(([i, px]) => [`space-${i}`, px, round(px / 16, 4)]) }, text: ':root {\n' + list.map(([i, px]) => `  --space-${i}: ${round(px / 16, 4)}rem; /* ${px}px */`).join('\n') + '\n}', file: 'css' };
    },
    sample: { base: 4, scale: 'linear', steps: 4 }, expect: '--space-4: 1rem; /* 16px */',
  },
  'clamp-generator': {
    fields: [n('min', ['Ukuran minimum (px)', 'Min size (px)'], 16), n('max', ['Ukuran maksimum (px)', 'Max size (px)'], 32), n('vmin', ['Lebar layar min (px)', 'Min viewport (px)'], 360), n('vmax', ['Lebar layar maks (px)', 'Max viewport (px)'], 1280), n('root', ['Font root (px)', 'Root font (px)'], 16), { id: 'prop', label: ['Properti', 'Property'], kind: 'text', value: 'font-size' }],
    run: (v, t) => {
      const [a, b, x1, x2, r] = [+v.min, +v.max, +v.vmin, +v.vmax, +v.root || 16];
      if (x2 <= x1) throw new Error(t('Lebar maks harus lebih besar.', 'Max viewport must be larger.'));
      const slope = (b - a) / (x2 - x1), inter = a - slope * x1;
      const value = `clamp(${round(a / r, 4)}rem, ${round(inter / r, 4)}rem + ${round(slope * 100, 4)}vw, ${round(b / r, 4)}rem)`;
      return { rows: [[['Nilai', 'Value'], value], [['Di 768px', 'At 768px'], round(Math.min(b, Math.max(a, inter + slope * 768)), 2) + 'px']], text: `${v.prop || 'font-size'}: ${value};`, file: 'css' };
    },
    sample: { min: 16, max: 32, vmin: 320, vmax: 1280 }, expect: 'font-size: clamp(1rem, 0.6667rem + 1.6667vw, 2rem);',
  },
  'responsive-font-calculator': {
    fields: [n('min', ['Ukuran HP (px)', 'Mobile size (px)'], 28), n('max', ['Ukuran desktop (px)', 'Desktop size (px)'], 56), n('vmin', ['Lebar HP (px)', 'Mobile width (px)'], 375), n('vmax', ['Lebar desktop (px)', 'Desktop width (px)'], 1440), n('lh', ['Tinggi baris', 'Line height'], 1.15, 0.9, 2, .05)],
    run: (v, t) => {
      const [a, b, x1, x2] = [+v.min, +v.max, +v.vmin, +v.vmax];
      if (x2 <= x1) throw new Error(t('Lebar desktop harus lebih besar.', 'Desktop width must be larger.'));
      const slope = (b - a) / (x2 - x1), inter = a - slope * x1;
      const value = `clamp(${round(a / 16, 4)}rem, ${round(inter / 16, 4)}rem + ${round(slope * 100, 4)}vw, ${round(b / 16, 4)}rem)`;
      return { table: { head: [t('Lebar layar', 'Viewport'), t('Ukuran', 'Size')], rows: [320, 375, 414, 768, 1024, 1280, 1440, 1920].map(w => [w + 'px', round(Math.min(b, Math.max(a, inter + slope * w)), 1) + 'px']) }, text: block('h1', `font-size: ${value}; line-height: ${v.lh};`), file: 'css' };
    },
    sample: { min: 28, max: 56, vmin: 375, vmax: 1440 }, expect: 'font-size: clamp(1.75rem',
  },
  'px-to-rem': {
    fields: [{ id: 'values', label: ['Nilai (px atau rem, pisahkan spasi/baris)', 'Values (px or rem, space/line separated)'], kind: 'area', value: '12px 14px 16px 24px 2rem' }, n('root', ['Ukuran root (px)', 'Root size (px)'], 16)],
    run: v => { const r = +v.root || 16; const items = String(v.values).split(/[\s,]+/).filter(Boolean); return { table: { head: ['Input', 'px', 'rem', 'em'], rows: items.map(s => { const x = parseFloat(s); const px = /rem|em$/.test(s) ? x * r : x; return [s, round(px, 3), round(px / r, 4) + 'rem', round(px / r, 4) + 'em'] }) }, text: items.map(s => { const x = parseFloat(s); return /rem$/.test(s) ? `${s} = ${round(x * r, 3)}px` : `${s} = ${round(x / r, 4)}rem` }).join('\n') } },
    sample: { values: '24px 1.5rem', root: 16 }, expect: '24px = 1.5rem\n1.5rem = 24px',
  },
  'viewport-calculator': {
    fields: [n('px', ['Ukuran (px)', 'Size (px)'], 48), n('vw', ['Lebar viewport (px)', 'Viewport width (px)'], 1440), n('vh', ['Tinggi viewport (px)', 'Viewport height (px)'], 900)],
    run: v => ({ rows: [['vw', round(+v.px / +v.vw * 100, 4) + 'vw'], ['vh', round(+v.px / +v.vh * 100, 4) + 'vh'], ['vmin', round(+v.px / Math.min(+v.vw, +v.vh) * 100, 4) + 'vmin'], ['vmax', round(+v.px / Math.max(+v.vw, +v.vh) * 100, 4) + 'vmax'], [['1vw =', '1vw ='], round(+v.vw / 100, 2) + 'px']] }),
    sample: { px: 72, vw: 1440, vh: 900 }, expect: 'vw: 5vw',
  },
  'grid-calculator': {
    fields: [n('width', ['Lebar kontainer (px)', 'Container width (px)'], 1200), n('cols', ['Kolom', 'Columns'], 12, 1, 24), n('gutter', ['Gutter (px)', 'Gutter (px)'], 24), n('margin', ['Margin luar (px)', 'Outer margin (px)'], 0), n('span', ['Lebar untuk span', 'Width for span'], 4)],
    run: v => {
      const col = (+v.width - 2 * +v.margin - (+v.cols - 1) * +v.gutter) / +v.cols;
      const span = (k: number) => k * col + (k - 1) * +v.gutter;
      const html = `<!doctype html><body style="margin:12px"><div style="display:grid;grid-template-columns:repeat(${v.cols},1fr);gap:${Math.max(2, +v.gutter / 4)}px">${Array.from({ length: +v.cols }, (_, i) => `<div style="height:120px;background:#c7d2fe;font:12px sans-serif;display:grid;place-items:center">${i + 1}</div>`).join('')}</div></body>`;
      return { rows: [[['Lebar kolom', 'Column width'], round(col, 2) + 'px'], [[`Span ${v.span}`, `Span ${v.span}`], round(span(+v.span), 2) + 'px'], [['Kolom %', 'Column %'], round(col / +v.width * 100, 4) + '%']], html, text: block('.grid', `display: grid; grid-template-columns: repeat(${v.cols}, minmax(0, 1fr)); column-gap: ${v.gutter}px; max-width: ${v.width}px; padding-inline: ${v.margin}px; margin-inline: auto;`), file: 'css' };
    },
    sample: { width: 1200, cols: 12, gutter: 24, margin: 0, span: 4 }, expect: 'Column width: 78px',
  },
  'golden-ratio': {
    fields: [n('value', ['Nilai', 'Value'], 16)],
    run: v => { const phi = (1 + Math.sqrt(5)) / 2, x = +v.value; return { rows: [['× φ', round(x * phi, 4)], ['÷ φ', round(x / phi, 4)], ['× φ²', round(x * phi * phi, 4)], ['÷ φ²', round(x / phi / phi, 4)], [['Bagian besar (A)', 'Larger part (A)'], round(x / phi, 4)], [['Bagian kecil (B)', 'Smaller part (B)'], round(x - x / phi, 4)], ['φ', round(phi, 10)]] } },
    sample: { value: 100 }, expect: '× φ: 161.8034',
  },
  'svg-optimizer': {
    fields: [{ id: 'svg', label: ['Kode SVG', 'SVG code'], kind: 'area' }, n('precision', ['Desimal', 'Decimals'], 2, 0, 6)],
    run: v => { if (!String(v.svg).trim()) return ''; const out = optimizeSvg(v.svg, +v.precision); return { svg: out, text: out, file: 'svg', note: [`${v.svg.length} → ${out.length} byte (−${Math.round((1 - out.length / v.svg.length) * 100)}%)`, `${v.svg.length} → ${out.length} bytes (−${Math.round((1 - out.length / v.svg.length) * 100)}%)`] } },
    sample: { svg: svgSample }, expect: '<circle cx="60" cy="60" r="48.12" fill="#174bd6"/>',
  },
  'svg-inspector': {
    fields: [{ id: 'svg', label: ['Kode SVG', 'SVG code'], kind: 'area' }],
    run: (v, t) => {
      const s = String(v.svg);
      if (!s.trim()) return '';
      if (!/<svg[\s>]/i.test(s)) throw new Error(t('Bukan SVG.', 'Not an SVG.'));
      const root = s.match(/<svg\b[^>]*>/i)![0], attr = (n: string) => root.match(new RegExp(`\\s${n}="([^"]*)"`))?.[1] ?? '—';
      const tags: Record<string, number> = {}; for (const m of s.matchAll(/<([a-zA-Z][\w:-]*)/g)) tags[m[1]] = (tags[m[1]] ?? 0) + 1;
      const colors = [...new Set([...s.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi)].map(m => m[0].toLowerCase()))];
      const risky = [/<script/i.test(s) && 'script', /\son\w+=/i.test(s) && 'event handlers', /href="(?!#|data:)/i.test(s) && 'external links', /<foreignObject/i.test(s) && 'foreignObject'].filter(Boolean);
      return { rows: [['viewBox', attr('viewBox')], [['Lebar × tinggi', 'Width × height'], `${attr('width')} × ${attr('height')}`], [['Elemen', 'Elements'], Object.values(tags).reduce((a, b) => a + b, 0)], [['Ukuran', 'Size'], new TextEncoder().encode(s).length + ' B'], [['Warna', 'Colors'], colors.join(', ') || '—'], ['ID', [...s.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]).join(', ') || '—'], [['Risiko', 'Risks'], risky.join(', ') || t('Tidak ada', 'None')]], table: { head: ['Tag', 'Count'], rows: Object.entries(tags).sort((a, b) => b[1] - a[1]) } };
    },
    sample: { svg: svgSample }, expect: 'viewBox: 0 0 120 120',
  },
  'svg-tools': {
    fields: [{ id: 'svg', label: ['Kode SVG', 'SVG code'], kind: 'area' }, { id: 'to', label: ['Ubah ke', 'Convert to'], kind: 'seg', value: 'datauri', options: [['datauri', 'Data URI'], ['base64', 'Base64'], ['css', 'CSS background'], ['jsx', 'React JSX']] }],
    run: (v, t) => {
      const s = optimizeSvg(String(v.svg), 3);
      if (!s) return '';
      const uri = 'data:image/svg+xml,' + s.replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\s+/g, ' ');
      const b64 = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s)));
      const jsx = s.replace(/\s(class)=/g, ' className=').replace(/\s([a-z]+)-([a-z])([a-z]*)=/g, (_, a, b, c) => ` ${a}${b.toUpperCase()}${c}=`).replace(/\sxmlns:xlink="[^"]*"/, '').replace(/xlink:href/g, 'href');
      const out = v.to === 'base64' ? b64 : v.to === 'css' ? `background-image: url("${uri}");` : v.to === 'jsx' ? `export default function Icon(props) {\n  return (\n    ${jsx.replace(/<svg/, '<svg {...props}')}\n  );\n}` : uri;
      return { svg: s, text: out, note: [`Data URI ${uri.length} B · Base64 ${b64.length} B`, `Data URI ${uri.length} B · Base64 ${b64.length} B`] };
    },
    sample: { svg: svgSample, to: 'jsx' }, expect: 'strokeWidth="8"',
  },
  'barcode-generator': {
    fields: [{ id: 'text', label: ['Isi (Code 128)', 'Content (Code 128)'], kind: 'text', value: 'LACI-2026' }, ...barFields],
    run: (v, t) => { if (!v.text) return ''; const svg = barSvg(code128(v.text, t), v.text, { h: +v.h, module: +v.module, color: v.color, bg: v.bg, text: v.text !== false && v.text }); return { svg, text: svg, file: 'svg' } },
    sample: { text: 'LACI' }, expect: '<svg',
  },
  'ean-barcode': {
    fields: [{ id: 'code', label: ['EAN-13 (12 atau 13 digit)', 'EAN-13 (12 or 13 digits)'], kind: 'text', value: '899123456789' }, ...barFields],
    run: (v, t) => { const { bits, digits } = ean13(v.code, t); const svg = barSvg(bits, `${digits[0]} ${digits.slice(1, 7)} ${digits.slice(7)}`, { h: +v.h, module: +v.module, color: v.color, bg: v.bg, text: v.text, guards: [0, 45, 92] }); return { svg, text: svg, rows: [[['Kode lengkap', 'Full code'], digits], [['Digit cek', 'Check digit'], digits[12]]], file: 'svg' } },
    sample: { code: '400638133393' }, expect: 'Full code: 4006381333931',
  },
  'upc-barcode': {
    fields: [{ id: 'code', label: ['UPC-A (11 atau 12 digit)', 'UPC-A (11 or 12 digits)'], kind: 'text', value: '03600029145' }, ...barFields],
    run: (v, t) => {
      let d = String(v.code).replace(/\D/g, '');
      const check = (x: string) => (10 - [...x].reduce((s, c, i) => s + +c * (i % 2 ? 1 : 3), 0) % 10) % 10;
      if (d.length === 11) d += check(d);
      if (d.length !== 12) throw new Error(t('UPC-A butuh 11 atau 12 digit.', 'UPC-A needs 11 or 12 digits.'));
      if (check(d.slice(0, 11)) !== +d[11]) throw new Error(t(`Digit cek salah; seharusnya ${check(d.slice(0, 11))}.`, `Wrong check digit; it should be ${check(d.slice(0, 11))}.`));
      const { bits } = ean13('0' + d, t);
      const svg = barSvg(bits, `${d[0]} ${d.slice(1, 6)} ${d.slice(6, 11)} ${d[11]}`, { h: +v.h, module: +v.module, color: v.color, bg: v.bg, text: v.text, guards: [0, 45, 92] });
      return { svg, text: svg, rows: [[['Kode lengkap', 'Full code'], d], [['Digit cek', 'Check digit'], d[11]]], file: 'svg' };
    },
    sample: { code: '03600029145' }, expect: 'Full code: 036000291452',
  },
};
export default specs;
