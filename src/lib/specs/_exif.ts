// Minimal metadata reader (JPEG EXIF/XMP/ICC, PNG text chunks, WebP EXIF) and lossless JPEG/PNG/WebP strippers.
const TAGS: Record<number, string> = {
  0x010f: 'Make', 0x0110: 'Model', 0x0112: 'Orientation', 0x011a: 'XResolution', 0x011b: 'YResolution', 0x0128: 'ResolutionUnit', 0x0131: 'Software', 0x0132: 'DateTime', 0x013b: 'Artist', 0x8298: 'Copyright', 0x010e: 'ImageDescription',
  0x829a: 'ExposureTime', 0x829d: 'FNumber', 0x8822: 'ExposureProgram', 0x8827: 'ISO', 0x9000: 'ExifVersion', 0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9010: 'OffsetTime',
  0x9201: 'ShutterSpeedValue', 0x9202: 'ApertureValue', 0x9204: 'ExposureBias', 0x9207: 'MeteringMode', 0x9209: 'Flash', 0x920a: 'FocalLength', 0xa002: 'PixelXDimension', 0xa003: 'PixelYDimension',
  0xa402: 'ExposureMode', 0xa403: 'WhiteBalance', 0xa405: 'FocalLengthIn35mm', 0xa406: 'SceneCaptureType', 0xa430: 'CameraOwnerName', 0xa431: 'BodySerialNumber', 0xa432: 'LensSpecification', 0xa433: 'LensMake', 0xa434: 'LensModel', 0xa001: 'ColorSpace',
  0x0001: 'GPSLatitudeRef', 0x0002: 'GPSLatitude', 0x0003: 'GPSLongitudeRef', 0x0004: 'GPSLongitude', 0x0005: 'GPSAltitudeRef', 0x0006: 'GPSAltitude', 0x0007: 'GPSTimeStamp', 0x001d: 'GPSDateStamp', 0x0011: 'GPSImgDirection',
};
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
export type Meta = { group: string; tag: string; value: string }[];

function tiff(v: DataView, base: number, out: Meta, gps: { lat?: number[]; lon?: number[]; latRef?: string; lonRef?: string }) {
  const le = v.getUint16(base) === 0x4949, u16 = (o: number) => v.getUint16(base + o, le), u32 = (o: number) => v.getUint32(base + o, le), s32 = (o: number) => v.getInt32(base + o, le);
  const seen = new Set<number>();
  const ifd = (off: number, group: string) => {
    if (seen.has(off) || off + 2 > v.byteLength - base) return; seen.add(off);
    const n = u16(off);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12, tag = u16(e), type = u16(e + 2), count = u32(e + 4), size = (SIZES[type] ?? 1) * count, at = size > 4 ? u32(e + 8) : e + 8;
      if (base + at + size > v.byteLength) continue;
      if (tag === 0x8769) { ifd(u32(e + 8), 'EXIF'); continue }
      if (tag === 0x8825) { ifd(u32(e + 8), 'GPS'); continue }
      const name = group === 'GPS' ? TAGS[tag] : tag > 0x1f ? TAGS[tag] : undefined;
      if (!name) continue;
      let value: string | number[] = '';
      if (type === 2) value = new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + base + at, count)).replace(/\0+$/, '').trim();
      else if (type === 3) value = Array.from({ length: count }, (_, i) => u16(at + i * 2));
      else if (type === 4) value = Array.from({ length: count }, (_, i) => u32(at + i * 4));
      else if (type === 5 || type === 10) value = Array.from({ length: count }, (_, i) => { const a = type === 5 ? u32(at + i * 8) : s32(at + i * 8), b = type === 5 ? u32(at + i * 8 + 4) : s32(at + i * 8 + 4); return b ? a / b : 0 });
      else if (type === 7 || type === 1) value = count <= 8 ? new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + base + at, count)).replace(/\0/g, '') : `${count} bytes`;
      else continue;
      if (name === 'GPSLatitude') gps.lat = value as number[];
      if (name === 'GPSLongitude') gps.lon = value as number[];
      if (name === 'GPSLatitudeRef') gps.latRef = value as string;
      if (name === 'GPSLongitudeRef') gps.lonRef = value as string;
      out.push({ group, tag: name, value: pretty(name, value) });
    }
    const next = off + 2 + n * 12;
    if (group === 'IFD0' && next + 4 <= v.byteLength - base) { const n1 = u32(next); if (n1) ifd(n1, 'IFD1') }
  };
  ifd(u32(4), 'IFD0');
}
function pretty(name: string, v: string | number[]) {
  if (typeof v === 'string') return v;
  const n = v[0];
  if (name === 'ExposureTime') return n < 1 ? `1/${Math.round(1 / n)} s` : `${n} s`;
  if (name === 'FNumber') return `f/${+n.toFixed(1)}`;
  if (name === 'FocalLength') return `${+n.toFixed(1)} mm`;
  if (name === 'Orientation') return ['', 'Normal', 'Mirror', '180°', 'Mirror 180°', 'Mirror 90°', '90° CW', 'Mirror 270°', '90° CCW'][n] ?? String(n);
  if (name === 'Flash') return n & 1 ? 'Fired' : 'No flash';
  if (/GPS(Latitude|Longitude|TimeStamp)$/.test(name)) return v.map(x => +x.toFixed(4)).join(name.endsWith('Stamp') ? ':' : ', ');
  return v.map(x => Number.isInteger(x) ? x : +x.toFixed(4)).join(', ');
}
const dms = (a?: number[], ref?: string) => a ? (a[0] + (a[1] ?? 0) / 60 + (a[2] ?? 0) / 3600) * (ref === 'S' || ref === 'W' ? -1 : 1) : undefined;

