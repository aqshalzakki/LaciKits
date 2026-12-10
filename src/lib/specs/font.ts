import type { Spec, Row, T } from './types.ts';
import { canvas, sans } from './_img.ts';

// Reads TrueType/OpenType (and zlib WOFF) fonts without a library: names, metrics, licensing flags, Unicode coverage.
// WOFF2 uses Brotli, which browsers do not expose to pages, so it is reported but not parsed.
const NAME_IDS: Record<number, string> = { 0: 'Copyright', 1: 'Family', 2: 'Subfamily', 3: 'Unique ID', 4: 'Full name', 5: 'Version', 6: 'PostScript name', 7: 'Trademark', 8: 'Manufacturer', 9: 'Designer', 10: 'Description', 11: 'Vendor URL', 12: 'Designer URL', 13: 'License', 14: 'License URL', 16: 'Typographic family', 17: 'Typographic subfamily' };
const BLOCKS: [string, number, number][] = [['Basic Latin', 0x20, 0x7e], ['Latin-1 Supplement', 0xa0, 0xff], ['Latin Extended', 0x100, 0x24f], ['Greek', 0x370, 0x3ff], ['Cyrillic', 0x400, 0x4ff], ['Hebrew', 0x590, 0x5ff], ['Arabic', 0x600, 0x6ff], ['Devanagari', 0x900, 0x97f], ['Thai', 0xe00, 0xe7f], ['General Punctuation', 0x2000, 0x206f], ['Currency Symbols', 0x20a0, 0x20cf], ['Arrows', 0x2190, 0x21ff], ['Math Operators', 0x2200, 0x22ff], ['Box Drawing', 0x2500, 0x257f], ['Hiragana', 0x3040, 0x309f], ['Katakana', 0x30a0, 0x30ff], ['CJK Ideographs', 0x4e00, 0x9fff], ['Hangul Syllables', 0xac00, 0xd7af], ['Emoji', 0x1f300, 0x1faff]];

