import type { Spec, Field, T } from './types.ts';
import { imageField, imageAccept, canvas, bitmap, need, out, encode, cover, contain, wrap, sans, mono, stem, hexRgb, blur } from './_img.ts';
import { readMeta, stripMeta } from './_exif.ts';
import { encodeGif, decodeGif, encodeIco } from './_gif.ts';

type L = [string, string];
type Ctx = OffscreenCanvasRenderingContext2D;
const range = (id: string, label: L, value: number, min: number, max: number, step = 1): Field => ({ id, label, kind: 'range', value, min, max, step });
const color = (id: string, label: L, value: string): Field => ({ id, label, kind: 'color', value });
const text = (id: string, label: L, value: string): Field => ({ id, label, kind: 'text', value });

// ---------- Metadata ----------
const metaView: Spec = {
  browser: true, fields: [{ ...imageField(), accept: imageAccept + ',.heic,.tif,.tiff' }],
  run: async (v, t) => {
    if (!need(v.files, t)) return '';
    const f: File = v.files[0], m = readMeta(await f.arrayBuffer());
    const rows: [L | string, string | number][] = [[['Format', 'Format'], m.format], [['Ukuran file', 'File size'], (f.size / 1024).toFixed(1) + ' KB'], [['Tag metadata', 'Metadata tags'], m.tags.filter(x => x.group !== 'File').length]];
    if (m.gps) rows.push([['Lokasi GPS', 'GPS location'], m.gps.map(x => x.toFixed(6)).join(', ')]);
    return {
      rows, table: m.tags.length ? { head: [t('Grup', 'Group'), 'Tag', t('Nilai', 'Value')], rows: m.tags.map(x => [x.group, x.tag, x.value]) } : undefined,
      note: m.gps ? ['Foto ini menyimpan lokasi GPS. Hapus metadata sebelum dibagikan.', 'This photo stores a GPS location. Remove metadata before sharing.'] : m.tags.some(x => x.group !== 'File') ? undefined : ['Tidak ada metadata EXIF/XMP yang ditemukan.', 'No EXIF/XMP metadata found.'],
    };
  },
};
const metaStrip: Spec = {
  browser: true, fields: [imageField(true), { id: 'icc', label: ['Pertahankan profil warna (ICC)', 'Keep color profile (ICC)'], kind: 'check', value: true }],
  run: async (v, t) => {
    if (!need(v.files, t)) return '';
    const output = [], rows: (string | number)[][] = [];
    for (const f of v.files as File[]) {
      const buf = await f.arrayBuffer(), count = (b: ArrayBuffer) => readMeta(b).tags.filter(x => x.group !== 'File').length, before = count(buf);
      let data: Blob, how: string;
      const stripped = stripMeta(buf, v.icc);
      if (stripped) { data = new Blob([stripped as BlobPart], { type: f.type }); how = t('Tanpa kompresi ulang', 'Lossless') }
      else { const b = await bitmap(f, t), [c, x] = canvas(b.width, b.height); x.drawImage(b, 0, 0); b.close(); data = await encode(c, 'image/png'); how = t('Disimpan ulang sebagai PNG', 'Re-saved as PNG') }
      const after = count(await data.arrayBuffer());
      output.push({ name: `${stem(f.name)}-clean.${stripped ? f.name.split('.').pop() : 'png'}`, blob: data });
      rows.push([f.name, before, after, how, `${(f.size / 1024).toFixed(1)} → ${(data.size / 1024).toFixed(1)} KB`]);
    }
    return { output, table: { head: ['File', t('Tag sebelum', 'Tags before'), t('Tag sesudah', 'Tags after'), t('Cara', 'Method'), t('Ukuran', 'Size')], rows } };
  },
};