export function readMeta(buf: ArrayBuffer) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), out: Meta = [], gps: Parameters<typeof tiff>[3] = {};
  const ascii = (o: number, n: number) => String.fromCharCode(...u8.subarray(o, o + n));
  let format = 'unknown';
  if (v.getUint16(0) === 0xffd8) {
    format = 'JPEG';
    let o = 2;
    while (o + 4 < u8.length && u8[o] === 0xff) {
      const m = u8[o + 1], len = v.getUint16(o + 2);
      if (m === 0xda || m === 0xd9) break;
      if (m === 0xe1 && ascii(o + 4, 4) === 'Exif') tiff(v, o + 10, out, gps);
      else if (m === 0xe1 && ascii(o + 4, 28) === 'http://ns.adobe.com/xap/1.0/') out.push({ group: 'XMP', tag: 'XMP', value: `${len} bytes` });
      else if (m === 0xe2 && ascii(o + 4, 11) === 'ICC_PROFILE') out.push({ group: 'ICC', tag: 'ICC profile', value: `${len} bytes` });
      else if (m === 0xed) out.push({ group: 'IPTC', tag: 'Photoshop/IPTC', value: `${len} bytes` });
      else if (m === 0xfe) out.push({ group: 'Comment', tag: 'Comment', value: new TextDecoder().decode(u8.subarray(o + 4, o + 2 + len)) });
      else if (m >= 0xc0 && m <= 0xc3) out.push({ group: 'File', tag: 'Dimensions', value: `${v.getUint16(o + 7)} × ${v.getUint16(o + 5)}` });
      o += 2 + len;
    }
  } else if (ascii(1, 3) === 'PNG') {
    format = 'PNG';
    let o = 8;
    while (o + 8 <= u8.length) {
      const len = v.getUint32(o), type = ascii(o + 4, 4), data = u8.subarray(o + 8, o + 8 + len);
      if (type === 'IHDR') out.push({ group: 'File', tag: 'Dimensions', value: `${v.getUint32(o + 8)} × ${v.getUint32(o + 12)}` });
      if (type === 'tEXt' || type === 'iTXt') { const z = data.indexOf(0); out.push({ group: 'Text', tag: ascii(o + 8, z), value: new TextDecoder().decode(data.subarray(type === 'iTXt' ? data.indexOf(0, data.indexOf(0, z + 3) + 1) + 1 : z + 1)).slice(0, 500) }) }
      if (type === 'zTXt') out.push({ group: 'Text', tag: ascii(o + 8, data.indexOf(0)), value: `(compressed) ${len} bytes` });
      if (type === 'eXIf') tiff(new DataView(buf, o + 8, len), 0, out, gps);
      if (type === 'iCCP') out.push({ group: 'ICC', tag: 'ICC profile', value: ascii(o + 8, data.indexOf(0)) });
      if (type === 'pHYs') out.push({ group: 'File', tag: 'DPI', value: String(Math.round(v.getUint32(o + 8) * .0254)) });
      if (type === 'tIME') out.push({ group: 'File', tag: 'Modified', value: `${v.getUint16(o + 8)}-${u8[o + 10]}-${u8[o + 11]} ${u8[o + 12]}:${u8[o + 13]}` });
      if (type === 'IEND') break;
      o += 12 + len;
    }
  } else if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    format = 'WebP';
    let o = 12;
    while (o + 8 <= u8.length) {
      const type = ascii(o, 4), len = v.getUint32(o + 4, true);
      if (type === 'EXIF') { const start = ascii(o + 8, 4) === 'Exif' ? o + 14 : o + 8; tiff(new DataView(buf, start, len - (start - o - 8)), 0, out, gps) }
      if (type === 'XMP ') out.push({ group: 'XMP', tag: 'XMP', value: `${len} bytes` });
      if (type === 'ICCP') out.push({ group: 'ICC', tag: 'ICC profile', value: `${len} bytes` });
      o += 8 + len + (len & 1);
    }
  } else if (ascii(0, 3) === 'GIF') format = 'GIF';
  const lat = dms(gps.lat, gps.latRef), lon = dms(gps.lon, gps.lonRef);
  return { format, tags: out, gps: lat !== undefined && lon !== undefined ? [lat, lon] as [number, number] : undefined };
}