async function unwrapWoff(b: Uint8Array): Promise<Uint8Array> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint16(12), flavor = v.getUint32(4), tables: { tag: string; data: Uint8Array }[] = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, tag = String.fromCharCode(...b.subarray(o, o + 4)), off = v.getUint32(o + 4), comp = v.getUint32(o + 8), orig = v.getUint32(o + 12), raw = b.subarray(off, off + comp);
    tables.push({ tag, data: comp < orig ? new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) : raw });
  }
  const dirLen = 12 + n * 16; let off = dirLen; const total = tables.reduce((a, t) => a + ((t.data.length + 3) & ~3), dirLen), out = new Uint8Array(total), ov = new DataView(out.buffer);
  ov.setUint32(0, flavor); ov.setUint16(4, n); tables.forEach((t, i) => { const o = 12 + i * 16; out.set(new TextEncoder().encode(t.tag), o); ov.setUint32(o + 8, off); ov.setUint32(o + 12, t.data.length); out.set(t.data, off); off += (t.data.length + 3) & ~3 });
  return out;
}
export function parseFont(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag4 = (o: number) => String.fromCharCode(...b.subarray(o, o + 4));
  let base = 0; if (tag4(0) === 'ttcf') base = v.getUint32(12);
  const n = v.getUint16(base + 4), tab: Record<string, { o: number; l: number }> = {};
  for (let i = 0; i < n; i++) { const o = base + 12 + i * 16; tab[tag4(o)] = { o: v.getUint32(o + 8), l: v.getUint32(o + 12) } }
  const sfnt = v.getUint32(base), kind = sfnt === 0x4f54544f ? 'OpenType (CFF)' : sfnt === 0x00010000 || sfnt === 0x74727565 ? 'TrueType' : 'unknown';
  if (kind === 'unknown' || !tab.head) throw new Error('not a font');
  const names: Record<string, string> = {};
  if (tab.name) {
    const o = tab.name.o, count = v.getUint16(o + 2), str = o + v.getUint16(o + 4);
    for (let i = 0; i < count; i++) {
      const r = o + 6 + i * 12, platform = v.getUint16(r), id = v.getUint16(r + 6), len = v.getUint16(r + 8), off = v.getUint16(r + 10), label = NAME_IDS[id]; if (!label) continue;
      const raw = b.subarray(str + off, str + off + len), s = platform === 3 || platform === 0 ? new TextDecoder('utf-16be').decode(raw) : new TextDecoder('latin1').decode(raw);
      if (s && (!names[label] || platform === 3)) names[label] = s;
    }
  }
  const head = tab.head.o, info: Record<string, any> = { kind, unitsPerEm: v.getUint16(head + 18), glyphs: tab.maxp ? v.getUint16(tab.maxp.o + 4) : 0, tables: Object.keys(tab).sort() };
  info.created = new Date((Number(v.getBigInt64(head + 20)) - 2082844800) * 1000); info.modified = new Date((Number(v.getBigInt64(head + 28)) - 2082844800) * 1000);
  if (tab.hhea) { info.ascender = v.getInt16(tab.hhea.o + 4); info.descender = v.getInt16(tab.hhea.o + 6); info.lineGap = v.getInt16(tab.hhea.o + 8) }
  if (tab['OS/2']) { const o = tab['OS/2'].o; info.weight = v.getUint16(o + 4); info.width = v.getUint16(o + 6); info.fsType = v.getUint16(o + 8); info.italic = !!(v.getUint16(o + 62) & 1); info.panoseFamily = b[o + 32]; if (v.getUint16(o) >= 2) { info.xHeight = v.getInt16(o + 86); info.capHeight = v.getInt16(o + 88) } }
  if (tab.post) { info.italicAngle = v.getInt32(tab.post.o + 4) / 65536; info.fixed = v.getUint32(tab.post.o + 12) !== 0 }
  info.variable = !!tab.fvar; info.color = !!(tab.COLR || tab.SVG || tab.sbix || tab.CBDT); info.names = names;
  if (tab.fvar) { const o = tab.fvar.o, axes = v.getUint16(o + 8), off = v.getUint16(o + 4), size = v.getUint16(o + 10); info.axes = Array.from({ length: axes }, (_, i) => { const a = o + off + i * size; return `${tag4(a)} ${(v.getInt32(a + 4) / 65536).toFixed(0)}–${(v.getInt32(a + 12) / 65536).toFixed(0)}` }) }
  // cmap: collect covered code points from formats 4 and 12
  const cover: number[][] = [];
  if (tab.cmap) {
    const o = tab.cmap.o, nt = v.getUint16(o + 2); let best = -1, rank = -1;
    for (let i = 0; i < nt; i++) { const p = v.getUint16(o + 4 + i * 8), e = v.getUint16(o + 6 + i * 8), r = p === 3 && e === 10 ? 3 : p === 3 && e === 1 ? 2 : p === 0 ? 1 : 0; if (r > rank) { rank = r; best = v.getUint32(o + 8 + i * 8) } }
    if (best >= 0) {
      const s = o + best, fmt = v.getUint16(s);
      if (fmt === 4) { const seg = v.getUint16(s + 6) / 2, end = s + 14, start = end + seg * 2 + 2; for (let i = 0; i < seg; i++) { const a = v.getUint16(start + i * 2), z = v.getUint16(end + i * 2); if (a !== 0xffff) cover.push([a, z]) } }
      else if (fmt === 12) { const g = v.getUint32(s + 12); for (let i = 0; i < g; i++) cover.push([v.getUint32(s + 16 + i * 12), v.getUint32(s + 20 + i * 12)]) }
    }
  }
  info.cover = cover;
  return info;
}
const has = (cover: number[][], cp: number) => cover.some(([a, z]) => cp >= a && cp <= z);
const count = (cover: number[][], lo: number, hi: number) => { let n = 0; for (const [a, z] of cover) { const s = Math.max(a, lo), e = Math.min(z, hi); if (e >= s) n += e - s + 1 } return n };
const weightName = (w: number) => ({ 100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semi Bold', 700: 'Bold', 800: 'Extra Bold', 900: 'Black' } as Record<number, string>)[w] ?? String(w);

const specs: Record<string, Spec> = {
  'font-inspector': {
    browser: true,
    fields: [{ id: 'files', kind: 'file', label: ['Pilih file font (TTF, OTF, WOFF)', 'Choose a font file (TTF, OTF, WOFF)'], accept: '.ttf,.otf,.woff,.woff2,.ttc,font/*' }, { id: 'sample', label: ['Teks contoh', 'Sample text'], kind: 'text', value: 'Semua alat dalam satu laci 0123456789' }],
    run: async (v, t: T) => {
      if (!v.files?.length) return '';
      const f: File = v.files[0]; let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer());
      const head = String.fromCharCode(...bytes.subarray(0, 4));
      if (head === 'wOF2') throw new Error(t('WOFF2 memakai kompresi Brotli yang tidak bisa dibaca di browser. Pakai TTF, OTF atau WOFF.', 'WOFF2 uses Brotli compression, which pages cannot read. Use TTF, OTF or WOFF.'));
      if (head === 'wOFF') bytes = await unwrapWoff(bytes);
      let info; try { info = parseFont(bytes) } catch { throw new Error(t('Ini bukan file font yang valid.', 'This is not a valid font file.')) }
      const n = info.names as Record<string, string>, fs = info.fsType as number | undefined;
      const embed = fs === undefined ? '—' : fs === 0 ? t('Boleh disematkan (installable)', 'Installable embedding') : fs & 2 ? t('Dibatasi: tidak boleh disematkan', 'Restricted: no embedding') : fs & 4 ? t('Hanya pratinjau/cetak', 'Preview & print only') : fs & 8 ? t('Boleh diedit', 'Editable embedding') : String(fs);
      const rows: Row[] = [[['Keluarga', 'Family'], n['Typographic family'] || n.Family || '—'], [['Gaya', 'Style'], n['Typographic subfamily'] || n.Subfamily || '—'], [['Nama lengkap', 'Full name'], n['Full name'] || '—'], ['PostScript', n['PostScript name'] || '—'], [['Versi', 'Version'], n.Version || '—'], [['Format', 'Format'], info.kind + (head === 'wOFF' ? ' (WOFF)' : '')], [['Jumlah glyph', 'Glyph count'], info.glyphs], ['Units/em', info.unitsPerEm], [['Berat', 'Weight'], info.weight ? `${info.weight} · ${weightName(info.weight)}` : '—'], [['Miring', 'Italic'], info.italic || info.italicAngle ? 'Ya / Yes' : 'Tidak / No'], [['Monospace', 'Monospace'], info.fixed ? 'Ya / Yes' : 'Tidak / No'], [['Variable font', 'Variable font'], info.variable ? `Ya / Yes (${(info.axes as string[]).join(', ')})` : 'Tidak / No'], [['Berwarna', 'Color font'], info.color ? 'Ya / Yes' : 'Tidak / No'], [['Ascender / Descender', 'Ascender / Descender'], info.ascender !== undefined ? `${info.ascender} / ${info.descender}` : '—'], [['Penyematan', 'Embedding'], embed], [['Perancang', 'Designer'], n.Designer || '—'], [['Pembuat', 'Manufacturer'], n.Manufacturer || '—'], [['Lisensi', 'License'], (n.License || n['License URL'] || '—').slice(0, 220)], [['Hak cipta', 'Copyright'], (n.Copyright || '—').slice(0, 200)], [['Dibuat', 'Created'], info.created.toLocaleDateString()]];
      const cover = info.cover as number[][], table = BLOCKS.map(([name, lo, hi]) => [name, count(cover, lo, hi), hi - lo + 1, Math.round(count(cover, lo, hi) / (hi - lo + 1) * 100) + '%']).filter(r => +r[1] > 0);
      // Specimen drawn with the real font through the FontFace API (an ArrayBuffer load, so no network).
      const family = 'laci-spec-' + Math.random().toString(36).slice(2, 8); let output;
      try {
        const face = new FontFace(family, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer); await face.load(); (document.fonts as any).add(face);
        const [c, x] = canvas(1000, 420); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 420); x.fillStyle = '#111'; x.textBaseline = 'top';
        let y = 16; for (const size of [64, 40, 28, 20, 14]) { x.font = `${size}px "${family}", ${sans}`; x.fillText(String(v.sample || 'Aa').slice(0, 60), 20, y); y += size * 1.25 }
        x.font = `22px "${family}", ${sans}`; x.fillStyle = '#444'; x.fillText('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 20, y + 10); x.fillText('abcdefghijklmnopqrstuvwxyz', 20, y + 40); x.fillText('0123456789 .,;:!?@#&%$€£', 20, y + 70);
        output = [{ name: 'specimen.png', blob: await c.convertToBlob({ type: 'image/png' }) }]; (document.fonts as any).delete(face);
      } catch { /* parsing worked, but the browser refused to load it for the specimen */ }
      const id = [...'Ééñü€₹₽Ωπ✓'].filter(ch => !has(cover, ch.codePointAt(0)!));
      return { output, rows, table: { head: [t('Blok Unicode', 'Unicode block'), t('Tercakup', 'Covered'), t('Dari', 'Of'), '%'], rows: table }, note: id.length ? [`Tidak mencakup: ${id.join(' ')}`, `Missing: ${id.join(' ')}`] : undefined };
    },
  },
};
export default specs;
