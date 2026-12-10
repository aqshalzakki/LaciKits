import type { Spec, Field, T } from './types.ts';
import { digests, crc32 } from './crypto.ts';
import { key } from './text.ts';
import { zip } from '../zip.ts';

type L = [string, string];
const anyFile = (multiple = false, label: L = multiple ? ['Pilih file', 'Choose files'] : ['Pilih file', 'Choose a file']): Field => ({ id: 'files', kind: 'file', label, multiple });
const need = (files: File[] | undefined, t: T, min = 1) => { if (!files?.length) return false; if (files.length < min) throw new Error(t(`Pilih minimal ${min} file.`, `Choose at least ${min} files.`)); return true };
export const size = (n: number) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const bytes = async (f: Blob) => new Uint8Array(await f.arrayBuffer());
const extOf = (name: string) => /\.([^.\/]+)$/.exec(name)?.[1].toLowerCase() ?? '';

// Magic numbers: [offset, hex bytes, type, mime, extensions]
const MAGIC: [number, string, string, string, string[]][] = [
  [0, '89504e470d0a1a0a', 'PNG', 'image/png', ['png']], [0, 'ffd8ff', 'JPEG', 'image/jpeg', ['jpg', 'jpeg', 'jfif']], [0, '474946383', 'GIF', 'image/gif', ['gif']],
  [0, '424d', 'BMP', 'image/bmp', ['bmp']], [0, '00000100', 'ICO', 'image/x-icon', ['ico']], [0, '49492a00', 'TIFF', 'image/tiff', ['tif', 'tiff', 'dng']], [0, '4d4d002a', 'TIFF', 'image/tiff', ['tif', 'tiff']],
  [0, '25504446', 'PDF', 'application/pdf', ['pdf']], [0, '504b0304', 'ZIP', 'application/zip', ['zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'jar', 'apk', 'ipa', 'xpi', 'vsix', 'aar']], [0, '504b0506', 'ZIP (empty)', 'application/zip', ['zip']],
  [0, '526172211a07', 'RAR', 'application/vnd.rar', ['rar']], [0, '377abcaf271c', '7-Zip', 'application/x-7z-compressed', ['7z']], [0, '1f8b', 'GZIP', 'application/gzip', ['gz', 'tgz']], [0, '425a68', 'BZIP2', 'application/x-bzip2', ['bz2']], [0, 'fd377a585a00', 'XZ', 'application/x-xz', ['xz']], [0, '28b52ffd', 'Zstandard', 'application/zstd', ['zst']],
  [257, '7573746172', 'TAR', 'application/x-tar', ['tar']], [0, '7f454c46', 'ELF executable', 'application/x-elf', ['', 'so', 'o']], [0, '4d5a', 'Windows executable', 'application/vnd.microsoft.portable-executable', ['exe', 'dll', 'sys', 'scr']],
  [0, 'cafebabe', 'Java class / Mach-O fat', 'application/java-vm', ['class']], [0, 'cffaedfe', 'Mach-O', 'application/x-mach-binary', ['', 'dylib']], [0, '0061736d', 'WebAssembly', 'application/wasm', ['wasm']],
  [0, '53514c69746520666f726d6174203300', 'SQLite', 'application/vnd.sqlite3', ['sqlite', 'db', 'sqlite3']], [0, 'd0cf11e0a1b11ae1', 'Microsoft OLE (doc/xls/ppt/msi)', 'application/x-ole-storage', ['doc', 'xls', 'ppt', 'msi']],
  [0, '494433', 'MP3 (ID3)', 'audio/mpeg', ['mp3']], [0, 'fffb', 'MP3', 'audio/mpeg', ['mp3']], [0, 'fff3', 'MP3', 'audio/mpeg', ['mp3']], [0, '664c6143', 'FLAC', 'audio/flac', ['flac']], [0, '4f676753', 'OGG', 'audio/ogg', ['ogg', 'oga', 'opus', 'ogv']],
  [0, '1a45dfa3', 'Matroska / WebM', 'video/webm', ['webm', 'mkv', 'mka']], [0, '4d546864', 'MIDI', 'audio/midi', ['mid', 'midi']], [0, '2321', 'Script (shebang)', 'text/x-script', ['sh', 'py', 'pl', 'rb', '']],
  [0, '7b5c727466', 'RTF', 'application/rtf', ['rtf']], [0, '774f4646', 'WOFF', 'font/woff', ['woff']], [0, '774f4632', 'WOFF2', 'font/woff2', ['woff2']], [0, '0001000000', 'TrueType font', 'font/ttf', ['ttf']], [0, '4f54544f', 'OpenType font', 'font/otf', ['otf']],
  [0, '38425053', 'Photoshop', 'image/vnd.adobe.photoshop', ['psd']], [0, '2550532d', 'PostScript', 'application/postscript', ['ps', 'eps']], [0, 'efbbbf', 'UTF-8 text (BOM)', 'text/plain', ['txt', 'csv', 'md']],
];
export function sniff(b: Uint8Array) {
  const head = hex(b.subarray(0, 300));
  if (hex(b.subarray(0, 4)) === '52494646') { const sub = String.fromCharCode(...b.subarray(8, 12)); return sub === 'WEBP' ? { type: 'WebP', mime: 'image/webp', exts: ['webp'] } : sub === 'WAVE' ? { type: 'WAV', mime: 'audio/wav', exts: ['wav'] } : sub === 'AVI ' ? { type: 'AVI', mime: 'video/x-msvideo', exts: ['avi'] } : { type: 'RIFF', mime: 'application/octet-stream', exts: [] } }
  if (hex(b.subarray(4, 8)) === '66747970') { const brand = String.fromCharCode(...b.subarray(8, 12)); return /avif|avis/.test(brand) ? { type: 'AVIF', mime: 'image/avif', exts: ['avif'] } : /heic|heix|mif1|heif/.test(brand) ? { type: 'HEIC/HEIF', mime: 'image/heic', exts: ['heic', 'heif'] } : /qt/.test(brand) ? { type: 'QuickTime', mime: 'video/quicktime', exts: ['mov'] } : /M4A/.test(brand) ? { type: 'M4A', mime: 'audio/mp4', exts: ['m4a'] } : { type: `MP4 (${brand.trim()})`, mime: 'video/mp4', exts: ['mp4', 'm4v', '3gp'] } }
  for (const [off, sig, type, mime, exts] of MAGIC) if (head.startsWith(sig, off * 2)) return { type, mime, exts };
  const sample = b.subarray(0, 4096);
  if (sample.length && !sample.some(x => x === 0)) {
    const s = new TextDecoder().decode(sample).trimStart();
    if (/^<\?xml|^<svg/i.test(s)) return /<svg/i.test(s) ? { type: 'SVG', mime: 'image/svg+xml', exts: ['svg'] } : { type: 'XML', mime: 'application/xml', exts: ['xml'] };
    if (/^<!doctype html|^<html/i.test(s)) return { type: 'HTML', mime: 'text/html', exts: ['html', 'htm'] };
    if (/^[{[]/.test(s)) return { type: 'JSON / text', mime: 'application/json', exts: ['json', 'txt'] };
    return { type: 'Text', mime: 'text/plain', exts: ['txt', 'csv', 'md', 'log', 'js', 'ts', 'css', 'html', 'json', 'xml', 'yml', 'yaml', 'ini', 'env', 'svg'] };
  }
  return { type: 'Unknown binary', mime: 'application/octet-stream', exts: [] };
}

// ---------- ZIP reading ----------
type Entry = { name: string; method: number; csize: number; usize: number; crc: number; offset: number; date: Date; encrypted: boolean; dir: boolean };
export function zipEntries(b: Uint8Array, t: T): Entry[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error(t('Bukan file ZIP yang valid.', 'Not a valid ZIP file.'));
  let count = v.getUint16(eocd + 10, true), at = v.getUint32(eocd + 16, true);
  if (at === 0xffffffff || count === 0xffff) throw new Error(t('ZIP64 (arsip sangat besar) belum didukung.', 'ZIP64 (very large archives) is not supported yet.'));
  const list: Entry[] = [];
  while (count-- > 0 && v.getUint32(at, true) === 0x02014b50) {
    const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), time = v.getUint16(at + 12, true), date = v.getUint16(at + 14, true), nl = v.getUint16(at + 28, true), el = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true);
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'ibm866').decode(b.subarray(at + 46, at + 46 + nl));
    list.push({ name, method, crc: v.getUint32(at + 16, true), csize: v.getUint32(at + 20, true), usize: v.getUint32(at + 24, true), offset: v.getUint32(at + 42, true), encrypted: !!(flags & 1), dir: name.endsWith('/'), date: new Date(1980 + (date >> 9), (date >> 5 & 15) - 1, date & 31, time >> 11, time >> 5 & 63, (time & 31) * 2) });
    at += 46 + nl + el + cl;
  }
  return list;
}
export async function zipRead(b: Uint8Array, e: Entry, t: T) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.getUint32(e.offset, true) !== 0x04034b50) throw new Error(t('Struktur ZIP rusak.', 'Damaged ZIP structure.'));
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true), raw = b.subarray(start, start + e.csize);
  if (e.encrypted) throw new Error(t(`${e.name} dilindungi kata sandi.`, `${e.name} is password-protected.`));
  if (e.method === 0) return raw.slice();
  if (e.method !== 8) throw new Error(t(`Metode kompresi ${e.method} belum didukung.`, `Compression method ${e.method} is not supported.`));
  return new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
