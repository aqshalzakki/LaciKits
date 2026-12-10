// Small GIF89a encoder/decoder and ICO writer, dependency-free.

/** Builds one 256-color palette (5-bit histogram popularity) shared by all frames. */
export function gifPalette(frames: Uint8ClampedArray[], transparent: boolean) {
  const hist = new Uint32Array(32768);
  for (const d of frames) for (let i = 0; i < d.length; i += 4 * 3) if (d[i + 3] > 127) hist[(d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3]++;
  const max = transparent ? 255 : 256;
  const top = Array.from(hist.keys()).filter(k => hist[k]).sort((a, b) => hist[b] - hist[a]).slice(0, max);
  const pal = top.map(k => [(k >> 10) << 3 | 4, ((k >> 5) & 31) << 3 | 4, (k & 31) << 3 | 4]);
  while (pal.length < 256) pal.push([0, 0, 0]);
  return pal;
}
export function gifIndex(d: Uint8ClampedArray, pal: number[][], transparent: boolean, dither: boolean, w: number) {
  const n = transparent ? 255 : 256, cache = new Map<number, number>(), out = new Uint8Array(d.length / 4);
  const err = dither ? new Float32Array(d.length) : null;
  const nearest = (r: number, g: number, b: number) => {
    const key = (r >> 2) << 12 | (g >> 2) << 6 | b >> 2; let hit = cache.get(key);
    if (hit === undefined) { let bd = Infinity; hit = 0; for (let k = 0; k < n; k++) { const p = pal[k], dd = (p[0] - r) ** 2 * 2 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 3; if (dd < bd) { bd = dd; hit = k } } cache.set(key, hit) }
    return hit;
  };
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    if (transparent && d[i + 3] < 128) { out[p] = 255; continue }
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (err) { r = Math.max(0, Math.min(255, r + err[i])); g = Math.max(0, Math.min(255, g + err[i + 1])); b = Math.max(0, Math.min(255, b + err[i + 2])) }
    const k = nearest(r, g, b); out[p] = k;
    if (err) {
      const q = pal[k], e = [r - q[0], g - q[1], b - q[2]], x = p % w;
      const push = (dp: number, f: number) => { const j = (p + dp) * 4; if (j < d.length) for (let c = 0; c < 3; c++) err[j + c] += e[c] * f };
      if (x < w - 1) push(1, 7 / 16); if (x > 0) push(w - 1, 3 / 16); push(w, 5 / 16); if (x < w - 1) push(w + 1, 1 / 16);
    }
  }
  return out;
}
function lzw(indices: Uint8Array, minSize = 8) {
  const out: number[] = []; let cur = 0, bits = 0, size = minSize + 1;
  const clear = 1 << minSize, eoi = clear + 1; let next = eoi + 1; let dict = new Map<number, number>();
  const emit = (code: number) => { cur |= code << bits; bits += size; while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8 } };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = prefix << 8 | k, hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue }
    emit(prefix);
    if (next < 4096) { dict.set(key, next++); if (next > (1 << size) && size < 12) size++ }
    else { emit(clear); dict = new Map(); next = eoi + 1; size = minSize + 1 }
    prefix = k;
  }
  emit(prefix); emit(eoi);
  if (bits) out.push(cur & 255);
  return out;
}
export function encodeGif(frames: { data: Uint8ClampedArray; delay: number }[], w: number, h: number, opts: { loop?: number; transparent?: boolean; dither?: boolean } = {}) {
  const tr = !!opts.transparent, pal = gifPalette(frames.map(f => f.data), tr), bytes: number[] = [];
  const u16 = (n: number) => bytes.push(n & 255, n >> 8 & 255), str = (s: string) => { for (const c of s) bytes.push(c.charCodeAt(0)) };
  str('GIF89a'); u16(w); u16(h); bytes.push(0xf7, 0, 0);
  for (const p of pal) bytes.push(p[0], p[1], p[2]);
  bytes.push(0x21, 0xff, 11); str('NETSCAPE2.0'); bytes.push(3, 1); u16(opts.loop ?? 0); bytes.push(0);
  for (const f of frames) {
    bytes.push(0x21, 0xf9, 4, tr ? 0x09 : 0x04); u16(Math.round(f.delay / 10)); bytes.push(tr ? 255 : 0, 0);
    bytes.push(0x2c); u16(0); u16(0); u16(w); u16(h); bytes.push(0, 8);
    const data = lzw(gifIndex(f.data, pal, tr, !!opts.dither, w));
    for (let i = 0; i < data.length; i += 255) { const chunk = data.slice(i, i + 255); bytes.push(chunk.length, ...chunk) }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}

/** Decodes every frame of a GIF to full-canvas RGBA, applying disposal methods. */
export function decodeGif(buf: ArrayBuffer) {
  const u8 = new Uint8Array(buf);
  if (String.fromCharCode(...u8.subarray(0, 3)) !== 'GIF') throw new Error('not a gif');
  const w = u8[6] | u8[7] << 8, h = u8[8] | u8[9] << 8, flags = u8[10];
  let o = 13, gct: Uint8Array | null = null;
  if (flags & 0x80) { const n = 3 * (1 << ((flags & 7) + 1)); gct = u8.subarray(o, o + n); o += n }
  const frames: { data: Uint8ClampedArray; delay: number }[] = [], canvas = new Uint8ClampedArray(w * h * 4);
  let delay = 100, trIndex = -1, dispose = 0;
  const sub = () => { const parts: number[] = []; while (o < u8.length) { const n = u8[o++]; if (!n) break; for (let i = 0; i < n; i++) parts.push(u8[o + i]); o += n } return parts };
  while (o < u8.length) {
    const b = u8[o++];
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = u8[o++];
      if (label === 0xf9) { const f = u8[o + 1]; dispose = f >> 2 & 7; delay = (u8[o + 2] | u8[o + 3] << 8) * 10 || 100; trIndex = f & 1 ? u8[o + 4] : -1; o += 6 }
      else sub();
      continue;
    }
    if (b !== 0x2c) break;
    const fx = u8[o] | u8[o + 1] << 8, fy = u8[o + 2] | u8[o + 3] << 8, fw = u8[o + 4] | u8[o + 5] << 8, fh = u8[o + 6] | u8[o + 7] << 8, lf = u8[o + 8]; o += 9;
    let ct = gct;
    if (lf & 0x80) { const n = 3 * (1 << ((lf & 7) + 1)); ct = u8.subarray(o, o + n); o += n }
    const minSize = u8[o++], data = sub(), px = new Uint8Array(fw * fh);
    // LZW decode
    const clear = 1 << minSize, eoi = clear + 1; let size = minSize + 1, next = eoi + 1, old = -1, bitPos = 0, p = 0;
    const prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
    for (let i = 0; i < clear; i++) suffix[i] = i;
    while (p < px.length) {
      let code = 0; for (let i = 0; i < size; i++, bitPos++) if (data[bitPos >> 3] >> (bitPos & 7) & 1) code |= 1 << i;
      if (bitPos > data.length * 8) break;
      if (code === clear) { size = minSize + 1; next = eoi + 1; old = -1; continue }
      if (code === eoi) break;
      let top = 0, c = code;
      if (old === -1) { px[p++] = suffix[code]; old = code; continue }
      if (code >= next) { stack[top++] = firstOf(old); c = old }
      while (c >= clear) { stack[top++] = suffix[c]; c = prefix[c] }
      stack[top++] = c;
      const first = c;
      while (top && p < px.length) px[p++] = stack[--top];
      if (next < 4096) { prefix[next] = old; suffix[next] = first; next++; if (next === 1 << size && size < 12) size++ }
      old = code;
    }
    function firstOf(c: number) { while (c >= clear) c = prefix[c]; return c }
    const interlaced = lf & 0x40, rows = interlaced ? [...range(0, fh, 8), ...range(4, fh, 8), ...range(2, fh, 4), ...range(1, fh, 2)] : range(0, fh, 1);
    const before = dispose === 3 ? canvas.slice() : null;
    rows.forEach((row, r) => { for (let x = 0; x < fw; x++) { const k = px[r * fw + x]; if (k === trIndex || !ct) continue; const cx = fx + x, cy = fy + row; if (cx >= w || cy >= h) continue; const i = (cy * w + cx) * 4; canvas[i] = ct[k * 3]; canvas[i + 1] = ct[k * 3 + 1]; canvas[i + 2] = ct[k * 3 + 2]; canvas[i + 3] = 255 } });
    frames.push({ data: canvas.slice(), delay });
    if (dispose === 2) for (let y = fy; y < Math.min(h, fy + fh); y++) canvas.fill(0, (y * w + fx) * 4, (y * w + Math.min(w, fx + fw)) * 4);
    if (before) canvas.set(before);
    delay = 100; trIndex = -1; dispose = 0;
  }
  return { width: w, height: h, frames };
}
const range = (a: number, b: number, s: number) => { const r: number[] = []; for (let i = a; i < b; i += s) r.push(i); return r };

/** ICO with PNG-compressed entries (supported by every browser and Windows Vista+). */
export async function encodeIco(pngs: { size: number; blob: Blob }[]) {
  const datas = await Promise.all(pngs.map(p => p.blob.arrayBuffer()));
  const head = new DataView(new ArrayBuffer(6 + 16 * pngs.length));
  head.setUint16(2, 1, true); head.setUint16(4, pngs.length, true);
  let offset = head.byteLength;
  pngs.forEach((p, i) => { const e = 6 + i * 16; head.setUint8(e, p.size >= 256 ? 0 : p.size); head.setUint8(e + 1, p.size >= 256 ? 0 : p.size); head.setUint16(e + 4, 1, true); head.setUint16(e + 6, 32, true); head.setUint32(e + 8, datas[i].byteLength, true); head.setUint32(e + 12, offset, true); offset += datas[i].byteLength });
  return new Blob([head.buffer, ...datas], { type: 'image/x-icon' });
}