/** Removes metadata without re-encoding pixels. Returns null for formats it cannot strip losslessly. */
export function stripMeta(buf: ArrayBuffer, keepIcc = true): Uint8Array | null {
  const u8 = new Uint8Array(buf), v = new DataView(buf), parts: Uint8Array[] = [];
  const ascii = (o: number, n: number) => String.fromCharCode(...u8.subarray(o, o + n));
  if (v.getUint16(0) === 0xffd8) {
    parts.push(u8.subarray(0, 2));
    let o = 2;
    while (o + 4 <= u8.length && u8[o] === 0xff) {
      const m = u8[o + 1];
      if (m === 0xda) { parts.push(u8.subarray(o)); break }
      const len = v.getUint16(o + 2), drop = (m >= 0xe1 && m <= 0xef && !(keepIcc && m === 0xe2 && ascii(o + 4, 11) === 'ICC_PROFILE')) || m === 0xfe;
      if (!drop) parts.push(u8.subarray(o, o + 2 + len));
      o += 2 + len;
    }
  } else if (ascii(1, 3) === 'PNG') {
    parts.push(u8.subarray(0, 8));
    let o = 8;
    while (o + 8 <= u8.length) {
      const len = v.getUint32(o), type = ascii(o + 4, 4);
      if (!['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME', ...(keepIcc ? [] : ['iCCP'])].includes(type)) parts.push(u8.subarray(o, o + 12 + len));
      o += 12 + len;
      if (type === 'IEND') break;
    }
  } else if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    let o = 12; const chunks: Uint8Array[] = [];
    while (o + 8 <= u8.length) {
      const type = ascii(o, 4), len = v.getUint32(o + 4, true), full = u8.slice(o, o + 8 + len + (len & 1));
      if (type === 'VP8X') full[8] &= ~(0x08 | 0x04 | (keepIcc ? 0 : 0x20)); // clear EXIF, XMP (and ICC) flags
      if (!(type === 'EXIF' || type === 'XMP ' || (!keepIcc && type === 'ICCP'))) chunks.push(full);
      o += 8 + len + (len & 1);
    }
    const size = chunks.reduce((a, c) => a + c.length, 4), head = new Uint8Array(12);
    head.set([82, 73, 70, 70]); new DataView(head.buffer).setUint32(4, size, true); head.set([87, 69, 66, 80], 8);
    parts.push(head, ...chunks);
  } else return null;
  const total = parts.reduce((a, p) => a + p.length, 0), res = new Uint8Array(total);
  let at = 0; for (const p of parts) { res.set(p, at); at += p.length }
  return res;
}