const zipField: Field = { id: 'files', kind: 'file', label: ['Pilih file ZIP', 'Choose a ZIP file'], accept: '.zip,.docx,.xlsx,.pptx,.epub,.jar,.apk,application/zip' };

// ---------- Hex dump ----------
export function hexDump(b: Uint8Array, start = 0, width = 16) {
  const lines: string[] = [];
  for (let i = 0; i < b.length; i += width) {
    const row = b.subarray(i, i + width), hx = Array.from(row, x => x.toString(16).padStart(2, '0'));
    const groups = []; for (let g = 0; g < width; g += 8) groups.push(hx.slice(g, g + 8).join(' ').padEnd(23));
    lines.push(`${(start + i).toString(16).padStart(8, '0')}  ${groups.join('  ')}  |${Array.from(row, x => x >= 32 && x < 127 ? String.fromCharCode(x) : '.').join('')}|`);
  }
  return lines.join('\n');
}

// ---------- File encryption (AES-256-GCM, PBKDF2 key) ----------
// Format: "LACIF1" | salt(16) | iv(12) | AES-GCM( u16 name length | name | data )
const MAGIC_ENC = new TextEncoder().encode('LACIF1');
const pw = (label: L = ['Kata sandi', 'Password']): Field => ({ id: 'password', label, kind: 'password' });