// ---------- Icons ----------
const iconSizes = [16, 32, 48, 64, 128, 180, 192, 256, 512];
async function squares(src: OffscreenCanvas | ImageBitmap, sizes: number[], pad = 0, bg = '', radius = 0) {
  return Promise.all(sizes.map(async s => {
    const [c, x] = canvas(s, s);
    if (bg) { x.fillStyle = bg; x.beginPath(); x.roundRect(0, 0, s, s, s * radius / 100); x.fill() }
    const p = s * pad / 100; contain(x, src, s - 2 * p, s - 2 * p, p, p);
    return { size: s, blob: await c.convertToBlob({ type: 'image/png' }) };
  }));
}
const manifest = (name: string, bg: string) => JSON.stringify({ name, short_name: name, icons: [192, 512].map(s => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })), theme_color: bg, background_color: bg, display: 'standalone' }, null, 2);
const headHtml = '<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">';
async function faviconSet(src: OffscreenCanvas | ImageBitmap, v: Record<string, any>) {
  const set = await squares(src, iconSizes, +v.pad || 0, v.bgOn ? v.bg : '', +v.radius || 0);
  const by = (s: number) => set.find(x => x.size === s)!.blob;
  return {
    output: [
      { name: 'favicon.ico', blob: await encodeIco(set.filter(x => [16, 32, 48].includes(x.size))) },
      { name: 'favicon-16x16.png', blob: by(16) }, { name: 'favicon-32x32.png', blob: by(32) },
      { name: 'apple-touch-icon.png', blob: by(180) }, { name: 'icon-192.png', blob: by(192) }, { name: 'icon-512.png', blob: by(512) },
      { name: 'site.webmanifest', blob: new Blob([manifest(v.name || 'App', v.bg || '#ffffff')], { type: 'application/manifest+json' }) },
    ],
    text: headHtml, file: 'html',
  };
}
const iconStyle: Field[] = [range('pad', ['Jarak tepi %', 'Padding %'], 0, 0, 30), { id: 'bgOn', label: ['Latar berwarna', 'Colored background'], kind: 'check', value: false }, color('bg', ['Warna latar', 'Background'], '#174bd6'), range('radius', ['Sudut latar %', 'Background radius %'], 20, 0, 50)];
function letterIcon(v: Record<string, any>) {
  const s = 512, [c, x] = canvas(s, s);
  x.fillStyle = v.bg; x.beginPath(); if (v.shape === 'circle') x.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); else x.roundRect(0, 0, s, s, v.shape === 'rounded' ? s * .22 : 0); x.fill();
  const txt = [...String(v.text || 'L')].slice(0, 3).join(''), size = s * (txt.length === 1 ? .62 : txt.length === 2 ? .48 : .36) * +v.scale / 100;
  x.fillStyle = v.fg; x.font = `${v.weight} ${size}px ${v.font === 'serif' ? 'Georgia, serif' : v.font === 'mono' ? mono : sans}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const m = x.measureText(txt); x.fillText(txt, s / 2, s / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 + size * .04);
  return c;
}

// ---------- Mockups & frames ----------
type Frame = (x: Ctx, w: number, h: number, v: Record<string, any>) => { w: number; h: number; draw: (img: ImageBitmap) => void };
function shadowed(x: Ctx, on: boolean, fn: () => void) { x.save(); if (on) { x.shadowColor = 'rgba(15,23,42,.35)'; x.shadowBlur = 60; x.shadowOffsetY = 24 } fn(); x.restore() }
const windowFrame = (style: 'browser' | 'mac' | 'win'): Frame => (x, w, h, v) => {
  const bar = style === 'win' ? 40 : style === 'browser' ? 64 : 44, r = style === 'win' ? 8 : 14, dark = v.theme === 'dark';
  return {
    w, h: h + bar, draw: img => {
      const fill = dark ? '#1f2937' : '#eef0f3';
      x.beginPath(); x.roundRect(0, 0, w, h + bar, r); x.save(); x.clip();
      x.fillStyle = fill; x.fillRect(0, 0, w, bar); x.drawImage(img, 0, bar, w, h); x.restore();
      if (style === 'win') {
        x.fillStyle = dark ? '#e5e7eb' : '#111827'; x.font = `14px ${sans}`; x.textBaseline = 'middle'; x.fillText(v.title || '', 16, bar / 2);
        const glyph = ['—', '☐', '✕']; glyph.forEach((g, i) => { x.textAlign = 'center'; x.fillText(g, w - 138 + i * 46 + 23, bar / 2) }); x.textAlign = 'left';
      } else {
        ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(22 + i * 20, style === 'browser' ? 20 : bar / 2, 6, 0, Math.PI * 2); x.fill() });
        if (style === 'browser') {
          x.fillStyle = dark ? '#111827' : '#ffffff'; x.beginPath(); x.roundRect(90, 30, w - 180, 26, 13); x.fill();
          x.fillStyle = dark ? '#9ca3af' : '#6b7280'; x.font = `13px ${sans}`; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(v.url || 'laci.kit', w / 2, 43); x.textAlign = 'left';
          x.fillStyle = dark ? '#e5e7eb' : '#374151'; x.fillText(v.title || '', 90, 16);
        } else if (v.title) { x.fillStyle = dark ? '#e5e7eb' : '#374151'; x.font = `600 13px ${sans}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(v.title, w / 2, bar / 2); x.textAlign = 'left' }
      }
    },
  };
};
const phoneFrame: Frame = (x, w, h, v) => {
  const sw = 390 * 2, sh = 844 * 2, bez = 36, W = sw + bez * 2, H = sh + bez * 2;
  return { w: W, h: H, draw: img => {
    x.fillStyle = v.body ?? '#111827'; x.beginPath(); x.roundRect(0, 0, W, H, 120); x.fill();
    x.save(); x.beginPath(); x.roundRect(bez, bez, sw, sh, 90); x.clip(); x.fillStyle = '#000'; x.fillRect(bez, bez, sw, sh); cover(x, img, sw, sh, bez, bez); x.restore();
    x.fillStyle = '#000'; x.beginPath(); x.roundRect(W / 2 - 120, bez + 22, 240, 70, 35); x.fill();
  } };
};
const laptopFrame: Frame = (x, w, h, v) => {
  const sw = 1440, sh = 900, bez = 28, W = sw + bez * 2 + 240, lidH = sh + bez * 2, H = lidH + 70, lx = 120;
  return { w: W, h: H, draw: img => {
    x.fillStyle = v.body ?? '#1f2937'; x.beginPath(); x.roundRect(lx, 0, sw + bez * 2, lidH, [28, 28, 0, 0]); x.fill();
    x.save(); x.beginPath(); x.rect(lx + bez, bez, sw, sh); x.clip(); x.fillStyle = '#000'; x.fillRect(lx + bez, bez, sw, sh); cover(x, img, sw, sh, lx + bez, bez); x.restore();
    const g = x.createLinearGradient(0, lidH, 0, H); g.addColorStop(0, '#d1d5db'); g.addColorStop(1, '#9ca3af'); x.fillStyle = g; x.beginPath(); x.roundRect(0, lidH, W, 46, [0, 0, 40, 40]); x.fill();
    x.fillStyle = '#6b7280'; x.beginPath(); x.roundRect(W / 2 - 120, lidH, 240, 14, [0, 0, 10, 10]); x.fill();
  } };
};
const bgField: Field = { id: 'bg', label: ['Latar', 'Background'], kind: 'select', value: 'gradient', options: [['gradient', ['Gradien', 'Gradient']], ['solid', ['Warna polos', 'Solid color']], ['none', ['Transparan', 'Transparent']]] };
function paintBg(x: Ctx, W: number, H: number, v: Record<string, any>) {
  if (v.bg === 'none') return;
  if (v.bg === 'solid') { x.fillStyle = v.c1; x.fillRect(0, 0, W, H); return }
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, v.c1); g.addColorStop(1, v.c2); x.fillStyle = g; x.fillRect(0, 0, W, H);
}
const mockup = (frame: Frame, extra: Field[] = []): Spec => ({
  browser: true,
  fields: [imageField(), ...extra, bgField, color('c1', ['Warna 1', 'Color 1'], '#6366f1'), color('c2', ['Warna 2', 'Color 2'], '#ec4899'), range('pad', ['Jarak tepi', 'Padding'], 80, 0, 240), { id: 'shadow', label: ['Bayangan', 'Shadow'], kind: 'check', value: true }, { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] }],
  run: async (v, t) => {
    if (!need(v.files, t)) return '';
    // The frame renders alone first so the shadow follows its real outline.
    const img = await bitmap(v.files[0], t), [, probe] = canvas(1, 1), size = frame(probe, img.width, img.height, v), pad = +v.pad;
    const [fc, fx] = canvas(size.w, size.h); frame(fx, img.width, img.height, v).draw(img); img.close();
    const [c, x] = canvas(size.w + pad * 2, size.h + pad * 2); paintBg(x, c.width, c.height, v);
    shadowed(x, v.shadow, () => x.drawImage(fc, pad, pad));
    return { output: [await out(c, v.files[0], 'mockup', v.format)], rows: [[['Ukuran', 'Size'], `${c.width} × ${c.height}`]] };
  },
});
const themeField: Field = { id: 'theme', label: ['Tema', 'Theme'], kind: 'seg', value: 'light', options: [['light', ['Terang', 'Light']], ['dark', ['Gelap', 'Dark']]] };

