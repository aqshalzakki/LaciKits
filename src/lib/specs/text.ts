import type { Spec } from './types.ts';
import { markdown, page, slugify } from './md.ts';

const area = (id = 'text', label: [string, string] = ['Teks', 'Text'], value = '') => ({ id, label, kind: 'area' as const, value });
const words = (s: string) => s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
const graphemes = (s: string) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].length;

// Unicode styled letters: [upper A, lower a, digit 0, exceptions].
type Alpha = [number, number, number | 0, Record<string, number>?];
const alphabets: Record<string, Alpha> = {
  bold: [0x1d400, 0x1d41a, 0x1d7ce], italic: [0x1d434, 0x1d44e, 0, { h: 0x210e }], boldItalic: [0x1d468, 0x1d482, 0],
  script: [0x1d49c, 0x1d4b6, 0, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }],
  boldScript: [0x1d4d0, 0x1d4ea, 0], fraktur: [0x1d504, 0x1d51e, 0, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }],
  double: [0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }],
  sans: [0x1d5a0, 0x1d5ba, 0x1d7e2], sansBold: [0x1d5d4, 0x1d5ee, 0x1d7ec], sansItalic: [0x1d608, 0x1d622, 0],
  mono: [0x1d670, 0x1d68a, 0x1d7f6], wide: [0xff21, 0xff41, 0xff10],
};
function styled(text: string, [up, low, dig, ex = {}]: Alpha) {
  return [...text].map(c => {
    if (ex[c]) return String.fromCodePoint(ex[c]);
    if (c >= 'A' && c <= 'Z') return String.fromCodePoint(up + c.charCodeAt(0) - 65);
    if (c >= 'a' && c <= 'z') return String.fromCodePoint(low + c.charCodeAt(0) - 97);
    if (dig && c >= '0' && c <= '9') return String.fromCodePoint(dig + c.charCodeAt(0) - 48);
    return c;
  }).join('');
}
const circled = (s: string) => [...s].map(c => c >= 'A' && c <= 'Z' ? String.fromCodePoint(0x24b6 + c.charCodeAt(0) - 65)
  : c >= 'a' && c <= 'z' ? String.fromCodePoint(0x24d0 + c.charCodeAt(0) - 97) : c === '0' ? '⓪' : c >= '1' && c <= '9' ? String.fromCodePoint(0x2460 + c.charCodeAt(0) - 49) : c).join('');