const specs: Record<string, Spec> = {
  'file-inspector': {
    browser: true, fields: [anyFile()],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const f: File = v.files[0], b = await bytes(f), s = sniff(b), ext = extOf(f.name), text = s.mime.startsWith('text') || /json|xml|svg/.test(s.mime);
      const sha = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource)));
      const rows: [L | string, string | number][] = [[['Nama', 'Name'], f.name], [['Ukuran', 'Size'], `${size(f.size)} (${f.size.toLocaleString()} B)`], [['Jenis terdeteksi', 'Detected type'], s.type], ['MIME', f.type || s.mime], [['Ekstensi', 'Extension'], ext || '—'], [['Diubah', 'Modified'], new Date(f.lastModified).toLocaleString()], ['SHA-256', sha]];
      if (text) { const str = new TextDecoder().decode(b); rows.push([['Baris', 'Lines'], str.split('\n').length], [['Karakter', 'Characters'], [...str].length], [['Akhir baris', 'Line endings'], /\r\n/.test(str) ? 'CRLF (Windows)' : /\r/.test(str) ? 'CR' : 'LF (Unix)']) }
      if (ext && s.exts.length && !s.exts.includes(ext)) rows.push([['Peringatan', 'Warning'], t(`Ekstensi .${ext} tidak cocok dengan isi (${s.type}).`, `The .${ext} extension does not match the content (${s.type}).`)]);
      return { rows, text: hexDump(b.subarray(0, 256)), note: ['256 byte pertama ditampilkan di atas.', 'The first 256 bytes are shown above.'] };
    },
  },
  'file-type-detector': {
    browser: true, fields: [anyFile(true)],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const rows = await Promise.all((v.files as File[]).map(async f => { const s = sniff(await bytes(f.slice(0, 4096))), ext = extOf(f.name), ok = !s.exts.length || s.exts.includes(ext); return [f.name, s.type, s.mime, ext ? '.' + ext : '—', ok ? t('Cocok', 'Matches') : t(`Tidak cocok (seharusnya .${s.exts[0]})`, `Mismatch (expected .${s.exts[0]})`)] }));
      const bad = rows.filter(r => !String(r[4]).startsWith(t('Cocok', 'Matches'))).length;
      return { table: { head: ['File', t('Jenis asli', 'Real type'), 'MIME', t('Ekstensi', 'Extension'), t('Status', 'Status')], rows }, note: bad ? [`${bad} file punya ekstensi yang tidak sesuai isinya.`, `${bad} file(s) have an extension that does not match the content.`] : ['Semua ekstensi sesuai isi file.', 'Every extension matches the file content.'] };
    },
  },
  'file-size-analyzer': {
    browser: true, fields: [anyFile(true)],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const files = [...v.files as File[]].sort((a, b) => b.size - a.size), total = files.reduce((a, f) => a + f.size, 0), by: Record<string, [number, number]> = {};
      for (const f of files) { const e = extOf(f.name) || t('(tanpa)', '(none)'); by[e] = [(by[e]?.[0] ?? 0) + 1, (by[e]?.[1] ?? 0) + f.size] }
      const W = 640, bar = 22, top = Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 10), colors = ['#174bd6', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#ca8a04', '#4f46e5', '#be123c', '#0d9488'];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${top.length * (bar + 8)}" width="${W}" height="${top.length * (bar + 8)}" font-family="system-ui,sans-serif" font-size="13">${top.map(([e, [, s]], i) => `<text x="0" y="${i * (bar + 8) + 16}">.${e}</text><rect x="80" y="${i * (bar + 8)}" width="${Math.max(2, (W - 200) * s / top[0][1][1])}" height="${bar}" rx="4" fill="${colors[i]}"/><text x="${88 + (W - 200) * s / top[0][1][1]}" y="${i * (bar + 8) + 16}">${size(s)} · ${(s / total * 100).toFixed(1)}%</text>`).join('')}</svg>`;
      return { rows: [[['Jumlah file', 'Files'], files.length], [['Total', 'Total'], size(total)], [['Rata-rata', 'Average'], size(Math.round(total / files.length))], [['Terbesar', 'Largest'], `${files[0].name} (${size(files[0].size)})`]], svg, table: { head: ['File', t('Ukuran', 'Size'), '%'], rows: files.slice(0, 500).map(f => [f.webkitRelativePath || f.name, size(f.size), (f.size / total * 100).toFixed(2)]) } };
    },
  },
  'folder-inspector': {
    browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih folder', 'Choose a folder'], directory: true }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const files = v.files as File[], dirs: Record<string, [number, number]> = {}, exts: Record<string, [number, number]> = {};
      let total = 0;
      for (const f of files) {
        const path = f.webkitRelativePath || f.name, parts = path.split('/');
        for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join('/'); dirs[d] = [(dirs[d]?.[0] ?? 0) + 1, (dirs[d]?.[1] ?? 0) + f.size] }
        const e = extOf(f.name) || '—'; exts[e] = [(exts[e]?.[0] ?? 0) + 1, (exts[e]?.[1] ?? 0) + f.size]; total += f.size;
      }
      const tree = Object.entries(dirs).sort((a, b) => a[0].localeCompare(b[0])).map(([d, [n, s]]) => `${'  '.repeat(d.split('/').length - 1)}${d.split('/').pop()}/  (${n} ${t('file', 'files')}, ${size(s)})`).join('\n');
      const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 10);
      return { rows: [[['File', 'Files'], files.length], [['Folder', 'Folders'], Object.keys(dirs).length], [['Total', 'Total'], size(total)], [['Jenis file', 'File types'], Object.keys(exts).length]], text: tree + '\n\n' + t('Terbesar:', 'Largest:') + '\n' + largest.map(f => `  ${size(f.size).padStart(10)}  ${f.webkitRelativePath || f.name}`).join('\n'), table: { head: [t('Ekstensi', 'Extension'), t('Jumlah', 'Count'), t('Ukuran', 'Size')], rows: Object.entries(exts).sort((a, b) => b[1][1] - a[1][1]).map(([e, [n, s]]) => [e, n, size(s)]) } };
    },
  },
  'file-hash': {
    browser: true, fields: [anyFile(true), { id: 'expect', label: ['Hash pembanding (opsional)', 'Expected hash (optional)'], kind: 'text', placeholder: 'sha256 / md5 …' }, { id: 'upper', label: ['Huruf besar', 'Uppercase'], kind: 'check' }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const want = String(v.expect || '').trim().toLowerCase().replace(/^sha\d+[:\s]+|^md5[:\s]+/, '');
      const out: string[] = [], rows: (string | number)[][] = [];
      let matched = '';
      for (const f of v.files as File[]) {
        if (f.size > 1024 ** 3) throw new Error(t(`${f.name} lebih dari 1 GB.`, `${f.name} is larger than 1 GB.`));
        const list = await digests(await bytes(f), v.upper);
        out.push(`${f.name} (${size(f.size)})\n` + list.map(([a, h]) => `  ${a.padEnd(8)} ${h}`).join('\n'));
        for (const [a, h] of list) { rows.push([f.name, a, h]); if (want && h.toLowerCase() === want) matched = `${f.name} · ${a}` }
      }
      return { text: out.join('\n\n'), table: { head: ['File', t('Algoritma', 'Algorithm'), 'Hash'], rows }, note: want ? (matched ? [`✓ Cocok: ${matched}`, `✓ Match: ${matched}`] : ['✗ Tidak ada hash yang cocok dengan pembanding.', '✗ No hash matches the expected value.']) : undefined };
    },
  },
  'duplicate-files': {
    browser: true, fields: [anyFile(true, ['Pilih file atau seret folder', 'Choose files or drop a folder'])],
    run: async (v, t) => {
      if (!need(v.files, t, 2)) return '';
      const bySize = new Map<number, File[]>();
      for (const f of v.files as File[]) bySize.set(f.size, [...(bySize.get(f.size) ?? []), f]);
      const groups: File[][] = [];
      for (const same of bySize.values()) if (same.length > 1) {
        const byHash = new Map<string, File[]>();
        for (const f of same) { const h = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))); byHash.set(h, [...(byHash.get(h) ?? []), f]) }
        for (const g of byHash.values()) if (g.length > 1) groups.push(g);
      }
      const wasted = groups.reduce((a, g) => a + g[0].size * (g.length - 1), 0);
      return { rows: [[['Grup duplikat', 'Duplicate groups'], groups.length], [['File berlebih', 'Redundant files'], groups.reduce((a, g) => a + g.length - 1, 0)], [['Ruang terbuang', 'Wasted space'], size(wasted)]], table: groups.length ? { head: [t('Grup', 'Group'), 'File', t('Ukuran', 'Size')], rows: groups.flatMap((g, i) => g.map(f => [i + 1, f.webkitRelativePath || f.name, size(f.size)])) } : undefined, note: groups.length ? undefined : ['Tidak ada file duplikat.', 'No duplicate files.'] };
    },
  },
  'file-compare': {
    browser: true, fields: [anyFile(true, ['Pilih dua file', 'Choose two files'])],
    run: async (v, t) => {
      if (!need(v.files, t, 2)) return '';
      const [a, b] = v.files as File[], [x, y] = await Promise.all([bytes(a), bytes(b)]), n = Math.min(x.length, y.length);
      let first = -1, diff = Math.abs(x.length - y.length);
      for (let i = 0; i < n; i++) if (x[i] !== y[i]) { diff++; if (first < 0) first = i }
      if (first < 0 && x.length !== y.length) first = n;
      const [ha, hb] = await Promise.all([x, y].map(async d => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', d as BufferSource)))));
      const same = ha === hb;
      const rows: [L | string, string | number][] = [[['Hasil', 'Result'], same ? t('Identik', 'Identical') : t('Berbeda', 'Different')], [`${a.name}`, size(a.size)], [`${b.name}`, size(b.size)], [['Byte berbeda', 'Differing bytes'], diff.toLocaleString()], [['Beda pertama di offset', 'First difference at offset'], first < 0 ? '—' : `${first} (0x${first.toString(16)})`], ['SHA-256 A', ha], ['SHA-256 B', hb]];
      let text: string | undefined;
      if (!same && first >= 0) { const from = Math.max(0, first - (first % 16) - 16); text = `A:\n${hexDump(x.subarray(from, from + 64), from)}\n\nB:\n${hexDump(y.subarray(from, from + 64), from)}` }
      return { rows, text };
    },
  },
  'hex-viewer': {
    browser: true, fields: [anyFile(), { id: 'offset', label: ['Mulai dari offset (desimal atau 0x…)', 'Start offset (decimal or 0x…)'], kind: 'text', value: '0' }, { id: 'length', label: ['Jumlah byte', 'Bytes'], kind: 'select', value: 1024, options: [[256, '256'], [1024, '1 KB'], [4096, '4 KB'], [16384, '16 KB'], [65536, '64 KB']] }, { id: 'width', label: ['Byte per baris', 'Bytes per row'], kind: 'seg', value: 16, options: [[8, '8'], [16, '16'], [32, '32']] }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const f: File = v.files[0], off = Number(String(v.offset).trim() || 0);
      if (!Number.isFinite(off) || off < 0) throw new Error(t('Offset tidak valid.', 'Invalid offset.'));
      if (off >= f.size && f.size) throw new Error(t(`Offset melewati akhir file (${f.size} B).`, `Offset is past the end of the file (${f.size} B).`));
      const b = await bytes(f.slice(off, off + +v.length));
      return { text: hexDump(b, off, +v.width), rows: [[['Ukuran', 'Size'], `${f.size.toLocaleString()} B`], [['Jenis', 'Type'], sniff(await bytes(f.slice(0, 4096))).type], [['Ditampilkan', 'Showing'], `${off}–${off + b.length - 1}`]] };
    },
  },
  'zip-browser': {
    browser: true, fields: [zipField, { id: 'filter', label: ['Saring nama', 'Filter names'], kind: 'text', value: '' }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bytes(v.files[0]), list = zipEntries(b, t).filter(e => !v.filter || e.name.toLowerCase().includes(String(v.filter).toLowerCase()));
      const files = list.filter(e => !e.dir), us = files.reduce((a, e) => a + e.usize, 0), cs = files.reduce((a, e) => a + e.csize, 0);
      return { rows: [[['File', 'Files'], files.length], [['Folder', 'Folders'], list.length - files.length], [['Ukuran asli', 'Uncompressed'], size(us)], [['Terkompresi', 'Compressed'], size(cs)], [['Rasio', 'Ratio'], us ? (100 - cs / us * 100).toFixed(1) + '%' : '—'], [['Terenkripsi', 'Encrypted'], files.filter(e => e.encrypted).length]], table: { head: [t('Nama', 'Name'), t('Ukuran', 'Size'), t('Terkompresi', 'Compressed'), t('Metode', 'Method'), t('Tanggal', 'Date')], rows: list.slice(0, 2000).map(e => [e.name, e.dir ? '—' : size(e.usize), e.dir ? '—' : size(e.csize), e.method === 8 ? 'Deflate' : e.method === 0 ? 'Store' : String(e.method), e.date.toLocaleString()]) } };
    },
  },
  'zip-tool': {
    browser: true, fields: [zipField, { id: 'mode', label: ['Aksi', 'Action'], kind: 'seg', value: 'extract', options: [['extract', ['Ekstrak', 'Extract']], ['test', ['Uji integritas', 'Test integrity']]] }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bytes(v.files[0]), list = zipEntries(b, t).filter(e => !e.dir);
      if (list.reduce((a, e) => a + e.usize, 0) > 1024 ** 3) throw new Error(t('Isi ZIP lebih dari 1 GB; terlalu besar untuk browser.', 'The ZIP holds more than 1 GB; too large for the browser.'));
      const output: { name: string; blob: Blob }[] = [], rows: (string | number)[][] = [];
      for (const e of list) {
        try { const data = await zipRead(b, e, t), ok = crc32(data) === e.crc; rows.push([e.name, size(data.length), ok ? 'OK' : t('CRC salah', 'Bad CRC')]); if (v.mode === 'extract' && ok) output.push({ name: e.name, blob: new Blob([data as BlobPart]) }) }
        catch (err) { rows.push([e.name, size(e.usize), (err as Error).message]) }
      }
      const bad = rows.filter(r => r[2] !== 'OK').length;
      return { output: v.mode === 'extract' ? output : undefined, table: { head: [t('Nama', 'Name'), t('Ukuran', 'Size'), 'Status'], rows }, note: bad ? [`${bad} entri bermasalah.`, `${bad} entries have problems.`] : [`Semua ${rows.length} entri utuh.`, `All ${rows.length} entries are intact.`] };
    },
  },
  'zip-create': {
    browser: true, fields: [anyFile(true, ['Pilih file untuk di-ZIP', 'Choose files to ZIP']), { id: 'name', label: ['Nama arsip', 'Archive name'], kind: 'text', value: 'arsip' }, { id: 'deflate', label: ['Kompres (Deflate)', 'Compress (Deflate)'], kind: 'check', value: true }, { id: 'paths', label: ['Pertahankan folder', 'Keep folders'], kind: 'check', value: true }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const files = v.files as File[], blob = await zip(files.map(f => ({ name: f.webkitRelativePath || f.name, data: f })), v.deflate, v.paths), total = files.reduce((a, f) => a + f.size, 0);
      return { output: [{ name: `${String(v.name || 'archive').replace(/\.zip$/i, '')}.zip`, blob }], rows: [[['File', 'Files'], files.length], [['Ukuran asli', 'Original'], size(total)], [['ZIP', 'ZIP'], size(blob.size)], [['Hemat', 'Saved'], total ? Math.max(0, 100 - blob.size / total * 100).toFixed(1) + '%' : '—']] };
    },
  },
  'batch-rename': {
    browser: true,
    fields: [anyFile(true), { id: 'pattern', label: ['Pola nama ({name} {n} {ext} {date})', 'Pattern ({name} {n} {ext} {date})'], kind: 'text', value: '{name}-{n}' }, { id: 'start', label: ['Nomor awal', 'Start number'], kind: 'number', value: 1 }, { id: 'pad', label: ['Digit nomor', 'Number digits'], kind: 'number', value: 2, min: 1, max: 6 }, { id: 'find', label: ['Cari', 'Find'], kind: 'text', value: '' }, { id: 'replace', label: ['Ganti dengan', 'Replace with'], kind: 'text', value: '' }, { id: 'case', label: ['Huruf', 'Case'], kind: 'select', value: 'keep', options: [['keep', ['Biarkan', 'Keep']], ['lower', ['kecil', 'lower']], ['upper', ['BESAR', 'UPPER']], ['slug', ['slug-url', 'url-slug']]] }, { id: 'sort', label: ['Urutan', 'Order'], kind: 'seg', value: 'picked', options: [['picked', ['Pilihan', 'As picked']], ['name', ['Nama', 'Name']], ['date', ['Tanggal', 'Date']], ['size', ['Ukuran', 'Size']]] }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const files = [...v.files as File[]];
      if (v.sort === 'name') files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (v.sort === 'date') files.sort((a, b) => a.lastModified - b.lastModified);
      if (v.sort === 'size') files.sort((a, b) => a.size - b.size);
      const rows: string[][] = [], output = files.map((f, i) => {
        const ext = extOf(f.name), base = ext ? f.name.slice(0, -ext.length - 1) : f.name, d = new Date(f.lastModified);
        let name = String(v.pattern || '{name}').replace(/\{name\}/g, base).replace(/\{n\}/g, String(+v.start + i).padStart(+v.pad || 1, '0')).replace(/\{ext\}/g, ext).replace(/\{date\}/g, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
        if (v.find) name = name.split(v.find).join(v.replace ?? '');
        if (v.case === 'lower') name = name.toLowerCase(); if (v.case === 'upper') name = name.toUpperCase();
        if (v.case === 'slug') name = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const full = ext && !/\{ext\}/.test(v.pattern) ? `${name}.${ext}` : name;
        rows.push([f.name, full]);
        return { name: full, blob: f as Blob };
      });
      return { output, table: { head: [t('Nama lama', 'Old name'), t('Nama baru', 'New name')], rows }, note: ['Unduh ZIP untuk mendapatkan semua file dengan nama baru.', 'Download the ZIP to get every file with its new name.'] };
    },
  },
  'encrypt-file': {
    browser: true, fields: [anyFile(), pw(), { id: 'confirm', label: ['Ulangi kata sandi', 'Repeat password'], kind: 'password' }],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      if (!v.password) return { note: ['Isi kata sandi untuk mengenkripsi.', 'Enter a password to encrypt.'] };
      if (v.password !== v.confirm) throw new Error(t('Kata sandi tidak sama.', 'The passwords do not match.'));
      if (String(v.password).length < 8) throw new Error(t('Gunakan kata sandi minimal 8 karakter.', 'Use a password of at least 8 characters.'));
      const f: File = v.files[0], name = new TextEncoder().encode(f.name), data = await bytes(f);
      const plain = new Uint8Array(2 + name.length + data.length); new DataView(plain.buffer).setUint16(0, name.length); plain.set(name, 2); plain.set(data, 2 + name.length);
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(v.password, salt), plain));
      return { output: [{ name: `${f.name}.laci`, blob: new Blob([MAGIC_ENC, salt, iv, enc], { type: 'application/octet-stream' }) }], note: ['AES-256-GCM, kunci PBKDF2-SHA-256 250.000 putaran. Nama file ikut terenkripsi. Kata sandi yang hilang tidak bisa dipulihkan.', 'AES-256-GCM with a PBKDF2-SHA-256 key (250,000 rounds). The file name is encrypted too. A lost password cannot be recovered.'] };
    },
  },
  'decrypt-file': {
    browser: true, fields: [{ id: 'files', kind: 'file', label: ['Pilih file .laci', 'Choose a .laci file'], accept: '.laci' }, pw()],
    run: async (v, t) => {
      if (!need(v.files, t)) return '';
      const b = await bytes(v.files[0]);
      if (b.length < 34 || new TextDecoder().decode(b.subarray(0, 6)) !== 'LACIF1') throw new Error(t('Bukan file terenkripsi LaciKit (.laci).', 'Not a LaciKit encrypted file (.laci).'));
      if (!v.password) return { note: ['Isi kata sandi untuk membuka file.', 'Enter the password to open the file.'] };
      let plain: Uint8Array;
      try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(22, 34) }, await key(v.password, b.subarray(6, 22)), b.subarray(34))) }
      catch { throw new Error(t('Kata sandi salah atau file rusak.', 'Wrong password or damaged file.')) }
      const n = new DataView(plain.buffer).getUint16(0), name = new TextDecoder().decode(plain.subarray(2, 2 + n)) || 'decrypted';
      return { output: [{ name, blob: new Blob([plain.subarray(2 + n) as BlobPart]) }], rows: [[['Nama asli', 'Original name'], name], [['Ukuran', 'Size'], size(plain.length - 2 - n)]] };
    },
  },
};
export default specs;