// ---------- Social sizes ----------
const social: Record<string, [number, number, L]> = {
  'instagram-post-image': [1080, 1080, ['Instagram post 1080×1080', 'Instagram post 1080×1080']],
  'instagram-story-image': [1080, 1920, ['Instagram story 1080×1920', 'Instagram story 1080×1920']],
  'x-post-image': [1600, 900, ['X post 1600×900', 'X post 1600×900']],
  'x-header-image': [1500, 500, ['Header X 1500×500', 'X header 1500×500']],
  'linkedin-post-image': [1200, 627, ['LinkedIn post 1200×627', 'LinkedIn post 1200×627']],
  'linkedin-banner-image': [1584, 396, ['Banner LinkedIn 1584×396', 'LinkedIn banner 1584×396']],
  'youtube-thumbnail-image': [1280, 720, ['Thumbnail YouTube 1280×720', 'YouTube thumbnail 1280×720']],
  'youtube-banner-image': [2560, 1440, ['Banner YouTube 2560×1440', 'YouTube banner 2560×1440']],
  'og-image-maker': [1200, 630, ['Open Graph 1200×630', 'Open Graph 1200×630']],
  'profile-picture-maker': [800, 800, ['Foto profil 800×800', 'Profile picture 800×800']],
};
const fitField: Field = { id: 'fit', label: ['Penempatan', 'Fit'], kind: 'seg', value: 'cover', options: [['cover', ['Isi penuh (potong)', 'Fill (crop)']], ['contain', ['Utuh + latar blur', 'Whole + blurred backdrop']], ['pad', ['Utuh + warna', 'Whole + color']]] };
async function place(src: File, W: number, H: number, v: Record<string, any>, t: T) {
  const b = await bitmap(src, t), [c, x] = canvas(W, H);
  if (v.fit === 'cover') cover(x, b, W, H);
  else {
    if (v.fit === 'contain') { const [s, sx] = canvas(W / 8, H / 8); cover(sx, b, s.width, s.height); blur(sx, s.width, s.height, 3); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(0, 0, W, H) }
    else { x.fillStyle = v.color ?? '#ffffff'; x.fillRect(0, 0, W, H) }
    contain(x, b, W, H);
  }
  b.close();
  return [c, x] as const;
}
function overlayText(x: Ctx, W: number, H: number, v: Record<string, any>) {
  if (!v.title && !v.sub) return;
  const size = Math.round(Math.min(W, H) * +v.size / 100), pad = Math.round(Math.min(W, H) * .07);
  x.fillStyle = v.shade ? 'rgba(0,0,0,.45)' : 'transparent'; if (v.shade) { const g = x.createLinearGradient(0, H * .35, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.65)'); x.fillStyle = g; x.fillRect(0, 0, W, H) }
  x.fillStyle = v.fg; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  x.font = `800 ${size}px ${sans}`; const lines = wrap(x, v.title || '', W - pad * 2);
  x.font = `500 ${size * .45}px ${sans}`; const subs = v.sub ? wrap(x, v.sub, W - pad * 2) : [];
  let y = H - pad - subs.length * size * .6;
  x.font = `800 ${size}px ${sans}`; lines.forEach((l, i) => x.fillText(l, pad, y - (lines.length - 1 - i) * size * 1.1));
  y += size * .2; x.font = `500 ${size * .45}px ${sans}`; subs.forEach((l, i) => x.fillText(l, pad, y + (i + 1) * size * .6));
}
const socialSpec = (W: number, H: number, round = false): Spec => ({
  browser: true,
  fields: [imageField(), fitField, color('color', ['Warna latar', 'Fill color'], '#ffffff'), text('title', ['Judul (opsional)', 'Title (optional)'], ''), text('sub', ['Subjudul', 'Subtitle'], ''), range('size', ['Ukuran judul %', 'Title size %'], 9, 3, 20), color('fg', ['Warna teks', 'Text color'], '#ffffff'), { id: 'shade', label: ['Gelapkan bawah agar teks terbaca', 'Darken bottom for legibility'], kind: 'check', value: true }, ...(round ? [{ id: 'circle', label: ['Potong lingkaran (PNG)', 'Circle crop (PNG)'], kind: 'check', value: false } as Field] : []), { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'jpeg', options: [['jpeg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] }],
  run: async (v, t) => {
    if (!need(v.files, t)) return '';
    let [c, x] = await place(v.files[0], W, H, v, t);
    overlayText(x, W, H, v);
    if (v.circle) { const [r, rx] = canvas(W, H); rx.beginPath(); rx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2); rx.clip(); rx.drawImage(c, 0, 0); c = r; v.format = 'png' }
    return { output: [await out(c, v.files[0], `${W}x${H}`, v.format, .9)], rows: [[['Ukuran', 'Size'], `${W} × ${H}`]] };
  },
});

// ---------- Generators (no input file) ----------
const sizeFields = (w: number, h: number): Field[] => [{ id: 'w', label: ['Lebar', 'Width'], kind: 'number', value: w, min: 1, max: 8000 }, { id: 'h', label: ['Tinggi', 'Height'], kind: 'number', value: h, min: 1, max: 8000 }];
const dims = (v: Record<string, any>, t: T) => { const w = Math.round(+v.w), h = Math.round(+v.h); if (!(w > 0 && h > 0 && w <= 8000 && h <= 8000)) throw new Error(t('Ukuran 1–8000 piksel.', 'Size must be 1–8000 pixels.')); return [w, h] };
function seeded(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) }
const generated = async (c: OffscreenCanvas, name: string, format = 'png') => ({ output: [{ name: `${name}.${format === 'jpeg' ? 'jpg' : format}`, blob: await encode(c, 'image/' + format, .92) }], rows: [[['Ukuran', 'Size'], `${c.width} × ${c.height}`]] as [L, string][] });
const genFormat: Field = { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] };

// Lightweight token colors for code images.
const KW = /\b(const|let|var|function|return|if|else|for|while|import|from|export|default|class|new|async|await|def|in|of|true|false|null|None|True|False|type|interface|public|private|static|void|int|string|package|func|struct|fn|pub|use|match|try|catch|throw)\b/;
function tokens(line: string) {
  const out: [string, string][] = [], re = /(\/\/.*|#.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b|\s+|.)/g;
  for (const m of line.matchAll(re)) { const s = m[0]; out.push([s, /^(\/\/|#)/.test(s) ? 'c' : /^["'`]/.test(s) ? 's' : /^\d/.test(s) ? 'n' : KW.test(s) && s.match(KW)![0] === s ? 'k' : /^[A-Z]/.test(s) ? 't' : 'p']) }
  return out;
}
const codeThemes: Record<string, Record<string, string>> = {
  dark: { bg: '#0f172a', p: '#e2e8f0', k: '#c084fc', s: '#86efac', n: '#fdba74', c: '#64748b', t: '#7dd3fc', bar: '#1e293b' },
  light: { bg: '#ffffff', p: '#1f2937', k: '#7c3aed', s: '#15803d', n: '#c2410c', c: '#94a3b8', t: '#0369a1', bar: '#f1f5f9' },
  sunset: { bg: '#2a1b3d', p: '#f8e9e9', k: '#ff7eb6', s: '#ffd580', n: '#ff9e64', c: '#8b7a9e', t: '#7dcfff', bar: '#3a2752' },
};

const specs: Record<string, Spec> = {
  'image-metadata': metaView,
  'exif-viewer': metaView,
  'remove-metadata': metaStrip,
  'exif-remover': metaStrip,
  'favicon-generator': {
    browser: true, fields: [imageField(), text('name', ['Nama aplikasi', 'App name'], 'LaciKit'), ...iconStyle],
    run: async (v, t) => { if (!need(v.files, t)) return ''; const b = await bitmap(v.files[0], t); try { return await faviconSet(b, v) } finally { b.close() } },
  },
  'text-favicon': {
    browser: true,
    fields: [text('text', ['Huruf (1–3)', 'Letters (1–3)'], 'L'), color('bg', ['Latar', 'Background'], '#174bd6'), color('fg', ['Warna huruf', 'Letter color'], '#ffffff'), { id: 'shape', label: ['Bentuk', 'Shape'], kind: 'seg', value: 'rounded', options: [['square', ['Kotak', 'Square']], ['rounded', ['Membulat', 'Rounded']], ['circle', ['Lingkaran', 'Circle']]] }, { id: 'font', label: ['Huruf', 'Font'], kind: 'seg', value: 'sans', options: [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']] }, { id: 'weight', label: ['Ketebalan', 'Weight'], kind: 'seg', value: 800, options: [[400, ['Biasa', 'Regular']], [700, ['Tebal', 'Bold']], [900, ['Hitam', 'Black']]] }, range('scale', ['Ukuran huruf %', 'Letter size %'], 100, 50, 140), text('name', ['Nama aplikasi', 'App name'], 'LaciKit')],
    run: async v => faviconSet(letterIcon(v), { ...v, pad: 0, bgOn: false }),
  },
  'image-to-ico': {
    browser: true, fields: [imageField(), { id: 'sizes', label: ['Ukuran', 'Sizes'], kind: 'select', value: 'fav', options: [['fav', '16, 32, 48'], ['all', '16, 24, 32, 48, 64, 128, 256'], ['256', '256']] }, ...iconStyle],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), list = v.sizes === 'all' ? [16, 24, 32, 48, 64, 128, 256] : v.sizes === '256' ? [256] : [16, 32, 48];
      const set = await squares(b, list, +v.pad, v.bgOn ? v.bg : '', +v.radius); b.close();
      return { output: [{ name: `${stem(v.files[0].name)}.ico`, blob: await encodeIco(set) }], rows: [[['Ukuran di dalam ICO', 'Sizes in the ICO'], list.join(', ')]] };
    },
  },
  'app-icon-generator': {
    browser: true, fields: [imageField(), { id: 'target', label: ['Platform', 'Platform'], kind: 'seg', value: 'all', options: [['all', ['Semua', 'All']], ['ios', 'iOS'], ['android', 'Android'], ['pwa', 'PWA']] }, ...iconStyle.map(f => f.id === 'bgOn' ? { ...f, value: true } : f), { id: 'maskable', label: ['Ikon maskable Android/PWA (zona aman 80%)', 'Maskable Android/PWA icon (80% safe zone)'], kind: 'check', value: true }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), want = (p: string) => v.target === 'all' || v.target === p, output: { name: string; blob: Blob }[] = [];
      const add = async (dir: string, sizes: number[], pad = +v.pad, radius = +v.radius) => { for (const s of await squares(b, sizes, pad, v.bgOn ? v.bg : '', radius)) output.push({ name: `${dir}/icon-${s.size}.png`, blob: s.blob }) };
      if (want('ios')) await add('ios', [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024], +v.pad, 0);
      if (want('android')) await add('android', [36, 48, 72, 96, 144, 192, 512]);
      if (want('pwa')) await add('pwa', [192, 512]);
      if (v.maskable && (want('android') || want('pwa'))) for (const s of await squares(b, [192, 512], Math.max(10, +v.pad), v.bg, 0)) output.push({ name: `maskable/icon-${s.size}.png`, blob: s.blob });
      b.close();
      return { output, rows: [[['Jumlah ikon', 'Icons'], output.length]] };
    },
  },
  'gif-maker': {
    browser: true, fields: [{ ...imageField(true), label: ['Pilih gambar (urutan = frame)', 'Choose images (order = frames)'] }, range('delay', ['Jeda per frame (ms)', 'Delay per frame (ms)'], 500, 20, 3000, 10), range('width', ['Lebar', 'Width'], 480, 64, 1200, 8), { id: 'fit', label: ['Penempatan', 'Fit'], kind: 'seg', value: 'contain', options: [['contain', ['Utuh', 'Whole']], ['cover', ['Isi penuh', 'Fill']]] }, color('bg', ['Latar', 'Background'], '#ffffff'), { id: 'loop', label: ['Ulang terus', 'Loop forever'], kind: 'check', value: true }, { id: 'dither', label: ['Dithering (gradasi lebih halus)', 'Dithering (smoother gradients)'], kind: 'check', value: false }, { id: 'bounce', label: ['Bolak-balik', 'Ping-pong'], kind: 'check', value: false }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const list = await Promise.all((v.files as File[]).map(f => bitmap(f, t))), W = Math.round(+v.width), H = Math.round(W * list[0].height / list[0].width);
      let frames = list.map(b => { const [, x] = canvas(W, H); x.fillStyle = v.bg; x.fillRect(0, 0, W, H); (v.fit === 'cover' ? cover : contain)(x, b, W, H); b.close(); return { data: x.getImageData(0, 0, W, H).data, delay: +v.delay } });
      if (v.bounce && frames.length > 2) frames = [...frames, ...frames.slice(1, -1).reverse()];
      const blob = encodeGif(frames, W, H, { loop: v.loop ? 0 : 1, dither: v.dither });
      return { output: [{ name: 'animation.gif', blob }], rows: [[['Frame', 'Frames'], frames.length], [['Ukuran', 'Size'], `${W} × ${H}`], [['Durasi', 'Duration'], (frames.length * +v.delay / 1000).toFixed(1) + ' s']] };
    },
  },
  'gif-frames': {
    browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih GIF', 'Choose a GIF'], accept: 'image/gif,.gif' }, { id: 'format', label: ['Format frame', 'Frame format'], kind: 'seg', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] }, range('every', ['Ambil setiap frame ke-', 'Take every Nth frame'], 1, 1, 20)],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      let gif; try { gif = decodeGif(await v.files[0].arrayBuffer()) } catch { throw new Error(t('File ini bukan GIF yang valid.', 'This is not a valid GIF.')) }
      const output = [];
      for (let i = 0; i < gif.frames.length; i += +v.every) { const [c, x] = canvas(gif.width, gif.height), img = x.createImageData(gif.width, gif.height); img.data.set(gif.frames[i].data); x.putImageData(img, 0, 0); output.push({ name: `frame-${String(i + 1).padStart(3, '0')}.${v.format === 'jpeg' ? 'jpg' : v.format}`, blob: await encode(c, 'image/' + v.format) }) }
      return { output, rows: [[['Total frame', 'Total frames'], gif.frames.length], [['Diekspor', 'Exported'], output.length], [['Ukuran', 'Size'], `${gif.width} × ${gif.height}`], [['Durasi', 'Duration'], (gif.frames.reduce((a, f) => a + f.delay, 0) / 1000).toFixed(2) + ' s']] };
    },
  },
  'browser-mockup': mockup(windowFrame('browser'), [text('url', ['Alamat', 'Address'], 'laci.kit'), text('title', ['Judul tab', 'Tab title'], 'LaciKit'), themeField]),
  'macos-window-frame': mockup(windowFrame('mac'), [text('title', ['Judul jendela', 'Window title'], ''), themeField]),
  'windows-window-frame': mockup(windowFrame('win'), [text('title', ['Judul jendela', 'Window title'], 'LaciKit'), themeField]),
  'phone-mockup': mockup(phoneFrame, [color('body', ['Warna bodi', 'Body color'], '#111827')]),
  'laptop-mockup': mockup(laptopFrame, [color('body', ['Warna layar', 'Lid color'], '#1f2937')]),
  'screenshot-studio': {
    browser: true,
    fields: [imageField(), bgField, color('c1', ['Warna 1', 'Color 1'], '#0ea5e9'), color('c2', ['Warna 2', 'Color 2'], '#8b5cf6'), range('pad', ['Jarak tepi', 'Padding'], 64, 0, 240), range('radius', ['Sudut', 'Corner radius'], 16, 0, 60), { id: 'shadow', label: ['Bayangan', 'Shadow'], kind: 'check', value: true }, { id: 'ratio', label: ['Rasio kanvas', 'Canvas ratio'], kind: 'select', value: 'auto', options: [['auto', ['Ikuti gambar', 'Fit image']], ['16:9', '16:9'], ['1:1', '1:1'], ['4:5', '4:5'], ['9:16', '9:16']] }, text('caption', ['Teks di atas (opsional)', 'Heading above (optional)'], ''), genFormat],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bitmap(v.files[0], t), pad = +v.pad, cap = v.caption ? Math.max(48, b.width * .06) : 0;
      let W = b.width + pad * 2, H = b.height + pad * 2 + cap;
      if (v.ratio !== 'auto') { const [rw, rh] = v.ratio.split(':').map(Number); if (W / H > rw / rh) H = W * rh / rw; else W = H * rw / rh }
      const [c, x] = canvas(W, H); paintBg(x, W, H, v);
      const ix = (W - b.width) / 2, iy = (H - b.height + cap) / 2;
      if (cap) { x.fillStyle = '#fff'; x.font = `800 ${cap * .6}px ${sans}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(v.caption, W / 2, iy - cap / 2 - pad * .15) }
      shadowed(x, v.shadow, () => { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(ix, iy, b.width, b.height, +v.radius); x.fill() });
      x.save(); x.beginPath(); x.roundRect(ix, iy, b.width, b.height, +v.radius); x.clip(); x.drawImage(b, ix, iy); x.restore(); b.close();
      return { output: [await out(c, v.files[0], 'studio', v.format)], rows: [[['Ukuran', 'Size'], `${Math.round(W)} × ${Math.round(H)}`]] };
    },
  },
  'social-image-resizer': {
    browser: true,
    fields: [imageField(true), { id: 'preset', label: ['Ukuran', 'Size'], kind: 'select', value: 'instagram-post-image', options: Object.entries(social).map(([k, [, , l]]) => [k, l]) }, fitField, color('color', ['Warna latar', 'Fill color'], '#ffffff'), { id: 'format', label: ['Format', 'Format'], kind: 'seg', value: 'jpeg', options: [['jpeg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const [W, H] = social[v.preset], output = [];
      for (const f of v.files as File[]) { const [c] = await place(f, W, H, v, t); output.push(await out(c, f, `${W}x${H}`, v.format, .9)) }
      return { output, rows: [[['Ukuran', 'Size'], `${W} × ${H}`]] };
    },
  },
  'social-image-maker': {
    browser: true,
    fields: [{ id: 'preset', label: ['Ukuran', 'Size'], kind: 'select', value: 'og-image-maker', options: Object.entries(social).map(([k, [, , l]]) => [k, l]) }, text('title', ['Judul', 'Title'], 'Semua alat dalam satu laci'), text('sub', ['Subjudul', 'Subtitle'], '24+ alat gratis yang berjalan di browser'), text('brand', ['Merek / URL', 'Brand / URL'], 'laci.kit'), { id: 'style', label: ['Gaya', 'Style'], kind: 'seg', value: 'gradient', options: [['gradient', ['Gradien', 'Gradient']], ['solid', ['Polos', 'Solid']], ['grid', ['Kisi', 'Grid']]] }, color('c1', ['Warna 1', 'Color 1'], '#174bd6'), color('c2', ['Warna 2', 'Color 2'], '#7c3aed'), color('fg', ['Warna teks', 'Text color'], '#ffffff'), { id: 'align', label: ['Rata', 'Align'], kind: 'seg', value: 'left', options: [['left', ['Kiri', 'Left']], ['center', ['Tengah', 'Center']]] }, genFormat],
    run: async v => {
      const [W, H] = social[v.preset], [c, x] = canvas(W, H), m = Math.min(W, H), pad = m * .09;
      if (v.style === 'solid') { x.fillStyle = v.c1; x.fillRect(0, 0, W, H) } else { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, v.c1); g.addColorStop(1, v.c2); x.fillStyle = g; x.fillRect(0, 0, W, H) }
      if (v.style === 'grid') { x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1; const s = m / 12; for (let i = 0; i < W; i += s) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke() } for (let j = 0; j < H; j += s) { x.beginPath(); x.moveTo(0, j); x.lineTo(W, j); x.stroke() } }
      const size = m * (W / H > 2.5 ? .16 : .1), cx = v.align === 'center' ? W / 2 : pad; x.textAlign = v.align; x.fillStyle = v.fg; x.textBaseline = 'top';
      x.font = `800 ${size}px ${sans}`; const lines = wrap(x, v.title, W - pad * 2);
      x.font = `500 ${size * .42}px ${sans}`; const subs = v.sub ? wrap(x, v.sub, W - pad * 2) : [];
      const total = lines.length * size * 1.1 + (subs.length ? size * .4 + subs.length * size * .55 : 0); let y = (H - total) / 2;
      x.font = `800 ${size}px ${sans}`; for (const l of lines) { x.fillText(l, cx, y); y += size * 1.1 }
      y += size * .4; x.globalAlpha = .85; x.font = `500 ${size * .42}px ${sans}`; for (const l of subs) { x.fillText(l, cx, y); y += size * .55 }
      if (v.brand) { x.globalAlpha = .75; x.font = `600 ${size * .3}px ${sans}`; x.textBaseline = 'bottom'; x.fillText(v.brand, cx, H - pad * .6) }
      return generated(c, v.preset.replace('-maker', '').replace('-image', ''), v.format);
    },
  },
  'placeholder-image': {
    browser: true, fields: [...sizeFields(1200, 630), color('bg', ['Latar', 'Background'], '#cbd5e1'), color('fg', ['Warna teks', 'Text color'], '#475569'), text('text', ['Teks (kosong = ukuran)', 'Text (empty = size)'], ''), { id: 'cross', label: ['Garis silang', 'Cross lines'], kind: 'check', value: false }, genFormat],
    run: async (v, t) => {
      const [w, h] = dims(v, t), [c, x] = canvas(w, h); x.fillStyle = v.bg; x.fillRect(0, 0, w, h);
      if (v.cross) { x.strokeStyle = v.fg; x.globalAlpha = .3; x.lineWidth = Math.max(1, Math.min(w, h) / 200); x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke(); x.globalAlpha = 1 }
      const label = v.text || `${w} × ${h}`, size = Math.max(10, Math.min(w / label.length * 1.6, h / 4));
      x.fillStyle = v.fg; x.font = `700 ${size}px ${sans}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, w / 2, h / 2);
      return generated(c, `placeholder-${w}x${h}`, v.format);
    },
  },
  'background-generator': {
    browser: true, fields: [...sizeFields(1920, 1080), { id: 'style', label: ['Gaya', 'Style'], kind: 'select', value: 'linear', options: [['linear', ['Gradien linear', 'Linear gradient']], ['radial', ['Gradien radial', 'Radial gradient']], ['conic', ['Gradien kerucut', 'Conic gradient']], ['waves', ['Gelombang', 'Waves']], ['blobs', ['Gumpalan blur', 'Blurred blobs']]] }, color('c1', ['Warna 1', 'Color 1'], '#0ea5e9'), color('c2', ['Warna 2', 'Color 2'], '#6366f1'), color('c3', ['Warna 3', 'Color 3'], '#ec4899'), range('angle', ['Sudut', 'Angle'], 135, 0, 360), { id: 'seed', label: ['Seed', 'Seed'], kind: 'number', value: 7 }, genFormat],
    run: async (v, t) => {
      const [w, h] = dims(v, t), [c, x] = canvas(w, h), a = +v.angle * Math.PI / 180, r = Math.hypot(w, h) / 2, rnd = seeded(+v.seed);
      const stops = (g: CanvasGradient) => { g.addColorStop(0, v.c1); g.addColorStop(.5, v.c2); g.addColorStop(1, v.c3); return g };
      if (v.style === 'radial') x.fillStyle = stops(x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r));
      else if (v.style === 'conic') x.fillStyle = (() => { const g = x.createConicGradient(a, w / 2, h / 2); g.addColorStop(0, v.c1); g.addColorStop(.33, v.c2); g.addColorStop(.66, v.c3); g.addColorStop(1, v.c1); return g })();
      else x.fillStyle = stops(x.createLinearGradient(w / 2 - Math.cos(a) * r, h / 2 - Math.sin(a) * r, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r));
      x.fillRect(0, 0, w, h);
      if (v.style === 'waves') { x.fillStyle = v.c1; x.fillRect(0, 0, w, h); [v.c2, v.c3, '#ffffff'].forEach((col, k) => { x.globalAlpha = k === 2 ? .15 : .85; x.fillStyle = col; x.beginPath(); const base = h * (.45 + k * .17), amp = h * (.06 + rnd() * .06), ph = rnd() * 6; x.moveTo(0, h); for (let px = 0; px <= w; px += 8) x.lineTo(px, base + Math.sin(px / w * Math.PI * 2 * (1 + k * .5) + ph) * amp); x.lineTo(w, h); x.fill() }); x.globalAlpha = 1 }
      if (v.style === 'blobs') { x.fillStyle = v.c1; x.fillRect(0, 0, w, h); const [s, sx] = canvas(w / 8, h / 8); sx.fillStyle = v.c1; sx.fillRect(0, 0, s.width, s.height); [v.c2, v.c3, v.c2, v.c3].forEach(col => { sx.fillStyle = col; sx.beginPath(); sx.arc(rnd() * s.width, rnd() * s.height, (.25 + rnd() * .35) * Math.max(s.width, s.height), 0, Math.PI * 2); sx.fill() }); blur(sx, s.width, s.height, Math.max(s.width, s.height) / 8); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, h) }
      return generated(c, 'background', v.format);
    },
  },
  'mesh-gradient-generator': {
    browser: true, fields: [...sizeFields(1600, 1000), color('c1', ['Warna 1', 'Color 1'], '#f472b6'), color('c2', ['Warna 2', 'Color 2'], '#60a5fa'), color('c3', ['Warna 3', 'Color 3'], '#34d399'), color('c4', ['Warna 4', 'Color 4'], '#fbbf24'), { id: 'seed', label: ['Seed', 'Seed'], kind: 'number', value: 3 }, range('soft', ['Kelembutan', 'Softness'], 2, 1, 4, .1), genFormat],
    button: ['Acak', 'Shuffle'],
    run: async (v, t) => {
      const [w, h] = dims(v, t), rnd = seeded(+v.seed || Math.floor(Math.random() * 1e6)), pts = [v.c1, v.c2, v.c3, v.c4].map(col => ({ c: hexRgb(col), x: rnd(), y: rnd() }));
      const sw = Math.min(w, 400), sh = Math.round(h * sw / w), [s, sx] = canvas(sw, sh), img = sx.createImageData(sw, sh), p = +v.soft;
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let tw = 0; const acc = [0, 0, 0]; for (const q of pts) { const d = Math.hypot(x / sw - q.x, y / sh - q.y) + 1e-4, wt = 1 / d ** p; tw += wt; for (let k = 0; k < 3; k++) acc[k] += q.c[k] * wt } const i = (y * sw + x) * 4; img.data.set([acc[0] / tw, acc[1] / tw, acc[2] / tw, 255], i) }
      sx.putImageData(img, 0, 0);
      const [c, x] = canvas(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, h);
      return generated(c, 'mesh-gradient', v.format);
    },
  },
  'pattern-generator': {
    browser: true, fields: [...sizeFields(1200, 800), { id: 'kind', label: ['Pola', 'Pattern'], kind: 'select', value: 'dots', options: [['dots', ['Titik', 'Dots']], ['grid', ['Kisi', 'Grid']], ['stripes', ['Garis miring', 'Stripes']], ['checker', ['Papan catur', 'Checker']], ['triangles', ['Segitiga', 'Triangles']], ['hex', ['Heksagon', 'Hexagons']], ['plus', ['Plus', 'Plus']]] }, color('fg', ['Warna pola', 'Pattern color'], '#174bd6'), color('bg', ['Latar', 'Background'], '#eef2ff'), range('size', ['Ukuran', 'Size'], 40, 8, 200), range('stroke', ['Tebal', 'Thickness'], 4, 1, 40), genFormat],
    run: async (v, t) => {
      const [w, h] = dims(v, t), [c, x] = canvas(w, h), s = +v.size, k = +v.stroke;
      x.fillStyle = v.bg; x.fillRect(0, 0, w, h); x.fillStyle = v.fg; x.strokeStyle = v.fg; x.lineWidth = k;
      for (let y = -s; y < h + s; y += v.kind === 'hex' ? s * .866 : s) for (let xx = -s; xx < w + s; xx += s) {
        const row = Math.round(y / s), off = v.kind === 'hex' && Math.round(y / (s * .866)) % 2 ? s / 2 : 0;
        if (v.kind === 'dots') { x.beginPath(); x.arc(xx + s / 2, y + s / 2, k, 0, Math.PI * 2); x.fill() }
        else if (v.kind === 'grid') { x.fillRect(xx, y, s, k / 2); x.fillRect(xx, y, k / 2, s) }
        else if (v.kind === 'checker') { if ((Math.round(xx / s) + row) % 2 === 0) x.fillRect(xx, y, s, s) }
        else if (v.kind === 'stripes') { x.beginPath(); x.moveTo(xx, y + s); x.lineTo(xx + s, y); x.stroke() }
        else if (v.kind === 'triangles') { x.beginPath(); x.moveTo(xx, y + s); x.lineTo(xx + s / 2, y + s * .15); x.lineTo(xx + s, y + s); x.closePath(); (Math.round(xx / s) + row) % 2 ? x.fill() : x.stroke() }
        else if (v.kind === 'hex') { x.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; x.lineTo(xx + off + s / 2 + Math.cos(a) * s * .45, y + s / 2 + Math.sin(a) * s * .45) } x.closePath(); x.stroke() }
        else { x.fillRect(xx + s / 2 - s / 6, y + s / 2 - k / 2, s / 3, k); x.fillRect(xx + s / 2 - k / 2, y + s / 2 - s / 6, k, s / 3) }
      }
      return generated(c, `pattern-${v.kind}`, v.format);
    },
  },
  'noise-texture-generator': {
    browser: true, fields: [...sizeFields(1024, 1024), { id: 'kind', label: ['Jenis', 'Type'], kind: 'seg', value: 'value', options: [['white', ['Acak', 'White']], ['value', ['Halus', 'Smooth']], ['grain', ['Butiran', 'Grain']]] }, range('scale', ['Skala', 'Scale'], 64, 4, 256), color('c1', ['Warna gelap', 'Dark color'], '#0f172a'), color('c2', ['Warna terang', 'Light color'], '#e2e8f0'), { id: 'seed', label: ['Seed', 'Seed'], kind: 'number', value: 1 }, range('octaves', ['Oktaf', 'Octaves'], 4, 1, 6), { id: 'tile', label: ['Bisa diulang (seamless)', 'Seamless tile'], kind: 'check', value: true }, genFormat],
    run: async (v, t) => {
      const [w, h] = dims(v, t), [c, x] = canvas(w, h), img = x.createImageData(w, h), rnd = seeded(+v.seed), a = hexRgb(v.c1), b = hexRgb(v.c2);
      const G = 256, grid = Float32Array.from({ length: G * G }, () => rnd()), at = (i: number, j: number) => grid[((j % G) + G) % G * G + ((i % G) + G) % G];
      const smooth = (px: number, py: number, s: number, period: number) => { const fx = px / s, fy = py / s, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, q = fy - j, sm = (z: number) => z * z * (3 - 2 * z), wrapI = (n: number) => v.tile ? n % period : n; const p00 = at(wrapI(i), wrapI(j)), p10 = at(wrapI(i + 1), wrapI(j)), p01 = at(wrapI(i), wrapI(j + 1)), p11 = at(wrapI(i + 1), wrapI(j + 1)); return (p00 + (p10 - p00) * sm(u)) * (1 - sm(q)) + (p01 + (p11 - p01) * sm(u)) * sm(q) };
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
        let n: number;
        if (v.kind === 'white') n = rnd();
        else if (v.kind === 'grain') n = .5 + (rnd() - .5) * .5 + (smooth(xx, y, 4, Math.ceil(w / 4)) - .5) * .3;
        else { n = 0; let amp = .5, s = +v.scale, tot = 0; for (let o = 0; o < +v.octaves; o++) { n += smooth(xx, y, s, Math.max(1, Math.round(w / s))) * amp; tot += amp; amp /= 2; s /= 2; if (s < 1) break } n /= tot }
        const i = (y * w + xx) * 4; img.data[i] = a[0] + (b[0] - a[0]) * n; img.data[i + 1] = a[1] + (b[1] - a[1]) * n; img.data[i + 2] = a[2] + (b[2] - a[2]) * n; img.data[i + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      return generated(c, `noise-${v.kind}`, v.format);
    },
  },
  'code-to-image': {
    browser: true,
    fields: [{ id: 'code', label: ['Kode', 'Code'], kind: 'area', value: 'function greet(name) {\n  // Semua di browser\n  return `Halo, ${name}!`;\n}\n\nconsole.log(greet("LaciKit"));' }, { id: 'theme', label: ['Tema', 'Theme'], kind: 'seg', value: 'dark', options: [['dark', ['Gelap', 'Dark']], ['light', ['Terang', 'Light']], ['sunset', 'Sunset']] }, text('title', ['Nama file', 'File name'], 'greet.js'), range('size', ['Ukuran huruf', 'Font size'], 18, 10, 32), range('pad', ['Jarak luar', 'Outer padding'], 56, 0, 160), color('c1', ['Latar 1', 'Backdrop 1'], '#6366f1'), color('c2', ['Latar 2', 'Backdrop 2'], '#ec4899'), { id: 'numbers', label: ['Nomor baris', 'Line numbers'], kind: 'check', value: true }, { id: 'scale', label: ['Resolusi', 'Resolution'], kind: 'seg', value: 2, options: [[1, '1×'], [2, '2×'], [3, '3×']] }],
    run: async v => {
      if (!String(v.code).trim()) return '';
      const th = codeThemes[v.theme], fs = +v.size, lh = fs * 1.6, lines = String(v.code).replace(/\t/g, '  ').split('\n'), k = +v.scale;
      const [, m] = canvas(1, 1); m.font = `${fs}px ${mono}`;
      const gutter = v.numbers ? m.measureText(String(lines.length)).width + fs * 1.5 : 0, innerW = Math.max(fs * 20, ...lines.map(l => m.measureText(l).width)) + gutter + fs * 2.5, bar = fs * 2.6, innerH = bar + lines.length * lh + fs * 1.6, pad = +v.pad;
      const [c, x] = canvas((innerW + pad * 2) * k, (innerH + pad * 2) * k); x.scale(k, k);
      const g = x.createLinearGradient(0, 0, innerW + pad * 2, innerH + pad * 2); g.addColorStop(0, v.c1); g.addColorStop(1, v.c2); x.fillStyle = g; if (pad) x.fillRect(0, 0, innerW + pad * 2, innerH + pad * 2);
      shadowed(x, pad > 0, () => { x.fillStyle = th.bg; x.beginPath(); x.roundRect(pad, pad, innerW, innerH, 12); x.fill() });
      ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { x.fillStyle = col; x.beginPath(); x.arc(pad + fs * 1.2 + i * fs * 1.1, pad + bar / 2, fs * .32, 0, Math.PI * 2); x.fill() });
      x.fillStyle = th.c; x.font = `${fs * .8}px ${sans}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(v.title, pad + innerW / 2, pad + bar / 2); x.textAlign = 'left';
      x.font = `${fs}px ${mono}`; x.textBaseline = 'alphabetic';
      lines.forEach((line, i) => {
        const y = pad + bar + fs * .6 + (i + 1) * lh - lh * .3;
        if (v.numbers) { x.fillStyle = th.c; x.textAlign = 'right'; x.fillText(String(i + 1), pad + fs * 1.2 + gutter - fs, y); x.textAlign = 'left' }
        let cx = pad + fs * 1.2 + gutter;
        for (const [s, kind] of tokens(line)) { x.fillStyle = th[kind]; x.fillText(s, cx, y); cx += x.measureText(s).width }
      });
      return { output: [{ name: `${stem(v.title || 'code')}.png`, blob: await encode(c) }] };
    },
  },
};
for (const [slug, [W, H]] of Object.entries(social)) if (!specs[slug]) specs[slug] = socialSpec(W, H, slug === 'profile-picture-maker');
export default specs;