const squared = (s: string, base: number) => [...s.toUpperCase()].map(c => c >= 'A' && c <= 'Z' ? String.fromCodePoint(base + c.charCodeAt(0) - 65) : c).join('');
const combine = (s: string, mark: string) => [...s].map(c => /\s/.test(c) ? c : c + mark).join('');
const small: Record<string, string> = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [c, 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'[i]]));
const flip: Record<string, string> = Object.fromEntries(['aɐ', 'bq', 'cɔ', 'dp', 'eǝ', 'fɟ', 'gƃ', 'hɥ', 'iᴉ', 'jɾ', 'kʞ', 'mɯ', 'nu', 'pd', 'qb', 'rɹ', 'tʇ', 'un', 'vʌ', 'wʍ', 'yʎ',
  'A∀', 'CƆ', 'EƎ', 'FℲ', 'G⅁', 'Jſ', 'L˥', 'MW', 'PԀ', 'T⊥', 'U∩', 'VΛ', 'WM', 'Y⅄', '1Ɩ', '2ᄅ', '3Ɛ', '4ㄣ', '5ϛ', '69', '7ㄥ', '96',
  '.˙', ",'", "',", '?¿', '!¡', '()', ')(', '[]', '][', '{}', '}{', '<>', '><', '_‾', '&⅋'].map(p => [...p]));
const upside = (s: string) => [...s].reverse().map(c => flip[c] ?? flip[c.toLowerCase()] ?? c).join('');
const fancyStyles: [string, string, (s: string) => string][] = [
  ['Tebal', 'Bold', s => styled(s, alphabets.bold)], ['Miring', 'Italic', s => styled(s, alphabets.italic)],
  ['Tebal miring', 'Bold italic', s => styled(s, alphabets.boldItalic)], ['Sambung', 'Script', s => styled(s, alphabets.script)],
  ['Sambung tebal', 'Bold script', s => styled(s, alphabets.boldScript)], ['Fraktur', 'Fraktur', s => styled(s, alphabets.fraktur)],
  ['Garis ganda', 'Double-struck', s => styled(s, alphabets.double)], ['Sans', 'Sans', s => styled(s, alphabets.sans)],
  ['Sans tebal', 'Sans bold', s => styled(s, alphabets.sansBold)], ['Sans miring', 'Sans italic', s => styled(s, alphabets.sansItalic)],
  ['Monospace', 'Monospace', s => styled(s, alphabets.mono)], ['Lebar penuh', 'Full width', s => styled(s, alphabets.wide).replace(/ /g, '　')],
  ['Lingkaran', 'Circled', circled], ['Kotak', 'Squared', s => squared(s, 0x1f130)], ['Kotak gelap', 'Negative squared', s => squared(s, 0x1f170)],
  ['Kapital kecil', 'Small caps', s => [...s.toLowerCase()].map(c => small[c] ?? c).join('')],
  ['Coret', 'Strikethrough', s => combine(s, '̶')], ['Garis bawah', 'Underline', s => combine(s, '̲')],
  ['Terbalik', 'Upside down', upside],
];
const one = (en: string) => (v: Record<string, any>) => fancyStyles.find(f => f[1] === en)![2](v.text);
const fancyTool = (en: string, sample: string): Spec => ({ fields: [area('text', ['Teks', 'Text'], '')], run: one(en), sample: { text: sample }, expect: one(en)({ text: sample }) });

function plain(s: string) {
  let out = s.normalize('NFKC').replace(/[̵̶̸̲]/g, '');
  out = [...out].map(c => Object.entries(small).find(([, v]) => v === c)?.[0] ?? c).join('');
  out = out.replace(/[\u{1f130}-\u{1f149}]/gu, c => String.fromCharCode(65 + c.codePointAt(0)! - 0x1f130))
    .replace(/[\u{1f170}-\u{1f189}]/gu, c => String.fromCharCode(65 + c.codePointAt(0)! - 0x1f170))
    .replace(/[\u{1f150}-\u{1f169}]/gu, c => String.fromCharCode(65 + c.codePointAt(0)! - 0x1f150));
  return out;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function key(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const lorem = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
// Deterministic pseudo-random so the same settings give the same text.
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) }

const mdSample = '# Catatan rilis\n\nLaciKit **berjalan di browser**, tanpa unggahan.\n\n## Fitur\n\n- Editor foto\n- [x] Format JSON\n- [Situs](https://example.com)\n\n> Privasi dulu.\n\n| Alat | Kategori |\n|---|---|\n| QR | Utilitas |\n\n```js\nconsole.log("halo")\n```';

const specs: Record<string, Spec> = {
  'markdown-editor': { fields: [area('md', ['Markdown', 'Markdown'])], run: v => ({ html: page(markdown(v.md)), text: markdown(v.md), file: 'html' }), sample: { md: mdSample }, expect: '<h1 id="catatan-rilis">' },
  'markdown-preview': { fields: [area('md', ['Markdown', 'Markdown'])], run: v => ({ html: page(markdown(v.md)) }), sample: { md: mdSample }, expect: '<strong>berjalan di browser</strong>' },
  'markdown-to-html': {
    fields: [area('md', ['Markdown', 'Markdown']), { id: 'full', label: ['Dokumen HTML lengkap', 'Full HTML document'], kind: 'check' }],
    run: v => ({ text: v.full ? page(markdown(v.md)) : markdown(v.md), html: page(markdown(v.md)), file: 'html' }), sample: { md: mdSample }, expect: '<table><thead>',
  },
  'html-to-markdown': {
    fields: [area('html', ['HTML', 'HTML'])],
    run: v => {
      let s = String(v.html).replace(/\r/g, '');
      const tag = (re: RegExp, f: (...m: string[]) => string) => { s = s.replace(re, f as any) };
      tag(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, () => '');
      tag(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_, c) => '\n```\n' + c + '\n```\n');
      for (let n = 6; n >= 1; n--) tag(new RegExp(`<h${n}[^>]*>([\\s\\S]*?)</h${n}>`, 'gi'), (_, c) => `\n${'#'.repeat(n)} ${c.trim()}\n`);
      tag(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_, __, c) => `**${c}**`);
      tag(/<(em|i)>([\s\S]*?)<\/\1>/gi, (_, __, c) => `*${c}*`);
      tag(/<(del|s|strike)>([\s\S]*?)<\/\1>/gi, (_, __, c) => `~~${c}~~`);
      tag(/<code>([\s\S]*?)<\/code>/gi, (_, c) => '`' + c + '`');
      tag(/<img[^>]*src="([^"]*)"[^>]*alt="([^"]*)"[^>]*>/gi, (_, src, alt) => `![${alt}](${src})`);
      tag(/<img[^>]*alt="([^"]*)"[^>]*src="([^"]*)"[^>]*>/gi, (_, alt, src) => `![${alt}](${src})`);
      tag(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, c) => `[${c}](${href})`);
      tag(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, c) => '\n' + c.trim().split('\n').map((l: string) => '> ' + l.trim()).join('\n') + '\n');
      tag(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, c) => { let i = 0; return '\n' + c.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m: string, x: string) => `${++i}. ${x.trim()}\n`) });
      tag(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, c) => `- ${c.trim()}\n`);
      tag(/<hr\s*\/?>/gi, () => '\n---\n');
      tag(/<br\s*\/?>/gi, () => '  \n');
      tag(/<\/(p|div|ul|ol|section|article|header|footer|table|tr)>/gi, () => '\n\n');
      tag(/<\/t[dh]>/gi, () => ' | ');
      tag(/<[^>]+>/g, () => '');
      s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      return { text: s.replace(/[ \t]+\n/g, m => m.endsWith('  \n') ? m : '\n').replace(/\n{3,}/g, '\n\n').trim(), file: 'md' };
    },
    sample: { html: '<h1>Judul</h1><p>Teks <strong>tebal</strong> dan <a href="https://example.com">tautan</a>.</p><ul><li>Satu</li><li>Dua</li></ul>' },
    expect: '# Judul',
  },
  'markdown-toc': {
    fields: [area('md', ['Markdown', 'Markdown']), { id: 'max', label: ['Level terdalam', 'Deepest level'], kind: 'seg', value: 3, options: [[2, 'H2'], [3, 'H3'], [4, 'H4'], [6, 'H6']] }],
    run: v => {
      let fence = false;
      const heads = String(v.md).split('\n').filter(l => { if (/^(```|~~~)/.test(l)) fence = !fence; return !fence }).map(l => l.match(/^(#{1,6})\s+(.*?)\s*#*$/)).filter(Boolean) as RegExpMatchArray[];
      const top = Math.min(...heads.map(h => h[1].length));
      return { text: heads.filter(h => h[1].length <= +v.max).map(h => '  '.repeat(h[1].length - top) + `- [${h[2]}](#${slugify(h[2])})`).join('\n'), file: 'md' };
    },
    sample: { md: mdSample }, expect: '- [Catatan rilis](#catatan-rilis)',
  },
  'markdown-link-extractor': {
    fields: [area('md', ['Markdown', 'Markdown'])],
    run: v => {
      const links = [...String(v.md).matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)].map(m => [m[1] ? 'image' : 'link', m[2], m[3]]);
      const bare = [...String(v.md).matchAll(/(?<!\()\bhttps?:\/\/[^\s)<>]+/g)].map(m => m[0]).filter(u => !links.some(l => l[2] === u)).map(u => ['url', '', u]);
      const all = [...links, ...bare];
      return { table: { head: ['Type', 'Text', 'URL'], rows: all }, text: all.map(r => r[2]).join('\n') };
    },
    sample: { md: mdSample }, expect: 'https://example.com',
  },
  'markdown-formatter': {
    fields: [area('md', ['Markdown', 'Markdown']), { id: 'bullet', label: ['Penanda daftar', 'List marker'], kind: 'seg', value: '-', options: [['-', '-'], ['*', '*'], ['+', '+']] }],
    run: v => {
      let fence = false;
      const lines = String(v.md).replace(/\r/g, '').split('\n').map(l => {
        if (/^(```|~~~)/.test(l)) { fence = !fence; return l }
        if (fence) return l;
        return l.replace(/\s+$/, '').replace(/^(#{1,6})([^#\s])/, '$1 $2').replace(/^(\s*)[-*+]\s+/, `$1${v.bullet} `).replace(/^(\s*\d+)\)\s+/, '$1. ');
      });
      const out: string[] = [];
      lines.forEach((l, i) => {
        const heading = /^#{1,6}\s/.test(l);
        if (heading && out.length && out[out.length - 1] !== '') out.push('');
        out.push(l);
        if (heading && lines[i + 1] && lines[i + 1].trim()) out.push('');
      });
      return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n', file: 'md' };
    },
    sample: { md: '#Judul\nteks   \n* satu\n+ dua\n1) tiga' }, expect: '# Judul',
  },
  'slug-generator': {
    fields: [area('text', ['Judul', 'Title']), { id: 'sep', label: ['Pemisah', 'Separator'], kind: 'seg', value: '-', options: [['-', '-'], ['_', '_'], ['.', '.']] },
      { id: 'lower', label: ['Huruf kecil', 'Lowercase'], kind: 'check', value: true }, { id: 'max', label: ['Panjang maks (0 = bebas)', 'Max length (0 = none)'], kind: 'number', value: 0 }],
    run: v => String(v.text).split('\n').map(line => {
      let s = line.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, v.sep).replace(new RegExp(`^\\${v.sep}+|\\${v.sep}+$`, 'g'), '');
      if (v.lower) s = s.toLowerCase();
      if (+v.max > 0 && s.length > +v.max) s = s.slice(0, +v.max).replace(new RegExp(`\\${v.sep}[^\\${v.sep}]*$`), '') || s.slice(0, +v.max);
      return s;
    }).join('\n'),
    sample: { text: 'Cara Kompres Gambar Tanpa Mengurangi Kualitas!' }, expect: 'cara-kompres-gambar-tanpa-mengurangi-kualitas',
  },
  'lorem-ipsum': {
    fields: [{ id: 'unit', label: ['Satuan', 'Unit'], kind: 'seg', value: 'p', options: [['p', ['Paragraf', 'Paragraphs']], ['s', ['Kalimat', 'Sentences']], ['w', ['Kata', 'Words']]] },
      { id: 'count', label: ['Jumlah', 'Count'], kind: 'number', value: 3, min: 1, max: 200 }, { id: 'start', label: ['Mulai dengan "Lorem ipsum"', 'Start with "Lorem ipsum"'], kind: 'check', value: true },
      { id: 'html', label: ['Bungkus <p>', 'Wrap in <p>'], kind: 'check' }],
    button: ['Buat ulang', 'Regenerate'],
    run: v => {
      const r = rng(Date.now() & 0xffff);
      const pick = () => lorem[Math.floor(r() * lorem.length)];
      const sentence = () => { const n = 6 + Math.floor(r() * 10); const w = Array.from({ length: n }, pick).join(' '); return w[0].toUpperCase() + w.slice(1) + '.' };
      const n = Math.min(200, Math.max(1, Math.floor(+v.count) || 1));
      let parts = v.unit === 'w' ? [Array.from({ length: n }, pick).join(' ')] : v.unit === 's' ? [Array.from({ length: n }, sentence).join(' ')]
        : Array.from({ length: n }, () => Array.from({ length: 4 + Math.floor(r() * 4) }, sentence).join(' '));
      if (v.start) parts[0] = 'Lorem ipsum dolor sit amet' + (v.unit === 'w' ? ' ' + parts[0].split(' ').slice(5).join(' ') : ', ' + parts[0].charAt(0).toLowerCase() + parts[0].slice(1));
      if (v.unit === 'w') parts = [parts[0].split(' ').slice(0, n).join(' ')];
      return v.html ? parts.map(p => `<p>${p}</p>`).join('\n') : parts.join('\n\n');
    },
    sample: { unit: 'w', count: 5, start: true }, expect: 'Lorem ipsum dolor sit amet',
  },
  'find-replace': {
    fields: [area('text'), { id: 'find', label: ['Cari', 'Find'], kind: 'text' }, { id: 'replace', label: ['Ganti dengan', 'Replace with'], kind: 'text' },
      { id: 'regex', label: ['Regex', 'Regex'], kind: 'check' }, { id: 'case', label: ['Peka huruf besar', 'Match case'], kind: 'check' }, { id: 'whole', label: ['Kata utuh', 'Whole words'], kind: 'check' }],
    run: (v, t) => {
      if (!v.find) return { text: v.text, note: ['Isi kata yang dicari.', 'Enter text to find.'] };
      let source = v.regex ? v.find : v.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (v.whole) source = `\\b${source}\\b`;
      let re: RegExp;
      try { re = new RegExp(source, 'g' + (v.case ? '' : 'i') + 'u') } catch { throw new Error(t('Regex tidak valid.', 'Invalid regex.')) }
      const count = (String(v.text).match(re) ?? []).length;
      return { text: String(v.text).replace(re, v.replace), note: [`${count} kecocokan diganti.`, `${count} matches replaced.`] };
    },
    sample: { text: 'Kucing tidur. kucing makan.', find: 'kucing', replace: 'anjing' }, expect: 'anjing tidur. anjing makan.',
  },
  'line-numbers': {
    fields: [area('text'), { id: 'start', label: ['Mulai dari', 'Start at'], kind: 'number', value: 1 }, { id: 'sep', label: ['Pemisah', 'Separator'], kind: 'text', value: '. ' },
      { id: 'pad', label: ['Rata kanan dengan nol', 'Pad with zeros'], kind: 'check' }, { id: 'skip', label: ['Lewati baris kosong', 'Skip empty lines'], kind: 'check' }],
    run: v => {
      const lines = String(v.text).split('\n');
      let n = Math.floor(+v.start) || 0;
      const width = String(n + lines.length - 1).length;
      return lines.map(l => v.skip && !l.trim() ? l : (v.pad ? String(n++).padStart(width, '0') : n++) + v.sep + l).join('\n');
    },
    sample: { text: 'satu\ndua\ntiga' }, expect: '1. satu\n2. dua\n3. tiga',
  },
  'whitespace-visualizer': {
    fields: [area('text')],
    run: v => {
      const s = String(v.text);
      const counts = { spaces: (s.match(/ /g) ?? []).length, tabs: (s.match(/\t/g) ?? []).length, nbsp: (s.match(/ /g) ?? []).length, zero: (s.match(/[​-‍⁠﻿]/g) ?? []).length, trailing: (s.match(/[ \t]+$/gm) ?? []).length };
      return {
        text: s.replace(/ /g, '·').replace(/\t/g, '→   ').replace(/ /g, '⍽').replace(/[​-‍⁠﻿]/g, '⌀').replace(/\r/g, '␍').replace(/\n/g, '¶\n'),
        rows: [[['Spasi', 'Spaces'], counts.spaces], [['Tab', 'Tabs'], counts.tabs], [['Spasi tak terputus', 'Non-breaking spaces'], counts.nbsp], [['Karakter tak terlihat', 'Zero-width characters'], counts.zero], [['Baris dengan spasi di akhir', 'Lines with trailing spaces'], counts.trailing]],
      };
    },
    sample: { text: 'halo  dunia\t\nakhir ​' }, expect: 'halo··dunia→',
  },
  'duplicate-word-finder': {
    fields: [area('text'), { id: 'min', label: ['Panjang kata minimal', 'Minimum word length'], kind: 'number', value: 3 }, { id: 'case', label: ['Peka huruf besar', 'Match case'], kind: 'check' }],
    run: v => {
      const all = words(v.text).map(w => v.case ? w : w.toLowerCase()).filter(w => w.length >= (+v.min || 1));
      const map = new Map<string, number>();
      all.forEach(w => map.set(w, (map.get(w) ?? 0) + 1));
      const repeated = [...map].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
      const doubles = [...String(v.text).matchAll(/\b(\p{L}+)\s+\1\b/giu)].map(m => m[0]);
      return { table: { head: ['Kata / Word', 'Jumlah / Count'], rows: repeated }, text: repeated.map(([w, n]) => `${w}\t${n}`).join('\n'), note: doubles.length ? [`Kata ganda berturut-turut: ${doubles.join(', ')}`, `Back-to-back repeats: ${doubles.join(', ')}`] : undefined };
    },
    sample: { text: 'Data data yang yang bagus membuat data jadi jelas.' }, expect: 'data\t3',
  },
  'repeated-phrase-finder': {
    fields: [area('text'), { id: 'n', label: ['Panjang frasa (kata)', 'Phrase length (words)'], kind: 'seg', value: 3, options: [[2, '2'], [3, '3'], [4, '4'], [5, '5']] }],
    run: v => {
      const w = words(v.text).map(x => x.toLowerCase());
      const n = +v.n, map = new Map<string, number>();
      for (let i = 0; i + n <= w.length; i++) { const k = w.slice(i, i + n).join(' '); map.set(k, (map.get(k) ?? 0) + 1) }
      const rows = [...map].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]);
      return { table: { head: ['Frasa / Phrase', 'Jumlah / Count'], rows }, text: rows.map(([p, c]) => `${p}\t${c}`).join('\n') };
    },
    sample: { text: 'pada akhirnya kita tahu. pada akhirnya kita pulang.', n: 3 }, expect: 'pada akhirnya kita\t2',
  },
  'fancy-text-generator': {
    fields: [area('text')],
    run: (v, t) => ({ rows: fancyStyles.map(([id, en, f]) => [[id, en], f(v.text || 'LaciKit')] as [[string, string], string]), note: ['Huruf gaya Unicode bisa tidak terbaca pembaca layar.', 'Styled Unicode letters may not be read by screen readers.'] }),
    sample: { text: 'Halo Dunia' }, expect: '𝐇𝐚𝐥𝐨 𝐃𝐮𝐧𝐢𝐚',
  },
  'bold-text-generator': fancyTool('Bold', 'Halo Dunia'),
  'italic-text-generator': fancyTool('Italic', 'Halo Dunia'),
  'cursive-text-generator': fancyTool('Script', 'Halo Dunia'),
  'strikethrough-text': fancyTool('Strikethrough', 'coret'),
  'upside-down-text': fancyTool('Upside down', 'Halo dunia!'),
  'small-caps-text': fancyTool('Small caps', 'Halo dunia'),
  'bubble-text': fancyTool('Circled', 'Halo 123'),
  'fancy-to-plain-text': { fields: [area('text')], run: v => plain(v.text), sample: { text: '𝐇𝐚𝐥𝐨 𝓓𝓾𝓷𝓲𝓪 Ⓐⓑⓒ ʜᴀʟᴏ' }, expect: 'Halo Dunia Abc halo' },
  'text-redactor': {
    fields: [area('text'), { id: 'emails', label: ['Email', 'Emails'], kind: 'check', value: true }, { id: 'phones', label: ['Nomor telepon', 'Phone numbers'], kind: 'check', value: true },
      { id: 'urls', label: ['URL', 'URLs'], kind: 'check', value: true }, { id: 'cards', label: ['Nomor kartu/NIK (≥12 digit)', 'Card/ID numbers (≥12 digits)'], kind: 'check', value: true },
      { id: 'ips', label: ['Alamat IP', 'IP addresses'], kind: 'check' }, { id: 'custom', label: ['Kata lain (pisahkan koma)', 'Other words (comma separated)'], kind: 'text' },
      { id: 'style', label: ['Ganti dengan', 'Replace with'], kind: 'seg', value: 'block', options: [['block', '█████'], ['tag', '[REDACTED]'], ['stars', '****']] }],
    run: v => {
      let s = String(v.text), count = 0;
      const mask = (m: string) => { count++; return v.style === 'tag' ? '[REDACTED]' : (v.style === 'stars' ? '*' : '█').repeat(Math.max(4, Math.min(12, m.length))) };
      if (v.emails) s = s.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, mask);
      if (v.urls) s = s.replace(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, mask);
      if (v.ips) s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, mask);
      if (v.cards) s = s.replace(/\b(?:\d[ -]?){12,19}\b/g, mask);
      if (v.phones) s = s.replace(/(?<!\w)\+?\d[\d\s().-]{7,}\d(?!\w)/g, mask);
      for (const w of String(v.custom).split(',').map(x => x.trim()).filter(Boolean)) s = s.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), mask);
      return { text: s, note: [`${count} bagian disamarkan.`, `${count} items redacted.`] };
    },
    sample: { text: 'Hubungi budi@contoh.id atau +62 812-3456-7890, kartu 4111 1111 1111 1111.' }, expect: '█',
  },
  'encrypt-text': {
    fields: [area('text'), { id: 'password', label: ['Kata sandi', 'Password'], kind: 'password' }],
    run: async (v, t) => {
      if (!v.text) return '';
      if (String(v.password).length < 4) throw new Error(t('Kata sandi minimal 4 karakter.', 'Use a password of at least 4 characters.'));
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(v.password, salt), new TextEncoder().encode(v.text)));
      return { text: 'LACI1.' + b64(new Uint8Array([...salt, ...iv, ...data])), note: ['AES-256-GCM, kunci dari PBKDF2-SHA-256 (250.000 putaran). Tanpa kata sandi, teks tidak bisa dibuka.', 'AES-256-GCM with a PBKDF2-SHA-256 key (250,000 rounds). Without the password the text cannot be opened.'] };
    },
    sample: { text: 'Rahasia kecil', password: 'laci-kit' }, expect: 'LACI1.',
  },
  'decrypt-text': {
    fields: [area('text', ['Teks terenkripsi', 'Encrypted text']), { id: 'password', label: ['Kata sandi', 'Password'], kind: 'password' }],
    run: async (v, t) => {
      const s = String(v.text).trim();
      if (!s) return '';
      if (!s.startsWith('LACI1.')) throw new Error(t('Format tidak dikenali. Pakai teks dari Enkripsi Teks LaciKit.', 'Unknown format. Use text from LaciKit Encrypt Text.'));
      try {
        const all = unb64(s.slice(6));
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(16, 28) }, await key(v.password, all.slice(0, 16)), all.slice(28));
        return new TextDecoder().decode(plain);
      } catch { throw new Error(t('Kata sandi salah atau teks rusak.', 'Wrong password or damaged text.')) }
    },
    sample: { text: 'LACI1.aA03YAXdCRtg+GYghHv6E+yh7YiI5OLhYz83tI0SQLCxccFaxDlq3HzVGK/NHd/VgkuLrDaeBw+p', password: 'laci-kit' }, expect: 'Rahasia kecil',
  },
  'social-character-counter': {
    fields: [area('text', ['Postingan', 'Post'])],
    run: v => {
      const s = String(v.text), n = graphemes(s);
      const xLen = graphemes(s.replace(/\bhttps?:\/\/\S+/g, 'x'.repeat(23)));
      const limits: [string, number, number?][] = [['X / Twitter', 280, xLen], ['Threads', 500], ['Bluesky', 300], ['Mastodon', 500], ['Instagram', 2200], ['TikTok', 2200], ['LinkedIn', 3000], ['Facebook', 63206], ['YouTube title', 100], ['Pinterest', 500]];
      return {
        rows: [[['Karakter', 'Characters'], n], [['Kata', 'Words'], words(s).length], [['Hashtag', 'Hashtags'], (s.match(/#[\p{L}\p{N}_]+/gu) ?? []).length], [['Baris', 'Lines'], s ? s.split('\n').length : 0]],
        table: { head: ['Platform', 'Limit', 'Used', 'Left'], rows: limits.map(([p, max, used = n]) => [p, max, used, max - used]) },
      };
    },
    sample: { text: 'Coba LaciKit: alat lengkap di browser! #privasi #tools https://example.com' }, expect: 'X / Twitter',
  },
  'caption-formatter': {
    fields: [area('text', ['Caption', 'Caption']), { id: 'tags', label: ['Hashtag di akhir', 'Hashtags at the end'], kind: 'check', value: true },
      { id: 'blank', label: ['Jaga baris kosong (Instagram)', 'Keep blank lines (Instagram)'], kind: 'check', value: true }],
    run: v => {
      let s = String(v.text).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (v.tags) {
        const tags = [...new Set(s.match(/#[\p{L}\p{N}_]+/gu) ?? [])];
        s = s.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim() + (tags.length ? '\n\n' + tags.join(' ') : '');
      }
      if (v.blank) s = s.replace(/\n\n/g, '\n⠀\n');
      return { text: s, note: [`${graphemes(s)} karakter`, `${graphemes(s)} characters`] };
    },
    sample: { text: 'Liburan   seru #travel\n\n\n\nBesok lanjut lagi #liburan' }, expect: '#travel #liburan',
  },
  'line-break-formatter': {
    fields: [area('text'), { id: 'mode', label: ['Baris kosong', 'Blank lines'], kind: 'seg', value: 'braille', options: [['braille', ['Karakter tak terlihat', 'Invisible character']], ['dot', ['Titik', 'Dot']]] }],
    run: v => String(v.text).replace(/\r/g, '').split('\n').map(l => l.trim() ? l.replace(/\s+$/, '') : v.mode === 'dot' ? '.' : '⠀').join('\n'),
    sample: { text: 'Paragraf satu\n\nParagraf dua' }, expect: 'Paragraf satu\n⠀\nParagraf dua',
  },
  'hashtag-formatter': {
    fields: [area('text', ['Kata kunci', 'Keywords']), { id: 'style', label: ['Gaya', 'Style'], kind: 'seg', value: 'camel', options: [['camel', 'CamelCase'], ['lower', 'lowercase'], ['keep', ['Asli', 'As is']]] },
      { id: 'max', label: ['Jumlah maks', 'Maximum'], kind: 'number', value: 30 }, { id: 'sep', label: ['Pisahkan', 'Separate with'], kind: 'seg', value: ' ', options: [[' ', ['Spasi', 'Spaces']], ['\n', ['Baris', 'Lines']]] }],
    run: v => {
      const items = String(v.text).split(/[,\n]+|(?<=\S)\s+(?=#)/).map(s => s.replace(/#/g, '').trim()).filter(Boolean);
      const tags = [...new Set(items.map(s => {
        const w = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}_]+/gu) ?? [];
        return '#' + (v.style === 'camel' ? w.map(x => x[0].toUpperCase() + x.slice(1)).join('') : v.style === 'lower' ? w.join('').toLowerCase() : w.join(''));
      }).filter(t => t.length > 1))].slice(0, Math.max(1, +v.max || 30));
      return { text: tags.join(v.sep), note: [`${tags.length} hashtag`, `${tags.length} hashtags`] };
    },
    sample: { text: 'jalan jalan, kuliner enak, #bali' }, expect: '#JalanJalan #KulinerEnak #Bali',
  },
  'thread-splitter': {
    fields: [area('text'), { id: 'limit', label: ['Batas per postingan', 'Limit per post'], kind: 'number', value: 280 }, { id: 'number', label: ['Beri nomor 1/n', 'Number posts 1/n'], kind: 'check', value: true }],
    run: (v, t) => {
      const limit = Math.max(40, +v.limit || 280), reserve = v.number ? 8 : 0;
      const parts: string[] = [];
      let cur = '';
      for (const sentence of String(v.text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)) {
        for (const piece of graphemes(sentence) > limit - reserve ? sentence.split(' ') : [sentence]) {
          const next = cur ? cur + ' ' + piece : piece;
          if (graphemes(next) > limit - reserve && cur) { parts.push(cur); cur = piece } else cur = next;
        }
      }
      if (cur) parts.push(cur);
      const out = parts.map((p, i) => v.number && parts.length > 1 ? `${p} ${i + 1}/${parts.length}` : p);
      return { text: out.join('\n\n---\n\n'), note: [`${out.length} postingan`, `${out.length} posts`] };
    },
    sample: { text: 'Ini kalimat pertama yang cukup panjang. '.repeat(12), limit: 120 }, expect: '1/',
  },
};
export default specs;
